
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';

import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';

import {
  AccountContextApiService,
  mapAccountContext,
} from './account-context-api';

import type {
  AccountContextData,
  NavigationAccount,
} from '../models/navigation-account';

describe('Account Context API – MEAL-82', () => {
  let service: AccountContextApiService;
  let http: HttpTestingController;

  const approvedRestaurant: AccountContextData = {
    user_id: 1,
    role: 'business_staff',
    account_status: 'active',
    is_active: true,
    organization_id: 10,
    organization_type: 'restaurant',
    membership_status: 'active',
    membership_role: 'owner',
    membership_active: true,
    verification_status: 'approved',
    application_status: 'verified',
    can_access_organization_features: true,
  };

  const approvedNgo: AccountContextData = {
    ...approvedRestaurant,
    user_id: 2,
    role: 'ngo_staff',
    organization_id: 20,
    organization_type: 'ngo',
  };

  const admin: AccountContextData = {
    user_id: 3,
    role: 'admin',
    account_status: 'active',
    is_active: true,
    organization_id: null,
    organization_type: null,
    membership_status: null,
    membership_role: null,
    membership_active: false,
    verification_status: null,
    application_status: null,
    can_access_organization_features: false,
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    service = TestBed.inject(AccountContextApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  // API request tests

  it('creates the account context service', () => {
    expect(service).toBeTruthy();
  });

  it('requests account context using GET /auth/me', () => {
    service.getAccountContext('test-token').subscribe();

    const request = http.expectOne({
      method: 'GET',
      url: '/api/v1/auth/me',
    });

    request.flush({
      data: approvedRestaurant,
    });
  });

  it('includes the Bearer authorization header', () => {
    service.getAccountContext('test-token').subscribe();

    const request = http.expectOne('/api/v1/auth/me');

    expect(
      request.request.headers.get('Authorization')
    ).toBe('Bearer test-token');

    request.flush({
      data: approvedRestaurant,
    });
  });

  it('maps the API response to a navigation account', () => {
    let account: NavigationAccount | undefined;

    service.getAccountContext('test-token')
      .subscribe(result => {
        account = result;
      });

    http.expectOne('/api/v1/auth/me').flush({
      data: approvedRestaurant,
    });

    expect(account).toEqual(
      mapAccountContext(approvedRestaurant)
    );
  });

  // Approved account mapping

  it('maps an approved Restaurant account', () => {
    expect(
      mapAccountContext(approvedRestaurant)
    ).toEqual({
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
    });
  });

  it('maps an approved NGO account', () => {
    const account = mapAccountContext(approvedNgo);

    expect(account.role).toBe('ngo_staff');
    expect(account.organizationId).toBe(20);
    expect(account.organizationType).toBe('ngo');

    expect(
      account.canAccessOrganizationFeatures
    ).toBe(true);
  });

  it('maps an approved Bakery account', () => {
    const account = mapAccountContext({
      ...approvedRestaurant,
      organization_type: 'bakery',
    });

    expect(account.role).toBe('business_staff');
    expect(account.organizationType).toBe('bakery');

    expect(
      account.canAccessOrganizationFeatures
    ).toBe(true);
  });

  it('maps an Admin without organization membership', () => {
    const account = mapAccountContext(admin);

    expect(account.role).toBe('admin');
    expect(account.isActive).toBe(true);
    expect(account.organizationId).toBeUndefined();
    expect(account.membershipStatus).toBeUndefined();
    expect(account.membershipActive).toBe(false);

    expect(
      account.canAccessOrganizationFeatures
    ).toBe(false);
  });

  // Application status mapping

  it('maps draft application status correctly', () => {
    const account = mapAccountContext({
      ...approvedRestaurant,
      membership_status: 'invited',
      membership_active: false,
      verification_status: 'pending',
      application_status: 'draft',
      can_access_organization_features: false,
    });

    expect(account.verificationStatus).toBe('draft');
    expect(account.applicationStatus).toBe('draft');

    expect(
      account.canAccessOrganizationFeatures
    ).toBe(false);
  });

  it('maps pending verification applications', () => {
    const account = mapAccountContext({
      ...approvedNgo,
      membership_status: 'invited',
      membership_active: false,
      verification_status: 'pending',
      application_status: 'pending_verification',
      can_access_organization_features: false,
    });

    expect(account.verificationStatus).toBe('pending');

    expect(
      account.applicationStatus
    ).toBe('pending_verification');

    expect(
      account.canAccessOrganizationFeatures
    ).toBe(false);
  });

  it('maps rejected applications', () => {
    const account = mapAccountContext({
      ...approvedRestaurant,
      verification_status: 'rejected',
      application_status: 'rejected',
      can_access_organization_features: false,
    });

    expect(account.verificationStatus).toBe('rejected');
    expect(account.applicationStatus).toBe('rejected');

    expect(
      account.canAccessOrganizationFeatures
    ).toBe(false);
  });

  it('maps suspended organizations', () => {
    const account = mapAccountContext({
      ...approvedRestaurant,
      verification_status: 'suspended',
      application_status: 'suspended',
      can_access_organization_features: false,
    });

    expect(account.verificationStatus).toBe('suspended');
    expect(account.applicationStatus).toBe('suspended');

    expect(
      account.canAccessOrganizationFeatures
    ).toBe(false);
  });

  // Inactive accounts and permissions

  it('denies organization permissions for inactive accounts', () => {
    const account = mapAccountContext({
      ...approvedRestaurant,
      is_active: false,
    });

    expect(account.isActive).toBe(false);

    expect(
      account.canAccessOrganizationFeatures
    ).toBe(false);
  });

  it.each(['suspended', 'disabled'] as const)(
    'denies organization permissions for %s accounts',
    status => {
      const account = mapAccountContext({
        ...approvedRestaurant,
        account_status: status,
      });

      expect(account.isActive).toBe(false);

      expect(
        account.canAccessOrganizationFeatures
      ).toBe(false);
    }
  );

  it('preserves a denied backend permission', () => {
    const account = mapAccountContext({
      ...approvedRestaurant,
      can_access_organization_features: false,
    });

    expect(
      account.canAccessOrganizationFeatures
    ).toBe(false);
  });

  it('maps removed organization membership', () => {
    const account = mapAccountContext({
      ...approvedRestaurant,
      membership_status: 'removed',
      membership_active: false,
      can_access_organization_features: false,
    });

    expect(account.membershipStatus).toBe('removed');
    expect(account.membershipActive).toBe(false);

    expect(
      account.canAccessOrganizationFeatures
    ).toBe(false);
  });

  it('maps an applicant without an organization', () => {
    const account = mapAccountContext({
      ...admin,
      role: 'business_staff',
    });

    expect(account.organizationId).toBeUndefined();
    expect(account.organizationType).toBeUndefined();
    expect(account.applicationStatus).toBeUndefined();
    expect(account.verificationStatus).toBeUndefined();

    expect(
      account.canAccessOrganizationFeatures
    ).toBe(false);
  });

  // API error handling

  it.each([
    [401, 'Unauthorized'],
    [403, 'Forbidden'],
    [500, 'Internal Server Error'],
  ] as const)(
    'propagates HTTP %s errors',
    (status, statusText) => {
      let receivedStatus: number | undefined;

      service.getAccountContext('test-token').subscribe({
        next: () => {
          throw new Error('Expected an HTTP error');
        },
        error: error => {
          receivedStatus = error.status;
        },
      });

      http.expectOne('/api/v1/auth/me').flush(
        {
          error: {
            message: statusText,
          },
        },
        { status, statusText },
      );

      expect(receivedStatus).toBe(status);
    }
  );

  it.each([
    ['invalid user ID', { user_id: 0 }],
    ['negative user ID', { user_id: -1 }],
    ['unknown role', { role: 'super_admin' }],
    ['invalid account status', { account_status: 'unknown' }],
    ['invalid active flag', { is_active: 'true' }],
    ['invalid organization ID', { organization_id: -1 }],
    ['invalid organization type', { organization_type: 'hotel' }],
    ['invalid membership status', { membership_status: 'unknown' }],
    ['invalid membership role', { membership_role: 'supervisor' }],
    ['invalid membership flag', { membership_active: 'true' }],
    ['invalid verification status', { verification_status: 'unknown' }],
    ['invalid application status', { application_status: 'unknown' }],
    ['missing permission flag', { can_access_organization_features: undefined }],
    ['invalid permission flag', { can_access_organization_features: 'true' }],
    ['missing organization ID', { organization_id: undefined }],
  ] as const)(
    'rejects malformed account context: %s',
    (_, changes) => {
      const invalidContext = {
        ...approvedRestaurant,
        ...changes,
      } as unknown as AccountContextData;

      expect(() =>
        mapAccountContext(invalidContext)
      ).toThrow('Invalid account context received.');
    }
  );

  it.each([null, undefined])(
    'rejects missing account context: %s',
    value => {
      expect(() =>
        mapAccountContext(
          value as unknown as AccountContextData
        )
      ).toThrow('Missing account context.');
    }
  );

  it('rejects malformed account context returned by the API', () => {
    let receivedError: unknown;

    service.getAccountContext('test-token').subscribe({
      next: () => {
        throw new Error('Expected account context validation to fail');
      },
      error: error => {
        receivedError = error;
      },
    });

    http.expectOne({
      method: 'GET',
      url: '/api/v1/auth/me',
    }).flush({
      data: {
        ...approvedRestaurant,
        role: 'super_admin',
      },
    });

    expect(receivedError).toBeInstanceOf(Error);

    expect((receivedError as Error).message)
      .toBe('Invalid account context received.');
  });

  it('rejects an API response without account context data', () => {
    let receivedError: unknown;

    service.getAccountContext('test-token').subscribe({
      next: () => {
        throw new Error('Expected missing context validation to fail');
      },
      error: error => {
        receivedError = error;
      },
    });

    http.expectOne({
      method: 'GET',
      url: '/api/v1/auth/me',
    }).flush({});

    expect(receivedError).toBeInstanceOf(Error);

    expect((receivedError as Error).message)
      .toBe('Missing account context.');
  });

});
