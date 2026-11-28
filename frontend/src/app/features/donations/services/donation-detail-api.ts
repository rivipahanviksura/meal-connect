import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import {
  DonationDetail,
  DonationDetailApiResponse,
  mapDonationDetailFromApi
} from '../models/donation-detail.model';

export interface Dec02FieldError {
  field: string;
  message: string;
  code: string;
}

export interface Dec02ErrorBody {
  error?: {
    code?: string;
    message?: string;
    fields?: Dec02FieldError[];
  };
}

export interface ApiErrorState {
  status: number;
  code?: string;
  title: string;
  message: string;
  fields?: Dec02FieldError[];
}

@Injectable({ providedIn: 'root' })
export class DonationDetailApi {
  private http = inject(HttpClient);
  private readonly apiUrl = '/api/v1/donations';

  getDonationById(id: string): Observable<DonationDetail> {
    return this.http
      .get<DonationDetailApiResponse>(`${this.apiUrl}/${encodeURIComponent(id)}`)
      .pipe(
        map((response) => mapDonationDetailFromApi(response.data)),
        catchError((error: HttpErrorResponse) => this.handleError(error))
      );
  }

  claimDonation(id: string, notes: string): Observable<{ claimReference: string }> {
    return this.http.post<{ claimReference: string }>(`${this.apiUrl}/${id}/claim`, { notes }).pipe(
      catchError((error: HttpErrorResponse) => this.handleError(error))
    );
  }

  private handleError(error: HttpErrorResponse): Observable<never> {
    const errorBody = (
      error.error && typeof error.error === 'object' ? error.error : {}
    ) as Dec02ErrorBody;
    const envelope = errorBody.error;
    const fields = Array.isArray(envelope?.fields) ? envelope.fields : [];

    let errorState: ApiErrorState = {
      status: error.status || 500,
      code: envelope?.code || 'UNEXPECTED_ERROR',
      title: 'Unexpected Error',
      message: envelope?.message || 'Something went wrong while loading the donation details.',
      fields
    };

    if (error.status === 401) {
      errorState = {
        status: 401,
        code: envelope?.code || 'AUTH_REQUIRED',
        title: 'Authentication Required',
        message:
          envelope?.message ||
          'Your session has expired. Please sign in again to view this listing.',
        fields
      };
    } else if (error.status === 403) {
      errorState = {
        status: 403,
        code: envelope?.code || 'FORBIDDEN',
        title: 'Access Restricted',
        message:
          envelope?.message ||
          'Your organization does not have permission to view this donation record.',
        fields
      };
    } else if (error.status === 404 || error.status === 410) {
      errorState = {
        status: error.status,
        code: envelope?.code || (error.status === 410 ? 'GONE' : 'NOT_FOUND'),
        title: 'Listing Unavailable',
        message:
          envelope?.message ||
          'This donation has either been removed, expired, or already claimed.',
        fields
      };
    }

    return throwError(() => errorState);
  }
}
