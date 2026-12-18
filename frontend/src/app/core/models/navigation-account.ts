
export type AccountRole =
  | 'business_staff'
  | 'ngo_staff'
  | 'admin';

export type VerificationStatus =
  | 'draft'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'suspended';

export type AccountStatus =
  | 'active'
  | 'suspended'
  | 'disabled';

export type OrganizationType =
  | 'restaurant'
  | 'bakery'
  | 'ngo';

export type MembershipStatus =
  | 'invited'
  | 'active'
  | 'removed';

export type MembershipRole =
  | 'owner'
  | 'manager'
  | 'staff'
  | 'coordinator'
  | 'collector';

export type ApplicationStatus =
  | 'draft'
  | 'pending_verification'
  | 'verified'
  | 'rejected'
  | 'suspended';

export interface NavigationAccount {
  userId: number;
  role: AccountRole;
  isActive: boolean;

  accountStatus?: AccountStatus;
  organizationId?: number;
  organizationType?: OrganizationType;
  membershipStatus?: MembershipStatus;
  membershipRole?: MembershipRole;
  membershipActive?: boolean;
  verificationStatus?: VerificationStatus;
  applicationStatus?: ApplicationStatus;

  canAccessOrganizationFeatures?: boolean;
}

// MEAL-227 backend account context contract.
export interface AccountContextData {
  user_id: number;
  role: AccountRole;
  account_status: AccountStatus;
  is_active: boolean;

  organization_id: number | null;
  organization_type: OrganizationType | null;

  membership_status: MembershipStatus | null;
  membership_role: MembershipRole | null;
  membership_active: boolean;

  verification_status:
    | Exclude<VerificationStatus, 'draft'>
    | null;

  application_status: ApplicationStatus | null;

  can_access_organization_features: boolean;
}

export interface AccountContextResponse {
  data: AccountContextData;
}

export type NavigationSession =
  | { status: 'loading' }
  | { status: 'anonymous' }
  | { status: 'authenticated'; account: NavigationAccount }
  | { status: 'error' };
