
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { App } from './app';
import { vi } from 'vitest';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';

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
        provideHttpClient(),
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

});
