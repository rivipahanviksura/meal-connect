import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import type {
  ApiErrorEnvelope,
  ApiFieldError,
  CreateDonationRequest,
  DonationDetailResponse,
  DonationResponse,
  UpdateDonationRequest,
} from '../models/donation';

function isApiFieldError(value: unknown): value is ApiFieldError {
  return (
    typeof value === 'object' &&
    value !== null &&
    'field' in value &&
    typeof value.field === 'string' &&
    'message' in value &&
    typeof value.message === 'string' &&
    'code' in value &&
    typeof value.code === 'string'
  );
}

export function parseDonationApiError(error: unknown): ApiErrorEnvelope | null {
  if (!(error instanceof HttpErrorResponse)) {
    return null;
  }

  const body = error.error;

  if (
    typeof body !== 'object' ||
    body === null ||
    !('error' in body) ||
    typeof body.error !== 'object' ||
    body.error === null
  ) {
    return null;
  }

  const apiError = body.error;

  if (
    !('code' in apiError) ||
    typeof apiError.code !== 'string' ||
    !('message' in apiError) ||
    typeof apiError.message !== 'string' ||
    !('fields' in apiError) ||
    !Array.isArray(apiError.fields)
  ) {
    return null;
  }

  return {
    error: {
      code: apiError.code,
      message: apiError.message,
      fields: apiError.fields.filter(isApiFieldError),
    },
  };
}

export function donationApiErrorMessage(error: unknown, fallback: string): string {
  const apiError = parseDonationApiError(error);

  if (apiError?.error.message.trim()) {
    return apiError.error.message.trim();
  }

  if (error instanceof HttpErrorResponse) {
    if (error.status === 0) {
      return 'Unable to reach Meal Connect. Check your connection and try again.';
    }

    if (error.status === 401) {
      return 'Your session has expired. Please log in again.';
    }

    if (error.status === 403) {
      return 'Your account is not permitted to manage donations for this organization.';
    }

    if (error.status === 404) {
      return 'The saved donation could not be found.';
    }
  }

  return fallback;
}

@Injectable({ providedIn: 'root' })
export class DonationApi {
  private readonly http = inject(HttpClient);
  private readonly donationsUrl = '/api/v1/donations';

  createDonation(
    request: CreateDonationRequest,
    accessToken: string,
  ): Observable<DonationResponse> {
    return this.http.post<DonationResponse>(this.donationsUrl, request, {
      headers: this.authorizationHeaders(accessToken),
    });
  }

  updateDonation(
    donationId: number,
    request: UpdateDonationRequest,
    accessToken: string,
  ): Observable<DonationResponse> {
    return this.http.patch<DonationResponse>(`${this.donationsUrl}/${donationId}`, request, {
      headers: this.authorizationHeaders(accessToken),
    });
  }

  getDonation(donationId: number, accessToken: string): Observable<DonationDetailResponse> {
    return this.http.get<DonationDetailResponse>(`${this.donationsUrl}/${donationId}`, {
      headers: this.authorizationHeaders(accessToken),
    });
  }

  publishDonation(donationId: number, accessToken: string): Observable<DonationResponse> {
    return this.http.post<DonationResponse>(
      `${this.donationsUrl}/${donationId}/publish`,
      {},
      { headers: this.authorizationHeaders(accessToken) },
    );
  }

  private authorizationHeaders(accessToken: string): Record<string, string> {
    return {
      Authorization: `Bearer ${accessToken}`,
    };
  }
}
