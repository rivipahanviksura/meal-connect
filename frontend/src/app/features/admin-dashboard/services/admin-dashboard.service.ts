import { HttpClient, HttpErrorResponse, HttpHeaders, HttpParams } from '@angular/common/http';

import { inject, Injectable } from '@angular/core';

import { catchError, defer, map, Observable, throwError } from 'rxjs';

import { NavigationSessionService } from '../../../core/services/navigation-session';
import {
  AdminAccountStatusUpdate,
  AdminApplicationDetail,
  AdminApplicationQueueResponse,
  AdminDataResponse,
  AdminDecisionData,
  AdminDecisionPayload,
  validDecisionNote,
  AdminDocumentReviewData,
  AdminDocumentReviewPayload,
  AdminDonationQuery,
  AdminDonationRecord,
  AdminHistoryQuery,
  AdminHistoryRecord,
  AdminListResponse,
  AdminOrganizationQuery,
  AdminOrganizationRecord,
  AdminOrgType,
  AdminOverviewData,
  AdminRequestQuery,
  AdminRequestRecord,
  AdminUserQuery,
  AdminUserRecord,
  AdminVerificationStatus,
} from '../models/admin-dashboard.models';

@Injectable({ providedIn: 'root' })
export class AdminDashboardService {
  private readonly http = inject(HttpClient);
  private readonly session = inject(NavigationSessionService);
  private readonly baseUrl = '/api/v1/admin/organization-applications';
  private readonly adminBaseUrl = '/api/v1/admin';

  getApplications(
    status: AdminVerificationStatus = 'pending',
    organizationType: AdminOrgType | '' = '',
    page = 1,
    pageSize = 20,
  ): Observable<AdminApplicationQueueResponse> {
    if (
      !Number.isSafeInteger(page) ||
      page < 1 ||
      !Number.isSafeInteger(pageSize) ||
      pageSize < 1 ||
      pageSize > 100
    ) {
      return throwError(() => new Error('Invalid application queue pagination.'));
    }

    let params = new HttpParams()
      .set('status', status)
      .set('page', page.toString())
      .set('page_size', pageSize.toString());

    if (organizationType) {
      params = params.set('organization_type', organizationType);
    }

    return this.authenticatedRequest((headers) =>
      this.http
        .get<AdminApplicationQueueResponse>(this.baseUrl, { headers, params })
        .pipe(catchError((err: HttpErrorResponse) => this.handleError(err))),
    );
  }

  getApplicationDetail(applicationId: number): Observable<AdminApplicationDetail> {
    return this.authenticatedRequest((headers) =>
      this.http
        .get<{ data: AdminApplicationDetail }>(`${this.baseUrl}/${applicationId}`, { headers })
        .pipe(
          map((res) => res.data),
          catchError((err: HttpErrorResponse) => this.handleError(err)),
        ),
    );
  }

  submitDecision(
    applicationId: number,
    payload: AdminDecisionPayload,
  ): Observable<AdminDecisionData> {
    const note = payload.review_note?.trim() ?? '';

    if (!Number.isSafeInteger(applicationId) || applicationId <= 0) {
      return throwError(() => new Error('Invalid application ID.'));
    }

    if (
      payload.decision !== 'approved' &&
      payload.decision !== 'rejected' &&
      payload.decision !== 'request_corrections'
    ) {
      return throwError(() => new Error('Invalid application decision.'));
    }

    if (!validDecisionNote(payload.decision, note)) {
      return throwError(() => new Error('Review note must be between 10 and 2000 characters.'));
    }

    return this.authenticatedRequest((headers) =>
      this.http
        .post<AdminDataResponse<AdminDecisionData>>(
          `${this.baseUrl}/${applicationId}/decision`,
          {
            decision: payload.decision,
            ...(note ? { review_note: note } : {}),
          },
          { headers },
        )
        .pipe(
          map((response) => response.data),
          catchError((err: HttpErrorResponse) => this.handleError(err)),
        ),
    );
  }

  downloadDocument(applicationId: number, documentId: number): Observable<Blob> {
    return this.authenticatedRequest((headers) =>
      this.http
        .get(`${this.baseUrl}/${applicationId}/documents/${documentId}`, {
          headers,
          responseType: 'blob',
        })
        .pipe(catchError((err: HttpErrorResponse) => this.handleError(err))),
    );
  }

  reviewDocument(
    applicationId: number,
    documentId: number,
    payload: AdminDocumentReviewPayload,
  ): Observable<AdminDocumentReviewData> {
    const note = payload.review_note.trim();

    if (!Number.isSafeInteger(applicationId) || applicationId <= 0) {
      return throwError(() => new Error('Invalid application ID.'));
    }

    if (!Number.isSafeInteger(documentId) || documentId <= 0) {
      return throwError(() => new Error('Invalid document ID.'));
    }

    if (payload.decision !== 'approved' && payload.decision !== 'rejected') {
      return throwError(() => new Error('Invalid document review decision.'));
    }

    if (note.length < 10 || note.length > 2000) {
      return throwError(() => new Error('Review note must be between 10 and 2000 characters.'));
    }

    return this.authenticatedRequest((headers) =>
      this.http
        .post<AdminDataResponse<AdminDocumentReviewData>>(
          `${this.baseUrl}/${applicationId}/documents/${documentId}/review`,
          {
            decision: payload.decision,
            review_note: note,
          },
          { headers },
        )
        .pipe(
          map((response) => response.data),
          catchError((err: HttpErrorResponse) => this.handleError(err)),
        ),
    );
  }

  getOverview(): Observable<AdminOverviewData> {
    return this.authenticatedRequest((headers) =>
      this.http
        .get<AdminDataResponse<AdminOverviewData>>(`${this.adminBaseUrl}/overview`, { headers })
        .pipe(
          map((response) => response.data),
          catchError((err: HttpErrorResponse) => this.handleError(err)),
        ),
    );
  }

  getUsers(query: AdminUserQuery = {}): Observable<AdminListResponse<AdminUserRecord>> {
    const params = this.buildQueryParams(query);

    return this.authenticatedRequest((headers) =>
      this.http
        .get<AdminListResponse<AdminUserRecord>>(`${this.adminBaseUrl}/users`, { headers, params })
        .pipe(catchError((err: HttpErrorResponse) => this.handleError(err))),
    );
  }

  updateAccountStatus(
    accountId: number,
    payload: AdminAccountStatusUpdate,
  ): Observable<AdminUserRecord> {
    const reason = payload.reason.trim();

    if (!Number.isSafeInteger(accountId) || accountId <= 0) {
      return throwError(() => new Error('Invalid account ID.'));
    }

    if (payload.account_status !== 'active' && payload.account_status !== 'suspended') {
      return throwError(() => new Error('Invalid account status.'));
    }

    if (reason.length < 10 || reason.length > 2000) {
      return throwError(
        () => new Error('Moderation reason must be between 10 and 2000 characters.'),
      );
    }

    return this.authenticatedRequest((headers) =>
      this.http
        .patch<AdminDataResponse<AdminUserRecord>>(
          `${this.adminBaseUrl}/accounts/${accountId}/status`,
          {
            account_status: payload.account_status,
            reason,
          },
          { headers },
        )
        .pipe(
          map((response) => response.data),
          catchError((err: HttpErrorResponse) => this.handleError(err)),
        ),
    );
  }

  getOrganizations(
    query: AdminOrganizationQuery = {},
  ): Observable<AdminListResponse<AdminOrganizationRecord>> {
    const params = this.buildQueryParams(query);

    return this.authenticatedRequest((headers) =>
      this.http
        .get<AdminListResponse<AdminOrganizationRecord>>(`${this.adminBaseUrl}/organizations`, {
          headers,
          params,
        })
        .pipe(catchError((err: HttpErrorResponse) => this.handleError(err))),
    );
  }

  getDonationRecords(
    query: AdminDonationQuery = {},
  ): Observable<AdminListResponse<AdminDonationRecord>> {
    const params = this.buildQueryParams(query);

    return this.authenticatedRequest((headers) =>
      this.http
        .get<AdminListResponse<AdminDonationRecord>>(`${this.adminBaseUrl}/donations`, {
          headers,
          params,
        })
        .pipe(catchError((err: HttpErrorResponse) => this.handleError(err))),
    );
  }

  getRequestRecords(
    query: AdminRequestQuery = {},
  ): Observable<AdminListResponse<AdminRequestRecord>> {
    const params = this.buildQueryParams(query);

    return this.authenticatedRequest((headers) =>
      this.http
        .get<AdminListResponse<AdminRequestRecord>>(`${this.adminBaseUrl}/requests`, {
          headers,
          params,
        })
        .pipe(catchError((err: HttpErrorResponse) => this.handleError(err))),
    );
  }

  getHistory(
    query: AdminHistoryQuery = {},
  ): Observable<AdminListResponse<AdminHistoryRecord>> {

    const params = this.buildQueryParams(query);

    return this.authenticatedRequest((headers) =>
      this.http
        .get<AdminListResponse<AdminHistoryRecord>>(
          `${this.adminBaseUrl}/history`,
          { headers, params },
        )
        .pipe(
          catchError((err: HttpErrorResponse) =>
            this.handleError(err),
          ),
        ),
    );
  }

  private buildQueryParams(query: object): HttpParams {
    let params = new HttpParams().set('page', '1').set('page_size', '20');

    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null) {
        continue;
      }

      if (typeof value === 'string') {
        const trimmedValue = value.trim();

        if (!trimmedValue) {
          continue;
        }

        params = params.set(key, trimmedValue);
      } else {
        params = params.set(key, String(value));
      }
    }

    return params;
  }

  private authenticatedRequest<T>(request: (headers: HttpHeaders) => Observable<T>): Observable<T> {
    return defer(() => {
      if (this.session.expireSessionIfNeeded() || !this.session.isAdmin()) {
        return throwError(() => new Error('An active administrator session is required.'));
      }

      const token = this.session.accessToken();

      if (!token?.trim()) {
        return throwError(() => new Error('Authentication is required.'));
      }

      const headers = new HttpHeaders({
        Authorization: `Bearer ${token}`,
      });

      return request(headers);
    });
  }

  private handleError(error: HttpErrorResponse): Observable<never> {
    const body = error.error;

    const errorCode = body?.error?.code ?? (typeof body?.detail === 'string' ? body.detail : null);

    const messages: Record<string, string> = {
      NOT_FOUND: 'The requested record was not found.',
      FORBIDDEN: 'You are not authorized to perform this action.',
      INVALID_STATE_TRANSITION: 'This account status transition is not allowed.',
    };

    const backendMessage = body?.error?.message;

    let message = 'Request failed. Please try again.';

    if (
      typeof errorCode === 'string' &&
      Object.prototype.hasOwnProperty.call(messages, errorCode)
    ) {
      message = messages[errorCode];
    } else if (typeof backendMessage === 'string' && backendMessage.trim()) {
      message = backendMessage;
    } else if (error.status === 401) {
      message = 'Your session is invalid or has expired.';
    } else if (error.status === 403) {
      message = 'Access denied.';
    } else if (error.status === 404) {
      message = 'The requested record was not found.';
    } else if (error.status === 409) {
      message = 'This operation conflicts with the current record status.';
    } else if (error.status === 422) {
      message = 'Please check the submitted information.';
    }

    return throwError(() => new Error(message));
  }
}
