import { describe, it, expect } from 'vitest';

import {
  DONATION_STATUS_LABELS,
  DONATION_STATUS_FILTERS,
} from './donation-status-filter';

describe('MEAL-234 Donation Status Filter', () => {
  const expectedStatuses = [
    'draft',
    'available',
    'partially_allocated',
    'fully_allocated',
    'collected',
    'expired',
    'cancelled',
  ];

  it('supports all seven backend donation statuses', () => {
    expect(Object.keys(DONATION_STATUS_LABELS).sort())
      .toEqual([...expectedStatuses].sort());
  });

  it('provides All Statuses as the first filter option', () => {
    expect(DONATION_STATUS_FILTERS[0]).toEqual({
      value: 'all',
      label: 'All Statuses',
    });
  });

  it('does not contain duplicate filter values', () => {
    const values = DONATION_STATUS_FILTERS.map(
      filter => filter.value,
    );

    expect(new Set(values).size).toBe(values.length);
  });

  it('uses the correct display labels', () => {
    for (const filter of DONATION_STATUS_FILTERS) {
      if (filter.value !== 'all') {
        expect(filter.label)
          .toBe(DONATION_STATUS_LABELS[filter.value]);
      }
    }
  });

  it('does not introduce unsupported statuses', () => {
    expect(
      DONATION_STATUS_FILTERS.map(filter => filter.value).sort(),
    ).toEqual(['all', ...expectedStatuses].sort());
  });
});
