import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of, throwError } from 'rxjs';
import {
  AdminApplicationDetail,
  AdminApplicationQueueItem,
  AdminApplicationQueueResponse,
  AdminDecisionPayload,
  AdminOrgType,
  AdminSimpleRecord,
  AdminVerificationStatus,
} from '../models/admin-dashboard.models';

@Injectable({ providedIn: 'root' })
export class AdminDashboardService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/v1/admin/organization-applications';

  getApplications(
    status: AdminVerificationStatus = 'pending',
    organizationType: AdminOrgType | '' = ''
  ): Observable<AdminApplicationQueueItem[]> {
    let params = new HttpParams().set('status', status).set('page', '1').set('page_size', '20');
    if (organizationType) {
      params = params.set('organization_type', organizationType);
    }

    return this.http.get<AdminApplicationQueueResponse>(this.baseUrl, { params }).pipe(
      map((res) => res.data),
      catchError((err: HttpErrorResponse) => this.handleError(err))
    );
  }

  getApplicationDetail(applicationId: number): Observable<AdminApplicationDetail> {
    return this.http
      .get<{ data: AdminApplicationDetail }>(`${this.baseUrl}/${applicationId}`)
      .pipe(
        map((res) => res.data),
        catchError((err: HttpErrorResponse) => this.handleError(err))
      );
  }

  submitDecision(applicationId: number, payload: AdminDecisionPayload): Observable<unknown> {
    return this.http
      .post(`${this.baseUrl}/${applicationId}/decision`, {
        decision: payload.decision,
        review_note: payload.review_note.trim(),
      })
      .pipe(catchError((err: HttpErrorResponse) => this.handleError(err)));
  }

  downloadDocument(applicationId: number, documentId: number): Observable<Blob> {
    return this.http
      .get(`${this.baseUrl}/${applicationId}/documents/${documentId}`, { responseType: 'blob' })
      .pipe(catchError((err: HttpErrorResponse) => this.handleError(err)));
  }

  getAccounts(): Observable<AdminSimpleRecord[]> {
    return of([
      { id: 'ACC-101', title: 'Nimal Perera', subtitle: 'nimal@greenplate.lk (business_staff)', status: 'active', updatedAt: '2026-12-01' },
      { id: 'ACC-102', title: 'Kavindi Silva', subtitle: 'kavindi@hopefood.org (ngo_staff)', status: 'active', updatedAt: '2026-12-02' },
    ]);
  }

  getDonations(): Observable<AdminSimpleRecord[]> {
    return of([
      { id: 'DON-501', title: 'Prepared Rice Meals (40 packs)', subtitle: 'Green Plate Kitchen', status: 'available', updatedAt: '2026-12-04' },
    ]);
  }

  getRequests(): Observable<AdminSimpleRecord[]> {
    return of([
      { id: 'REQ-901', title: 'Hope Food Bank', subtitle: '40 Prepared Meal Packs', status: 'pending', updatedAt: '2026-12-05' },
    ]);
  }

  private handleError(error: HttpErrorResponse): Observable<never> {
    const msg = error.error?.error?.message ?? 'Request failed. Please try again.';
    return throwError(() => new Error(msg));
  }
}
