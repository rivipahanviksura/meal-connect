import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { App } from '../../app';
import { routes } from '../../app.routes';
import { sessionAuthorizationInterceptor } from '../../core/interceptors/session-authorization.interceptor';
import type { AccountContextData, NavigationAccount } from '../../core/models/navigation-account';
import { NavigationSessionService } from '../../core/services/navigation-session';

describe('MEAL-219 integration with active route revalidation and shared session generation', () => {
  const url = '/ngo/donations';
  const listUrl = '/api/v1/donations?page=1';
  const contextUrl = '/api/v1/auth/me';
  const token = 'same-token';

  const ngo: NavigationAccount = {
    userId: 1,
    role: 'ngo_staff',
    isActive: true,
    accountStatus: 'active',
    organizationId: 2,
    organizationType: 'ngo',
    membershipStatus: 'active',
    membershipRole: 'owner',
    membershipActive: true,
    verificationStatus: 'approved',
    applicationStatus: 'verified',
    canAccessOrganizationFeatures: true,
  };

  const backendContext: AccountContextData = {
    user_id: 1,
    role: 'ngo_staff',
    is_active: true,
    account_status: 'active',
    organization_id: 2,
    organization_type: 'ngo',
    membership_status: 'active',
    membership_role: 'owner',
    membership_active: true,
    verification_status: 'approved',
    application_status: 'verified',
    can_access_organization_features: true,
  };
  const revokedContext: AccountContextData = {
    ...backendContext,
    membership_status: 'removed',
    membership_active: false,
    can_access_organization_features: false,
  };

  let fixture: ComponentFixture<App>;
  let http: HttpTestingController;
  let router: Router;
  let session: NavigationSessionService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes),
        provideHttpClient(withInterceptors([sessionAuthorizationInterceptor])),
        provideHttpClientTesting(),
      ],
    }).compileComponents();

    session = TestBed.inject(NavigationSessionService);
    router = TestBed.inject(Router);
    http = TestBed.inject(HttpTestingController);
    session.establishSession(ngo, token, 3600);
    fixture = TestBed.createComponent(App);
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    fixture.destroy();
    session.clear();
  });

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function openBrowse(): Promise<TestRequest> {
    expect(await router.navigateByUrl(url)).toBe(true);
    fixture.detectChanges();
    expect(router.url).toBe(url);
    const request = http.expectOne({ method: 'GET', url: listUrl });
    expect(request.request.headers.get('Authorization')).toBe('Bearer ' + token);
    return request;
  }

  function respond(request: TestRequest, title = 'Current donation'): void {
    request.flush({
      data: [{
        donation_id: 42, title, category: 'Prepared meal',
        remaining_quantity: '6.25', quantity_unit: 'portions',
        pickup_address: '18 Lake Road', pickup_city: 'Kandy',
        pickup_deadline: '2026-11-27T10:15:00Z', status: 'available',
      }],
      pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
    });
  }

  function visibleListing(): HTMLElement | null {
    return fixture.nativeElement.querySelector('app-ngo-donations article');
  }

  it('preserves the current list and route during a same-account refresh', async () => {
    respond(await openBrowse());
    await settle();
    expect(visibleListing()?.textContent).toContain('Current donation');
    const generation = session.sessionGeneration();

    const refreshed = firstValueFrom(session.refreshAccountContext());
    http.expectOne(contextUrl).flush({ data: backendContext });
    expect(await refreshed).toBe(true);
    await settle();

    expect(session.sessionGeneration()).toBe(generation);
    expect(router.url).toBe(url);
    expect(visibleListing()?.textContent).toContain('Current donation');
    http.expectNone(listUrl);
  });

  it('removes loaded donation cards and leaves the active lazy route when membership is revoked', async () => {
    respond(await openBrowse());
    await settle();
    expect(visibleListing()).not.toBeNull();

    const refreshed = firstValueFrom(session.refreshAccountContext());
    http.expectOne(contextUrl).flush({ data: revokedContext });
    expect(await refreshed).toBe(true);
    await settle();

    expect(router.url).toBe('/unauthorized');
    expect(visibleListing()).toBeNull();
    expect(fixture.nativeElement.querySelector('app-ngo-donations')).toBeNull();
    expect(session.isAuthenticated()).toBe(true);
    http.expectNone(listUrl);
  });

  it('cancels a pending list request when active route revalidation removes access', async () => {
    const pending = await openBrowse();
    const refreshed = firstValueFrom(session.refreshAccountContext());
    http.expectOne(contextUrl).flush({ data: revokedContext });
    expect(await refreshed).toBe(true);
    await settle();

    expect(router.url).toBe('/unauthorized');
    expect(pending.cancelled).toBe(true);
    expect(fixture.nativeElement.querySelector('app-ngo-donations')).toBeNull();
  });

  it('revalidates actual NGO browsing 403 responses and redirects when membership is revoked', async () => {
    const pending = await openBrowse();
    pending.flush(null, { status: 403, statusText: 'Forbidden' });
    http.expectOne(contextUrl).flush({ data: revokedContext });
    await settle();

    expect(router.url).toBe('/unauthorized');
    expect(visibleListing()).toBeNull();
    expect(session.accessToken()).toBe(token);
  });

  it('redirects to login after a current browsing 401', async () => {
    const pending = await openBrowse();
    pending.flush(null, { status: 401, statusText: 'Unauthorized' });
    await settle();

    expect(router.url).toBe('/login');
    expect(session.accessToken()).toBeNull();
    expect(visibleListing()).toBeNull();
    http.expectNone(contextUrl);
  });

  it.each([200, 401, 403])(
    'isolates a delayed old %s response when a new session uses the same token',
    async status => {
      const oldRequest = await openBrowse();

      // Replace credentials before change detection so the lazy route stays active.
      session.clear();
      session.establishSession({ ...ngo, userId: 3, organizationId: 4 }, token, 3600);
      fixture.detectChanges();
      const replacement = http.expectOne(listUrl);
      const generation = session.sessionGeneration();

      if (status === 200) {
        respond(oldRequest, 'Old donation');
      } else {
        oldRequest.flush(null, { status, statusText: 'Old session response' });
      }
      respond(replacement, 'Replacement donation');
      await settle();

      expect(session.sessionGeneration()).toBe(generation);
      expect(session.accessToken()).toBe(token);
      expect(session.account()?.userId).toBe(3);
      expect(router.url).toBe(url);
      expect(visibleListing()?.textContent).toContain('Replacement donation');
      expect(fixture.nativeElement.textContent).not.toContain('Old donation');
      http.expectNone(contextUrl);
    },
  );
});
