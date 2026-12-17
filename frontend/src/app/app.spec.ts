
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { App } from './app';
import { firstValueFrom, of } from 'rxjs';
import { AccountContextApiService } from './core/services/account-context-api';
import { vi } from 'vitest';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { sessionAuthorizationInterceptor } from './core/interceptors/session-authorization.interceptor';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { routes } from './app.routes';
import { NavigationSessionService } from './core/services/navigation-session';
import { ApplicationResume } from './features/auth/services/application-resume';
import type { NavigationAccount } from './core/models/navigation-account';
import { Header } from './shared/layout/header/header';
import { By } from '@angular/platform-browser';

describe('App - MEAL-71 and MEAL-72 Integration', () => {

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes),
        provideHttpClient(withInterceptors([sessionAuthorizationInterceptor])),
        provideHttpClientTesting(),
      ],
    }).compileComponents();
  });

  afterEach(() => {
    TestBed.inject(NavigationSessionService).clear();
    TestBed.inject(ApplicationResume).context.set(null);
    vi.useRealTimers();
  });


  it('should create the application', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should render the application router outlet', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('router-outlet')).not.toBeNull();
  });

  it('should render shared Header and Footer', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('app-header')).not.toBeNull();
    expect(element.querySelector('app-footer')).not.toBeNull();
  });

  it('should hide the Sidebar for public users', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('app-sidebar')).toBeNull();
  });

  it('should render the main content area', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('main#main-content')).not.toBeNull();
  });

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

  async function prepareAuthenticatedApp() {
    const session = TestBed.inject(
      NavigationSessionService
    );

    const router = TestBed.inject(Router);

    const applicationResume = TestBed.inject(
      ApplicationResume
    );

    session.establishSession(
      restaurant,
      'test-token',
      1800
    );

    const fixture = TestBed.createComponent(App);

    fixture.detectChanges();
    await fixture.whenStable();

    return {
      fixture,
      session,
      router,
      applicationResume,
    };
  }

  it('renders the Sidebar for authenticated users', async () => {
    const { fixture } = await prepareAuthenticatedApp();

    expect(
      fixture.nativeElement.querySelector('app-sidebar')
    ).not.toBeNull();
  });

  it('enables logout for authenticated users', async () => {
    const { fixture } = await prepareAuthenticatedApp();

    const header = fixture.debugElement.query(
      By.directive(Header)
    );

    expect(header).not.toBeNull();

    expect(
      header.componentInstance.isAuthenticated()
    ).toBe(true);

    expect(
      header.componentInstance.logoutEnabled()
    ).toBe(true);
  });

  it('clears the session and redirects to login on logout', async () => {
    const {
      fixture,
      session,
      router,
    } = await prepareAuthenticatedApp();

    await router.navigateByUrl('/restaurant/dashboard');
    fixture.detectChanges();

    const header = fixture.debugElement.query(
      By.directive(Header)
    );

    header.componentInstance.logoutRequested.emit();

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(session.session().status).toBe('anonymous');
    expect(session.accessToken()).toBeNull();
    expect(session.account()).toBeNull();
    expect(router.url).toBe('/login');

    expect(
      fixture.nativeElement.querySelector('app-sidebar')
    ).toBeNull();
  });

  it('clears application resume context on logout', async () => {
    const {
      fixture,
      applicationResume,
    } = await prepareAuthenticatedApp();

    applicationResume.context.set({
      draft: null,
      accountType: 'business',
      email: 'demo@example.com',
      accessToken: 'test-token',
    });

    const header = fixture.debugElement.query(
      By.directive(Header)
    );

    header.componentInstance.logoutRequested.emit();

    fixture.detectChanges();
    await fixture.whenStable();

    expect(applicationResume.context()).toBeNull();
  });

  it('redirects to login when a protected session becomes anonymous', async () => {
    const {
      fixture,
      session,
      router,
    } = await prepareAuthenticatedApp();

    await router.navigateByUrl('/restaurant/dashboard');

    fixture.detectChanges();

    session.clear();

    fixture.detectChanges();
    await fixture.whenStable();

    expect(router.url).toBe('/login');
    expect(session.isAuthenticated()).toBe(false);
  });

  it('redirects to login when a protected session enters error state', async () => {
    const {
      fixture,
      session,
      router,
    } = await prepareAuthenticatedApp();

    await router.navigateByUrl('/restaurant/dashboard');

    fixture.detectChanges();

    session.setError();

    fixture.detectChanges();
    await fixture.whenStable();

    expect(router.url).toBe('/login');
    expect(session.accessToken()).toBeNull();
  });

  it('removes application resume data when the session fails', async () => {
    const {
      fixture,
      session,
      applicationResume,
    } = await prepareAuthenticatedApp();

    applicationResume.context.set({
      draft: null,
      accountType: 'business',
      email: 'demo@example.com',
      accessToken: 'test-token',
    });

    session.setError();

    fixture.detectChanges();
    await fixture.whenStable();

    expect(applicationResume.context()).toBeNull();
  });

  it('keeps users on public routes when the session is cleared', async () => {
    const {
      fixture,
      session,
      router,
    } = await prepareAuthenticatedApp();

    await router.navigateByUrl('/');

    fixture.detectChanges();

    session.clear();

    fixture.detectChanges();
    await fixture.whenStable();

    expect(router.url).toBe('/');
    expect(session.isAuthenticated()).toBe(false);
  });


  describe('MEAL-229 active route access after account refresh', () => {
    const ngo: NavigationAccount = {
      ...restaurant, role: 'ngo_staff', organizationType: 'ngo',
    };
    const draft: NavigationAccount = {
      ...restaurant, applicationStatus: 'draft', verificationStatus: 'draft',
      canAccessOrganizationFeatures: false,
    };

    async function openPage(url: string, account: NavigationAccount) {
      const session = TestBed.inject(NavigationSessionService);
      session.establishSession(account, 'test-token', 1800);
      const fixture = TestBed.createComponent(App);
      const router = TestBed.inject(Router);
      fixture.detectChanges();
      await router.navigateByUrl(url);
      await fixture.whenStable();
      expect(router.url).toBe(url);

      const navigate = vi.spyOn(router, 'navigateByUrl');
      const context = vi.spyOn(TestBed.inject(AccountContextApiService), 'getAccountContext');
      async function refresh(next: NavigationAccount) {
        context.mockReturnValueOnce(of(next));
        await firstValueFrom(session.refreshAccountContext());
        fixture.detectChanges();
        await fixture.whenStable();
      }
      return { session, router, navigate, refresh };
    }

    it.each([
      ['/restaurant/requests?tab=open#details', restaurant, { canAccessOrganizationFeatures: false }],
      ['/restaurant/pickups', { ...restaurant, organizationType: 'bakery' }, { membershipActive: false }],
      ['/ngo/dashboard', ngo, { membershipStatus: 'removed' }],
      ['/organization/profile', restaurant, { membershipRole: 'staff' }],
      ['/organization/documents', draft, { applicationStatus: 'verified', verificationStatus: 'approved' }],
    ] as const)('leaves %s once when access is revoked', async (url, account, change) => {
      const { session, router, navigate, refresh } = await openPage(url, account);
      const revoked = { ...account, ...change };
      await refresh(revoked);
      expect(router.url).toBe('/unauthorized');
      expect(session.isAuthenticated()).toBe(true);
      expect(navigate).toHaveBeenCalledWith('/unauthorized', { replaceUrl: true });
      await refresh({ ...revoked });
      expect(navigate).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['/ngo/requests?page=2#top', ngo, ngo],
      ['/organization/profile', restaurant, draft],
      ['/', restaurant, draft],
      ['/unauthorized', restaurant, draft],
    ] as const)('preserves %s without navigation', async (url, account, next) => {
      const { router, navigate, refresh } = await openPage(url, account);
      await refresh({ ...next });
      expect(router.url).toBe(url);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('rechecks the displayed page after a 403 triggers an account refresh', async () => {
      const { fixture, router, session } = await prepareAuthenticatedApp();
      await router.navigateByUrl('/restaurant/requests');
      await fixture.whenStable();
      const http = TestBed.inject(HttpTestingController);
      const request = firstValueFrom(TestBed.inject(HttpClient).get('/api/v1/donations', {
        headers: { Authorization: 'Bearer test-token' },
      }));
      http.expectOne('/api/v1/donations').flush({}, { status: 403, statusText: 'Forbidden' });
      expect(router.url).toBe('/restaurant/requests');
      http.expectOne('/api/v1/auth/me').flush({
        data: {
          user_id: 1, role: 'business_staff', is_active: true, account_status: 'active',
          organization_id: 10, organization_type: 'restaurant', membership_status: 'removed',
          membership_role: 'owner', membership_active: false, verification_status: 'approved',
          application_status: 'verified', can_access_organization_features: false,
        },
      });
      await expect(request).rejects.toMatchObject({ status: 403 });
      fixture.detectChanges();
      await fixture.whenStable();
      expect(router.url).toBe('/unauthorized');
      expect(session.accessToken()).toBe('test-token');
      http.verify();
    });

    it('keeps the page on a temporary refresh failure', async () => {
      const { fixture, router, session } = await prepareAuthenticatedApp();
      await router.navigateByUrl('/restaurant/requests');
      const http = TestBed.inject(HttpTestingController);
      const result = firstValueFrom(session.refreshAccountContext());
      http.expectOne('/api/v1/auth/me').flush({}, { status: 503, statusText: 'Unavailable' });
      expect(await result).toBe(false);
      fixture.detectChanges();
      await fixture.whenStable();
      expect(router.url).toBe('/restaurant/requests');
      expect(session.isAuthenticated()).toBe(true);
      http.verify();
    });

    it('uses the existing login flow for a deactivated account', async () => {
      const { router, refresh } = await openPage('/ngo/requests', ngo);
      await refresh({ ...ngo, isActive: false });
      expect(router.url).toBe('/login');
    });
  });
});
