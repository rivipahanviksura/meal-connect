import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, throwError } from 'rxjs';
import { Api } from './api';
import {
  AdminDecisionResponse,
  ApiFieldError,
  BackendDocumentType,
  DecisionRequestPayload,
  MyApplicationsResponse,
  OrganizationApplicationDetail,
  OrganizationApplicationDetailResponse,
} from '../models/navigation-account';

export interface NormalizedApiError {
  originalError: unknown;
  message: string;
  code?: string;
  fields: ApiFieldError[];
}

@Injectable({
  providedIn: 'root',
})
export class OrganizationVerificationService {
  private readonly api = inject(Api);

  private getAuthRequestOptions(): { headers?: Record<string, string> } | null {
    const token = this.resolveAccessToken();
    if (!token) {
      return null;
    }

    return {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    };
  }

  private resolveAccessToken(): string {
    if (typeof window === 'undefined') {
      return '';
    }

    const storageKeys = [
      'access_token',
      'accessToken',
      'token',
      'auth_token',
      'authToken',
    ];

    for (const key of storageKeys) {
      const localValue = window.localStorage?.getItem(key)?.trim();
      if (localValue) {
        return localValue.replace(/^Bearer\s+/i, '');
      }

      const sessionValue = window.sessionStorage?.getItem(key)?.trim();
      if (sessionValue) {
        return sessionValue.replace(/^Bearer\s+/i, '');
      }
    }

    return '';
  }

  private missingTokenError(): Observable<never> {
    return throwError(() => new Error('Missing authentication access token.'));
  }

  private normalizeApiError(
    err: unknown,
    fallbackMessage: string
  ): Observable<never> {
    const backendError = (
      err as {
        error?: {
          message?: string;
          code?: string;
          fields?: ApiFieldError[];
        };
        message?: string;
      }
    )?.error;

    const fields = Array.isArray(backendError?.fields)
      ? backendError.fields.filter(
        (item): item is ApiFieldError =>
          Boolean(item) &&
          typeof item.field === 'string' &&
          typeof item.message === 'string' &&
          typeof item.code === 'string'
      )
      : [];

    const normalizedError: NormalizedApiError = {
      originalError: err,
      message:
        backendError?.message ||
        (err as { message?: string })?.message ||
        fallbackMessage,
      code: backendError?.code,
      fields,
    };

    return throwError(() => normalizedError);
  }

  getMyApplications(): Observable<MyApplicationsResponse> {
    const options = this.getAuthRequestOptions();
    if (!options) {
      return this.missingTokenError();
    }

    return this.api
      .get<MyApplicationsResponse>('/organization-applications/me', options)
      .pipe(
        catchError((err) =>
          this.normalizeApiError(err, 'Failed to load organization applications.')
        )
      );
  }

  uploadDocument(
    applicationId: number | string,
    file: File,
    documentType: BackendDocumentType
  ): Observable<unknown> {
    const options = this.getAuthRequestOptions();
    if (!options) {
      return this.missingTokenError();
    }

    const formData = new FormData();
    formData.append('file', file);
    formData.append('document_type', documentType);

    return this.api
      .post(
        `/organization-applications/${applicationId}/documents`,
        formData,
        options
      )
      .pipe(
        catchError((err) =>
          this.normalizeApiError(err, 'Failed to upload verification document.')
        )
      );
  }

  resubmitApplication(
    applicationId: number | string
  ): Observable<unknown> {
    const options = this.getAuthRequestOptions();
    if (!options) {
      return this.missingTokenError();
    }

    return this.api
      .post(
        `/organization-applications/${applicationId}/resubmit`,
        {},
        options
      )
      .pipe(
        catchError((err) =>
          this.normalizeApiError(err, 'Failed to resubmit application.')
        )
      );
  }

  getApplicationById(
    applicationId: number | string
  ): Observable<OrganizationApplicationDetail> {
    const options = this.getAuthRequestOptions();
    if (!options) {
      return this.missingTokenError();
    }

    return this.api
      .get<OrganizationApplicationDetailResponse>(
        `/admin/organization-applications/${applicationId}`,
        options
      )
      .pipe(
        map((res) => {
          const detail = res?.data;
          return {
            ...detail,
            verification_status: detail?.status ?? detail?.verification_status ?? '',
            documents: detail?.documents ?? [],
            status_history: detail?.status_history ?? [],
            reviews: detail?.reviews ?? [],
          };
        }),
        catchError((err) =>
          this.normalizeApiError(err, 'Failed to load application details.')
        )
      );
  }

  submitDecision(
    applicationId: number | string,
    payload: DecisionRequestPayload
  ): Observable<AdminDecisionResponse> {
    const options = this.getAuthRequestOptions();
    if (!options) {
      return this.missingTokenError();
    }

    const normalizedPayload: DecisionRequestPayload = {
      decision: payload.decision,
      review_note: payload.review_note.trim(),
    };

    return this.api
      .post<AdminDecisionResponse>(
        `/admin/organization-applications/${applicationId}/decision`,
        normalizedPayload,
        options
      )
      .pipe(
        map((res) => ({
          ...res,
          data: {
            ...res?.data,
            status: res?.data?.status ?? '',
          },
        })),
        catchError((err) =>
          this.normalizeApiError(err, 'Failed to submit verification decision.')
        )
      );
  }
}
