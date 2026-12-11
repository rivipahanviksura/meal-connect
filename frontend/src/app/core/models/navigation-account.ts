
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



export type DecisionAction = 'approve' | 'reject' | 'request_corrections';
export type AdminDecisionValue = 'approved' | 'rejected' | 'request_corrections';

export type BackendDocumentType =
  | 'registration_certificate'
  | 'representative_authorization'
  | 'trade_licence'
  | 'food_premises_certificate'
  | 'supporting_document';

export interface DocumentTypeOption {
  value: BackendDocumentType;
  label: string;
}

export const DOCUMENT_TYPE_OPTIONS: DocumentTypeOption[] = [
  { value: 'registration_certificate', label: 'Registration Certificate' },
  { value: 'representative_authorization', label: 'Representative Authorization' },
  { value: 'trade_licence', label: 'Trade Licence' },
  { value: 'food_premises_certificate', label: 'Food Premises Certificate' },
  { value: 'supporting_document', label: 'Supporting Document' },
];

export interface VerificationDocument {
  document_id?: number | string;
  id?: number | string;
  original_filename?: string;
  name?: string;
  file_name?: string;
  review_status?: string;
  document_type?: BackendDocumentType | string;
  type?: string;
  status?: string;
  note?: string;
  review_note?: string | null;
  url?: string;
}

export interface StatusHistoryItem {
  id?: number | string;
  new_status?: string;
  change_reason?: string | null;
  changed_by_name?: string | null;
  changed_at?: string | null;


  status?: string;
  verification_status?: string;
  action?: string;
  decision?: string;
  reason?: string | null;
  review_note?: string | null;
  internal_comment?: string | null;
  internal_note?: string | null;
  decided_by?: string | null;
  actor?: string | null;
  reviewed_at?: string | null;
  created_at?: string | null;
}

export interface DecisionHistoryItem extends StatusHistoryItem {}

export interface ApplicationSummaryItem {
  application_id: number | string;
  id?: number | string;
  organization_id: number | string;
  name?: string;
  organization_name?: string;
  status?: VerificationStatus | string;
  verification_status?: VerificationStatus | string;
  review_note?: string | null;
  correction_note?: string | null;
  draft_details?: Record<string, unknown> | null;
}

export interface MyApplicationsResponse {
  data: ApplicationSummaryItem[];
}

export interface OrganizationApplicationDetail {
  id?: number | string;
  application_id?: number | string;
  organization_id?: number | string;
  organization_name?: string;
  name?: string;
  organization_type?: string;
  verification_status: VerificationStatus | string;
  status?: VerificationStatus | string;
  review_note?: string | null;
  reviews?: unknown[];
  status_history: StatusHistoryItem[];
  history?: StatusHistoryItem[];
  documents: VerificationDocument[];
}

export interface OrganizationApplicationDetailResponse {
  data: OrganizationApplicationDetail;
}

export interface DecisionRequestPayload {
  decision: AdminDecisionValue;
  review_note: string;
}

export interface AdminDecisionResponseData {
  application_id?: number | string;
  organization_id?: number | string;
  status: VerificationStatus | string;
  review_note?: string | null;
  message?: string;
  updated_at?: string;
}

export interface AdminDecisionResponse {
  success?: boolean;
  data: AdminDecisionResponseData;
  message?: string;
}

export type DecisionResponsePayload = AdminDecisionResponse;

export interface ApiFieldError {
  field: string;
  message: string;
  code: string;
}

export interface ApiErrorBody {
  code?: string;
  message?: string;
  fields?: ApiFieldError[];
}

export interface ApiErrorEnvelope {
  error?: ApiErrorBody;
  code?: string;
  message?: string;
  fields?: ApiFieldError[];
}
