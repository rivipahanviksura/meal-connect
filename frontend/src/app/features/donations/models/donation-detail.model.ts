export interface DonationItem {
  name: string;
  quantity: string;
  weightKg: number;
  storageTemp: string;
  expiryTime: string;
}

export interface DonationPermissions {
  canViewPickupAddress: boolean;
  canViewContactDetails: boolean;
  canClaim: boolean;
  userRole: 'VERIFIED_NGO' | 'UNVERIFIED_NGO' | 'DONOR' | 'GUEST';
}

export interface DonationDetail {
  id: string;
  title: string;
  status: 'AVAILABLE' | 'CLAIMED' | 'EXPIRED';
  category: string;
  totalServings: number;
  totalWeightKg: number;
  pickupDeadline: string;
  storageType: 'REFRIGERATED' | 'FROZEN' | 'AMBIENT';
  temperatureRange: string;
  allergens: string[];
  dietaryTags: string[];
  items: DonationItem[];
  organization: {
    id: string;
    name: string;
    verified: boolean;
    rating: number;
  };
  pickupLocation: {
    generalArea: string;
    exactAddress?: string;
    accessInstructions?: string;
    contactPerson?: string;
    contactPhone?: string;
  };
  permissions: DonationPermissions;
}


export interface DonationDetailApiPayload {
  donation_id?: number | string;
  id?: number | string;
  organization_id?: number | string;
  organization_name?: string;
  organization_verified?: boolean;
  title: string;
  category?: string;
  description?: string | null;
  total_quantity?: number | string;
  remaining_quantity?: number | string;
  allocated_quantity?: number | string;
  quantity_unit?: string;
  allergen_info?: string | string[] | null;
  storage_instructions?: string | null;
  pickup_deadline?: string;
  pickup_address?: string | null;
  pickup_city?: string | null;
  status?: string;
  can_view_pickup_address?: boolean;
  can_view_contact_details?: boolean;
  can_claim?: boolean;
  user_role?: DonationPermissions['userRole'];
}

export interface DonationDetailApiResponse {
  data: DonationDetailApiPayload;
}

function normalizeApiStatus(rawStatus?: string): DonationDetail['status'] {
  switch ((rawStatus ?? '').toLowerCase()) {
    case 'claimed':
    case 'allocated':
    case 'picked_up':
    case 'completed':
      return 'CLAIMED';
    case 'expired':
    case 'cancelled':
      return 'EXPIRED';
    default:
      return 'AVAILABLE';
  }
}

function inferApiStorageType(instructions?: string | null): DonationDetail['storageType'] {
  const text = (instructions ?? '').toLowerCase();
  if (text.includes('frozen') || text.includes('freeze') || text.includes('-18')) {
    return 'FROZEN';
  }
  if (text.includes('chill') || text.includes('cold') || text.includes('cool') || text.includes('refrigerat')) {
    return 'REFRIGERATED';
  }
  return 'AMBIENT';
}

function parseApiAllergens(raw?: string | string[] | null): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item).trim()).filter(Boolean);
  }
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export function mapDonationDetailFromApi(payload: DonationDetailApiPayload): DonationDetail {
  const totalQty = Number(payload.total_quantity ?? 0);
  const remainingQty =
    payload.remaining_quantity !== undefined && payload.remaining_quantity !== null
      ? Number(payload.remaining_quantity)
      : Math.max(0, totalQty - Number(payload.allocated_quantity ?? 0));
  const unit = payload.quantity_unit ?? 'portions';
  const status = normalizeApiStatus(payload.status);
  const storageType = inferApiStorageType(payload.storage_instructions);
  const allergens = parseApiAllergens(payload.allergen_info);

  return {
    id: String(payload.donation_id ?? payload.id ?? ''),
    title: payload.title,
    status,
    category: payload.category ?? 'General',
    totalServings: Number.isFinite(totalQty) ? totalQty : 0,
    totalWeightKg: 0,
    pickupDeadline: payload.pickup_deadline ?? '',
    storageType,
    temperatureRange: payload.storage_instructions || 'Follow standard food safety guidelines',
    allergens,
    dietaryTags: [],
    items: [
      {
        name: payload.title,
        quantity: `${Number.isFinite(remainingQty) ? remainingQty : 0} ${unit}`,
        weightKg: 0,
        storageTemp: payload.storage_instructions || storageType,
        expiryTime: payload.pickup_deadline ?? ''
      }
    ],
    organization: {
      id: String(payload.organization_id ?? ''),
      name: payload.organization_name ?? 'Verified Partner Organization',
      verified: Boolean(payload.organization_verified),
      rating: 0
    },
    pickupLocation: {
      generalArea: payload.pickup_city ?? 'Pickup Area',
      exactAddress: payload.pickup_address ?? undefined,
      accessInstructions: payload.storage_instructions ?? undefined
    },
    permissions: {
      canViewPickupAddress: Boolean(payload.can_view_pickup_address),
      canViewContactDetails: Boolean(payload.can_view_contact_details),
      canClaim: payload.can_claim !== undefined ? Boolean(payload.can_claim) : status === 'AVAILABLE',
      userRole: payload.user_role ?? 'VERIFIED_NGO'
    }
  };
}
