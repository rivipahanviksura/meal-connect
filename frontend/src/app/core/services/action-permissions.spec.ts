
import { TestBed } from '@angular/core/testing';

import { ActionPermissionsService } from './action-permissions';
import { NavigationSessionService } from './navigation-session';

import type {
  NavigationAccount,
} from '../models/navigation-account';

describe('ActionPermissionsService – MEAL-82', () => {
  let service: ActionPermissionsService;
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

  const newApplicant: NavigationAccount = {
    userId: 4,
    role: 'business_staff',
    isActive: true,
    accountStatus: 'active',
    canAccessOrganizationFeatures: false,
  };

  beforeEach(() => {
    TestBed.configureTestingModule({});

    session = TestBed.inject(NavigationSessionService);
    service = TestBed.inject(ActionPermissionsService);
  });

  afterEach(() => {
    session.clear();
  });

  function restaurantActions(): boolean[] {
    return [
      service.canManageDonations(),
      service.canCreateDonation(),
      service.canEditDonation(),
      service.canPublishDonation(),
      service.canCancelDonation(),
      service.canManageDonationRequests(),
      service.canVerifyPickup(),
    ];
  }

  function ngoActions(): boolean[] {
    return [
      service.canBrowseDonations(),
      service.canRequestDonation(),
      service.canCancelDonationRequest(),
      service.canViewApprovedRequests(),
      service.canManageDistribution(),
    ];
  }

  function adminActions(): boolean[] {
    return [
      service.canReviewApplications(),
      service.canReviewDocuments(),
      service.canApproveApplication(),
      service.canRejectApplication(),
      service.canViewVerificationHistory(),
    ];
  }

  function applicationActions(): boolean[] {
    return [
      service.canViewOwnApplication(),
      service.canStartNewApplication(),
      service.canUploadApplicationDocuments(),
      service.canSubmitApplication(),
      service.canResubmitApplication(),
    ];
  }

  function expectAllDenied(): void {
    expect([
      ...restaurantActions(),
      ...ngoActions(),
      ...adminActions(),
      ...applicationActions(),
      service.canViewDonationDetails(),
    ].every(value => value === false)).toBe(true);
  }

  // Basic access

  it('creates the service', () => {
    expect(service).toBeTruthy();
  });

  it('denies all actions for anonymous users', () => {
    expectAllDenied();
  });

  it('denies all actions while loading', () => {
    session.setLoading();

    expectAllDenied();
  });

  it('denies all actions in error state', () => {
    session.setError();

    expectAllDenied();
  });

  it('denies all actions for inactive accounts', () => {
    session.setAuthenticatedAccount({
      ...restaurant,
      isActive: false,
    });

    expectAllDenied();
  });

  // Restaurant actions

  it('allows Restaurant donation management actions', () => {
    session.setAuthenticatedAccount(restaurant);

    expect(
      restaurantActions().every(value => value === true)
    ).toBe(true);
  });

  it('allows Bakery donation management actions', () => {
    session.setAuthenticatedAccount({
      ...restaurant,
      organizationType: 'bakery',
    });

    expect(
      restaurantActions().every(value => value === true)
    ).toBe(true);
  });

  it('denies Restaurant actions to NGO users', () => {
    session.setAuthenticatedAccount(ngo);

    expect(
      restaurantActions().every(value => value === false)
    ).toBe(true);
  });

  it('denies Restaurant actions to Admin users', () => {
    session.setAuthenticatedAccount(admin);

    expect(
      restaurantActions().every(value => value === false)
    ).toBe(true);
  });

  // NGO actions

  it('allows verified NGO actions', () => {
    session.setAuthenticatedAccount(ngo);

    expect(
      ngoActions().every(value => value === true)
    ).toBe(true);
  });

  it('denies NGO actions to Restaurant users', () => {
    session.setAuthenticatedAccount(restaurant);

    expect(
      ngoActions().every(value => value === false)
    ).toBe(true);
  });

  it('denies NGO actions to Admin users', () => {
    session.setAuthenticatedAccount(admin);

    expect(
      ngoActions().every(value => value === false)
    ).toBe(true);
  });

  // Donation detail permissions

  it.each([
    ['Restaurant', restaurant],
    ['NGO', ngo],
  ] as const)(
    'allows donation detail access for verified %s accounts',
    (_, account) => {
      session.setAuthenticatedAccount(account);

      expect(
        service.canViewDonationDetails()
      ).toBe(true);
    }
  );

  it('denies donation detail access for Admin accounts', () => {
    session.setAuthenticatedAccount(admin);

    expect(
      service.canViewDonationDetails()
    ).toBe(false);
  });

  // Admin actions

  it('allows application review actions for active Admins', () => {
    session.setAuthenticatedAccount(admin);

    expect(
      adminActions().every(value => value === true)
    ).toBe(true);
  });

  it.each([
    ['Restaurant', restaurant],
    ['NGO', ngo],
  ] as const)(
    'denies Admin actions to %s accounts',
    (_, account) => {
      session.setAuthenticatedAccount(account);

      expect(
        adminActions().every(value => value === false)
      ).toBe(true);
    }
  );

  // Organization verification restrictions

  it.each([
    ['draft', draft],
    ['pending', pending],
    ['rejected', rejected],
    ['suspended', suspended],
  ] as const)(
    'denies protected organization actions for %s accounts',
    (_, account) => {
      session.setAuthenticatedAccount(account);

      expect([
        ...restaurantActions(),
        ...ngoActions(),
        service.canViewDonationDetails(),
      ].every(value => value === false)).toBe(true);
    }
  );

  it('denies actions when backend permission is false', () => {
    session.setAuthenticatedAccount({
      ...restaurant,
      canAccessOrganizationFeatures: false,
    });

    expect(
      restaurantActions().every(value => value === false)
    ).toBe(true);
  });

  it('denies actions when backend permission is missing', () => {
    session.setAuthenticatedAccount({
      ...ngo,
      canAccessOrganizationFeatures: undefined,
    });

    expect(
      ngoActions().every(value => value === false)
    ).toBe(true);
  });

  it('denies actions without active membership', () => {
    session.setAuthenticatedAccount({
      ...restaurant,
      membershipActive: false,
    });

    expect(
      restaurantActions().every(value => value === false)
    ).toBe(true);
  });

  it('denies actions for removed memberships', () => {
    session.setAuthenticatedAccount({
      ...ngo,
      membershipStatus: 'removed',
    });

    expect(
      ngoActions().every(value => value === false)
    ).toBe(true);
  });

  // Application actions

  it('allows draft owners to upload and submit documents', () => {
    session.setAuthenticatedAccount(draft);

    expect(service.canViewOwnApplication()).toBe(true);
    expect(service.canUploadApplicationDocuments()).toBe(true);
    expect(service.canSubmitApplication()).toBe(true);
    expect(service.canResubmitApplication()).toBe(false);
  });

  it('allows rejected owners to upload and resubmit documents', () => {
    session.setAuthenticatedAccount(rejected);

    expect(service.canViewOwnApplication()).toBe(true);
    expect(service.canUploadApplicationDocuments()).toBe(true);
    expect(service.canSubmitApplication()).toBe(false);
    expect(service.canResubmitApplication()).toBe(true);
  });

  it.each([
    ['pending', pending],
    ['verified', restaurant],
    ['suspended', suspended],
  ] as const)(
    'allows only read access to %s applications',
    (_, account) => {
      session.setAuthenticatedAccount(account);

      expect(service.canViewOwnApplication()).toBe(true);
      expect(service.canUploadApplicationDocuments()).toBe(false);
      expect(service.canSubmitApplication()).toBe(false);
      expect(service.canResubmitApplication()).toBe(false);
    }
  );

  it('denies application actions to non-owner members', () => {
    session.setAuthenticatedAccount({
      ...draft,
      membershipRole: 'staff',
    });

    expect(
      applicationActions().every(value => value === false)
    ).toBe(true);
  });

  it('allows eligible users to start new applications', () => {
    session.setAuthenticatedAccount(newApplicant);

    expect(service.canStartNewApplication()).toBe(true);
    expect(service.canSubmitApplication()).toBe(false);
    expect(service.canResubmitApplication()).toBe(false);
  });

  it('denies new applications to existing organization members', () => {
    session.setAuthenticatedAccount(restaurant);

    expect(service.canStartNewApplication()).toBe(false);
  });

  it('denies applicant actions to Admin accounts', () => {
    session.setAuthenticatedAccount(admin);

    expect(
      applicationActions().every(value => value === false)
    ).toBe(true);
  });

  // Reactive permission updates

  it('removes all permissions after logout', () => {
    session.setAuthenticatedAccount(restaurant);

    expect(service.canCreateDonation()).toBe(true);

    session.clear();

    expectAllDenied();
  });

  it('updates permissions when verification becomes approved', () => {
    session.setAuthenticatedAccount(pending);

    expect(service.canCreateDonation()).toBe(false);

    session.setAuthenticatedAccount(restaurant);

    expect(service.canCreateDonation()).toBe(true);
  });

  it('removes donation permissions when organization is suspended', () => {
    session.setAuthenticatedAccount(restaurant);

    expect(service.canPublishDonation()).toBe(true);

    session.setAuthenticatedAccount(suspended);

    expect(service.canPublishDonation()).toBe(false);
  });

  it('removes resubmission permissions after application submission', () => {
    session.setAuthenticatedAccount(rejected);

    expect(service.canResubmitApplication()).toBe(true);

    session.setAuthenticatedAccount(pending);

    expect(service.canResubmitApplication()).toBe(false);
    expect(service.canUploadApplicationDocuments()).toBe(false);
  });

  it('updates permissions when the authenticated role changes', () => {
    session.setAuthenticatedAccount(restaurant);

    expect(service.canCreateDonation()).toBe(true);

    session.clear();
    session.setAuthenticatedAccount(ngo);

    expect(service.canCreateDonation()).toBe(false);
    expect(service.canRequestDonation()).toBe(true);
    expect(service.canApproveApplication()).toBe(false);
  });
});
