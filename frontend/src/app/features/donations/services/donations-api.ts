import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { Api } from '../../../core/services/api';

export type DonationLifecycleStatus =
  | 'draft'
  | 'available'
  | 'partially_allocated'
  | 'fully_allocated'
  | 'collected'
  | 'expired'
  | 'cancelled';

/**
 * POST /api/v1/donations request body (backend `DonationCreate`).
 *
 * `organization_id` is intentionally omitted: the backend resolves the
 * organization from the authenticated membership and rejects any
 * client-supplied identifier that does not match it.
 *
 * Datetimes must be timezone-aware ISO 8601 strings (UTC `Z`).
 * Optional text fields are sent as `null` when the user left them blank.
 */
export interface CreateDonationRequest {
  status: 'draft' | 'available';
  title: string;
  category: string;
  description: string | null;
  total_quantity: number;
  quantity_unit: string;
  allergen_info: string | null;
  storage_instructions: string | null;
  prepared_at: string | null;
  available_from: string;
  pickup_deadline: string;
  pickup_address: string;
  pickup_city: string;
}

export interface DonationRecord {
  donation_id: number;
  organization_id: number;
  title: string;
  category: string;
  description: string | null;
  total_quantity: number | string;
  allocated_quantity: number | string;
  quantity_unit: string;
  allergen_info: string | null;
  storage_instructions: string | null;
  prepared_at: string | null;
  available_from: string;
  pickup_deadline: string;
  pickup_address: string;
  pickup_city: string;
  status: DonationLifecycleStatus;
  created_at: string;
  updated_at: string;
}

export interface DonationResponse {
  data: DonationRecord;
}

@Injectable({ providedIn: 'root' })
export class DonationsApi {
  private readonly api = inject(Api);

  /** POST /api/v1/donations */
  createDonation(
    request: CreateDonationRequest,
    accessToken: string,
  ): Observable<DonationResponse> {
    return this.api.post<DonationResponse>('donations', request, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  }

  /** POST /api/v1/donations/{donation_id}/publish (MEAL-226) */
  publishDonation(donationId: number, accessToken: string): Observable<DonationResponse> {
    return this.api.post<DonationResponse>(
      `donations/${donationId}/publish`,
      {},
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
  }
}
