import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, beforeEach, it, expect, vi } from 'vitest';

import {
  DonationRecords,
  type DonationRecord,
} from './donation-records';

import {
  DONATION_STATUS_LABELS,
} from '../../models/donation-status-filter';

import type {
  DonationStatus,
} from '../../../donations/models/donation';

describe('MEAL-234 Donation Records', () => {
  let fixture: ComponentFixture<DonationRecords>;

  const donation: DonationRecord = {
    donation_id: 253,
    title: 'QA Vegetable Rice',
    category: 'cooked_meals',
    total_quantity: '25.00',
    quantity_unit: 'portions',
    status: 'available',
    pickup_deadline: '2030-01-01T00:00:00Z',
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DonationRecords],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(DonationRecords);
  });

  function render(records: DonationRecord[]): HTMLElement {
    fixture.componentRef.setInput('records', records);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('displays the empty state when no records exist', () => {
    const page = render([]);

    expect(page.textContent)
      .toContain('No donation records found.');

    expect(page.querySelector('table')).toBeNull();
  });

  it('renders the supplied donation information', () => {
    const page = render([donation]);

    expect(page.textContent).toContain('QA Vegetable Rice');
    expect(page.textContent).toContain('Cooked Meals');
    expect(page.textContent).toContain('25.00');
    expect(page.textContent).toContain('Portions');
    expect(page.textContent).toContain('Available');

    expect(page.querySelectorAll('tbody tr')).toHaveLength(1);
  });

  it('displays all supported donation status labels', () => {
    const statuses = Object.keys(
      DONATION_STATUS_LABELS,
    ) as DonationStatus[];

    const records = statuses.map((status, index) => ({
      ...donation,
      donation_id: index + 1,
      status,
    }));

    const page = render(records);
    const badges = Array.from(
      page.querySelectorAll('tbody .mc-status'),
    ).map(badge => badge.textContent?.trim());

    expect(badges).toEqual(
      statuses.map(status =>
        status === 'expired'
          ? 'Unavailable'
          : DONATION_STATUS_LABELS[status]
      ),
    );
  });

  it('displays expired available donations as unavailable', () => {
    const page = render([{
      ...donation,
      pickup_deadline: '2020-01-01T00:00:00Z',
    }]);

    const badge = page.querySelector('tbody .mc-status');

    expect(badge?.textContent?.trim()).toBe('Unavailable');
    expect(badge?.classList.contains('mc-status--error')).toBe(true);
  });

  it('automatically updates when the pickup deadline passes', () => {
    fixture.destroy();
    vi.useFakeTimers();

    try {
      vi.setSystemTime(new Date('2026-12-16T06:00:00Z'));
      fixture = TestBed.createComponent(DonationRecords);

      const page = render([{
        ...donation,
        pickup_deadline: '2026-12-16T06:00:02Z',
      }]);

      expect(page.querySelector('tbody .mc-status')
        ?.textContent?.trim()).toBe('Available');

      vi.advanceTimersByTime(2000);
      fixture.detectChanges();

      const badge = page.querySelector('tbody .mc-status');

      expect(badge?.textContent?.trim()).toBe('Unavailable');
      expect(badge?.classList.contains('mc-status--error')).toBe(true);
    } finally {
      fixture.destroy();
      vi.useRealTimers();
    }
  });

  it('links to the correct Restaurant donation detail page', () => {
    const page = render([donation]);
    const link = page.querySelector('tbody a');

    expect(link?.getAttribute('href'))
      .toBe('/restaurant/donations/253');

    expect(link?.getAttribute('aria-label'))
      .toBe('View details for QA Vegetable Rice');
  });

  it('displays the pickup deadline in Sri Lanka time', () => {
    const page = render([donation]);
    const time = page.querySelector('time');

    expect(time?.getAttribute('datetime'))
      .toBe(donation.pickup_deadline);

    expect(time?.textContent).toContain('5:30 AM');
  });

  it('replaces old records when the input changes', () => {
    render([donation]);

    const page = render([{
      ...donation,
      donation_id: 254,
      title: 'Updated QA Donation',
      status: 'collected',
    }]);

    expect(page.textContent)
      .not.toContain('QA Vegetable Rice');

    expect(page.textContent)
      .toContain('Updated QA Donation');

    expect(page.textContent).toContain('Collected');
    expect(page.querySelectorAll('tbody tr')).toHaveLength(1);
  });
});
