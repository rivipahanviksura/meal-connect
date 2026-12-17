import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, defer, throwError } from 'rxjs';

import {
  NavigationSessionService,
} from '../../../core/services/navigation-session';

import {
  DonationOwnerResponse,
  DonationOwnerActionAvailability,
  DonationOwnerUpdate,
  DonationOwnerCancellation,
} from '../models/donation-owner-actions.model';

export interface DonationOrganizationSummary {
  organization_id: number;
  name: string;
  type: 'restaurant' | 'bakery';
}

export interface DonationOwnerDetailResponse
  extends DonationOwnerResponse {
  organization?: DonationOrganizationSummary;
  owner_actions: DonationOwnerActionAvailability;
}

@Injectable({
  providedIn: 'root',
})
export class DonationOwnerApiService {
  private readonly http = inject(HttpClient);
  private readonly session = inject(NavigationSessionService);

  private readonly baseUrl = '/api/v1/donations';

  getDonationDetails(
    donationId: number,
  ): Observable<DonationOwnerDetailResponse> {
    return this.authenticatedRequest(
      donationId,
      (url, headers) =>
        this.http.get<DonationOwnerDetailResponse>(
          url,
          { headers },
        ),
    );
  }

  updateDonation(
    donationId: number,
    payload: DonationOwnerUpdate,
  ): Observable<DonationOwnerResponse> {
    return this.authenticatedRequest(
      donationId,
      (url, headers) =>
        this.http.patch<DonationOwnerResponse>(
          url,
          payload,
          { headers },
        ),
    );
  }

  cancelDonation(
    donationId: number,
    payload: DonationOwnerCancellation = {},
  ): Observable<DonationOwnerResponse> {
    return this.authenticatedRequest(
      donationId,
      (url, headers) =>
        this.http.post<DonationOwnerResponse>(
          `${url}/cancel`,
          payload,
          { headers },
        ),
    );
  }

  private authenticatedRequest<T>(
    donationId: number,
    request: (
      url: string,
      headers: Record<string, string>,
    ) => Observable<T>,
  ): Observable<T> {
    return defer(() => {
      if (
        !Number.isSafeInteger(donationId) ||
        donationId <= 0
      ) {
        return throwError(
          () => new Error('Invalid donation ID.'),
        );
      }

      if (this.session.expireSessionIfNeeded()) {
        return throwError(
          () => new Error('Your session has expired.'),
        );
      }

      const token = this.session.accessToken();

      if (!token || !this.session.isAuthenticated()) {
        return throwError(
          () => new Error('Authentication required.'),
        );
      }

      return request(
        `${this.baseUrl}/${donationId}`,
        {
          Authorization: `Bearer ${token}`,
        },
      );
    });
  }
}
