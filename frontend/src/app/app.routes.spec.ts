import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';

import { routes } from './app.routes';

import { NavigationSessionService } from './core/services/navigation-session';

import type { NavigationAccount } from './core/models/navigation-account';

describe('Protected Route Integration – MEAL-82', () => {
  let router: Router;
  let session: NavigationSessionService;
  let harness: RouterTestingHarness;

  const restaurant: NavigationAccount = {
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

  const ngo: NavigationAccount = {
    ...restaurant,
    userId: 2,
    role: 'ngo_staff',
    organizationId: 20,
    organizationType: 'ngo',
  };

  const admin: NavigationAccount = {
    userId: 3,
    role: 'admin',
    isActive: true,
    accountStatus: 'active',
  };

  const draft: NavigationAccount = {
    ...restaurant,
    membershipStatus: 'invited',
    membershipActive: false,
    verificationStatus: 'draft',
    applicationStatus: 'draft',
    canAccessOrganizationFeatures: false,
  };

  const pending: NavigationAccount = {
    ...draft,
    verificationStatus: 'pending',
    applicationStatus: 'pending_verification',
  };

  const rejected: NavigationAccount = {
    ...draft,
    verificationStatus: 'rejected',
    applicationStatus: 'rejected',
  };

  const suspended: NavigationAccount = {
    ...restaurant,
    verificationStatus: 'suspended',
    applicationStatus: 'suspended',
    canAccessOrganizationFeatures: false,
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    });

    router = TestBed.inject(Router);
    session = TestBed.inject(NavigationSessionService);

    harness = await RouterTestingHarness.create();
  });

  afterEach(() => {
    session.clear();
  });

  async function navigate(path: string, expectedPath: string): Promise<void> {
    await harness.navigateByUrl(path);

    expect(router.url).toBe(expectedPath);
  }

  // Public routes

  it.each(['/login', '/register', '/unauthorized'])('allows public route %s', async (path) => {
    await navigate(path, path);
  });

  // Anonymous access

  it.each([
    '/restaurant/dashboard',
    '/restaurant/donations/create',
    '/ngo/dashboard',
    '/ngo/donations',
    '/admin/dashboard',
    '/organization/profile',
    '/organization/documents',
  ])('redirects anonymous users from %s to login', async (path) => {
    await navigate(path, '/login');
  });

  // Restaurant routes

  it.each([
    '/restaurant/dashboard',
    '/restaurant/donations',
    '/restaurant/donations/create',
    '/restaurant/requests',
    '/restaurant/pickups',
  ])('allows approved Restaurant access to %s', async (path) => {
    session.establishSession(restaurant, 'restaurant-token', 60);

    await navigate(path, path);
  });

  // NGO routes

  it.each([
    '/ngo/dashboard',
    '/ngo/donations',
    '/ngo/requests',
    '/ngo/pickups',
    '/ngo/distributions',
  ])('allows approved NGO access to %s', async (path) => {
    session.establishSession(ngo, 'ngo-token', 60);

    await navigate(path, path);
  });

  // Admin routes

  it.each([
    ['/admin/dashboard', 'organizations'],
    ['/admin/dashboard?tab=organizations', 'organizations'],
    ['/admin/dashboard?tab=accounts', 'accounts'],
    ['/admin/dashboard?tab=donations', 'donations'],
    ['/admin/dashboard?tab=requests', 'requests'],
    ['/admin/dashboard?tab=history', 'history'],
    ['/admin/dashboard?tab=invalid', 'organizations'],
  ])('allows Admin access to %s and selects %s', async (path, tab) => {
    session.establishSession(admin, 'admin-token', 60);
    await navigate(path, path);
    expect(
      harness.routeNativeElement
        ?.querySelector('[role="tab"][aria-selected="true"]')
        ?.textContent?.trim(),
    ).toBe(tab);
  });

  it.each(['/admin/applications', '/admin/documents', '/admin/verifications'])(
    'redirects legacy Admin route %s to Organizations',
    async (path) => {
      session.establishSession(admin, 'admin-token', 60);
      await navigate(path, '/admin/dashboard?tab=organizations');
      expect(
        harness.routeNativeElement
          ?.querySelector('[role="tab"][aria-selected="true"]')
          ?.textContent?.trim(),
      ).toBe('organizations');
    },
  );


  it('redirects the Admin history route to the History tab', async () => {

    session.establishSession(admin, 'admin-token', 60);

    await navigate(
      '/admin/history',
      '/admin/dashboard?tab=history',
    );

    expect(
      harness.routeNativeElement
        ?.querySelector('[role="tab"][aria-selected="true"]')
        ?.textContent?.trim(),
    ).toBe('history');
  });

  it('synchronizes dashboard tab clicks and subsequent URL changes', async () => {
    session.establishSession(admin, 'admin-token', 60);
    await navigate('/admin/dashboard', '/admin/dashboard');
    const tabs = Array.from(
      harness.routeNativeElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [],
    );
    const accounts = tabs.find((button) => button.textContent?.trim() === 'accounts');
    expect(accounts).toBeDefined();
    accounts!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(router.url).toBe('/admin/dashboard?tab=accounts');
    expect(accounts!.getAttribute('aria-selected')).toBe('true');
    await navigate('/admin/dashboard?tab=requests', '/admin/dashboard?tab=requests');
    expect(
      harness.routeNativeElement
        ?.querySelector('[role="tab"][aria-selected="true"]')
        ?.textContent?.trim(),
    ).toBe('requests');
  });

  it('blocks anonymous access to an Admin tab URL', async () => {
    await navigate('/admin/dashboard?tab=accounts', '/login');
  });

  it('blocks Restaurant access to an Admin tab URL', async () => {
    session.establishSession(restaurant, 'restaurant-token', 60);
    await navigate('/admin/dashboard?tab=accounts', '/unauthorized');
  });

  // Cross-role access restrictions

  it('blocks Restaurant access to NGO routes', async () => {
    session.establishSession(restaurant, 'restaurant-token', 60);

    await navigate('/ngo/dashboard', '/unauthorized');
  });

  it('blocks NGO access to Restaurant routes', async () => {
    session.establishSession(ngo, 'ngo-token', 60);

    await navigate('/restaurant/dashboard', '/unauthorized');
  });

  it('blocks Restaurant access to Admin routes', async () => {
    session.establishSession(restaurant, 'restaurant-token', 60);

    await navigate('/admin/dashboard', '/unauthorized');
  });

  it('blocks NGO access to Admin routes', async () => {
    session.establishSession(ngo, 'ngo-token', 60);

    await navigate('/admin/applications', '/unauthorized');
  });

  it('blocks Admin access to Restaurant routes', async () => {
    session.establishSession(admin, 'admin-token', 60);

    await navigate('/restaurant/dashboard', '/unauthorized');
  });

  it('blocks Admin access to NGO routes', async () => {
    session.establishSession(admin, 'admin-token', 60);

    await navigate('/ngo/dashboard', '/unauthorized');
  });

  // Verification restrictions

  it.each([
    ['draft', draft],
    ['pending', pending],
    ['rejected', rejected],
    ['suspended', suspended],
  ] as const)('blocks organization routes for %s applicants', async (_, account) => {
    session.establishSession(account, 'test-token', 60);

    await navigate('/restaurant/donations/create', '/unauthorized');
  });

  it('blocks access when backend permission is false', async () => {
    session.establishSession(
      {
        ...restaurant,
        canAccessOrganizationFeatures: false,
      },
      'test-token',
      60,
    );

    await navigate('/restaurant/dashboard', '/unauthorized');
  });

  it('blocks access when backend permission is missing', async () => {
    session.establishSession(
      {
        ...ngo,
        canAccessOrganizationFeatures: undefined,
      },
      'test-token',
      60,
    );

    await navigate('/ngo/donations', '/unauthorized');
  });

  // Application routes

  it.each([
    ['draft', draft],
    ['pending', pending],
    ['rejected', rejected],
    ['verified', restaurant],
    ['suspended', suspended],
  ] as const)('allows application viewing for %s owners', async (_, account) => {
    session.establishSession(account, 'test-token', 60);

    await navigate('/organization/verification', '/organization/verification');
  });

  it.each([
    ['draft', draft],
    ['rejected', rejected],
  ] as const)('allows document access for %s owners', async (_, account) => {
    session.establishSession(account, 'test-token', 60);

    await navigate('/organization/documents', '/organization/documents');
  });

  it.each([
    ['pending', pending],
    ['verified', restaurant],
    ['suspended', suspended],
  ] as const)('blocks document editing routes for %s owners', async (_, account) => {
    session.establishSession(account, 'test-token', 60);

    await navigate('/organization/documents', '/unauthorized');
  });

  it('blocks application routes for non-owner members', async () => {
    session.establishSession(
      {
        ...restaurant,
        membershipRole: 'staff',
      },
      'test-token',
      60,
    );

    await navigate('/organization/verification', '/unauthorized');
  });

  it('blocks applicant routes for Admin accounts', async () => {
    session.establishSession(admin, 'admin-token', 60);

    await navigate('/organization/documents', '/unauthorized');
  });

  // Session state restrictions

  it('blocks protected navigation while loading', async () => {
    session.setLoading();

    await navigate('/admin/dashboard', '/unauthorized');
  });

  it('blocks protected navigation in error state', async () => {
    session.setError();

    await navigate('/restaurant/dashboard', '/unauthorized');
  });

  it('blocks protected navigation after logout', async () => {
    session.establishSession(restaurant, 'restaurant-token', 60);

    await navigate('/restaurant/dashboard', '/restaurant/dashboard');

    session.clear();

    await navigate('/restaurant/donations/create', '/login');
  });

  it('rechecks permissions when navigating between child routes', async () => {
    session.establishSession(restaurant, 'restaurant-token', 60);

    await navigate('/restaurant/dashboard', '/restaurant/dashboard');

    session.setAuthenticatedAccount(suspended);

    await navigate('/restaurant/donations/create', '/unauthorized');
  });

  // Default dashboard redirects

  it.each([
    ['/restaurant', restaurant],
    ['/ngo', ngo],
    ['/admin', admin],
  ] as const)('redirects %s to its dashboard', async (path, account) => {
    session.establishSession(account, 'test-token', 60);

    await navigate(path, `${path}/dashboard`);
  });
});
