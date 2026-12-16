
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { NavigationSessionService } from './navigation-session';
import { vi } from 'vitest';
import { Subject, of, throwError } from 'rxjs';
import { AccountContextApiService } from './account-context-api';
import type { NavigationAccount } from '../models/navigation-account';

describe('NavigationSessionService – MEAL-71', () => {
  let service: NavigationSessionService;

  const accountContextApi = {
    getAccountContext: vi.fn(),
  };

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

  const pending: NavigationAccount = {
    ...restaurant,
    membershipStatus: 'invited',
    membershipActive: false,
    verificationStatus: 'pending',
    applicationStatus: 'pending_verification',
    canAccessOrganizationFeatures: false,
  };


  beforeEach(() => {
    vi.useFakeTimers();
    accountContextApi.getAccountContext.mockReset();

    TestBed.configureTestingModule({
      providers: [
        {
          provide: AccountContextApiService,
          useValue: accountContextApi,
        },
      ],
    });

    service = TestBed.inject(NavigationSessionService);
  });

  afterEach(() => {
    service.clear();
    vi.clearAllTimers();
    vi.useRealTimers();
  });


  it('should create the service', () => {
    expect(service).toBeTruthy();
  });


  it('should start in anonymous state until auth integration exists', () => {
    expect(service.session().status).toBe('anonymous');
    expect(service.account()).toBeNull();
    expect(service.isAuthenticated()).toBe(false);
  });

  it('should support loading state during authentication checks', () => {
    service.setLoading();

    expect(service.session().status).toBe('loading');
    expect(service.account()).toBeNull();
    expect(service.isAuthenticated()).toBe(false);
  });

  it('should remain unauthenticated when anonymous', () => {
    service.setAnonymous();

    expect(service.session().status).toBe('anonymous');
    expect(service.account()).toBeNull();
    expect(service.isAuthenticated()).toBe(false);
  });

  it('should update the account when authenticated', () => {
    service.setAuthenticatedAccount({
      userId: 1,
      role: 'business_staff',
      isActive: true,
      organizationId: 10,
      membershipActive: true,
      verificationStatus: 'approved'
    });

    expect(service.session().status).toBe('authenticated');
    expect(service.account()?.role).toBe('business_staff');
    expect(service.isAuthenticated()).toBe(true);
  });

  it('should not treat an inactive account as authenticated', () => {
    service.setAuthenticatedAccount({
      userId: 2,
      role: 'ngo_staff',
      isActive: false
    });

    expect(service.isAuthenticated()).toBe(false);
  });

  it('should clear account data on logout', () => {
    service.setAuthenticatedAccount({
      userId: 3,
      role: 'admin',
      isActive: true
    });

    service.clear();

    expect(service.session().status).toBe('anonymous');
    expect(service.account()).toBeNull();
    expect(service.isAuthenticated()).toBe(false);
  });

  it('should hide the account when loading or error', () => {
    service.setAuthenticatedAccount({
      userId: 3,
      role: 'admin',
      isActive: true
    });

    service.setLoading();

    expect(service.account()).toBeNull();
    expect(service.isAuthenticated()).toBe(false);

    service.setError();

    expect(service.session().status).toBe('error');
    expect(service.account()).toBeNull();
    expect(service.isAuthenticated()).toBe(false);
  });

// Session establishment

  it('establishes an authenticated session with an access token', () => {
    service.establishSession(restaurant, 'test-token', 60);

    expect(service.session().status).toBe('authenticated');
    expect(service.account()).toEqual(restaurant);
    expect(service.accessToken()).toBe('test-token');
    expect(service.isAuthenticated()).toBe(true);
  });

  it('rejects an empty access token', () => {
    service.establishSession(restaurant, '', 60);

    expect(service.session().status).toBe('error');
    expect(service.accessToken()).toBeNull();
    expect(service.isAuthenticated()).toBe(false);
  });

  it('rejects an inactive account', () => {
    service.establishSession({
      ...restaurant,
      isActive: false,
    }, 'test-token', 60);

    expect(service.session().status).toBe('error');
    expect(service.accessToken()).toBeNull();
  });

  it.each([0, -1, NaN, Infinity])(
    'rejects invalid token expiration: %s',
    expiresIn => {
      service.establishSession(
        restaurant,
        'test-token',
        expiresIn
      );

      expect(service.session().status).toBe('error');
      expect(service.accessToken()).toBeNull();
    }
  );

// Token expiration

  it('remains authenticated before token expiration', () => {
    service.establishSession(restaurant, 'test-token', 60);

    vi.advanceTimersByTime(59000);

    expect(service.isAuthenticated()).toBe(true);
    expect(service.accessToken()).toBe('test-token');
  });

  it('clears the session when the token expires', () => {
    service.establishSession(restaurant, 'test-token', 60);

    vi.advanceTimersByTime(60000);

    expect(service.session().status).toBe('anonymous');
    expect(service.account()).toBeNull();
    expect(service.accessToken()).toBeNull();
    expect(service.isAuthenticated()).toBe(false);
  });


  it('uses the original login start time for expiration', () => {
    const loginStartedAt = Date.now();

    vi.advanceTimersByTime(15000);

    service.establishSession(
      restaurant,
      'test-token',
      60,
      loginStartedAt,
    );

    vi.advanceTimersByTime(44999);

    expect(service.isAuthenticated()).toBe(true);

    vi.advanceTimersByTime(1);

    expect(service.isAuthenticated()).toBe(false);
    expect(service.accessToken()).toBeNull();
  });

  it('rejects a consumed lifetime during session establishment', () => {
    const loginStartedAt = Date.now();

    vi.advanceTimersByTime(60000);

    service.establishSession(
      restaurant,
      'test-token',
      60,
      loginStartedAt,
    );

    expect(service.session().status).toBe('error');
    expect(service.accessToken()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('caps the session lifetime at the JWT exp claim', () => {
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));

    const start = Date.now();

    const token =
      'e30.' +
      btoa(JSON.stringify({ exp: start / 1000 + 10 })) +
      '.mock';

    service.establishSession(
      restaurant,
      token,
      60,
      start,
    );

    vi.advanceTimersByTime(9999);

    expect(service.isAuthenticated()).toBe(true);

    vi.advanceTimersByTime(1);

    expect(service.isAuthenticated()).toBe(false);
    expect(service.accessToken()).toBeNull();
  });

  it('rejects an already expired JWT', () => {
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));

    const token =
      'e30.' +
      btoa(JSON.stringify({ exp: Date.now() / 1000 })) +
      '.mock';

    service.establishSession(restaurant, token, 60);

    expect(service.session().status).toBe('error');
    expect(service.accessToken()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rejects malformed JWT expiration claims', () => {
    const token =
      'e30.' +
      btoa(JSON.stringify({ exp: 'invalid' })) +
      '.mock';

    service.establishSession(restaurant, token, 60);

    expect(service.isAuthenticated()).toBe(false);
    expect(service.accessToken()).toBeNull();
  });

  it('does not revive an expired session after delayed context refresh', () => {
    const response = new Subject<NavigationAccount>();

    service.establishSession(
      restaurant,
      'test-token',
      60,
    );

    accountContextApi.getAccountContext.mockReturnValue(
      response.asObservable(),
    );

    const result = vi.fn();

    service.refreshAccountContext().subscribe(result);

    vi.advanceTimersByTime(60000);

    response.next(restaurant);
    response.complete();

    expect(result).toHaveBeenCalledWith(false);
    expect(service.isAuthenticated()).toBe(false);
    expect(service.accessToken()).toBeNull();
  });

  it('clears the access token on logout', () => {
    service.establishSession(restaurant, 'test-token', 60);

    service.clear();

    expect(service.session().status).toBe('anonymous');
    expect(service.accessToken()).toBeNull();
    expect(service.account()).toBeNull();
  });

  it('cancels the expiration timer on logout', () => {
    service.establishSession(restaurant, 'test-token', 60);

    service.clear();

    expect(vi.getTimerCount()).toBe(0);
  });

  it('replaces the previous expiration timer on new login', () => {
    service.establishSession(restaurant, 'old-token', 10);

    vi.advanceTimersByTime(5000);

    service.establishSession(restaurant, 'new-token', 60);

    vi.advanceTimersByTime(5000);

    expect(service.accessToken()).toBe('new-token');
    expect(service.isAuthenticated()).toBe(true);

    vi.advanceTimersByTime(55000);

    expect(service.session().status).toBe('anonymous');
    expect(service.accessToken()).toBeNull();
  });

  it('clears the token and timer when entering loading state', () => {
    service.establishSession(restaurant, 'test-token', 60);

    service.setLoading();

    expect(service.session().status).toBe('loading');
    expect(service.accessToken()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears the token and timer when entering error state', () => {
    service.establishSession(restaurant, 'test-token', 60);

    service.setError();

    expect(service.session().status).toBe('error');
    expect(service.accessToken()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

// Account permissions

  it('allows approved organization features', () => {
    service.establishSession(restaurant, 'test-token', 60);

    expect(
      service.canAccessOrganizationFeatures()
    ).toBe(true);

    expect(service.isAdmin()).toBe(false);
  });

  it('denies organization features for pending applicants', () => {
    service.establishSession(pending, 'test-token', 60);

    expect(service.isAuthenticated()).toBe(true);

    expect(
      service.canAccessOrganizationFeatures()
    ).toBe(false);
  });

  it('denies organization features when backend permission is false', () => {
    service.establishSession({
      ...restaurant,
      canAccessOrganizationFeatures: false,
    }, 'test-token', 60);

    expect(
      service.canAccessOrganizationFeatures()
    ).toBe(false);
  });

  it('recognizes an authenticated admin account', () => {
    service.establishSession({
      userId: 3,
      role: 'admin',
      isActive: true,
      accountStatus: 'active',
    }, 'admin-token', 60);

    expect(service.isAdmin()).toBe(true);

    expect(
      service.canAccessOrganizationFeatures()
    ).toBe(false);
  });

  it('does not refresh without an authenticated session', () => {
    let result: boolean | undefined;

    service.refreshAccountContext().subscribe(value => {
      result = value;
    });

    expect(result).toBe(false);

    expect(
      accountContextApi.getAccountContext
    ).not.toHaveBeenCalled();
  });

  it('refreshes the account using the current access token', () => {
    service.establishSession(pending, 'test-token', 60);

    accountContextApi.getAccountContext.mockReturnValue(
      of(restaurant)
    );

    let result: boolean | undefined;

    service.refreshAccountContext().subscribe(value => {
      result = value;
    });

    expect(
      accountContextApi.getAccountContext
    ).toHaveBeenCalledWith('test-token');

    expect(result).toBe(true);
    expect(service.account()).toEqual(restaurant);

    expect(
      service.canAccessOrganizationFeatures()
    ).toBe(true);
  });

  it('removes organization permissions after context refresh', () => {
    service.establishSession(restaurant, 'test-token', 60);

    accountContextApi.getAccountContext.mockReturnValue(
      of(pending)
    );

    service.refreshAccountContext().subscribe();

    expect(
      service.account()?.applicationStatus
    ).toBe('pending_verification');

    expect(
      service.canAccessOrganizationFeatures()
    ).toBe(false);
  });

  it('preserves the access token during context refresh', () => {
    service.establishSession(pending, 'test-token', 60);

    accountContextApi.getAccountContext.mockReturnValue(
      of(restaurant)
    );

    service.refreshAccountContext().subscribe();

    expect(service.accessToken()).toBe('test-token');
  });

  it('does not extend token expiration during context refresh', () => {
    service.establishSession(pending, 'test-token', 60);

    vi.advanceTimersByTime(30000);

    accountContextApi.getAccountContext.mockReturnValue(
      of(restaurant)
    );

    service.refreshAccountContext().subscribe();

    vi.advanceTimersByTime(30000);

    expect(service.session().status).toBe('anonymous');
    expect(service.accessToken()).toBeNull();
  });

  it('fails closed when account refresh returns an error', () => {
    service.establishSession(restaurant, 'test-token', 60);

    accountContextApi.getAccountContext.mockReturnValue(
      throwError(() => new Error('API error'))
    );

    let result: boolean | undefined;

    service.refreshAccountContext().subscribe(value => {
      result = value;
    });

    expect(result).toBe(false);
    expect(service.session().status).toBe('error');
    expect(service.account()).toBeNull();
    expect(service.accessToken()).toBeNull();
  });

  it.each([0, 408, 429, 500, 502, 503, 504])(
    'preserves authenticated session after temporary context failure %s',
    status => {
      service.establishSession(
        restaurant,
        'test-token',
        60,
      );

      accountContextApi.getAccountContext.mockReturnValue(
        throwError(() => new HttpErrorResponse({
          status,
        })),
      );

      const result = vi.fn();

      service.refreshAccountContext().subscribe(result);

      expect(result).toHaveBeenCalledWith(false);
      expect(service.session().status).toBe('authenticated');
      expect(service.account()).toEqual(restaurant);
      expect(service.accessToken()).toBe('test-token');
      expect(service.isAuthenticated()).toBe(true);
      expect(service.canAccessOrganizationFeatures()).toBe(true);
    },
  );

  it.each([401, 403])(
    'invalidates the session after authoritative context denial %s',
    status => {
      service.establishSession(
        restaurant,
        'test-token',
        60,
      );

      accountContextApi.getAccountContext.mockReturnValue(
        throwError(() => new HttpErrorResponse({
          status,
        })),
      );

      const result = vi.fn();

      service.refreshAccountContext().subscribe(result);

      expect(result).toHaveBeenCalledWith(false);
      expect(service.session().status).toBe('error');
      expect(service.account()).toBeNull();
      expect(service.accessToken()).toBeNull();
      expect(service.isAuthenticated()).toBe(false);
    },
  );

  it('does not restore revoked permissions from an older refresh response', () => {
    const older = new Subject<NavigationAccount>();
    const newer = new Subject<NavigationAccount>();

    service.establishSession(
      restaurant,
      'test-token',
      60,
    );

    accountContextApi.getAccountContext
      .mockReturnValueOnce(older.asObservable())
      .mockReturnValueOnce(newer.asObservable());

    const olderResult = vi.fn();
    const newerResult = vi.fn();

    service.refreshAccountContext().subscribe(olderResult);
    service.refreshAccountContext().subscribe(newerResult);

    newer.next(pending);
    newer.complete();

    older.next(restaurant);
    older.complete();

    expect(newerResult).toHaveBeenCalledWith(true);
    expect(olderResult).toHaveBeenCalledWith(false);

    expect(service.account()).toEqual(pending);
    expect(service.canAccessOrganizationFeatures()).toBe(false);
    expect(service.accessToken()).toBe('test-token');
  });

  it('does not remove restored permissions from an older refresh response', () => {
    const older = new Subject<NavigationAccount>();
    const newer = new Subject<NavigationAccount>();

    service.establishSession(
      pending,
      'test-token',
      60,
    );

    accountContextApi.getAccountContext
      .mockReturnValueOnce(older.asObservable())
      .mockReturnValueOnce(newer.asObservable());

    service.refreshAccountContext().subscribe();
    service.refreshAccountContext().subscribe();

    newer.next(restaurant);
    newer.complete();

    older.next(pending);
    older.complete();

    expect(service.account()).toEqual(restaurant);
    expect(service.canAccessOrganizationFeatures()).toBe(true);
  });

  it('ignores an older forbidden response after successful revalidation', () => {
    const older = new Subject<NavigationAccount>();
    const newer = new Subject<NavigationAccount>();

    service.establishSession(
      restaurant,
      'test-token',
      60,
    );

    accountContextApi.getAccountContext
      .mockReturnValueOnce(older.asObservable())
      .mockReturnValueOnce(newer.asObservable());

    service.refreshAccountContext().subscribe();
    service.refreshAccountContext().subscribe();

    newer.next(restaurant);
    newer.complete();

    older.error(new HttpErrorResponse({
      status: 403,
    }));

    expect(service.isAuthenticated()).toBe(true);
    expect(service.accessToken()).toBe('test-token');
    expect(service.account()).toEqual(restaurant);
  });

  it('ignores an older successful response while newer refresh is pending', () => {
    const older = new Subject<NavigationAccount>();
    const newer = new Subject<NavigationAccount>();

    service.establishSession(
      pending,
      'test-token',
      60,
    );

    accountContextApi.getAccountContext
      .mockReturnValueOnce(older.asObservable())
      .mockReturnValueOnce(newer.asObservable());

    const olderResult = vi.fn();

    service.refreshAccountContext().subscribe(olderResult);
    service.refreshAccountContext().subscribe();

    older.next(restaurant);
    older.complete();

    expect(olderResult).toHaveBeenCalledWith(false);
    expect(service.canAccessOrganizationFeatures()).toBe(false);

    newer.next(pending);
    newer.complete();

    expect(service.account()).toEqual(pending);
    expect(service.canAccessOrganizationFeatures()).toBe(false);
  });

  it('ignores pending refresh after account context is explicitly updated', () => {
    const response = new Subject<NavigationAccount>();

    service.establishSession(
      restaurant,
      'test-token',
      60,
    );

    accountContextApi.getAccountContext.mockReturnValue(
      response.asObservable(),
    );

    service.refreshAccountContext().subscribe();

    service.setAuthenticatedAccount(pending);

    response.next(restaurant);
    response.complete();

    expect(service.account()).toEqual(pending);
    expect(service.canAccessOrganizationFeatures()).toBe(false);
  });

  it('ignores a previous session refresh even if the token is reused', () => {
    const response = new Subject<NavigationAccount>();

    service.establishSession(
      restaurant,
      'test-token',
      60,
    );

    accountContextApi.getAccountContext.mockReturnValue(
      response.asObservable(),
    );

    service.refreshAccountContext().subscribe();

    service.clear();

    service.establishSession(
      pending,
      'test-token',
      60,
    );

    response.next(restaurant);
    response.complete();

    expect(service.account()).toEqual(pending);
    expect(service.canAccessOrganizationFeatures()).toBe(false);
  });

  it('does not extend token lifetime after temporary revalidation failure', () => {
    service.establishSession(
      restaurant,
      'test-token',
      60,
    );

    vi.advanceTimersByTime(30000);

    accountContextApi.getAccountContext.mockReturnValue(
      throwError(() => new HttpErrorResponse({
        status: 503,
      })),
    );

    service.refreshAccountContext().subscribe();

    expect(service.isAuthenticated()).toBe(true);

    vi.advanceTimersByTime(30000);

    expect(service.accessToken()).toBeNull();
    expect(service.isAuthenticated()).toBe(false);
  });

  it('rejects a different user identity during refresh', () => {
    service.establishSession(restaurant, 'test-token', 60);

    accountContextApi.getAccountContext.mockReturnValue(
      of({
        ...restaurant,
        userId: 999,
      })
    );

    service.refreshAccountContext().subscribe();

    expect(service.session().status).toBe('error');
    expect(service.accessToken()).toBeNull();
  });

  it('rejects a changed account role during refresh', () => {
    service.establishSession(restaurant, 'test-token', 60);

    accountContextApi.getAccountContext.mockReturnValue(
      of({
        ...restaurant,
        role: 'admin',
      })
    );

    service.refreshAccountContext().subscribe();

    expect(service.session().status).toBe('error');
    expect(service.isAdmin()).toBe(false);
  });

  it('rejects inactive accounts during refresh', () => {
    service.establishSession(restaurant, 'test-token', 60);

    accountContextApi.getAccountContext.mockReturnValue(
      of({
        ...restaurant,
        isActive: false,
      })
    );

    service.refreshAccountContext().subscribe();

    expect(service.session().status).toBe('error');
    expect(service.isAuthenticated()).toBe(false);
  });

  it('ignores refresh responses received after logout', () => {
    const response = new Subject<NavigationAccount>();

    service.establishSession(restaurant, 'test-token', 60);

    accountContextApi.getAccountContext.mockReturnValue(
      response.asObservable()
    );

    let result: boolean | undefined;

    service.refreshAccountContext().subscribe(value => {
      result = value;
    });

    service.clear();

    response.next(restaurant);
    response.complete();

    expect(result).toBe(false);
    expect(service.session().status).toBe('anonymous');
    expect(service.accessToken()).toBeNull();
  });

  it('ignores refresh responses from a previous session', () => {
    const response = new Subject<NavigationAccount>();

    service.establishSession(restaurant, 'old-token', 60);

    accountContextApi.getAccountContext.mockReturnValue(
      response.asObservable()
    );

    service.refreshAccountContext().subscribe();

    service.establishSession({
      userId: 3,
      role: 'admin',
      isActive: true,
      accountStatus: 'active',
    }, 'new-token', 60);

    response.next(restaurant);
    response.complete();

    expect(service.accessToken()).toBe('new-token');
    expect(service.account()?.userId).toBe(3);
    expect(service.isAdmin()).toBe(true);
  });

  it('ignores refresh errors from a previous session', () => {
    const response = new Subject<NavigationAccount>();

    service.establishSession(restaurant, 'old-token', 60);

    accountContextApi.getAccountContext.mockReturnValue(
      response.asObservable()
    );

    service.refreshAccountContext().subscribe();

    service.establishSession(restaurant, 'new-token', 60);

    response.error(new Error('Old request failed'));

    expect(service.accessToken()).toBe('new-token');
    expect(service.isAuthenticated()).toBe(true);
  });

  it('retains the session before the absolute expiration time', () => {
    service.establishSession(
      restaurant,
      'test-token',
      60
    );

    vi.setSystemTime(Date.now() + 59000);

    expect(
      service.expireSessionIfNeeded()
    ).toBe(false);

    expect(service.isAuthenticated()).toBe(true);
    expect(service.accessToken()).toBe('test-token');
  });

  it('clears an expired session even when the expiration timer has not executed', () => {
    service.establishSession(
      restaurant,
      'test-token',
      60
    );

    // Simulate elapsed time without executing scheduled timers.
    vi.setSystemTime(Date.now() + 61000);

    expect(
      service.expireSessionIfNeeded()
    ).toBe(true);

    expect(service.session().status).toBe('anonymous');
    expect(service.accessToken()).toBeNull();
    expect(service.account()).toBeNull();
    expect(service.isAuthenticated()).toBe(false);
  });

  it('expires the session at the exact expiration boundary', () => {
    service.establishSession(
      restaurant,
      'test-token',
      60
    );

    vi.setSystemTime(Date.now() + 60000);

    expect(
      service.expireSessionIfNeeded()
    ).toBe(true);

    expect(service.accessToken()).toBeNull();
  });

  it('blocks account context refresh after absolute expiration', () => {
    service.establishSession(
      restaurant,
      'test-token',
      60
    );

    vi.setSystemTime(Date.now() + 61000);

    let result: boolean | undefined;

    service.refreshAccountContext().subscribe(value => {
      result = value;
    });

    expect(result).toBe(false);

    expect(
      accountContextApi.getAccountContext
    ).not.toHaveBeenCalled();

    expect(service.accessToken()).toBeNull();
    expect(service.isAuthenticated()).toBe(false);
  });

  it('resets the absolute expiration time when a new session is established', () => {
    service.establishSession(
      restaurant,
      'old-token',
      10
    );

    vi.setSystemTime(Date.now() + 5000);

    service.establishSession(
      restaurant,
      'new-token',
      60
    );

    vi.setSystemTime(Date.now() + 6000);

    expect(
      service.expireSessionIfNeeded()
    ).toBe(false);

    expect(service.isAuthenticated()).toBe(true);
    expect(service.accessToken()).toBe('new-token');
  });

  it('clears the absolute expiration timestamp on logout', () => {
    service.establishSession(
      restaurant,
      'test-token',
      60
    );

    service.clear();

    vi.setSystemTime(Date.now() + 61000);

    expect(
      service.expireSessionIfNeeded()
    ).toBe(false);

    expect(service.session().status).toBe('anonymous');
    expect(service.accessToken()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

});
