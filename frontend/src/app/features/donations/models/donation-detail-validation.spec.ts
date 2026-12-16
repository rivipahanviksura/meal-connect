import { validDonationDetail, donationDetailError } from './donation-detail-validation';

const fixture = () => ({ data: {
  donation_id: 8, organization_id: 6, title: 'QA donation', category: 'prepared_meals',
  description: null, total_quantity: '25.00', allocated_quantity: '0.00', remaining_quantity: '25.00',
  quantity_unit: 'portions', allergen_info: null, storage_instructions: null, prepared_at: null,
  available_from: '2026-12-15T14:15:00Z', pickup_deadline: '2026-12-15T16:59:00Z',
  pickup_address: 'QA address', pickup_city: 'Colombo', status: 'available',
}, owner_actions: { can_edit: true, can_cancel: true } });

describe('Donation detail response validation', () => {
  it('accepts a valid donor organization summary', () => {
    expect(validDonationDetail({
      ...fixture(),
      organization: {
        organization_id: 6,
        name: 'Test Restaurant',
        type: 'restaurant',
      },
    }, 8)).toBe(true);
  });

  it('rejects a mismatched donor organization ID', () => {
    expect(validDonationDetail({
      ...fixture(),
      organization: {
        organization_id: 999,
        name: 'Test Restaurant',
        type: 'restaurant',
      },
    }, 8)).toBe(false);
  });

  it('rejects an invalid donor organization type', () => {
    expect(validDonationDetail({
      ...fixture(),
      organization: {
        organization_id: 6,
        name: 'Test Organization',
        type: 'ngo',
      },
    }, 8)).toBe(false);
  });

  it('accepts the complete decimal-string response', () => expect(validDonationDetail(fixture(), 8)).toBe(true));
  it('rejects a mismatched ID', () => expect(validDonationDetail(fixture(), 9)).toBe(false));
  it('rejects missing metadata', () => expect(validDonationDetail({ data: {} }, 8)).toBe(false));
  it('rejects malformed quantities', () => expect(validDonationDetail({ ...fixture(), data: { ...fixture().data, total_quantity: 'invalid' } }, 8)).toBe(false));
  it('rejects timestamps without timezone', () => expect(validDonationDetail({ ...fixture(), data: { ...fixture().data, pickup_deadline: '2026-12-15T16:59:00' } }, 8)).toBe(false));
  it('rejects unknown status', () => expect(validDonationDetail({ ...fixture(), data: { ...fixture().data, status: 'unknown' } }, 8)).toBe(false));
  it('rejects malformed owner permissions', () => expect(validDonationDetail({ ...fixture(), owner_actions: { can_edit: 'true' } }, 8)).toBe(false));
  it('handles unavailable records', () => expect(donationDetailError({ status: 410 })).toContain('no longer available'));
  it('handles authorization failures', () => expect(donationDetailError({ status: 403 })).toContain('not authorized'));
  it('reads structured validation errors', () => expect(donationDetailError({ status: 422, error: { error: { message: 'Invalid ID' } } })).toBe('Invalid ID'));
});
