
import type {
  AccountRole,
  NavigationAccount,
} from '../models/navigation-account';

function hasValidOrganizationId(
  account: NavigationAccount
): boolean {
  return (
    account.organizationId != null &&
    Number.isSafeInteger(account.organizationId) &&
    account.organizationId > 0
  );
}

function hasMatchingOrganizationType(
  account: NavigationAccount
): boolean {
  if (account.role === 'business_staff') {
    return (
      account.organizationType === 'restaurant' ||
      account.organizationType === 'bakery'
    );
  }

  if (account.role === 'ngo_staff') {
    return account.organizationType === 'ngo';
  }

  return false;
}

export function hasActiveAccount(
  account: NavigationAccount | null
): boolean {
  return account?.isActive === true;
}

export function hasAllowedRole(
  account: NavigationAccount | null,
  allowedRoles: readonly AccountRole[]
): boolean {
  return (
    account !== null &&
    hasActiveAccount(account) &&
    allowedRoles.includes(account.role)
  );
}

export function canAccessAdminFeatures(
  account: NavigationAccount | null
): boolean {
  return hasAllowedRole(account, ['admin']);
}


export function canAccessOrganizationFeatures(
  account: NavigationAccount | null
): boolean {
  if (
    !account ||
    !hasAllowedRole(account, [
      'business_staff',
      'ngo_staff',
    ])
  ) {
    return false;
  }

  return (
    account.canAccessOrganizationFeatures === true &&
    hasValidOrganizationId(account) &&
    hasMatchingOrganizationType(account) &&
    account.membershipActive === true &&
    account.membershipStatus === 'active' &&
    account.verificationStatus === 'approved' &&
    account.applicationStatus === 'verified'
  );
}


export function canAccessRestaurantFeatures(
  account: NavigationAccount | null
): boolean {
  return (
    hasAllowedRole(account, ['business_staff']) &&
    canAccessOrganizationFeatures(account)
  );
}

export function canAccessNgoFeatures(
  account: NavigationAccount | null
): boolean {
  return (
    hasAllowedRole(account, ['ngo_staff']) &&
    canAccessOrganizationFeatures(account)
  );
}


export function canViewApplication(
  account: NavigationAccount | null
): boolean {
  if (
    !account ||
    !hasAllowedRole(account, [
      'business_staff',
      'ngo_staff',
    ]) ||
    !hasValidOrganizationId(account) ||
    !hasMatchingOrganizationType(account)
  ) {
    return false;
  }

  if (
    account.membershipRole !== 'owner' ||
    (
      account.membershipStatus !== 'invited' &&
      account.membershipStatus !== 'active'
    )
  ) {
    return false;
  }

  switch (account.applicationStatus) {
    case 'draft':
      return account.verificationStatus === 'draft';

    case 'pending_verification':
      return account.verificationStatus === 'pending';

    case 'verified':
      return account.verificationStatus === 'approved';

    case 'rejected':
      return account.verificationStatus === 'rejected';

    case 'suspended':
      return account.verificationStatus === 'suspended';

    default:
      return false;
  }
}


export function canEditApplication(
  account: NavigationAccount | null
): boolean {
  return (
    canViewApplication(account) &&
    (
      account?.applicationStatus === 'draft' ||
      account?.applicationStatus === 'rejected'
    )
  );
}


export function canStartApplication(
  account: NavigationAccount | null
): boolean {
  return (
    account !== null &&
    hasAllowedRole(account, [
      'business_staff',
      'ngo_staff',
    ]) &&
    account.organizationId == null &&
    account.organizationType == null &&
    account.applicationStatus == null &&
    account.verificationStatus == null &&
    account.membershipStatus == null &&
    account.membershipRole == null &&
    account.membershipActive !== true &&
    account.canAccessOrganizationFeatures === false
  );
}
