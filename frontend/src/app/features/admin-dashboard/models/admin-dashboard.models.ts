export type AdminOrgType = 'restaurant' | 'bakery' | 'ngo';
export type AdminVerificationStatus = 'pending' | 'approved' | 'rejected' | 'suspended';
export type AdminDecisionType = 'approved' | 'rejected' | 'request_corrections';
export type AdminTabKey = 'organizations' | 'accounts' | 'donations' | 'requests';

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

export interface AdminApplicationDetail {
  application_id: number;
  organization_id: number;
  name: string;
  organization_type: AdminOrgType;
  registration_number: string | null;
  contact_email: string;
  address_line: string;
  city: string;
  verification_status: AdminVerificationStatus;
  documents: { document_id: number; document_type: string; original_filename: string; review_status: string }[];
  reviews: { verification_id: number; decision: AdminVerificationStatus; review_note: string | null; reviewed_at: string }[];
  status_history: { status_history_id: number; old_status: string | null; new_status: string; change_reason: string | null; changed_at: string }[];
}

export interface AdminDecisionPayload {
  decision: AdminDecisionType;
  review_note: string;
}

export interface AdminSimpleRecord {
  id: string;
  title: string;
  subtitle: string;
  status: string;
  updatedAt: string;
}
