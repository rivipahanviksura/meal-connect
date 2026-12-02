import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, switchMap, throwError } from 'rxjs';
import { Api } from './api';
import { NavigationSessionService } from './navigation-session';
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
  status?: number;
  message: string;
  code?: string;
  fields: ApiFieldError[];
}

@Injectable({
  providedIn: 'root',
})
export class OrganizationVerificationService {
  private readonly api = inject(Api);
  private readonly sessionService = inject(NavigationSessionService);

  private getAuthRequestOptions(): { headers?: Record<string, string> } | null {
    if (this.sessionService.expireSessionIfNeeded()) {
      return null;
    }

    const token = this.sessionService.accessToken()?.trim();
    if (!token) {
      return null;
    }

    const normalizedToken = token.replace(/^Bearer\s+/i, '');
    return {
      headers: {
        Authorization: `Bearer ${normalizedToken}`,
      },
    };
  }

  private missingTokenError(): Observable<never> {
    const normalizedError: NormalizedApiError = {
      originalError: null,
      status: 401,
      code: 'UNAUTHENTICATED',
      message: 'Your session has expired or you are not signed in. Please log in again.',
      fields: [],
    };
    return throwError(() => normalizedError);
  }

  private normalizeApiError(
    err: unknown,
    fallbackMessage: string
  ): Observable<never> {
    const httpErr = err as {
      status?: number;
      message?: string;
      error?: {
        message?: string;
        code?: string;
        fields?: unknown;
        error?: {
          message?: string;
          code?: string;
          fields?: unknown;
        };
      };
    };

    const outerError = httpErr?.error;
    const nestedError =
      outerError && typeof outerError === 'object' && outerError.error
        ? outerError.error
        : outerError;

    const rawFields = Array.isArray(nestedError?.fields)
      ? nestedError.fields
      : Array.isArray(outerError?.fields)
        ? outerError.fields
        : [];

    const fields: ApiFieldError[] = rawFields.filter(
      (item): item is ApiFieldError =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as ApiFieldError).field === 'string' &&
        typeof (item as ApiFieldError).message === 'string'
    );

    const code = nestedError?.code ?? outerError?.code;
    const extractedMessage =
      nestedError?.message ||
      outerError?.message ||
      httpErr?.message ||
      fallbackMessage;

    const normalizedError: NormalizedApiError = {
      originalError: err,
      status: httpErr?.status,
      message: extractedMessage,
      code,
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
        switchMap((res) =>
          this.sessionService.refreshAccountContext().pipe(map(() => res))
        ),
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
        switchMap((normalizedRes) =>
          this.sessionService.refreshAccountContext().pipe(map(() => normalizedRes))
        ),
        catchError((err) =>
          this.normalizeApiError(err, 'Failed to submit verification decision.')
        )
      );
  }
}
