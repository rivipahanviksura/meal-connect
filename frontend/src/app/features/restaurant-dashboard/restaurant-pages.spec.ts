import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';

import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';

import {
  afterEach, beforeEach, describe, expect, it,
} from 'vitest';

import {
  NavigationSessionService,
} from '../../core/services/navigation-session';

import type {
  NavigationAccount,
} from '../../core/models/navigation-account';

import {
  RestaurantDashboard,
} from './dashboard/restaurant-dashboard';

import {
  MyDonations,
} from './my-donations/my-donations';

describe('MEAL-234 Restaurant Pages', () => {
  let session: NavigationSessionService;
  let http: HttpTestingController;

  const owner: NavigationAccount = {
    userId: 1,
    role: 'business_staff',
    isActive: true,
    accountStatus: 'active',
    organizationId: 10,
    organizationType: 'restaurant',
    membershipStatus: 'active',
    membershipRole: 'owner',
    membershipActive: true,
    verificationStatus: 'approved',
    applicationStatus: 'verified',
    canAccessOrganizationFeatures: true,
  };

  function dashboardResponse(total = 1) {
    return {
      data: {
        total,
        draft: 0,
        available: total,
        partially_allocated: 0,
        fully_allocated: 0,
        collected: 0,
        expired: 0,
        cancelled: 0,
      },
    };
  }

  function donationList(
    page = 1,
    pageSize = 20,
    total = 1,
    status = 'available',
    organizationId = 10,
  ) {
    const size = Math.min(
      pageSize,
      Math.max(0, total - (page - 1) * pageSize),
    );

    return {
      data: Array.from({ length: size }, (_, i) => ({
        donation_id: 253 + i + (page - 1) * pageSize,
        organization_id: organizationId,
        title: `QA Donation ${253 + i + (page - 1) * pageSize}`,
        category: 'prepared_meal',
        quantity_unit: 'portions',
        total_quantity: '10.00',
        allocated_quantity: '0.00',
        status,
        pickup_deadline: '2030-01-01T03:00:00Z',
        created_at: '2030-01-01T00:00:00Z',
        updated_at: '2030-01-01T00:00:00Z',
      })),
      pagination: {
        page,
        page_size: pageSize,
        total_items: total,
        total_pages: Math.ceil(total / pageSize),
      },
    };
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RestaurantDashboard, MyDonations],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    }).compileComponents();

    session = TestBed.inject(NavigationSessionService);
    http = TestBed.inject(HttpTestingController);

    session.establishSession(owner, 'restaurant-token', 60);
  });

  afterEach(() => {
    http.verify({ ignoreCancelled: true });
    session.clear();
  });

  function createDashboard() {
    const fixture = TestBed.createComponent(RestaurantDashboard);
    fixture.detectChanges();
    return fixture;
  }

  function createListing() {
    const fixture = TestBed.createComponent(MyDonations);
    fixture.detectChanges();
    return fixture;
  }

  function page<T>(fixture: ComponentFixture<T>): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function click<T>(
    fixture: ComponentFixture<T>,
    label: string,
  ): void {
    const button = Array.from(
      page(fixture).querySelectorAll('button'),
    ).find(item => item.textContent?.trim() === label);

    expect(button).toBeDefined();

    button!.click();
    fixture.detectChanges();
  }

  function expectDashboard() {
    return http.expectOne('/api/v1/restaurant/dashboard');
  }

  function expectListing(
    pageNumber = 1,
    pageSize = 20,
    status: string | null = null,
  ) {
    return http.expectOne(req =>
      req.url === '/api/v1/restaurant/donations' &&
      req.params.get('page') === String(pageNumber) &&
      req.params.get('page_size') === String(pageSize) &&
      req.params.get('status') === status
    );
  }

  function completeDashboard(total = 1) {
    expectDashboard().flush(dashboardResponse(total));
    expectListing(1, 5).flush(donationList(1, 5, total));
  }

  it('shows a loading state before dashboard data arrives', () => {
    const fixture = createDashboard();

    expect(page(fixture).textContent)
      .toContain('Loading dashboard');

    expect(page(fixture).querySelector('.mc-stat')).toBeNull();

    completeDashboard();
    fixture.detectChanges();
  });

  it('renders dashboard statistics and recent donations', () => {
    const fixture = createDashboard();

    completeDashboard(2);
    fixture.detectChanges();

    const element = page(fixture);

    expect(element.textContent).toContain('Restaurant Dashboard');
    expect(element.textContent).toContain('QA Donation 253');

    const values = Array.from(
      element.querySelectorAll('.mc-stat__value'),
    ).map(item => item.textContent?.trim());

    expect(values).toEqual(['2', '2', '0', '0']);

    expect(
      element.querySelector(
        'a[href="/restaurant/donations/create"]'
      )
    ).not.toBeNull();
  });

  it('renders genuine empty dashboard results', () => {
    const fixture = createDashboard();

    completeDashboard(0);
    fixture.detectChanges();

    expect(page(fixture).textContent)
      .toContain('No donation records found.');

    expect(page(fixture).querySelectorAll('.mc-stat'))
      .toHaveLength(4);
  });

  it('refreshes statistics and recent records', () => {
    const fixture = createDashboard();

    completeDashboard(1);
    fixture.detectChanges();

    click(fixture, 'Refresh');

    completeDashboard(2);
    fixture.detectChanges();

    expect(page(fixture).querySelector('.mc-stat__value')
      ?.textContent?.trim()).toBe('2');

    expect(page(fixture).querySelectorAll('tbody tr'))
      .toHaveLength(2);
  });

  it('shows dashboard errors and supports retry', () => {
    const fixture = createDashboard();

    const recent = expectListing(1, 5);

    expectDashboard().flush(
      {},
      { status: 500, statusText: 'Internal Server Error' },
    );

    expect(recent.cancelled).toBe(true);

    fixture.detectChanges();

    expect(page(fixture).textContent)
      .toContain('Unable to load the dashboard.');

    click(fixture, 'Try again');

    completeDashboard();
    fixture.detectChanges();

    expect(page(fixture).textContent).toContain('QA Donation 253');
  });

  it('clears the session when dashboard receives HTTP 401', () => {
    const fixture = createDashboard();

    expectListing(1, 5);

    expectDashboard().flush(
      {},
      { status: 401, statusText: 'Unauthorized' },
    );

    fixture.detectChanges();

    expect(session.accessToken()).toBeNull();

    expect(page(fixture).textContent)
      .toContain('Please sign in again');
  });

  it('preserves the session when dashboard receives HTTP 403', () => {
    const fixture = createDashboard();

    expectListing(1, 5);

    expectDashboard().flush(
      {},
      { status: 403, statusText: 'Forbidden' },
    );

    fixture.detectChanges();

    expect(session.accessToken()).toBe('restaurant-token');

    expect(page(fixture).textContent)
      .toContain('You are not authorized');

    expect(page(fixture).querySelector('.mc-stat')).toBeNull();
  });

  it('hides old dashboard data when the organization changes', () => {
    const fixture = createDashboard();

    completeDashboard();
    fixture.detectChanges();

    session.establishSession(
      { ...owner, userId: 2, organizationId: 20 },
      'other-token',
      60,
    );

    fixture.detectChanges();

    expect(page(fixture).textContent)
      .not.toContain('QA Donation 253');

    expectDashboard().flush(dashboardResponse(0));
    expectListing(1, 5).flush(donationList(1, 5, 0, 'available', 20));

    fixture.detectChanges();
  });

  it('renders My Donations records and owned detail links', () => {
    const fixture = createListing();

    expectListing().flush(donationList());

    fixture.detectChanges();

    expect(page(fixture).textContent).toContain('My Donations');
    expect(page(fixture).textContent).toContain('QA Donation 253');

    expect(page(fixture).querySelector(
      'a[href="/restaurant/donations/253"]'
    )).not.toBeNull();
  });

  it('navigates to the next page using server-side pagination', () => {
    const fixture = createListing();

    expectListing().flush(donationList(1, 20, 21));
    fixture.detectChanges();

    click(fixture, 'Next');

    expectListing(2).flush(donationList(2, 20, 21));
    fixture.detectChanges();

    expect(page(fixture).textContent).toContain('Page 2 of 2');
    expect(page(fixture).querySelectorAll('tbody tr')).toHaveLength(1);
  });

  it('resets the page when the donation status changes', () => {
    const fixture = createListing();

    expectListing().flush(donationList(1, 20, 21));
    fixture.detectChanges();

    click(fixture, 'Next');
    expectListing(2).flush(donationList(2, 20, 21));
    fixture.detectChanges();

    const select = page(fixture).querySelector('select')!;

    select.value = 'draft';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expectListing(1, 20, 'draft').flush(
      donationList(1, 20, 1, 'draft')
    );

    fixture.detectChanges();

    expect(page(fixture).textContent).toContain('Page 1 of 1');

    expect(page(fixture).querySelector('.mc-status')
      ?.textContent?.trim()).toBe('Draft');
  });

  it('recovers when the current page no longer exists', () => {
    const fixture = createListing();

    expectListing().flush(donationList(1, 20, 21));
    fixture.detectChanges();

    click(fixture, 'Next');

    expectListing(2).flush(donationList(2, 20, 0));
    expectListing(1).flush(donationList(1, 20, 0));

    fixture.detectChanges();

    expect(page(fixture).textContent)
      .toContain('No donation records found.');
  });

  it('supports retry when donation listing fails', () => {
    const fixture = createListing();

    expectListing().flush(
      {},
      { status: 500, statusText: 'Internal Server Error' },
    );

    fixture.detectChanges();

    expect(page(fixture).textContent)
      .toContain('Unable to load your donations.');

    click(fixture, 'Try again');

    expectListing().flush(donationList());
    fixture.detectChanges();

    expect(page(fixture).textContent).toContain('QA Donation 253');
  });

  it('preserves the session when donation listing is forbidden', () => {
    const fixture = createListing();

    expectListing().flush(
      {},
      { status: 403, statusText: 'Forbidden' },
    );

    fixture.detectChanges();

    expect(session.accessToken()).toBe('restaurant-token');

    expect(page(fixture).textContent)
      .toContain('You are not authorized');

    expect(page(fixture).querySelector('table')).toBeNull();
  });

  it('clears the session when listing receives HTTP 401', () => {
    const fixture = createListing();

    expectListing().flush(
      {},
      { status: 401, statusText: 'Unauthorized' },
    );

    fixture.detectChanges();

    expect(session.accessToken()).toBeNull();

    expect(page(fixture).textContent)
      .toContain('Please sign in again');
  });
});
