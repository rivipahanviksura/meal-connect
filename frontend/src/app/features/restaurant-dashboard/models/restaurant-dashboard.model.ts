import type {
  DonationStatus,
} from '../../donations/models/donation';

import type {
  DonationRecord,
} from '../components/donation-records/donation-records';

export type RestaurantDonationStatistics = Readonly<
  Record<DonationStatus | 'total', number>
>;

export interface RestaurantDashboardResponse {
  data: RestaurantDonationStatistics;
}

export interface RestaurantDonationRecord extends DonationRecord {
  organization_id: number;
  allocated_quantity: string | number;
  created_at: string;
  updated_at: string;
}

export interface RestaurantPagination {
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
}

export interface RestaurantDonationListResponse {
  data: RestaurantDonationRecord[];
  pagination: RestaurantPagination;
}
