export type DonationStatus =
  | 'draft'
  | 'available'
  | 'partially_allocated'
  | 'fully_allocated'
  | 'collected'
  | 'expired'
  | 'cancelled';

/** MEAL-62 / backend DonationResponseData contract. */
export interface DonationData {
  donation_id: number;
  organization_id: number;
  created_by_user_id: number;
  title: string;
  category: string;
  description: string | null;
  total_quantity: string;
  allocated_quantity: string;
  quantity_unit: string;
  allergen_info: string | null;
  storage_instructions: string | null;
  prepared_at: string | null;
  available_from: string;
  pickup_deadline: string;
  pickup_address: string;
  pickup_city: string;
  status: DonationStatus;
  created_at: string;
  updated_at: string;
}

export interface DonationResponse {
  data: DonationData;
}

/**
 * GET /api/v1/donations/{donation_id} — MEAL-62 DonationDetailData contract.
 * The detail payload omits created_by_user_id and adds remaining_quantity.
 */
export interface DonationDetailData extends Omit<DonationData, 'created_by_user_id'> {
  remaining_quantity: string;
}

export interface DonationDetailResponse {
  data: DonationDetailData;
}

/**
 * New donation listings are always created as drafts. Publishing is a
 * separate, server-validated workflow.
 */
export interface CreateDonationRequest {
  status: 'draft';
  title: string;
  category: string;
  description: string | null;
  total_quantity: string;
  quantity_unit: string;
  allergen_info: string | null;
  storage_instructions: string | null;
  prepared_at: string | null;
  available_from: string;
  pickup_deadline: string;
  pickup_address: string;
  pickup_city: string;
}

export type UpdateDonationRequest = Omit<CreateDonationRequest, 'status'>;

export interface ApiFieldError {
  field: string;
  message: string;
  code: string;
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    fields: ApiFieldError[];
  };
}
