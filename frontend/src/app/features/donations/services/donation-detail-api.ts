import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import {
  DonationDetail,
  DonationDetailResponse,
  mapDonationDetailFromApi,
} from '../models/donation-detail.model';
import { NavigationSessionService } from '../../../core/services/navigation-session';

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
  private readonly http = inject(HttpClient);
  private readonly sessionService = inject(NavigationSessionService);
  private readonly apiUrl = '/api/v1/donations';

  getDonationById(id: string): Observable<DonationDetail> {
    if (this.sessionService.expireSessionIfNeeded()) {
      return throwError(() =>
        this.buildUnauthorizedError('Your session has expired. Please sign in again.')
      );
    }

    const token = this.sessionService.accessToken();
    const headers = token
      ? new HttpHeaders({ Authorization: `Bearer ${token}` })
      : new HttpHeaders();

    return this.http
      .get<DonationDetailResponse>(`${this.apiUrl}/${encodeURIComponent(id)}`, { headers })
      .pipe(
        map((response) => mapDonationDetailFromApi(response.data)),
        catchError((error: HttpErrorResponse) => this.handleError(error))
      );
  }

  private buildUnauthorizedError(message: string): ApiErrorState {
    return {
      status: 401,
      code: 'AUTH_REQUIRED',
      title: 'Authentication Required',
      message,
      fields: [],
    };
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
      fields,
    };

    if (error.status === 401) {
      this.sessionService.clear();
      errorState = this.buildUnauthorizedError(
        envelope?.message ||
        'Your session has expired. Please sign in again to view this listing.'
      );
    } else if (error.status === 403) {
      errorState = {
        status: 403,
        code: envelope?.code || 'FORBIDDEN',
        title: 'Access Restricted',
        message:
          envelope?.message ||
          'Your account does not have permission to view this donation record.',
        fields,
      };
    } else if (error.status === 404 || error.status === 410) {
      errorState = {
        status: error.status,
        code: envelope?.code || (error.status === 410 ? 'GONE' : 'NOT_FOUND'),
        title: 'Listing Unavailable',
        message:
          envelope?.message ||
          'This donation is unavailable, expired, or has been removed.',
        fields,
      };
    }

    return throwError(() => errorState);
  }
}
