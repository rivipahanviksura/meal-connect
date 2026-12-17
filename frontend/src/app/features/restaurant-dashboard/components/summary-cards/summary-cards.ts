import {
  ChangeDetectionStrategy,
  Component,
  input,
} from '@angular/core';

export interface DashboardMetric {
  key: string;
  label: string;
  value: number;
}

@Component({
  selector: 'app-restaurant-summary-cards',
  standalone: true,
  templateUrl: './summary-cards.html',
  styleUrl: './summary-cards.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SummaryCards {
  readonly metrics = input.required<readonly DashboardMetric[]>();
}
