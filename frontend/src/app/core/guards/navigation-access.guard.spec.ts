
import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import type { CanActivateFn } from '@angular/router';

import { navigationAccessGuard } from './navigation-access.guard';
import { NavigationSessionService } from '../services/navigation-session';
import type { NavigationAccount } from '../models/navigation-account';
import { vi } from 'vitest';

describe('Navigation Access Guard – MEAL-71', () => {
  let router: Router;
  let session: NavigationSessionService;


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
    userId: 2,
    role: 'ngo_staff',
    isActive: true,
    accountStatus: 'active',
    organizationId: 20,
    organizationType: 'ngo',
    membershipStatus: 'active',
    membershipRole: 'owner',
    membershipActive: true,
    verificationStatus: 'approved',
    applicationStatus: 'verified',
    canAccessOrganizationFeatures: true,
  };


  const admin: NavigationAccount = {
    userId: 3,
    role: 'admin',
    isActive: true
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([])]
    });

    router = TestBed.inject(Router);
    session = TestBed.inject(NavigationSessionService);
  });

  function check(
    roles: Parameters<typeof navigationAccessGuard>[0]
  ): boolean | UrlTree {
    const guard: CanActivateFn = navigationAccessGuard(roles);

    return TestBed.runInInjectionContext(() =>
      guard({} as never, {} as never)
    ) as boolean | UrlTree;
  }

  function redirectPath(result: boolean | UrlTree): string | null {
    return result instanceof UrlTree
      ? router.serializeUrl(result)
      : null;
  }

  it('redirects anonymous users to Login', () => {
    session.setAnonymous();

    expect(
      redirectPath(check(['business_staff']))
    ).toBe('/login');
  });

  it('denies access while loading', () => {
    session.setLoading();

    expect(
      redirectPath(check(['business_staff']))
    ).toBe('/unauthorized');
  });

  it('denies access when session resolution fails', () => {
    session.setError();

    expect(
      redirectPath(check(['business_staff']))
    ).toBe('/unauthorized');
  });

  it('allows an approved Restaurant on Restaurant routes', () => {
    session.setAuthenticatedAccount(restaurant);

    expect(check(['business_staff'])).toBe(true);
  });

  it('blocks a Restaurant from NGO routes', () => {
    session.setAuthenticatedAccount(restaurant);

    expect(
      redirectPath(check(['ngo_staff']))
    ).toBe('/unauthorized');
  });

  it('allows an approved NGO on NGO routes', () => {
    session.setAuthenticatedAccount(ngo);

    expect(check(['ngo_staff'])).toBe(true);
  });

  it('blocks an NGO from Restaurant routes', () => {
    session.setAuthenticatedAccount(ngo);

    expect(
      redirectPath(check(['business_staff']))
    ).toBe('/unauthorized');
  });

  it('allows an active Admin without organization membership', () => {
    session.setAuthenticatedAccount(admin);

    expect(check(['admin'])).toBe(true);
  });

  it('blocks inactive Admin accounts', () => {
    session.setAuthenticatedAccount({
      ...admin,
      isActive: false
    });

    expect(
      redirectPath(check(['admin']))
    ).toBe('/unauthorized');
  });

  it.each(['draft', 'pending', 'rejected', 'suspended'] as const)(
    'blocks %s Restaurant applicants from protected routes',
    status => {
      session.setAuthenticatedAccount({
        ...restaurant,
        verificationStatus: status
      });

      expect(
        redirectPath(check(['business_staff']))
      ).toBe('/unauthorized');
    }
  );

  it('blocks inactive organization memberships', () => {
    session.setAuthenticatedAccount({
      ...restaurant,
      membershipActive: false
    });

    expect(
      redirectPath(check(['business_staff']))
    ).toBe('/unauthorized');
  });

  it('blocks accounts without an organization ID', () => {
    session.setAuthenticatedAccount({
      ...ngo,
      organizationId: undefined
    });

    expect(
      redirectPath(check(['ngo_staff']))
    ).toBe('/unauthorized');
  });

  it('blocks inactive Restaurant accounts', () => {
    session.setAuthenticatedAccount({
      ...restaurant,
      isActive: false
    });

    expect(
      redirectPath(check(['business_staff']))
    ).toBe('/unauthorized');
  });

  it('blocks approved organizations when backend permission is false', () => {
    session.setAuthenticatedAccount({
      ...restaurant,
      canAccessOrganizationFeatures: false,
    });

    expect(
      redirectPath(check(['business_staff']))
    ).toBe('/unauthorized');
  });

  it('fails closed when backend permission is missing', () => {
    session.setAuthenticatedAccount({
      ...restaurant,
      canAccessOrganizationFeatures: undefined,
    });

    expect(
      redirectPath(check(['business_staff']))
    ).toBe('/unauthorized');
  });

  it('blocks invited organization memberships', () => {
    session.setAuthenticatedAccount({
      ...restaurant,
      membershipStatus: 'invited',
    });

    expect(
      redirectPath(check(['business_staff']))
    ).toBe('/unauthorized');
  });

  it('blocks removed organization memberships', () => {
    session.setAuthenticatedAccount({
      ...ngo,
      membershipStatus: 'removed',
    });

    expect(
      redirectPath(check(['ngo_staff']))
    ).toBe('/unauthorized');
  });

  it('allows protected route access before absolute expiration', () => {
    vi.useFakeTimers();

    try {
      session.establishSession(
        restaurant,
        'test-token',
        60
      );

      vi.setSystemTime(Date.now() + 59000);

      expect(
        check(['business_staff'])
      ).toBe(true);

      expect(session.isAuthenticated()).toBe(true);
    } finally {
      session.clear();
      vi.useRealTimers();
    }
  });

  it('redirects expired organization sessions to login before the timer executes', () => {
    vi.useFakeTimers();

    try {
      session.establishSession(
        restaurant,
        'test-token',
        60
      );

      vi.setSystemTime(Date.now() + 61000);

      expect(
        redirectPath(check(['business_staff']))
      ).toBe('/login');

      expect(session.accessToken()).toBeNull();
      expect(session.isAuthenticated()).toBe(false);
    } finally {
      session.clear();
      vi.useRealTimers();
    }
  });

  it('redirects expired Admin sessions to login', () => {
    vi.useFakeTimers();

    try {
      session.establishSession(
        admin,
        'admin-test-token',
        60
      );

      vi.setSystemTime(Date.now() + 61000);

      expect(
        redirectPath(check(['admin']))
      ).toBe('/login');

      expect(session.accessToken()).toBeNull();
      expect(session.isAdmin()).toBe(false);
    } finally {
      session.clear();
      vi.useRealTimers();
    }
  });

  it('redirects expired NGO sessions to login', () => {
    vi.useFakeTimers();

    try {
      session.establishSession(
        ngo,
        'ngo-test-token',
        60
      );

      vi.setSystemTime(Date.now() + 61000);

      expect(
        redirectPath(check(['ngo_staff']))
      ).toBe('/login');

      expect(session.accessToken()).toBeNull();
      expect(session.isAuthenticated()).toBe(false);
    } finally {
      session.clear();
      vi.useRealTimers();
    }
  });

});
