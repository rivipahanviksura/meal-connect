export type DonationStatusValue =
  | 'draft'
  | 'available'
  | 'partially_allocated'
  | 'fully_allocated'
  | 'collected'
  | 'expired'
  | 'cancelled'
  | string;

export interface DonationDetailApiPayload {
  donation_id: number;
  organization_id: number;
  title: string;
  category: string;
  description: string | null;
  total_quantity: number | string;
  allocated_quantity: number | string;
  remaining_quantity?: number | string;
  quantity_unit: string;
  allergen_info: string | null;
  storage_instructions: string | null;
  prepared_at: string | null;
  available_from: string;
  pickup_deadline: string;
  pickup_address: string;
  pickup_city: string;
  status: DonationStatusValue;
  created_at: string;
  updated_at: string;
}

export interface DonationDetailResponse {
  data: DonationDetailApiPayload;
}

export interface DonationDetail {
  donation_id: number;
  organization_id: number;
  title: string;
  category: string;
  description: string | null;
  total_quantity: number;
  allocated_quantity: number;
  remaining_quantity: number;
  quantity_unit: string;
  allergen_info: string | null;
  storage_instructions: string | null;
  prepared_at: string | null;
  available_from: string;
  pickup_deadline: string;
  pickup_address: string;
  pickup_city: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export function toNumber(value: number | string | undefined, fallback = 0): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : fallback;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') {
      return fallback;
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

export function mapDonationDetailFromApi(payload: DonationDetailApiPayload): DonationDetail {
  const totalQuantity = toNumber(payload.total_quantity, 0);
  const allocatedQuantity = toNumber(payload.allocated_quantity, 0);
  const computedRemaining = Math.max(0, totalQuantity - allocatedQuantity);
  const remainingQuantity =
    payload.remaining_quantity !== undefined
      ? toNumber(payload.remaining_quantity, computedRemaining)
      : computedRemaining;

  const normalizedAllergen =
    typeof payload.allergen_info === 'string' && payload.allergen_info.trim() !== ''
      ? payload.allergen_info.trim()
      : null;

  const normalizedStorage =
    typeof payload.storage_instructions === 'string' && payload.storage_instructions.trim() !== ''
      ? payload.storage_instructions.trim()
      : null;

  return {
    donation_id: Number(payload.donation_id),
    organization_id: Number(payload.organization_id),
    title: payload.title,
    category: payload.category,
    description: payload.description ?? null,
    total_quantity: totalQuantity,
    allocated_quantity: allocatedQuantity,
    remaining_quantity: remainingQuantity,
    quantity_unit: payload.quantity_unit,
    allergen_info: normalizedAllergen,
    storage_instructions: normalizedStorage,
    prepared_at: payload.prepared_at ?? null,
    available_from: payload.available_from,
    pickup_deadline: payload.pickup_deadline,
    pickup_address: payload.pickup_address,
    pickup_city: payload.pickup_city,
    status: (payload.status ?? '').toLowerCase(),
    created_at: payload.created_at,
    updated_at: payload.updated_at,
  };
}
