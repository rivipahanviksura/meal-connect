import type { DonationOwnerDetailResponse } from '../services/donation-owner-api.service';

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function text(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}
function quantity(value: unknown): number {
  if (typeof value !== 'number' && !text(value)) return NaN;
  if (typeof value === 'string' && !/^\d+(\.\d+)?$/.test(value)) return NaN;
  return Number(value);
}
function timestamp(value: unknown): boolean {
  return typeof value === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/i.test(value) && Number.isFinite(Date.parse(value));
}
export function validDonationDetail(value: unknown, id: number): value is DonationOwnerDetailResponse {
  if (!record(value) || !record(value['data'])) return false;
  const d = value['data'];
  const a = value['owner_actions'];
  const organization = value['organization'];

  if (organization !== undefined) {
    if (
      !record(organization) ||
      organization['organization_id'] !== d['organization_id'] ||
      !text(organization['name']) ||
      !['restaurant', 'bakery'].some(type => type === organization['type'])
    ) {
      return false;
    }
  }
  const total = quantity(d['total_quantity']);
  const allocated = quantity(d['allocated_quantity']);
  const remaining = quantity(d['remaining_quantity']);
  return d['donation_id'] === id && Number.isSafeInteger(d['organization_id']) && Number(d['organization_id']) > 0 &&
    ['title','category','quantity_unit','pickup_address','pickup_city'].every(k => text(d[k])) &&
    ['description','storage_instructions','allergen_info'].every(k => d[k] === null || typeof d[k] === 'string') &&
    typeof d['status'] === 'string' && ['draft','available','partially_allocated','fully_allocated','collected','expired','cancelled'].includes(d['status']) &&
    Number.isFinite(total) && total > 0 && Number.isFinite(allocated) && allocated >= 0 && allocated <= total &&
    Number.isFinite(remaining) && remaining >= 0 && remaining <= total &&
    timestamp(d['available_from']) && timestamp(d['pickup_deadline']) &&
    (d['prepared_at'] === null || timestamp(d['prepared_at'])) &&
    record(a) && typeof a['can_edit'] === 'boolean' && typeof a['can_cancel'] === 'boolean';
}

export function donationDetailError(error: unknown): string {
  const e = record(error) ? error : {};
  const body = record(e['error']) ? e['error'] : {};
  const envelope = record(body['error']) ? body['error'] : {};
  const message = text(envelope['message']) ? envelope['message'] : null;
  switch (e['status']) {
    case 401: return 'Your session has expired. Please sign in again.';
    case 403: return 'You are not authorized to view this donation.';
    case 404: return 'Donation not found.';
    case 410: return 'This donation is no longer available.';
    case 400: case 422: return message ?? 'Invalid donation request.';
    default: return 'Unable to load donation details. Please try again.';
  }
}
