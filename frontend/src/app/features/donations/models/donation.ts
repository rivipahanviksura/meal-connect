export type DonationStatus =
  | 'draft'
  | 'available'
  | 'partially_allocated'
  | 'fully_allocated'
  | 'collected'
  | 'expired'
  | 'cancelled';

export interface DonationPayload {
  status: 'draft';
  title: string;
  category: string;
  description: string | null;
  total_quantity: number;
  quantity_unit: string;
  allergen_info: string | null;
  storage_instructions: string | null;
  prepared_at: string | null;
  available_from: string;
  pickup_deadline: string;
  pickup_address: string;
  pickup_city: string;
}

export interface Donation {
  donation_id: number;
  organization_id: number;
  title: string;
  category: string;
  description: string | null;
  // Python Decimal values are serialized by FastAPI as JSON strings.
  total_quantity: number | string;
  allocated_quantity: number | string;
  quantity_unit: string;
  allergen_info: string | null;
  storage_instructions: string | null;
  prepared_at: string | null;
  available_from: string;
  pickup_deadline: string;
  pickup_address: string;
  pickup_city: string;
  status: DonationStatus;
}

export interface DonationResponse {
  data: Donation;
}
