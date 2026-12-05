import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { Api } from '../../../core/services/api';
import type {
  DonationPayload,
  DonationResponse,
} from '../models/donation';

@Injectable({ providedIn: 'root' })
export class DonationApi {
  private readonly api = inject(Api);

  createDraft(
    payload: DonationPayload,
    accessToken: string,
  ): Observable<DonationResponse> {
    return this.api.post<DonationResponse>(
      'donations',
      payload,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );
  }

  publish(
    donationId: number,
    accessToken: string,
  ): Observable<DonationResponse> {
    return this.api.post<DonationResponse>(
      `donations/${donationId}/publish`,
      {},
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );
  }
}
