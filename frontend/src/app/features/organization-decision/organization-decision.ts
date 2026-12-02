import { CommonModule } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  inject,
  Input,
  OnChanges,
  OnInit,
  signal,
  SimpleChanges,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import {
  AdminDecisionValue,
  ApiFieldError,
  DecisionAction,
  OrganizationApplicationDetail,
  VerificationDocument,
} from '../../core/models/navigation-account';
import { OrganizationVerificationService } from '../../core/services/organization-verification.service';

export const MIN_REVIEW_NOTE_LENGTH = 10;
export const MAX_REVIEW_NOTE_LENGTH = 2000;

@Component({
  selector: 'app-organization-decision',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './organization-decision.html',
})
export class OrganizationDecision implements OnInit, OnChanges {
  private readonly verificationService = inject(OrganizationVerificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  @Input() applicationId?: number | string;

  protected readonly minReviewNoteLength = MIN_REVIEW_NOTE_LENGTH;
  protected readonly maxReviewNoteLength = MAX_REVIEW_NOTE_LENGTH;

  protected readonly loading = signal(true);
  protected readonly submitting = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly fieldErrors = signal<Record<string, string[]>>({});
  protected readonly successMessage = signal<string | null>(null);
  protected readonly application = signal<OrganizationApplicationDetail | null>(null);

  protected selectedAction = signal<DecisionAction>('approve');
  protected reviewNote = signal('');
  protected confirmRequested = signal(false);

  protected readonly trimmedReviewNoteLength = computed(
    () => this.reviewNote().trim().length
  );

  protected readonly canApproveDocuments = computed(() => {
    const docs = this.application()?.documents ?? [];
    if (docs.length === 0) {
      return false;
    }

    return docs.every((doc) => this.isDocumentApproved(doc));
  });

  private resolvedId: number | string | null = null;

  ngOnInit(): void {
    this.route.paramMap
      ?.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const nextId = this.applicationId ?? params.get('id');
        if (nextId !== this.resolvedId) {
          this.resolvedId = nextId;
          this.resetComponentStateForTarget();
          this.loadApplication();
        }
      });

    if (this.resolvedId === null) {
      this.resolvedId =
        this.applicationId ?? this.route.snapshot?.paramMap?.get('id') ?? null;
      this.loadApplication();
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['applicationId']) {
      const nextId =
        this.applicationId ?? this.route.snapshot?.paramMap?.get('id') ?? null;
      if (nextId !== this.resolvedId) {
        this.resolvedId = nextId;
        this.resetComponentStateForTarget();
        this.loadApplication();
      }
    }
  }

  private resetComponentStateForTarget(): void {
    this.application.set(null);
    this.errorMessage.set(null);
    this.fieldErrors.set({});
    this.successMessage.set(null);
    this.confirmRequested.set(false);
    this.reviewNote.set('');
  }

  loadApplication(): void {
    if (!this.resolvedId) {
      this.application.set(null);
      this.errorMessage.set('Application ID is missing.');
      this.loading.set(false);
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);
    this.fieldErrors.set({});

    this.verificationService.getApplicationById(this.resolvedId).subscribe({
      next: (detail) => {
        this.application.set(detail);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.application.set(null);
        this.applyApiError(err, 'Unable to load application details.');
        this.loading.set(false);
      },
    });
  }

  onSelectAction(action: DecisionAction): void {
    this.selectedAction.set(action);
    this.resetConfirmation();
  }

  onReviewNoteChange(val: string): void {
    this.reviewNote.set(val);
    this.resetConfirmation();
  }

  protected mapActionToDecision(action: DecisionAction): AdminDecisionValue {
    if (action === 'approve') return 'approved';
    if (action === 'reject') return 'rejected';
    return 'request_corrections';
  }

  private isDocumentApproved(doc: VerificationDocument): boolean {
    const rawStatus = (
      doc.review_status ??
      doc.status ??
      ''
    )
      .toString()
      .trim()
      .toLowerCase();

    return rawStatus === 'approved' || rawStatus === 'verified';
  }

  private validateBeforeDecision(): string | null {
    const trimmedNote = this.reviewNote().trim();
    if (trimmedNote.length < MIN_REVIEW_NOTE_LENGTH) {
      return `Please enter a review note of at least ${MIN_REVIEW_NOTE_LENGTH} characters for all decisions.`;
    }

    if (trimmedNote.length > MAX_REVIEW_NOTE_LENGTH) {
      return `Review note must not exceed ${MAX_REVIEW_NOTE_LENGTH} characters.`;
    }

    if (this.selectedAction() === 'approve' && !this.canApproveDocuments()) {
      return 'All required verification documents must be reviewed and approved before approving the organization.';
    }

    return null;
  }

  private resetConfirmation(): void {
    if (this.confirmRequested()) {
      this.confirmRequested.set(false);
    }
    this.errorMessage.set(null);
    this.successMessage.set(null);
    this.fieldErrors.set({});
  }

  requestConfirmation(): void {
    this.errorMessage.set(null);
    this.successMessage.set(null);
    this.fieldErrors.set({});

    const validationError = this.validateBeforeDecision();
    if (validationError) {
      this.errorMessage.set(validationError);
      return;
    }

    this.confirmRequested.set(true);
  }

  cancelConfirmation(): void {
    this.confirmRequested.set(false);
  }

  confirmSubmitDecision(): void {
    if (this.submitting() || !this.resolvedId) {
      return;
    }

    const validationError = this.validateBeforeDecision();
    if (validationError) {
      this.errorMessage.set(validationError);
      this.confirmRequested.set(false);
      return;
    }

    const trimmedNote = this.reviewNote().trim();
    this.submitting.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);
    this.fieldErrors.set({});

    const decision = this.mapActionToDecision(this.selectedAction());
    const payload = {
      decision,
      review_note: trimmedNote,
    };

    this.verificationService.submitDecision(this.resolvedId, payload).subscribe({
      next: (decisionRes) => {
        this.submitting.set(false);
        this.confirmRequested.set(false);
        this.reviewNote.set('');

        const updatedStatus = decisionRes?.data?.status ?? decision;
        this.successMessage.set(
          decisionRes?.message ||
          `Decision "${decision}" submitted successfully (Status: ${updatedStatus}).`
        );
        this.loadApplication();
      },
      error: (err: unknown) => {
        this.submitting.set(false);
        this.confirmRequested.set(false);
        this.applyApiError(err, 'Failed to submit verification decision.');
      },
    });
  }

  private applyApiError(err: unknown, fallback: string): void {
    const parsed = this.extractApiError(err, fallback);
    this.errorMessage.set(parsed.message);
    this.fieldErrors.set(parsed.fields);
  }

  private extractApiError(
    err: unknown,
    fallback: string
  ): { message: string; fields: Record<string, string[]> } {
    const httpErr = err instanceof HttpErrorResponse ? err : null;
    const status = httpErr?.status ?? (err as { status?: number } | null)?.status;

    const normalizedErr =
      err && typeof err === 'object' && 'fields' in err && Array.isArray((err as { fields?: unknown }).fields)
        ? (err as {
          message?: string;
          code?: string;
          fields: ApiFieldError[];
          originalError?: unknown;
        })
        : null;

    const sourceHttpErr =
      httpErr ??
      (normalizedErr?.originalError instanceof HttpErrorResponse
        ? normalizedErr.originalError
        : null);

    const payload =
      sourceHttpErr?.error ?? (err as { error?: unknown } | null)?.error ?? err;

    const errObj =
      payload && typeof payload === 'object'
        ? ((payload as { error?: Record<string, unknown> }).error ??
          (payload as Record<string, unknown>))
        : null;

    const code =
      normalizedErr?.code ??
      (typeof errObj?.['code'] === 'string' ? errObj['code'] : undefined);

    const rawMsg =
      (normalizedErr?.message && normalizedErr.message.trim().length > 0
        ? normalizedErr.message.trim()
        : undefined) ??
      (typeof errObj?.['message'] === 'string' && errObj['message'].trim().length > 0
        ? errObj['message'].trim()
        : undefined);

    const fields: Record<string, string[]> = {};
    const rawFields = normalizedErr?.fields ?? errObj?.['fields'];

    if (Array.isArray(rawFields)) {
      for (const item of rawFields) {
        if (
          item &&
          typeof item === 'object' &&
          typeof (item as ApiFieldError).field === 'string' &&
          typeof (item as ApiFieldError).message === 'string'
        ) {
          const fieldName = (item as ApiFieldError).field.trim();
          const fieldMessage = (item as ApiFieldError).message.trim();
          if (fieldName && fieldMessage) {
            fields[fieldName] = [...(fields[fieldName] ?? []), fieldMessage];
          }
        }
      }
    }

    let message = rawMsg || fallback;

    switch (status) {
      case 401:
        message = rawMsg || 'Your session has expired. Please sign in again.';
        break;
      case 403:
        message = rawMsg || 'You do not have permission to perform admin verification decisions.';
        break;
      case 404:
        message = rawMsg || 'Organization application was not found.';
        break;
      case 409:
        message = rawMsg || 'Decision conflict: The application state has changed.';
        break;
      case 422:
        message = rawMsg || 'Invalid decision data. Please check the fields.';
        break;
    }

    if (code && !message.includes(code)) {
      message = `${message} (${code})`;
    }

    return { message, fields };
  }
}
