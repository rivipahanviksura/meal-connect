import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  SummaryCards,
  type DashboardMetric,
} from './summary-cards';

describe('MEAL-234 Summary Cards', () => {
  let fixture: ComponentFixture<SummaryCards>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SummaryCards],
    }).compileComponents();

    fixture = TestBed.createComponent(SummaryCards);
  });

  function render(metrics: DashboardMetric[]): HTMLElement {
    fixture.componentRef.setInput('metrics', metrics);
    fixture.detectChanges();

    return fixture.nativeElement as HTMLElement;
  }

  it('renders the supplied metric labels and values', () => {
    const page = render([
      { key: 'total', label: 'Total Donations', value: 12 },
      { key: 'available', label: 'Available Donations', value: 4 },
    ]);

    expect(page.textContent).toContain('Total Donations');
    expect(page.textContent).toContain('Available Donations');

    const values = Array.from(
      page.querySelectorAll('.mc-stat__value'),
    ).map(element => element.textContent?.trim());

    expect(values).toEqual(['12', '4']);
  });

  it('shows a genuine zero value', () => {
    const page = render([
      { key: 'total', label: 'Total Donations', value: 0 },
    ]);

    expect(
      page.querySelector('.mc-stat__value')?.textContent?.trim(),
    ).toBe('0');
  });

  it('shows an unavailable state without inventing statistics', () => {
    const page = render([]);

    expect(page.textContent)
      .toContain('Dashboard statistics are unavailable.');

    expect(page.querySelectorAll('.mc-stat')).toHaveLength(0);
  });

  it('updates metrics when new values are supplied', () => {
    render([
      { key: 'total', label: 'Total Donations', value: 12 },
    ]);

    const page = render([
      { key: 'total', label: 'Total Donations', value: 13 },
    ]);

    expect(
      page.querySelector('.mc-stat__value')?.textContent?.trim(),
    ).toBe('13');
  });
});
