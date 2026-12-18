import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import {
  DONATION_STATUS_FILTERS,
  type DonationStatusFilter,
} from '../../models/donation-status-filter';

@Component({
  selector: 'app-donation-list-controls',
  standalone: true,
  templateUrl: './donation-list-controls.html',
  styleUrl: './donation-list-controls.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DonationListControls {
  readonly status = input.required<DonationStatusFilter>();
  readonly page = input.required<number>();
  readonly totalPages = input.required<number>();
  readonly disabled = input(false);

  readonly statusChange = output<DonationStatusFilter>();
  readonly pageChange = output<number>();

  protected readonly filters = DONATION_STATUS_FILTERS;

  protected changeStatus(event: Event): void {
    if (this.disabled()) {
      return;
    }

    const value = (event.target as HTMLSelectElement).value;
    const filter = this.filters.find(item => item.value === value);

    if (filter && filter.value !== this.status()) {
      this.statusChange.emit(filter.value);
    }
  }

  protected requestPage(page: number): void {
    if (
      this.disabled() ||
      !Number.isSafeInteger(page) ||
      page < 1 ||
      page > this.totalPages() ||
      page === this.page()
    ) {
      return;
    }

    this.pageChange.emit(page);
  }
}
