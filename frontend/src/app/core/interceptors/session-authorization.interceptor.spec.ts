import {
  HttpClient,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';

import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';

import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import {
  NavigationSessionService,
} from '../services/navigation-session';

import type {
  NavigationAccount,
} from '../models/navigation-account';

import {
  sessionAuthorizationInterceptor,
} from './session-authorization.interceptor';

describe('SessionAuthorizationInterceptor', () => {
  let http: HttpClient;
  let controller: HttpTestingController;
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

  const backendContext = {
    user_id: 1,
    role: 'business_staff',
    is_active: true,
    account_status: 'active',
    organization_id: 10,
    organization_type: 'restaurant',
    membership_status: 'active',
    membership_role: 'owner',
    membership_active: true,
    verification_status: 'approved',
    application_status: 'verified',
    can_access_organization_features: true,
  };

  const headers = {
    Authorization: 'Bearer test-token',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(
          withInterceptors([
            sessionAuthorizationInterceptor,
          ]),
        ),
        provideHttpClientTesting(),
      ],
    });

    http = TestBed.inject(HttpClient);

    controller = TestBed.inject(
      HttpTestingController,
    );

    session = TestBed.inject(
      NavigationSessionService,
    );

    session.establishSession(
      restaurant,
      'test-token',
      1800,
    );
  });

  afterEach(() => {
    controller.verify();
    session.clear();
  });

  it('allows successful authorized requests', () => {
    const next = vi.fn();

    http.post('/api/v1/donations', {}, {
      headers,
    }).subscribe(next);

    controller.expectOne('/api/v1/donations')
      .flush({ id: 1 });

    expect(next).toHaveBeenCalledWith({ id: 1 });
    expect(session.isAuthenticated()).toBe(true);

    controller.expectNone('/api/v1/auth/me');
  });

  it('clears the session after a 401 response', () => {
    const error = vi.fn();

    http.post('/api/v1/donations', {}, {
      headers,
    }).subscribe({ error });

    controller.expectOne('/api/v1/donations')
      .flush({}, {
        status: 401,
        statusText: 'Unauthorized',
      });

    expect(session.account()).toBeNull();
    expect(session.accessToken()).toBeNull();
    expect(session.isAuthenticated()).toBe(false);
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('clears the session when a suspended account is denied', () => {
    const error = vi.fn();

    http.post('/api/v1/donations', {}, {
      headers,
    }).subscribe({ error });

    controller.expectOne('/api/v1/donations')
      .flush({}, {
        status: 403,
        statusText: 'Forbidden',
      });

    const refresh = controller.expectOne(
      '/api/v1/auth/me',
    );

    expect(
      refresh.request.headers.get('Authorization'),
    ).toBe('Bearer test-token');

    refresh.flush({}, {
      status: 403,
      statusText: 'Forbidden',
    });

    expect(session.account()).toBeNull();
    expect(session.accessToken()).toBeNull();
    expect(session.isAuthenticated()).toBe(false);
    expect(error).toHaveBeenCalledTimes(1);

    controller.expectNone('/api/v1/auth/me');
  });

  it('updates permissions after organization access is revoked', () => {
    http.post('/api/v1/donations', {}, {
      headers,
    }).subscribe({ error: vi.fn() });

    controller.expectOne('/api/v1/donations')
      .flush({}, {
        status: 403,
        statusText: 'Forbidden',
      });

    controller.expectOne('/api/v1/auth/me')
      .flush({
        data: {
          ...backendContext,
          verification_status: 'pending',
          application_status: 'pending_verification',
          can_access_organization_features: false,
        },
      });

    expect(session.isAuthenticated()).toBe(true);

    expect(
      session.canAccessOrganizationFeatures(),
    ).toBe(false);
  });

  it('retains a valid session after an action-specific denial', () => {
    const error = vi.fn();

    http.post('/api/v1/donations', {}, {
      headers,
    }).subscribe({ error });

    controller.expectOne('/api/v1/donations')
      .flush({}, {
        status: 403,
        statusText: 'Forbidden',
      });

    controller.expectOne('/api/v1/auth/me')
      .flush({ data: backendContext });

    expect(session.isAuthenticated()).toBe(true);
    expect(session.accessToken()).toBe('test-token');

    expect(
      session.canAccessOrganizationFeatures(),
    ).toBe(true);

    expect(error).toHaveBeenCalledTimes(1);
  });

  it('does not clear a new session after an old request fails', () => {
    http.post('/api/v1/donations', {}, {
      headers,
    }).subscribe({ error: vi.fn() });

    const request = controller.expectOne(
      '/api/v1/donations',
    );

    session.establishSession(
      restaurant,
      'new-token',
      1800,
    );

    request.flush({}, {
      status: 401,
      statusText: 'Unauthorized',
    });

    expect(session.accessToken()).toBe('new-token');
    expect(session.isAuthenticated()).toBe(true);
  });

  it('does not invalidate the session after unrelated server errors', () => {
    http.post('/api/v1/donations', {}, {
      headers,
    }).subscribe({ error: vi.fn() });

    controller.expectOne('/api/v1/donations')
      .flush({}, {
        status: 500,
        statusText: 'Internal Server Error',
      });

    expect(session.isAuthenticated()).toBe(true);

    controller.expectNone('/api/v1/auth/me');
  });

  it('does not invalidate the session after a public request fails', () => {
    http.post('/api/v1/auth/login', {})
      .subscribe({ error: vi.fn() });

    controller.expectOne('/api/v1/auth/login')
      .flush({}, {
        status: 401,
        statusText: 'Unauthorized',
      });

    expect(session.isAuthenticated()).toBe(true);

    controller.expectNone('/api/v1/auth/me');
  });
});
