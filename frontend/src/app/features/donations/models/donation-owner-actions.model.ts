export interface DonationOwnerListing {
  donation_id: number;
  organization_id: number;
  title: string;
  status: string;
  allocated_quantity: string | number;
  storage_instructions?: string | null;
  allergen_info?: string | null;
  pickup_deadline: string;
}

export interface DonationOwnerActionAvailability {
  can_edit: boolean;
  can_cancel: boolean;
}

export interface DonationOwnerUpdate {
  title?: string;
  category?: string;
  description?: string | null;
  total_quantity?: number;
  quantity_unit?: string;
  allergen_info?: string | null;
  storage_instructions?: string | null;
  prepared_at?: string | null;
  available_from?: string;
  pickup_deadline?: string;
  pickup_address?: string;
  pickup_city?: string;
}

export interface DonationOwnerCancellation {
  reason?: string;
}

export interface DonationOwnerResponse {
  data: DonationOwnerListing;
}
