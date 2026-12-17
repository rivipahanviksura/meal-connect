import {
  Component,
  effect,
  OnInit,
  DestroyRef,
  computed,
  inject,
  signal
} from '@angular/core';

import { Observable } from 'rxjs';
import { parseRegistrationApiError } from '../../auth/services/registration-api';

import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActionPermissionsService } from
  '../../../core/services/action-permissions';

import { Router } from '@angular/router';

import { OrganizationProfileApi } from
  '../services/organization-profile-api';

import { NavigationSessionService } from
  '../../../core/services/navigation-session';

import {
  APPLICATION_STATUS_LABELS,
  OrganizationApplication,
  VerificationDocumentType,
  VERIFICATION_DOCUMENT_TYPES,
  MAX_VERIFICATION_DOCUMENT_BYTES,
  ALLOWED_VERIFICATION_DOCUMENT_TYPES
} from '../models/organization-profile';

import {
  OrganizationEditForm
} from '../components/organization-edit-form/organization-edit-form';

import type {
  CreateApplicationRequest,
  CreateApplicationResponse,
  RejectedApplicationResponse,
  ApiFieldError
} from '../../auth/services/registration-api';

import {
  isOrganizationProfileResponse
} from '../models/organization-profile-validation';

import {
  isConfirmedDocumentUpload,
  validateVerificationFile,
  confirmVerificationResubmission,
  isConfirmedApplicationSubmission
} from '../../../shared/verification/verification-workflow';

@Component({
  selector: 'app-organization-profile',
  standalone: true,
  imports: [OrganizationEditForm],
  templateUrl: './profile.html',
  styleUrl: './profile.scss'
})
export class Profile implements OnInit {

  private readonly profileApi =
    inject(OrganizationProfileApi);

  private readonly profileSession =
    inject(NavigationSessionService);

  private readonly permissions = inject(ActionPermissionsService);

  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly editingDraft = signal(false);
  readonly savingDraft = signal(false);
  readonly editError = signal('');
  readonly editFieldErrors = signal<readonly ApiFieldError[]>([]);

  clearEditFieldError(field: string): void {
    this.editFieldErrors.update(errors =>
      errors.filter(error =>
        error.field.split('.').pop() !== field
      )
    );
  }

  readonly loading = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);

  readonly application =
    signal<OrganizationApplication | null>(null);

  readonly profileDetails = computed(() =>
    this.application()?.organization_details ??
    this.application()?.draft_details ??
    null
  );

  // Verification document state
  readonly documentTypes = VERIFICATION_DOCUMENT_TYPES;

  readonly uploadedDocuments = computed(
    () => this.application()?.documents ?? []
  );

  getDocumentTypeLabel(type: VerificationDocumentType): string {
    return this.documentTypes.find(
      item => item.value === type
    )?.label ?? type;
  }

  formatDocumentSize(bytes: number): string {
    if (bytes < 1024) {
      return `${bytes} B`;
    }

    if (bytes < 1024 * 1024) {
      return `${(bytes / 1024).toFixed(1)} KiB`;
    }

    return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
  }

  readonly selectedDocumentType =
    signal<VerificationDocumentType>(
      'registration_certificate'
    );

  readonly selectedFile = signal<File | null>(null);

  readonly uploading = signal(false);
  readonly submitting = signal(false);

  readonly documentError = signal('');
  readonly documentSuccess = signal('');

  readonly isBusy = computed(
    () => this.uploading() || this.submitting() || this.editingDraft() || this.savingDraft()
  );

  // Application status
  readonly statusLabel = computed(() => {
    const current = this.application();

    if (!current) {
      return 'No Application';
    }

    return APPLICATION_STATUS_LABELS[current.status];
  });

  readonly canEdit = computed(() => {
    const status = this.application()?.status;

    return (
      this.permissions.canUploadApplicationDocuments() &&
      (status === 'draft' || status === 'rejected')
    );
  });

  readonly canSubmitDraft = computed(() =>
    this.permissions.canSubmitApplication() &&
    this.application()?.status === 'draft'
  );

  readonly canResubmit = computed(() =>
    this.permissions.canResubmitApplication() &&
    this.application()?.status === 'rejected'
  );

  readonly isPending = computed(() =>
    this.application()?.status === 'pending_verification'
  );

  readonly isVerified = computed(() =>
    this.application()?.status === 'verified'
  );

  readonly isSuspended = computed(() =>
    this.application()?.status === 'suspended'
  );

  private readonly initialAccessToken =
    this.profileSession.accessToken();

  constructor() {
    effect(() => {
      if (
        !this.profileSession.accessToken() ||
        this.profileSession.accessToken() !== this.initialAccessToken ||
        !this.permissions.canViewOwnApplication()
      ) {
        this.application.set(null);
        this.selectedFile.set(null);
        this.successMessage.set(null);
        this.documentSuccess.set('');
        this.documentError.set('');
        this.editingDraft.set(false);
        this.editError.set('');
        this.editFieldErrors.set([]);
      }
    });

    effect(() => {
      if (
        this.editingDraft() &&
        !this.canEditOrganizationDetails()
      ) {
        this.editingDraft.set(false);
        this.editError.set('');
        this.editFieldErrors.set([]);
      }
    });
  }

  private isCurrentSession(accessToken: string): boolean {
    return (
      !this.profileSession.expireSessionIfNeeded() &&
      this.profileSession.accessToken() === accessToken &&
      this.initialAccessToken === accessToken &&
      this.profileSession.isAuthenticated() &&
      this.permissions.canViewOwnApplication()
    );
  }

  readonly canEditDraftDetails = computed(() => {
    const application = this.application();
    const organizationId =
      this.profileSession.account()?.organizationId;

    return !!application?.draft_details &&
      application.status === 'draft' &&
      application.organization_id === organizationId &&
      application.application_id === organizationId &&
      this.permissions.canSubmitApplication();
  });

  readonly canEditRejectedDetails = computed(() => {
    const application = this.application();
    const organizationId =
      this.profileSession.account()?.organizationId;

    return !!application?.organization_details &&
      application.status === 'rejected' &&
      application.organization_id === organizationId &&
      application.application_id === organizationId &&
      this.permissions.canResubmitApplication();
  });

  readonly canEditOrganizationDetails = computed(() =>
    this.canEditDraftDetails() ||
    this.canEditRejectedDetails()
  );

  readonly editableDetails = computed(() => {
    const application = this.application();

    if (this.canEditDraftDetails()) {
      return application?.draft_details ?? null;
    }

    if (this.canEditRejectedDetails()) {
      const details = application?.organization_details;

      return details ? {
        ...details,
        representative_name: details.representative_name ?? '',
        business_subtype: details.business_subtype ?? undefined
      } : null;
    }

    return null;
  });

  startDraftEditing(): void {
    const token = this.profileSession.accessToken();

    if (
      !token ||
      !this.isCurrentSession(token) ||
      !this.canEditOrganizationDetails() ||
      this.loading() ||
      this.isBusy()
    ) {
      return;
    }

    this.successMessage.set(null);
    this.editError.set('');
    this.editFieldErrors.set([]);
    this.editingDraft.set(true);
  }

  cancelDraftEditing(): void {
    if (this.savingDraft()) {
      return;
    }

    this.editingDraft.set(false);
    this.editError.set('');
    this.editFieldErrors.set([]);
  }

  saveDraftDetails(request: CreateApplicationRequest): void {
    const application = this.application();
    const token = this.profileSession.accessToken();

    if (
      !application ||
      !token ||
      !this.isCurrentSession(token) ||
      !this.canEditOrganizationDetails() ||
      !this.editingDraft() ||
      this.savingDraft() ||
      this.loading() ||
      this.uploading() ||
      this.submitting()
    ) {
      return;
    }

    const details = this.editableDetails();

    if (
      !details ||
      request.organization_type !== details.organization_type ||
      (
        request.organization_type === 'business' &&
        request.business_subtype !== details.business_subtype
      )
    ) {
      this.editError.set('Organization type cannot be changed here.');
      return;
    }

    this.savingDraft.set(true);
    this.editError.set('');
    this.editFieldErrors.set([]);
    this.successMessage.set(null);

    const rejected = application.status === 'rejected';

    const expectedStatus = rejected ? 'rejected' : 'draft';

    const updateRequest: Observable<
      CreateApplicationResponse | RejectedApplicationResponse
    > = rejected
      ? this.profileApi.updateRejected(
          application.application_id,
          token,
          request
        )
      : this.profileApi.updateDraft(
          application.application_id,
          token,
          request
        );

    updateRequest
    .pipe(takeUntilDestroyed(this.destroyRef))
    .subscribe({
      next: response => {
        this.savingDraft.set(false);

        if (!this.isCurrentSession(token)) {
          this.editingDraft.set(false);
          return;
        }

        if (
          response?.data?.status !== expectedStatus ||
          response?.data?.application_id !== application.application_id ||
          response?.data?.organization_id !== application.organization_id
        ) {
          this.editingDraft.set(false);
          this.application.set(null);
          this.errorMessage.set(
            'Unable to confirm the saved organization details. Please refresh.'
          );
          return;
        }

        this.editingDraft.set(false);
        this.application.set(null);
        this.loadProfile('Organization details saved successfully.');
      },
      error: (error: unknown) => {
        this.savingDraft.set(false);

        if (!this.isCurrentSession(token)) {
          this.editingDraft.set(false);
          return;
        }

        if (error instanceof HttpErrorResponse) {
          if (error.status === 401) {
            this.profileSession.clear();
            this.application.set(null);
            this.editingDraft.set(false);
            this.errorMessage.set(
              'Your session has expired. Please sign in again.'
            );
            return;
          }

          if ([403, 404, 409].includes(error.status)) {
            this.application.set(null);
            this.editingDraft.set(false);
            this.selectedFile.set(null);
            this.errorMessage.set(
              this.getErrorMessage(
                error,
                'Application access or status changed. Please refresh.'
              )
            );
            return;
          }
        }

        if (
          error instanceof HttpErrorResponse &&
          error.status === 422
        ) {
          const parsed = parseRegistrationApiError(error.error);
          this.editFieldErrors.set(parsed?.error.fields ?? []);
        }

        this.editError.set(
          this.getErrorMessage(
            error,
            'Unable to save organization details. Please try again.'
          )
        );
      }
    });
  }

  ngOnInit(): void {
    this.refreshProfile();
  }

  // Refresh permissions before reloading the application status.
  refreshProfile(): void {
    if (this.loading() || this.isBusy()) {
      return;
    }

    const accessToken = this.profileSession.accessToken();

    if (!accessToken || !this.isCurrentSession(accessToken)) {
      this.loadProfile();
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);
    this.selectedFile.set(null);

    this.profileSession.refreshAccountContext()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(refreshed => {
        this.loading.set(false);

        // Do not apply a refresh result to a different login session.
        const currentToken = this.profileSession.accessToken();
        if (currentToken && currentToken !== accessToken) {
          return;
        }

        if (!refreshed || !this.isCurrentSession(accessToken)) {
          this.application.set(null);
          this.selectedFile.set(null);

          this.errorMessage.set(
            'Unable to refresh your account permissions. Please sign in again.'
          );
          return;
        }

        this.loadProfile();
      });
  }

  // Load the authenticated applicant's profile
  loadProfile(savedMessage?: string): void {
    if (this.loading() || this.isBusy()) {
      return;
    }

    const accessToken = this.profileSession.accessToken();

    if (!accessToken || !this.isCurrentSession(accessToken)) {
      this.application.set(null);
      this.selectedFile.set(null);
      this.loading.set(false);

      this.errorMessage.set(
        'Your authentication session is unavailable. Please sign in again.'
      );
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);

    this.profileApi.getMyProfile(accessToken)
      .pipe(
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (response) => {
          if (!this.isCurrentSession(accessToken)) {
            this.loading.set(false);
            this.submitting.set(false);
            return;
          }
          const organizationId = this.profileSession.account()?.organizationId;

          if (!Array.isArray(response?.data) ||
              response.data.length > 1) {
            this.application.set(null);
            this.selectedFile.set(null);
            this.loading.set(false);
            this.errorMessage.set(
              'Invalid organization profile response. Please refresh.'
            );
            return;
          }

          const profile = response.data[0] ?? null;

          if (profile &&
              (typeof organizationId !== 'number' ||
               !Number.isSafeInteger(organizationId) ||
               organizationId <= 0 ||
               profile.organization_id !== organizationId ||
               profile.application_id !== organizationId)) {
            this.application.set(null);
            this.selectedFile.set(null);
            this.loading.set(false);
            this.errorMessage.set(
              'Unable to confirm organization ownership. Please refresh.'
            );
            return;
          }

          if (!isOrganizationProfileResponse(response)) {
            this.application.set(null);
            this.selectedFile.set(null);
            this.editingDraft.set(false);
            this.loading.set(false);

            this.errorMessage.set(
              'Invalid organization profile response. Please refresh.'
            );

            return;
          }

          this.application.set(profile);

          if (profile && savedMessage) {
            this.successMessage.set(savedMessage);
          }

          if (!this.canEdit()) {
            this.selectedFile.set(null);
          }

          this.loading.set(false);
        },

        error: (error: unknown) => {
          if (!this.isCurrentSession(accessToken)) {
            this.loading.set(false);
            this.uploading.set(false);
            this.submitting.set(false);
            return;
          }
          this.loading.set(false);
          this.application.set(null);
          this.selectedFile.set(null);

          if (
            error instanceof HttpErrorResponse &&
            error.status === 401
          ) {
            this.profileSession.clear();

            this.errorMessage.set(
              'Your session has expired. Please sign in again.'
            );
            return;
          }

          if (
            error instanceof HttpErrorResponse &&
            error.status === 403
          ) {
            this.errorMessage.set(
              'You are not authorized to access this organization profile.'
            );
            return;
          }

          this.errorMessage.set(
            this.getErrorMessage(error)
          );
        }
      });
  }

  // Handle verification document type selection
  onDocumentTypeChange(event: Event): void {
    if (this.isBusy() || this.loading() || !this.canEdit()) {
      return;
    }

    const select = event.target as HTMLSelectElement;

    const documentType = this.documentTypes.find(
      item => item.value === select.value
    );

    if (
      documentType &&
      documentType.value !== this.selectedDocumentType()
    ) {
      this.selectedDocumentType.set(documentType.value);
      this.selectedFile.set(null);
      this.documentError.set('');
      this.documentSuccess.set('');
    }
  }

  // Handle document selection and client-side validation
  onFileSelected(event: Event): void {
    if (this.isBusy() || this.loading() || !this.canEdit()) {
      return;
    }

    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;

    this.documentError.set('');
    this.documentSuccess.set('');
    this.selectedFile.set(null);

    // Allow the same file to be selected again.
    input.value = '';

    if (!file) {
      return;
    }

    const validationError = validateVerificationFile(file);

    const messages = {
      size: 'Please select a file between 1 byte and 5 MiB.',
      type: 'Only PDF, JPEG and PNG files are allowed.',
      extension: 'The file extension must match the document content type.'
    };

    if (validationError) {
      this.documentError.set(messages[validationError]);
      return;
    }

    this.selectedFile.set(file);
  }

  // Upload or replace a verification document
  uploadSelectedDocument(): void {
    const application = this.application();
    const file = this.selectedFile();
    const accessToken = this.profileSession.accessToken();

    if (
      this.loading() ||
      this.isBusy() ||
      !this.canEdit() ||
      !application
    ) {
      return;
    }

    this.documentError.set('');
    this.documentSuccess.set('');

    if (!accessToken || !this.isCurrentSession(accessToken)) {
      this.documentError.set(
        'Your session is unavailable. Please sign in again.'
      );
      return;
    }

    if (!file) {
      this.documentError.set(
        'Please select a verification document.'
      );
      return;
    }

    this.uploading.set(true);

    this.profileApi.uploadDocument(
      application.application_id,
      accessToken,
      this.selectedDocumentType(),
      file
    )
      .pipe(
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (response: unknown) => {
          if (!this.isCurrentSession(accessToken)) {
            this.uploading.set(false);
            return;
          }

          if (!isConfirmedDocumentUpload(
            response,
            this.selectedDocumentType(),
            file
          )) {
            this.uploading.set(false);
            this.application.set(null);
            this.selectedFile.set(null);

            this.errorMessage.set(
              'Document upload could not be confirmed. Refresh before retrying.'
            );
            return;
          }
          if (!this.isCurrentSession(accessToken)) {
            this.uploading.set(false);
            return;
          }
          this.uploading.set(false);
          this.selectedFile.set(null);

          this.documentSuccess.set(
            'Verification document uploaded successfully.'
          );

          this.refreshProfile();
        },

        error: (error: unknown) => {
          if (!this.isCurrentSession(accessToken)) {
            this.loading.set(false);
            this.uploading.set(false);
            this.submitting.set(false);
            return;
          }
          this.uploading.set(false);

          if (error instanceof HttpErrorResponse) {

            if (error.status === 401) {
              this.profileSession.clear();
              this.application.set(null);
              this.selectedFile.set(null);

              this.errorMessage.set(
                'Your session has expired. Please sign in again.'
              );
              return;
            }

            if (error.status === 403) {
              this.documentError.set(
                'You are not authorized to upload documents.'
              );
              return;
            }

            if (error.status === 409) {
              this.selectedFile.set(null);

              this.loadProfile();

              this.documentError.set(
                'The application state has changed. Please check its current status.'
              );
              return;
            }
          }

          this.documentError.set(
            this.getErrorMessage(
              error,
              'Unable to upload the document. Please try again.'
            )
          );
        }
      });
  }

  // Submit a draft application
  submitDraft(): void {
    this.submitProfile(false);
  }

  // Resubmit a rejected application
  confirmResubmission(): void {
    const token = this.profileSession.accessToken();

    if (
      !token ||
      !this.isCurrentSession(token) ||
      !this.canResubmit() ||
      this.loading() ||
      this.isBusy() ||
      this.selectedFile()
    ) {
      return;
    }

    if (confirmVerificationResubmission()) {
      this.resubmitRejected();
    }
  }

  resubmitRejected(): void {
    this.submitProfile(true);
  }

  // Shared submission and resubmission workflow
  private submitProfile(resubmit: boolean): void {
    const application = this.application();
    const accessToken = this.profileSession.accessToken();

    if (
      !application ||
      this.loading() ||
      this.isBusy()
    ) {
      return;
    }

    // Only allow the action appropriate to the current status.
    if (
      resubmit
        ? !this.canResubmit()
        : !this.canSubmitDraft()
    ) {
      return;
    }

    this.documentError.set('');
    this.documentSuccess.set('');
    this.successMessage.set(null);

    if (!accessToken || !this.isCurrentSession(accessToken)) {
      this.documentError.set(
        'Your session is unavailable. Please sign in again.'
      );
      return;
    }

    if (this.selectedFile()) {
      this.documentError.set(
        'Please upload the selected document before submitting.'
      );
      return;
    }

    this.submitting.set(true);

    const request = resubmit
      ? this.profileApi.resubmitApplication(
          application.application_id,
          accessToken
        )
      : this.profileApi.submitApplication(
          application.application_id,
          accessToken
        );

    request
      .pipe(
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (response) => {
          if (!this.isCurrentSession(accessToken)) {
            this.loading.set(false);
            this.submitting.set(false);
            return;
          }
          this.submitting.set(false);
          this.selectedFile.set(null);

          if (!isConfirmedApplicationSubmission(
            response,
            application.application_id,
            application.organization_id
          )) {
            this.application.set(null);
            this.profileSession.setError();

            this.errorMessage.set(
              'We could not confirm submission. Please sign in again to check your application status.'
            );

            return;
          }

          // Use the status returned by the backend.
          this.application.set({
            ...application,
            status: response.data.status,
            review_note: null,
            draft_details: null
          });

          this.submitting.set(true);

          this.profileSession
            .refreshAccountContext()
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe(refreshed => {
              this.submitting.set(false);

              if (
                !refreshed ||
                !this.isCurrentSession(accessToken)
              ) {
                this.application.set(null);

                this.errorMessage.set(
                  'Please sign in again to check your application status.'
                );

                return;
              }

              this.loadProfile();

              this.successMessage.set(
                resubmit
                  ? 'Application resubmitted successfully.'
                  : 'Application submitted successfully.'
              );
            });
        },

        error: (error: unknown) => {
          if (!this.isCurrentSession(accessToken)) {
            this.loading.set(false);
            this.uploading.set(false);
            this.submitting.set(false);
            return;
          }
          this.submitting.set(false);

          if (error instanceof HttpErrorResponse) {

            if (error.status === 401) {
              this.profileSession.clear();
              this.application.set(null);
              this.selectedFile.set(null);

              this.errorMessage.set(
                'Your session has expired. Please sign in again.'
              );
              return;
            }

            if (error.status === 403) {
              this.documentError.set(
                'You are not authorized to submit this application.'
              );
              return;
            }

            if (error.status === 409) {
              this.loadProfile();
            }
          }

          this.documentError.set(
            this.getErrorMessage(
              error,
              resubmit
                ? 'Unable to resubmit the application. Please try again.'
                : 'Unable to submit the application. Please try again.'
            )
          );
        }
      });
  }

  goToLogin(): void {
    void this.router.navigateByUrl('/login');
  }

  // Extract a safe API error message
  private getErrorMessage(
    error: unknown,
    fallback = 'Unable to load your organization profile. Please try again.'
  ): string {
    if (error instanceof HttpErrorResponse) {
      const body: unknown = error.error;

      if (
        typeof body === 'object' &&
        body !== null &&
        'error' in body
      ) {
        const apiError = body.error;

        if (
          typeof apiError === 'object' &&
          apiError !== null &&
          'message' in apiError &&
          typeof apiError.message === 'string' &&
          apiError.message.trim()
        ) {
          return apiError.message.trim();
        }
      }
    }

    return fallback;
  }
}
