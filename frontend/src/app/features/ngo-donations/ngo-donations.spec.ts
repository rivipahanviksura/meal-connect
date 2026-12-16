import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';

import { NavigationSessionService } from '../../core/services/navigation-session';
import { NgoDonations } from './ngo-donations';

describe('NGO donation browsing', () => {
  const endpoint = '/api/v1/donations?page=';
  const listing = {
    donation_id: 42,
    title: 'Rice and curry',
    category: 'Prepared meal',
    remaining_quantity: '6.25',
    total_quantity: '10.00',
    quantity_unit: 'portions',
    pickup_address: '18 Lake Road',
    pickup_city: 'Kandy',
    pickup_deadline: '2026-11-27T10:15:00Z',
    status: 'partially_allocated',
  };

  let fixture: ComponentFixture<NgoDonations>;
  let http: HttpTestingController;
  let session: NavigationSessionService;

  function render() {
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function respond(page: number, totalPages: number, data: unknown[] = [listing]): void {
    http.expectOne({ method: 'GET', url: endpoint + page }).flush({
      data,
      pagination: { page, page_size: 20, total_items: data.length, total_pages: totalPages },

    });
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [NgoDonations],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    session = TestBed.inject(NavigationSessionService);
    session.establishSession({
      userId: 1,
      role: 'ngo_staff',
      isActive: true,
      organizationId: 2,
      membershipActive: true,
      verificationStatus: 'approved',
      organizationType: 'ngo',
      membershipStatus: 'active',
      applicationStatus: 'verified',
      canAccessOrganizationFeatures: true,
    }, 'test-token', 3600);
    fixture = TestBed.createComponent(NgoDonations);
  });

  afterEach(() => http.verify());

  it('renders all decision fields with Sri Lanka pickup time and server-issued quantity', () => {
    expect(render().textContent).toContain('Loading donations');
    const request = http.expectOne({ method: 'GET', url: endpoint + '1' });
    expect(request.request.headers.get('Authorization')).toBe('Bearer test-token');
    request.flush({
      data: [listing, { ...listing, donation_id: 43, status: 'available' }],
      pagination: { page: 1, page_size: 20, total_items: 2, total_pages: 1 },
    });

    const cards = render().querySelectorAll('article');
    const first = cards[0].textContent ?? '';
    expect(cards).toHaveLength(2);
    for (const text of ['Prepared meal', '6.25 portions', '18 Lake Road, Kandy',
      '3:45 PM', 'Sri Lanka time', 'Partially allocated']) {
      expect(first).toContain(text);
    }
    expect(first).not.toContain('10.00');
    expect(cards[0].querySelector('time')?.getAttribute('datetime')).toBe(listing.pickup_deadline);
    expect(cards[1].querySelector('.mc-status')?.textContent).toBe('Available');
  });

  it('uses server pagination to show the next and previous results', () => {
    respond(1, 2);
    const buttons = () => render().querySelectorAll<HTMLButtonElement>('nav button');
    expect(buttons()[0].disabled).toBe(true);
    buttons()[1].click();

    respond(2, 2, [{ ...listing, donation_id: 43, title: 'Bread and rolls' }]);
    expect(render().textContent).toContain('Bread and rolls');
    expect(render().textContent).not.toContain(listing.title);
    expect(buttons()[1].disabled).toBe(true);
    buttons()[0].click();

    respond(1, 2);
    expect(render().textContent).toContain(listing.title);
  });

  it('returns to a valid page when listings disappear during pagination', () => {
    respond(1, 2);
    const next = render().querySelectorAll('nav button')[1];
    (next as HTMLButtonElement).click();
    respond(2, 1, []);
    respond(1, 1);
    expect(render().textContent).toContain(listing.title);
    expect(render().querySelector('nav')).toBeNull();
  });

  it('keeps a retry path after a network error and shows a distinct empty state', () => {
    http.expectOne(endpoint + '1').error(new ProgressEvent('error'));
    expect(render().querySelector('[role="alert"]')?.textContent).toContain('could not load');
    render().querySelector('button')?.click();
    respond(1, 0, []);
    expect(render().textContent).toContain('No donations are currently available');
    expect(render().querySelector('article')).toBeNull();
  });

  it('clears the session and prompts sign-in on 401', () => {
    http.expectOne(endpoint + '1').flush(null, {
      status: 401,
      statusText: 'Unauthorized',
    });

    const page = render();
    expect(page.querySelector('[role="alert"]')?.textContent)
      .toContain('Please sign in again');
    expect(page.querySelector('a')?.getAttribute('href')).toBe('/login');
    expect(page.querySelector('article')).toBeNull();
    expect(session.accessToken()).toBeNull();
    expect(session.account()).toBeNull();
  });

  it('keeps the session and hides donations on 403', () => {
    const token = session.accessToken();
    const account = session.account();
    http.expectOne(endpoint + '1').flush(null, {
      status: 403,
      statusText: 'Forbidden',
    });

    const page = render();
    expect(page.querySelector('[role="alert"]')?.textContent)
      .toContain('approved NGO with an active membership');
    expect(page.querySelector('a[href="/login"]')).toBeNull();
    expect(page.querySelector('article')).toBeNull();
    expect(session.accessToken()).toBe(token);
    expect(session.account()).toEqual(account);
  });

  it('cancels an outstanding request when leaving the page', () => {
    const request = http.expectOne(endpoint + '1');
    fixture.destroy();
    expect(request.cancelled).toBe(true);
  });

  it('ignores a delayed donation response after logout', () => {
    const previousRequest = http.expectOne(endpoint + '1');

    session.clear();

    previousRequest.flush({
      data: [listing],
      pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
    });

    const page = render();
    expect(page.querySelector('article')).toBeNull();
    expect(page.textContent).toContain('Please sign in again');
  });

  it('keeps the new session when an earlier account request returns 401', () => {
    const previousRequest = http.expectOne(endpoint + '1');
    const previousAccount = session.account()!;

    session.establishSession(
      { ...previousAccount, userId: 3, organizationId: 4 },
      'new-test-token',
      3600,
    );

    previousRequest.flush(null, { status: 401, statusText: 'Unauthorized' });

    expect(session.accessToken()).toBe('new-test-token');
    expect(session.account()?.userId).toBe(3);
    expect(render().querySelector('article')).toBeNull();

    const newRequest = http.expectOne(endpoint + '1');
    expect(newRequest.request.headers.get('Authorization')).toBe('Bearer new-test-token');

    newRequest.flush({
      data: [{ ...listing, title: 'New account donation' }],
      pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
    });

    expect(render().querySelector('article')?.textContent).toContain('New account donation');
  });

  it('ignores a delayed successful response from the previous account', () => {
    const previousRequest = http.expectOne(endpoint + '1');
    session.establishSession(
      { ...session.account()!, userId: 3, organizationId: 4 },
      'new-test-token',
      3600,
    );

    render();
    const currentRequest = http.expectOne(endpoint + '1');
    expect(currentRequest.request.headers.get('Authorization')).toBe('Bearer new-test-token');
    currentRequest.flush({
      data: [{ ...listing, title: 'New account donation' }],
      pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
    });
    previousRequest.flush({
      data: [listing],
      pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
    });

    const page = render();
    expect(page.textContent).toContain('New account donation');
    expect(page.textContent).not.toContain(listing.title);
  });

  it('preserves a new sign-in when the previous session used the same token', () => {
    const previousRequest = http.expectOne(endpoint + '1');
    const account = session.account()!;
    session.clear();
    session.establishSession(account, 'test-token', 3600);

    previousRequest.flush(null, { status: 401, statusText: 'Unauthorized' });

    expect(session.accessToken()).toBe('test-token');
    expect(session.account()).toEqual(account);
    render();
    respond(1, 1);
    expect(render().textContent).toContain(listing.title);
  });

  it.each([
    { membershipStatus: 'removed', membershipActive: false },
    { verificationStatus: 'suspended', applicationStatus: 'suspended' },
  ] as const)('hides loaded donations when NGO access changes %j', changes => {
    respond(1, 1);
    expect(render().querySelector('article')).not.toBeNull();

    session.setAuthenticatedAccount({
      ...session.account()!,
      ...changes,
      canAccessOrganizationFeatures: false,
    });

    const page = render();
    expect(page.querySelector('article')).toBeNull();
    expect(page.querySelector('[role="alert"]')).not.toBeNull();
    expect(session.accessToken()).toBe('test-token');
    http.expectNone(endpoint + '1');
  });

  it('ignores a donation response received after the session expires', () => {
    const request = http.expectOne(endpoint + '1');
    const expiredTime = Date.now() + 3_600_001;
    const clock = vi.spyOn(Date, 'now').mockReturnValue(expiredTime);

    try {
      request.flush({
        data: [listing],
        pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
      });

      const page = render();
      expect(session.accessToken()).toBeNull();
      expect(page.querySelector('article')).toBeNull();
      expect(page.textContent).toContain('Please sign in again');
    } finally {
      clock.mockRestore();
    }
  });
});
