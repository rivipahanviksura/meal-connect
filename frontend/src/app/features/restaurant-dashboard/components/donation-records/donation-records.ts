import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { DatePipe, TitleCasePipe } from '@angular/common';
import { RouterLink } from '@angular/router';

import type {
  Donation,
  DonationStatus,
} from '../../../donations/models/donation';

import {
  DONATION_STATUS_LABELS,
} from '../../models/donation-status-filter';

export type DonationRecord = Pick<
  Donation,
  | 'donation_id'
  | 'title'
  | 'category'
  | 'total_quantity'
  | 'quantity_unit'
  | 'status'
  | 'pickup_deadline'
>;

@Component({
  selector: 'app-donation-records',
  standalone: true,
  imports: [DatePipe, TitleCasePipe, RouterLink],
  templateUrl: './donation-records.html',
  styleUrl: './donation-records.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DonationRecords {
  readonly records = input.required<readonly DonationRecord[]>();

  protected readonly statusLabels = DONATION_STATUS_LABELS;

  private readonly destroyRef = inject(DestroyRef);
  private readonly currentTime = signal(Date.now());

  constructor() {
    const timer = setInterval(() => {
      this.currentTime.set(Date.now());
    }, 1000);

    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  protected isUnavailable(donation: DonationRecord): boolean {
    if (donation.status === 'expired') {
      return true;
    }

    const activeStatuses: DonationStatus[] = [
      'available',
      'partially_allocated',
      'fully_allocated',
    ];

    if (!activeStatuses.includes(donation.status)) {
      return false;
    }

    const deadline = Date.parse(donation.pickup_deadline);

    return Number.isFinite(deadline) &&
      this.currentTime() >= deadline;
  }

  protected statusLabel(donation: DonationRecord): string {
    return this.isUnavailable(donation)
      ? 'Unavailable'
      : this.statusLabels[donation.status];
  }

  protected statusClass(donation: DonationRecord): string {
    if (this.isUnavailable(donation)) {
      return 'mc-status--error';
    }

    switch (donation.status) {
      case 'available':
      case 'collected':
        return 'mc-status--success';

      case 'partially_allocated':
        return 'mc-status--pending';

      case 'expired':
        return 'mc-status--expired';

      case 'cancelled':
        return 'mc-status--error mc-status--cancelled';

      default:
        return 'mc-status--info';
    }
  }
}
