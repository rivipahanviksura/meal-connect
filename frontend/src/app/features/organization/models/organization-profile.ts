
export type ApplicationStatus =
  | 'draft'
  | 'pending_verification'
  | 'verified'
  | 'rejected'
  | 'suspended';

export type OrganizationType = 'business' | 'ngo';
export type BusinessSubtype = 'restaurant' | 'bakery';

export interface OrganizationDetails {
  organization_type: OrganizationType;
  business_subtype?: BusinessSubtype;
  name: string;
  registration_number?: string | null;
  contact_email: string;
  contact_phone?: string | null;
  address_line: string;
  city: string;
  district?: string | null;
  representative_name: string;
  representative_designation?: string | null;
  pickup_location?: string | null;
  registration_authority?: string | null;
  registration_date?: string | null;
  operational_details?: {
    operating_area?: string | null;
    distribution_area?: string | null;
    operational_capability?: string | null;
  } | null;
}

export interface OrganizationProfileDetails extends Omit<
  OrganizationDetails,
  'representative_name' | 'business_subtype'
> {
  representative_name: string | null;
  business_subtype?: BusinessSubtype | null;
}

export interface VerificationDocumentMetadata {
  document_id: number;
  document_type: VerificationDocumentType;
  original_filename: string;
  content_type: string;
  file_size_bytes: number;
}

export interface OrganizationApplication {
  application_id: number;
  organization_id: number;
  name: string;
  status: ApplicationStatus;
  review_note: string | null;
  draft_details: OrganizationDetails | null;
  organization_details?: OrganizationProfileDetails | null;
  documents: VerificationDocumentMetadata[];
}

export interface MyApplicationsResponse {
  data: OrganizationApplication[];
  pagination: {
    page: number;
    page_size: number;
    total_items: number;
    total_pages: number;
  };
}

export interface ApiFieldError {
  field: string;
  message: string;
  code: string;
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    fields: ApiFieldError[];
  };
}

export const APPLICATION_STATUS_LABELS:
  Record<ApplicationStatus, string> = {
    draft: 'Draft',
    pending_verification: 'Pending Verification',
    verified: 'Verified / Approved',
    rejected: 'Rejected / Changes Required',
    suspended: 'Suspended'
  };
export type VerificationDocumentType =
  | 'registration_certificate'
  | 'representative_authorization'
  | 'supporting_document'
  | 'food_premises_certificate'
  | 'trade_licence';

export const VERIFICATION_DOCUMENT_TYPES: ReadonlyArray<{
  value: VerificationDocumentType;
  label: string;
}> = [
  {
    value: 'registration_certificate',
    label: 'Registration Certificate'
  },
  {
    value: 'representative_authorization',
    label: 'Representative Authorization'
  },
  {
    value: 'supporting_document',
    label: 'Supporting Document'
  },
  {
    value: 'food_premises_certificate',
    label: 'Food Premises Certificate'
  },
  {
    value: 'trade_licence',
    label: 'Trade Licence'
  }
];

export const MAX_VERIFICATION_DOCUMENT_BYTES =
  5 * 1024 * 1024;

export const ALLOWED_VERIFICATION_DOCUMENT_TYPES:
  readonly string[] = [
    'application/pdf',
    'image/jpeg',
    'image/png'
  ];