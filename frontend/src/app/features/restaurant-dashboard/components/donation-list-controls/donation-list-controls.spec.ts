import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DonationListControls } from './donation-list-controls';
import type {
  DonationStatusFilter,
} from '../../models/donation-status-filter';

describe('MEAL-234 Donation List Controls', () => {
  let fixture: ComponentFixture<DonationListControls>;
  let component: DonationListControls;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DonationListControls],
    }).compileComponents();

    fixture = TestBed.createComponent(DonationListControls);
    component = fixture.componentInstance;
  });

  function render(
    page = 1,
    totalPages = 3,
    disabled = false,
    status: DonationStatusFilter = 'all',
  ): HTMLElement {
    fixture.componentRef.setInput('page', page);
    fixture.componentRef.setInput('totalPages', totalPages);
    fixture.componentRef.setInput('disabled', disabled);
    fixture.componentRef.setInput('status', status);
    fixture.detectChanges();

    return fixture.nativeElement as HTMLElement;
  }

  it('renders all eight status filter options', () => {
    const page = render();

    expect(page.querySelectorAll('select option'))
      .toHaveLength(8);
  });

  it('emits a valid status filter change', () => {
    const page = render();
    const callback = vi.fn();

    component.statusChange.subscribe(callback);

    const select = page.querySelector('select')!;
    select.value = 'draft';
    select.dispatchEvent(new Event('change'));

    expect(callback).toHaveBeenCalledOnce();
    expect(callback).toHaveBeenCalledWith('draft');
  });

  it('does not emit unchanged or unsupported filters', () => {
    const page = render();
    const callback = vi.fn();

    component.statusChange.subscribe(callback);

    const select = page.querySelector('select')!;

    select.value = 'all';
    select.dispatchEvent(new Event('change'));

    select.value = 'unsupported';
    select.dispatchEvent(new Event('change'));

    expect(callback).not.toHaveBeenCalled();
  });

  it('emits the correct previous and next page numbers', () => {
    const page = render(2, 3);
    const callback = vi.fn();

    component.pageChange.subscribe(callback);

    const buttons = page.querySelectorAll('button');

    buttons[0].click();
    buttons[1].click();

    expect(callback).toHaveBeenNthCalledWith(1, 1);
    expect(callback).toHaveBeenNthCalledWith(2, 3);
    expect(callback).toHaveBeenCalledTimes(2);
  });

  it('disables navigation at the first and last pages', () => {
    const first = render(1, 3);
    expect(first.querySelectorAll('button')[0].disabled).toBe(true);
    expect(first.querySelectorAll('button')[1].disabled).toBe(false);

    const last = render(3, 3);
    expect(last.querySelectorAll('button')[0].disabled).toBe(false);
    expect(last.querySelectorAll('button')[1].disabled).toBe(true);
  });

  it('disables controls and prevents events during loading', () => {
    const page = render(2, 3, true);
    const pageCallback = vi.fn();
    const statusCallback = vi.fn();

    component.pageChange.subscribe(pageCallback);
    component.statusChange.subscribe(statusCallback);

    const select = page.querySelector('select')!;
    const buttons = page.querySelectorAll('button');

    expect(select.disabled).toBe(true);
    expect(buttons[0].disabled).toBe(true);
    expect(buttons[1].disabled).toBe(true);

    select.value = 'draft';
    select.dispatchEvent(new Event('change'));
    buttons[0].click();
    buttons[1].click();

    expect(pageCallback).not.toHaveBeenCalled();
    expect(statusCallback).not.toHaveBeenCalled();
  });

  it('does not display pagination when no pages exist', () => {
    const page = render(1, 0);

    expect(page.querySelector('nav')).toBeNull();
    expect(page.querySelector('select')).not.toBeNull();
  });

  it('reflects the current page and selected status', () => {
    const page = render(2, 5, false, 'collected');

    expect(page.textContent).toContain('Page 2 of 5');
    expect(page.querySelector('select')?.value)
      .toBe('collected');
  });
});
