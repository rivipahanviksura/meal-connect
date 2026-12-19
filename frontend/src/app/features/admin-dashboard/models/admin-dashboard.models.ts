export type AdminOrgType = 'restaurant' | 'bakery' | 'ngo';
export type AdminVerificationStatus = 'pending' | 'approved' | 'rejected' | 'suspended';
export type AdminDecisionType = 'approved' | 'rejected' | 'request_corrections';
export type AdminTabKey = 'organizations' | 'accounts' | 'donations' | 'requests' | 'history';

export interface AdminApplicationQueueItem {
  application_id: number;
  organization_id: number;
  organization_name: string;
  organization_type: AdminOrgType;
  registration_number: string | null;
  submitted_at: string;
  verification_status: AdminVerificationStatus;
}

export interface AdminApplicationQueueResponse {
  data: AdminApplicationQueueItem[];
  pagination: { page: number; page_size: number; total_items: number; total_pages: number };
}

export interface AdminApplicationDocument {
  document_id: number;
  document_type: string;
  original_filename: string;
  content_type: string;
  file_size_bytes: number;
  review_status: string;
  uploaded_at: string;
}

export interface AdminApplicationSubmissionHistory {
  submission_id: number;
  submitted_at: string;
  snapshot: Record<string, unknown>;
}

export interface AdminApplicationReviewHistory {
  verification_id: number;
  decision: AdminVerificationStatus;
  review_note: string | null;
  reviewed_at: string;
  reviewer_name: string | null;
}

export interface AdminApplicationStatusHistory {
  status_history_id: number;
  old_status: string | null;
  new_status: string;
  change_reason: string | null;
  changed_at: string;
  changed_by_name: string | null;
}

export interface AdminApplicationDetail {
  application_id: number;
  organization_id: number;
  name: string;
  organization_type: AdminOrgType;
  registration_number: string | null;

  contact_email: string;
  contact_phone: string | null;

  address_line: string;
  city: string;
  district: string | null;

  registration_authority: string | null;
  registration_date: string | null;
  registration_expiry_date: string | null;

  representative_name: string | null;
  representative_designation: string | null;

  pickup_location: string | null;
  operational_details: Record<string, unknown> | null;

  submitted_at: string | null;
  verification_status: AdminVerificationStatus;

  documents: AdminApplicationDocument[];
  submissions: AdminApplicationSubmissionHistory[];
  reviews: AdminApplicationReviewHistory[];
  status_history: AdminApplicationStatusHistory[];
}

export interface AdminDecisionPayload {
  decision: AdminDecisionType;
  review_note?: string;
}

export function validDecisionNote(decision: AdminDecisionType, value = ''): boolean {
  const length = value.trim().length;
  return length === 0 ? decision === 'approved' : length >= 10 && length <= 2000;
}

export interface AdminSimpleRecord {
  id: string;
  title: string;
  subtitle: string;
  status: string;
  updatedAt: string;
}

export type AdminUserRole = 'admin' | 'business_staff' | 'ngo_staff';

export type AdminAccountStatus = 'active' | 'suspended' | 'disabled';

export type AdminDonationStatus =
  | 'draft'
  | 'available'
  | 'partially_allocated'
  | 'fully_allocated'
  | 'collected'
  | 'expired'
  | 'cancelled';

export type AdminRequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled' | 'fulfilled';

// Common pagination

export interface AdminPagination {
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
}

export interface AdminListResponse<T> {
  data: T[];
  pagination: AdminPagination;
}

export interface AdminDataResponse<T> {
  data: T;
}

// Dashboard statistics

export interface AdminUserStatistics {
  total: number;
  active: number;
  suspended: number;
  disabled: number;
}

export interface AdminOrganizationStatistics {
  total: number;
  draft: number;
  pending: number;
  approved: number;
  rejected: number;
  suspended: number;
}

export interface AdminDonationStatistics {
  total: number;
  draft: number;
  available: number;
  partially_allocated: number;
  fully_allocated: number;
  collected: number;
  expired: number;
  cancelled: number;
}

export interface AdminRequestStatistics {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
  cancelled: number;
  fulfilled: number;
}

export interface AdminOverviewData {
  users: AdminUserStatistics;
  organizations: AdminOrganizationStatistics;
  donations: AdminDonationStatistics;
  requests: AdminRequestStatistics;
  generated_at: string;
}

// User records

export interface AdminUserRecord {
  user_id: number;
  first_name: string;
  last_name: string;
  email: string;
  role: AdminUserRole;
  account_status: AdminAccountStatus;
  created_at: string;
  updated_at: string;
}

// Organization records

export interface AdminOrganizationRecord {
  organization_id: number;
  name: string;
  organization_type: AdminOrgType;
  registration_number: string | null;
  city: string;
  verification_status: AdminVerificationStatus;
  is_draft: boolean;
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
}

// Donation records

export interface AdminDonationRecord {
  donation_id: number;
  organization_id: number;
  organization_name: string;
  title: string;
  category: string;
  total_quantity: string;
  allocated_quantity: string;
  remaining_quantity: string;
  quantity_unit: string;
  pickup_city: string;
  available_from: string;
  pickup_deadline: string;
  status: AdminDonationStatus;
  created_at: string;
  updated_at: string;
}

// Donation request records

export interface AdminRequestRecord {
  request_id: number;
  donation_id: number;
  donation_title: string;
  ngo_organization_id: number;
  ngo_organization_name: string;
  requested_quantity: string;
  quantity_unit: string;
  status: AdminRequestStatus;
  created_at: string;
  updated_at: string;
}

// Common pagination query

export interface AdminPaginationQuery {
  page?: number;
  page_size?: number;
}

// Record filters

export interface AdminUserQuery extends AdminPaginationQuery {
  search?: string;
  role?: AdminUserRole;
  account_status?: AdminAccountStatus;
}

export interface AdminOrganizationQuery extends AdminPaginationQuery {
  search?: string;
  organization_type?: AdminOrgType;
  verification_status?: AdminVerificationStatus;
  is_draft?: boolean;
}

export interface AdminDonationQuery extends AdminPaginationQuery {
  search?: string;
  status?: AdminDonationStatus;
  organization_id?: number;
  category?: string;
  city?: string;
}

export interface AdminRequestQuery extends AdminPaginationQuery {
  search?: string;
  status?: AdminRequestStatus;
  donation_id?: number;
  ngo_organization_id?: number;
}

export type AdminModerationStatus = 'active' | 'suspended';

export interface AdminAccountStatusUpdate {
  account_status: AdminModerationStatus;
  reason: string;
}

export type AdminDocumentDecision = 'approved' | 'rejected';

export interface AdminDocumentReviewPayload {
  decision: AdminDocumentDecision;
  review_note: string;
}

export interface AdminDocumentReviewData {
  application_id: number;
  document_id: number;
  review_status: AdminDocumentDecision;
  reviewed_by_user_id: number;
  reviewed_at: string;
  review_note: string;
}

export interface AdminDecisionData {
  application_id: number;
  organization_id: number;
  action: 'approve' | 'reject' | 'request_corrections';
  status: 'verified' | 'rejected';
  reviewed_by_user_id: number;
  reviewed_at: string;
  reason: string | null;
}


export type AdminHistoryEntity =
  | 'user_account'
  | 'organization'
  | 'organization_document';

export interface AdminHistoryRecord {
  status_history_id: number;
  entity_type: AdminHistoryEntity;
  entity_id: number;
  old_status: string | null;
  new_status: string;
  changed_by_user_id: number;
  changed_by_name: string;
  change_reason: string | null;
  changed_at: string;
}

export interface AdminHistoryQuery extends AdminPaginationQuery {
  entity_type?: AdminHistoryEntity;
}
