import type { DonationStatus } from '../../donations/models/donation';

export type DonationStatusFilter = 'all' | DonationStatus;

export const DONATION_STATUS_LABELS: Readonly<Record<DonationStatus, string>> = {
  draft: 'Draft',
  available: 'Available',
  partially_allocated: 'Partially Allocated',
  fully_allocated: 'Fully Allocated',
  collected: 'Collected',
  expired: 'Expired',
  cancelled: 'Cancelled',
};

export const DONATION_STATUS_FILTERS: ReadonlyArray<{
  value: DonationStatusFilter;
  label: string;
}> = [
  { value: 'all', label: 'All Statuses' },
  { value: 'draft', label: 'Draft' },
  { value: 'available', label: 'Available' },
  { value: 'partially_allocated', label: 'Partially Allocated' },
  { value: 'fully_allocated', label: 'Fully Allocated' },
  { value: 'collected', label: 'Collected' },
  { value: 'expired', label: 'Expired' },
  { value: 'cancelled', label: 'Cancelled' },
];
