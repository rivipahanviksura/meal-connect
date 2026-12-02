
import type {
  NavigationAccount,
} from '../models/navigation-account';

import {
  hasActiveAccount,
  hasAllowedRole,
  canAccessAdminFeatures,
  canAccessOrganizationFeatures,
  canAccessRestaurantFeatures,
  canAccessNgoFeatures,
  canViewApplication,
  canEditApplication,
  canStartApplication,
} from './navigation-permissions';

describe('Navigation Permissions – MEAL-82', () => {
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

  // Account and role permissions

  it('denies anonymous accounts', () => {
    expect(hasActiveAccount(null)).toBe(false);
  });

  it('allows active accounts', () => {
    expect(hasActiveAccount(restaurant)).toBe(true);
  });

  it('denies inactive accounts', () => {
    expect(
      hasActiveAccount({
        ...restaurant,
        isActive: false,
      })
    ).toBe(false);
  });

  it('allows matching roles', () => {
    expect(
      hasAllowedRole(restaurant, ['business_staff'])
    ).toBe(true);
  });

  it('denies mismatched roles', () => {
    expect(
      hasAllowedRole(restaurant, ['ngo_staff'])
    ).toBe(false);
  });

  // Admin permissions

  it('allows active admin accounts', () => {
    expect(canAccessAdminFeatures(admin)).toBe(true);
  });

  it('denies admin access to organization accounts', () => {
    expect(canAccessAdminFeatures(restaurant)).toBe(false);
    expect(canAccessAdminFeatures(ngo)).toBe(false);
  });

  it('denies inactive admin accounts', () => {
    expect(
      canAccessAdminFeatures({
        ...admin,
        isActive: false,
      })
    ).toBe(false);
  });

  // Organization permissions

  it('allows approved restaurant organization access', () => {
    expect(
      canAccessOrganizationFeatures(restaurant)
    ).toBe(true);
  });

  it('allows approved NGO organization access', () => {
    expect(
      canAccessOrganizationFeatures(ngo)
    ).toBe(true);
  });

  it('denies organization access to admins', () => {
    expect(
      canAccessOrganizationFeatures(admin)
    ).toBe(false);
  });

  it.each([
    ['draft', draft],
    ['pending', pending],
    ['rejected', rejected],
    ['suspended', suspended],
  ] as const)(
    'denies organization access for %s applicants',
    (_, account) => {
      expect(
        canAccessOrganizationFeatures(account)
      ).toBe(false);
    }
  );

  it('denies access when backend permission is false', () => {
    expect(
      canAccessOrganizationFeatures({
        ...restaurant,
        canAccessOrganizationFeatures: false,
      })
    ).toBe(false);
  });

  it('denies access when backend permission is missing', () => {
    expect(
      canAccessOrganizationFeatures({
        ...restaurant,
        canAccessOrganizationFeatures: undefined,
      })
    ).toBe(false);
  });

  it('denies access without active membership', () => {
    expect(
      canAccessOrganizationFeatures({
        ...restaurant,
        membershipActive: false,
      })
    ).toBe(false);
  });

  it.each(['invited', 'removed'] as const)(
    'denies access for %s memberships',
    status => {
      expect(
        canAccessOrganizationFeatures({
          ...restaurant,
          membershipStatus: status,
        })
      ).toBe(false);
    }
  );

  it.each([undefined, 0, -1, 1.5, NaN, Infinity])(
    'denies access for invalid organization ID: %s',
    organizationId => {
      expect(
        canAccessOrganizationFeatures({
          ...restaurant,
          organizationId,
        })
      ).toBe(false);
    }
  );

  // Restaurant and NGO isolation

  it('allows restaurant features only for business staff', () => {
    expect(
      canAccessRestaurantFeatures(restaurant)
    ).toBe(true);

    expect(canAccessRestaurantFeatures(ngo)).toBe(false);
    expect(canAccessRestaurantFeatures(admin)).toBe(false);
  });

  it('allows NGO features only for NGO staff', () => {
    expect(canAccessNgoFeatures(ngo)).toBe(true);

    expect(canAccessNgoFeatures(restaurant)).toBe(false);
    expect(canAccessNgoFeatures(admin)).toBe(false);
  });

  // Application viewing

  it.each([
    ['draft', draft],
    ['pending', pending],
    ['rejected', rejected],
    ['verified', restaurant],
    ['suspended', suspended],
  ] as const)(
    'allows application viewing for %s owners',
    (_, account) => {
      expect(canViewApplication(account)).toBe(true);
    }
  );

  it('denies application viewing for non-owners', () => {
    expect(
      canViewApplication({
        ...restaurant,
        membershipRole: 'staff',
      })
    ).toBe(false);
  });

  it('denies application viewing for removed members', () => {
    expect(
      canViewApplication({
        ...restaurant,
        membershipStatus: 'removed',
      })
    ).toBe(false);
  });

  it('denies application viewing for inactive accounts', () => {
    expect(
      canViewApplication({
        ...draft,
        isActive: false,
      })
    ).toBe(false);
  });

  // Application editing

  it('allows editing draft applications', () => {
    expect(canEditApplication(draft)).toBe(true);
  });

  it('allows editing rejected applications', () => {
    expect(canEditApplication(rejected)).toBe(true);
  });

  it.each([
    ['pending', pending],
    ['verified', restaurant],
    ['suspended', suspended],
  ] as const)(
    'denies editing %s applications',
    (_, account) => {
      expect(canEditApplication(account)).toBe(false);
    }
  );

  it('denies application editing for non-owners', () => {
    expect(
      canEditApplication({
        ...draft,
        membershipRole: 'staff',
      })
    ).toBe(false);
  });

  // New application permissions

  it('allows eligible new business applicants', () => {
    expect(canStartApplication(newApplicant)).toBe(true);
  });

  it('allows eligible new NGO applicants', () => {
    expect(
      canStartApplication({
        ...newApplicant,
        role: 'ngo_staff',
      })
    ).toBe(true);
  });

  it('denies new applications for existing organization accounts', () => {
    expect(canStartApplication(restaurant)).toBe(false);
  });

  it('denies new applications for existing draft applicants', () => {
    expect(canStartApplication(draft)).toBe(false);
  });

  it('denies new applications for admins', () => {
    expect(canStartApplication(admin)).toBe(false);
  });

  it('denies new applications for inactive accounts', () => {
    expect(
      canStartApplication({
        ...newApplicant,
        isActive: false,
      })
    ).toBe(false);
  });

  it('denies new applications for anonymous accounts', () => {
    expect(canStartApplication(null)).toBe(false);
  });

  it('denies business access with an NGO organization type', () => {
    expect(
      canAccessOrganizationFeatures({
        ...restaurant,
        organizationType: 'ngo',
      })
    ).toBe(false);
  });

  it('denies NGO access with a Restaurant organization type', () => {
    expect(
      canAccessOrganizationFeatures({
        ...ngo,
        organizationType: 'restaurant',
      })
    ).toBe(false);
  });

  it('allows verified Bakery organization access', () => {
    expect(
      canAccessOrganizationFeatures({
        ...restaurant,
        organizationType: 'bakery',
      })
    ).toBe(true);
  });

  it('denies organization access when organization type is missing', () => {
    expect(
      canAccessOrganizationFeatures({
        ...restaurant,
        organizationType: undefined,
      })
    ).toBe(false);
  });

  it.each([
    'draft',
    'pending_verification',
    'rejected',
    'suspended',
    undefined,
  ] as const)(
    'denies organization access with contradictory application status: %s',
    applicationStatus => {
      expect(
        canAccessOrganizationFeatures({
          ...restaurant,
          applicationStatus,
        })
      ).toBe(false);
    }
  );

  it.each([
    undefined,
    0,
    -1,
    1.5,
    NaN,
  ])(
    'denies application access with invalid organization ID: %s',
    organizationId => {
      const account = {
        ...draft,
        organizationId,
      };

      expect(canViewApplication(account)).toBe(false);
      expect(canEditApplication(account)).toBe(false);
    }
  );

  it('denies application access with mismatched organization type', () => {
    const account = {
      ...draft,
      organizationType: 'ngo' as const,
    };

    expect(canViewApplication(account)).toBe(false);
    expect(canEditApplication(account)).toBe(false);
  });

  it('denies draft editing with approved verification status', () => {
    const account = {
      ...draft,
      verificationStatus: 'approved' as const,
    };

    expect(canViewApplication(account)).toBe(false);
    expect(canEditApplication(account)).toBe(false);
  });

  it('denies rejected application editing with pending verification status', () => {
    const account = {
      ...rejected,
      verificationStatus: 'pending' as const,
    };

    expect(canViewApplication(account)).toBe(false);
    expect(canEditApplication(account)).toBe(false);
  });

  it.each([
    { organizationType: 'restaurant' },
    { membershipStatus: 'invited' },
    { membershipRole: 'owner' },
    { membershipActive: true },
    { verificationStatus: 'pending' },
    { canAccessOrganizationFeatures: true },
    { canAccessOrganizationFeatures: undefined },
  ] as const)(
    'denies new application with inconsistent context: %j',
    changes => {
      expect(
        canStartApplication({
          ...newApplicant,
          ...changes,
        })
      ).toBe(false);
    }
  );

});
