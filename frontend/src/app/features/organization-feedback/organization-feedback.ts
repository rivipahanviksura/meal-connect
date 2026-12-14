import { Component, DestroyRef, computed, effect, inject, OnInit, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { EMPTY, finalize, switchMap } from 'rxjs';
import { RegistrationApi, parseRegistrationApiError } from '../auth/services/registration-api';
import { NavigationSessionService } from '../../core/services/navigation-session';
import { ActionPermissionsService } from '../../core/services/action-permissions';
import type { ApplicationStatus } from '../../core/models/navigation-account';

const statuses = ['draft', 'pending_verification', 'verified', 'rejected', 'suspended'] as const;
const documentTypes = [
  { value: 'registration_certificate', label: 'Registration certificate' },
  { value: 'representative_authorization', label: 'Representative authorization' },
  { value: 'food_premises_certificate', label: 'Food premises certificate' },
  { value: 'trade_licence', label: 'Trade licence' },
  { value: 'supporting_document', label: 'Supporting document' },
] as const;
interface ApplicantSummary {
  application_id: number;
  name: string;
  status: ApplicationStatus;
  review_note: string | null;
}
function parseApplication(value: unknown, organizationId: number): ApplicantSummary | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (
    row['application_id'] !== organizationId ||
    row['organization_id'] !== organizationId ||
    typeof row['name'] !== 'string' ||
    !statuses.includes(row['status'] as ApplicationStatus)
  )
    return null;
  return {
    application_id: organizationId,
    name: row['name'],
    status: row['status'] as ApplicationStatus,
    review_note: typeof row['review_note'] === 'string' ? row['review_note'] : null,
  };
}

function responseData(response: unknown): Record<string, unknown> | null {
  if (!response || typeof response !== 'object' || !('data' in response)) return null;
  const data = response.data;
  return data && typeof data === 'object' && !Array.isArray(data)
    ? (data as Record<string, unknown>)
    : null;
}

@Component({
  selector: 'app-organization-feedback',
  imports: [RouterLink],
  templateUrl: './organization-feedback.html',
  styleUrl: './organization-feedback.scss',
})
export class OrganizationFeedback implements OnInit {
  private readonly api = inject(RegistrationApi);
  private readonly session = inject(NavigationSessionService);
  private readonly permissions = inject(ActionPermissionsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly loadedToken = signal<string | null>(null);
  private readonly record = signal<ApplicantSummary | null>(null);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly feedbackMessage = signal<string | null>(null);
  readonly fieldErrors = signal<string[]>([]);
  readonly application = computed(() =>
    this.validView() &&
    this.loadedToken() === this.session.accessToken() &&
    this.record()?.application_id === this.session.account()?.organizationId
      ? this.record()
      : null,
  );
  readonly documentTypeOptions = documentTypes;
  readonly documentType = signal<string>('registration_certificate');
  readonly canView = computed(() => this.validView());
  readonly canResubmit = computed(
    () => this.application()?.status === 'rejected' && this.permissions.canResubmitApplication(),
  );
  readonly canUpload = computed(
    () => this.canResubmit() && this.permissions.canUploadApplicationDocuments(),
  );
  readonly unlocked = computed(
    () => this.application()?.status === 'verified' && this.session.canAccessOrganizationFeatures(),
  );

  constructor() {
    effect(() => {
      const token = this.session.accessToken();
      const loaded = this.loadedToken();
      if (!this.validView() || (loaded !== null && loaded !== token)) {
        this.record.set(null);
        this.feedbackMessage.set(null);
        this.errorMessage.set(null);
        this.fieldErrors.set([]);
      }
    });
  }
  ngOnInit(): void {
    this.loadStatus();
  }
  private validView(): boolean {
    return (
      !!this.session.accessToken() &&
      this.session.isAuthenticated() &&
      this.permissions.canViewOwnApplication()
    );
  }
  private current(token: string, organizationId: number): boolean {
    return (
      !this.session.expireSessionIfNeeded() &&
      this.validView() &&
      this.session.accessToken() === token &&
      this.session.account()?.organizationId === organizationId
    );
  }
  private context(): { token: string; organizationId: number } | null {
    if (this.session.expireSessionIfNeeded() || !this.validView()) return null;
    const token = this.session.accessToken();
    const organizationId = this.session.account()?.organizationId;
    return token &&
      typeof organizationId === 'number' &&
      Number.isSafeInteger(organizationId) &&
      organizationId > 0
      ? { token, organizationId }
      : null;
  }
  private resetErrors(): void {
    this.errorMessage.set(null);
    this.fieldErrors.set([]);
  }
  loadStatus(): void {
    if (this.loading() || this.busy()) return;
    const ctx = this.context();
    this.record.set(null);
    this.resetErrors();
    if (!ctx) return;
    const { token, organizationId } = ctx;
    this.loadedToken.set(token);
    this.loading.set(true);
    this.session
      .refreshAccountContext()
      .pipe(
        switchMap((ok) => {
          if (!ok || !this.current(token, organizationId)) {
            if (this.session.accessToken() === token)
              this.errorMessage.set('Unable to confirm account permissions. Please sign in again.');
            return EMPTY;
          }
          return this.api.getMyApplications(token);
        }),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (response) => {
          if (!this.current(token, organizationId)) return;
          if (!Array.isArray(response?.data)) {
            this.errorMessage.set('Invalid application response. Please retry.');
            return;
          }
          if (response.data.length === 0) return;
          const app =
            response.data.length === 1 ? parseApplication(response.data[0], organizationId) : null;
          if (!app || app.status !== this.session.account()?.applicationStatus) {
            this.errorMessage.set(
              'Application status could not be confirmed. Please refresh the status.',
            );
            return;
          }
          this.record.set(app);
        },
        error: (err) =>
          this.handleError(err, token, organizationId, 'Unable to load verification status.'),
      });
  }
  uploadCorrection(input: HTMLInputElement): void {
    const ctx = this.context();
    const app = this.application();
    if (!ctx || !app || !this.canUpload() || this.loading() || this.busy()) return;
    this.resetErrors();
    this.feedbackMessage.set(null);
    const file = input.files?.[0];
    const type = this.documentType();
    const extensions: Record<string, string[]> = {
      'application/pdf': ['.pdf'],
      'image/jpeg': ['.jpg', '.jpeg'],
      'image/png': ['.png'],
    };
    if (!file || !documentTypes.some((option) => option.value === type)) {
      this.errorMessage.set('Choose a valid document type and file.');
      return;
    }
    if (
      !extensions[file.type]?.some((ext) => file.name.toLowerCase().endsWith(ext)) ||
      file.size === 0 ||
      file.size > 5 * 1024 * 1024
    ) {
      this.errorMessage.set('Choose a non-empty PDF, JPG or PNG file no larger than 5 MiB.');
      return;
    }
    const { token, organizationId } = ctx;
    this.busy.set(true);
    this.api
      .uploadVerificationDocument(app.application_id, token, type, file)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: (response) => {
          if (!this.current(token, organizationId) || !this.canUpload()) return;
          const data = responseData(response);
          const documentId = data?.['document_id'];
          if (
            typeof documentId !== 'number' ||
            !Number.isSafeInteger(documentId) ||
            documentId <= 0 ||
            data?.['document_type'] !== type ||
            data?.['content_type'] !== file.type ||
            data?.['file_size_bytes'] !== file.size
          ) {
            this.record.set(null);
            this.errorMessage.set(
              'Document upload could not be confirmed. Refresh status and check your documents before retrying.',
            );
            return;
          }
          input.value = '';
          this.feedbackMessage.set(
            'Corrected document uploaded. Upload any remaining corrections before resubmitting.',
          );
        },
        error: (err) =>
          this.handleError(err, token, organizationId, 'Unable to upload corrected document.'),
      });
  }
  onResubmit(): void {
    const ctx = this.context();
    const app = this.application();
    if (!ctx || !app || !this.canResubmit() || this.loading() || this.busy()) return;
    if (!window.confirm('Submit your corrected application for verification?')) return;
    const { token, organizationId } = ctx;
    if (!this.current(token, organizationId) || !this.canResubmit()) return;
    this.resetErrors();
    this.feedbackMessage.set(null);
    this.busy.set(true);
    this.api
      .resubmitApplication(app.application_id, token)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: (response) => {
          if (!this.current(token, organizationId)) return;
          this.record.set(null);
          const data = responseData(response);
          if (
            data?.['application_id'] !== app.application_id ||
            data?.['organization_id'] !== organizationId ||
            data?.['status'] !== 'pending_verification'
          ) {
            this.errorMessage.set(
              'Resubmission could not be confirmed. Refresh status before trying again.',
            );
            return;
          }
          this.feedbackMessage.set('Application resubmitted for verification.');
          this.busy.set(false);
          this.loadStatus();
        },
        error: (err) =>
          this.handleError(err, token, organizationId, 'Unable to resubmit application.'),
      });
  }
  private handleError(err: unknown, token: string, organizationId: number, fallback: string): void {
    if (!this.current(token, organizationId)) return;
    if (err instanceof HttpErrorResponse) {
      if (err.status === 401) {
        this.session.clear();
        this.record.set(null);
        return;
      }
      if ([403, 404, 409].includes(err.status)) this.record.set(null);
      const parsed = parseRegistrationApiError(err.error);
      this.errorMessage.set(parsed?.error.message || fallback);
      this.fieldErrors.set(
        parsed?.error.fields.map((field) => `${field.field}: ${field.message}`) ?? [],
      );
      return;
    }
    this.errorMessage.set(fallback);
  }
}
