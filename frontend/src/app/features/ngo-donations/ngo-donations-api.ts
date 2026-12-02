import { Injectable, inject } from '@angular/core';

import { Api } from '../../core/services/api';

export interface NgoDonationListItem {
  donation_id: number;
  title: string;
  category: string;
  remaining_quantity: string;
  quantity_unit: string;
  pickup_city: string;
  pickup_address: string;
  pickup_deadline: string;
  status: 'available' | 'partially_allocated';
}

export interface NgoDonationPage {
  data: NgoDonationListItem[];
  pagination: {
    page: number;
    page_size: number;
    total_items: number;
    total_pages: number;
  };
}

@Injectable({ providedIn: 'root' })
export class NgoDonationsApi {
  private readonly api = inject(Api);

  list(accessToken: string, page: number) {
    const query = new URLSearchParams({ page: String(page) });

    return this.api.get<NgoDonationPage>(`donations?${query}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  }
}
