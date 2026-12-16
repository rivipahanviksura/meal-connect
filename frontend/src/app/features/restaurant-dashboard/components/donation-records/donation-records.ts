import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { DatePipe } from '@angular/common';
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
  imports: [DatePipe, RouterLink],
  templateUrl: './donation-records.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DonationRecords {
  readonly records = input.required<readonly DonationRecord[]>();

  protected readonly statusLabels = DONATION_STATUS_LABELS;

  protected statusClass(status: DonationStatus): string {
    switch (status) {
      case 'available':
      case 'collected':
        return 'mc-status--success';

      case 'partially_allocated':
        return 'mc-status--pending';

      case 'expired':
        return 'mc-status--expired';

      case 'cancelled':
        return 'mc-status--error';

      default:
        return 'mc-status--info';
    }
  }
}
