import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, EMPTY, filter, finalize, map, of, switchMap } from 'rxjs';

import { RegistrationApi } from '../services/registration-api';
import { ApplicationResume, type SavedDraft } from '../services/application-resume';
import { Router } from '@angular/router';
import { AccountContextApiService } from '../../../core/services/account-context-api';
import {
  calculateSessionExpiresAt,
  NavigationSessionService,
} from '../../../core/services/navigation-session';
import { ActionPermissionsService } from '../../../core/services/action-permissions';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule],
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class Login {
  readonly form = new FormGroup({
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
  });
  private readonly registrationApi = inject(RegistrationApi);
  private readonly accountContextApi = inject(AccountContextApiService);
  private readonly navigationSession = inject(NavigationSessionService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly permissions = inject(ActionPermissionsService);

  private feedbackGeneration = this.navigationSession.sessionGeneration();

  // Busy flags belong to the generation that started each operation.
  // Old requests may still finish, but must never release a newer operation.
  private loginGeneration: number | null = null;
  private uploadGeneration: number | null = null;
  private resubmitGeneration: number | null = null;

  readonly canViewProfile = computed(() =>
    this.navigationSession.isAuthenticated() &&
    this.navigationSession.accessToken() !== null &&
    this.permissions.canViewOwnApplication()
  );

  viewOrganizationProfile(): void {
    this.syncSessionFeedback();
    if (
      this.navigationSession.expireSessionIfNeeded() ||
      !this.canViewProfile() ||
      this.isSubmitting() ||
      this.isResubmitting() ||
      this.isUploadingCorrection()
    ) {
      return;
    }

    void this.router.navigateByUrl('/organization/profile');
  }

  readonly isSubmitting = signal(false);
  readonly loginError = signal<string | null>(null);
  readonly loginMessage = signal<string | null>(null);

  private readonly rejectedApplication = signal<{
    id: number;
    accessToken: string;
    generation: number;
  } | null>(null);

  readonly canResubmit = computed(() => {
    const application = this.rejectedApplication();

    return (
      application !== null &&
      this.navigationSession.sessionGeneration() === application.generation &&
      this.permissions.canResubmitApplication() &&
      this.navigationSession.accessToken() === application.accessToken
    );
  });
  readonly isResubmitting = signal(false);
  readonly resubmitError = signal<string | null>(null);

  readonly isUploadingCorrection = signal(false);
  readonly correctionError = signal<string | null>(null);
  readonly correctionMessage = signal<string | null>(null);

  constructor() {
    effect(() => this.syncSessionFeedback());
  }

  private clearAccountFeedback(): void {
    this.rejectedApplication.set(null);
    this.applicationResume.context.set(null);
    this.resubmitError.set(null);
    this.correctionError.set(null);
    this.correctionMessage.set(null);
    this.loginError.set(null);
    this.loginMessage.set(null);
  }

  private syncSessionFeedback(): void {
    const generation = this.navigationSession.sessionGeneration();
    if (generation !== this.feedbackGeneration) {
      this.feedbackGeneration = generation;
      this.clearAccountFeedback();
      if (this.loginGeneration !== generation) {
        this.loginGeneration = null;
        this.isSubmitting.set(false);
      }
      if (this.uploadGeneration !== generation) {
        this.uploadGeneration = null;
        this.isUploadingCorrection.set(false);
      }
      if (this.resubmitGeneration !== generation) {
        this.resubmitGeneration = null;
        this.isResubmitting.set(false);
      }
    }
  }

  private isCurrentSession(generation: number, accessToken: string): boolean {
    return (
      this.navigationSession.sessionGeneration() === generation &&
      this.navigationSession.accessToken() === accessToken &&
      !this.navigationSession.expireSessionIfNeeded() &&
      this.navigationSession.isAuthenticated()
    );
  }

  submit(): void {
    this.syncSessionFeedback();
    if (this.isSubmitting() || this.isResubmitting() || this.isUploadingCorrection()) {
      return;
    }

    this.clearAccountFeedback();
    this.form.markAllAsTouched();

    if (this.form.invalid) {
      return;
    }

    const { email, password } = this.form.getRawValue();

    this.navigationSession.setLoading();
    let generation = this.navigationSession.sessionGeneration();
    this.loginGeneration = generation;
    this.syncSessionFeedback();
    this.isSubmitting.set(true);

    const loginStartedAt = Date.now();

    this.registrationApi
      .login({
        email: email.trim().toLowerCase(),
        password,
      })
      .pipe(
        filter(() => this.navigationSession.sessionGeneration() === generation),
        switchMap(({ data }) => {
          this.form.controls.password.reset();

          const expiresAt = calculateSessionExpiresAt(
            data.access_token,
            data.expires_in,
            loginStartedAt,
          );

          if (expiresAt === null || expiresAt <= Date.now()) {
            throw new Error(
              'Access token has expired or has an invalid lifetime.'
            );
          }

          return this.accountContextApi.getAccountContext(data.access_token).pipe(
            map((account) => {
              if (
                !account.isActive ||
                account.userId !== data.user.user_id ||
                account.role !== data.user.role
              ) {
                throw new Error('Invalid account context.');
              }

              return { data, account };
            }),
          );
        }),
        filter(() => this.navigationSession.sessionGeneration() === generation),
        switchMap(({ data, account }) => {
          this.navigationSession.establishSession(
            account,
            data.access_token,
            data.expires_in,
            loginStartedAt,
          );
          // Session establishment is an intentional transition within this login.
          generation = this.navigationSession.sessionGeneration();
          this.loginGeneration = generation;
          this.syncSessionFeedback();

          if (!this.navigationSession.isAuthenticated()) {
            throw new Error('Unable to establish a valid session.');
          }

          if (this.navigationSession.isAdmin()) {
            this.redirectAfterLogin('/admin/dashboard', data.access_token);
            return of('Credentials verified.');
          }

          if (this.navigationSession.canAccessOrganizationFeatures()) {
            if (account.role === 'business_staff' || account.role === 'ngo_staff') {
              const destination =
                account.role === 'business_staff' ? '/restaurant/dashboard' : '/ngo/dashboard';
              this.redirectAfterLogin(destination, data.access_token);
              return of('Credentials verified.');
            }
          }

          if (
            !this.permissions.canViewOwnApplication() &&
            !this.permissions.canStartNewApplication()
          ) {
            return of('Your account currently has restricted access.');
          }

          return this.registrationApi.getMyApplications(data.access_token).pipe(
            filter(() => this.isCurrentSession(generation, data.access_token)),
            map(({ data: applications }) => {
              if (applications.length === 0) {
                this.applicationResume.context.set({
                  draft: null,
                  accountType: data.user.role === 'ngo_staff' ? 'ngo' : 'business',
                  email: data.user.email,
                  accessToken: data.access_token,
                });

                return this.getApplicationStatusMessage(applications);
              }
              const application = applications[0];
              const draft = application as Partial<SavedDraft> | undefined;

              if (
                draft?.status === 'draft' &&
                typeof draft.application_id === 'number' &&
                Number.isSafeInteger(draft.application_id) &&
                draft.application_id > 0 &&
                draft.draft_details
              ) {
                this.applicationResume.context.set({
                  draft: {
                    application_id: draft.application_id,
                    status: 'draft',
                    draft_details: draft.draft_details,
                    documents: Array.isArray(draft.documents) ? draft.documents : [],
                  },
                  email: data.user.email,
                  accessToken: data.access_token,
                });
              }
              if (
                application &&
                typeof application === 'object' &&
                'status' in application &&
                application.status === 'rejected' &&
                'application_id' in application &&
                typeof application.application_id === 'number' &&
                Number.isSafeInteger(application.application_id) &&
                application.application_id > 0 &&
                data.access_token
              ) {
                this.rejectedApplication.set({
                  id: application.application_id,
                  accessToken: data.access_token,
                  generation,
                });
              }

              return this.getApplicationStatusMessage(applications);
            }),

            catchError(() => {
              if (!this.isCurrentSession(generation, data.access_token)) {
                return EMPTY;
              }

              this.navigationSession.setError();
              this.syncSessionFeedback();

              this.loginError.set(
                'You signed in, but we could not load your application status. Please try again.',
              );
              return EMPTY;
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (this.loginGeneration === generation) {
            this.loginGeneration = null;
            this.isSubmitting.set(false);
          }
        }),
      )
      .subscribe({
        next: (message) => this.loginMessage.set(message),
        error: (response: unknown) => {
          if (this.navigationSession.sessionGeneration() !== generation) {
            return;
          }

          this.navigationSession.setError();
          this.syncSessionFeedback();
          const apiMessage =
            response instanceof HttpErrorResponse ? response.error?.error?.message : undefined;

          const fallback =
            response instanceof HttpErrorResponse && response.status === 401
              ? 'Invalid email or password.'
              : 'We could not complete login. Please try again.';

          this.loginError.set(
            typeof apiMessage === 'string' && apiMessage.trim() ? apiMessage.trim() : fallback,
          );
          if (response instanceof HttpErrorResponse && response.status === 422) {
            const fields: unknown = response.error?.error?.fields;

            if (Array.isArray(fields)) {
              for (const field of fields) {
                if (
                  (field?.field === 'email' || field?.field === 'password') &&
                  typeof field.message === 'string' &&
                  field.message.trim()
                ) {
                  const control = this.form.get(field.field);

                  if (control) {
                    control.setErrors({ ...control.errors, server: field.message.trim() });
                  }
                }
              }
            }
          }
        },
      });
  }

  private redirectAfterLogin(destination: string, accessToken: string): void {
    const generation = this.navigationSession.sessionGeneration();
    const reportFailure = () => {
      if (this.isCurrentSession(generation, accessToken)) {
        this.loginError.set(
          'Signed in, but the dashboard could not be opened. Use the navigation menu to continue.',
        );
      }
    };

    void this.router.navigateByUrl(destination, { replaceUrl: true }).then((navigated) => {
      if (!navigated) reportFailure();
    }, reportFailure);
  }

  uploadCorrection(input: HTMLInputElement, documentType: string): void {
    this.syncSessionFeedback();
    if (!this.canResubmit()) {
      return;
    }

    const application = this.rejectedApplication();

    if (
      !application ||
      this.isSubmitting() ||
      this.isResubmitting() ||
      this.isUploadingCorrection()
    ) {
      return;
    }

    this.correctionError.set(null);
    this.correctionMessage.set(null);

    const file = input.files?.item(0);

    if (!file || !documentType) {
      this.correctionError.set('Choose a document type and a file.');
      return;
    }

    const allowedExtensions = new Map([
      ['application/pdf', ['.pdf']],
      ['image/jpeg', ['.jpg', '.jpeg']],
      ['image/png', ['.png']],
    ]);

    const name = file.name.toLowerCase();

    if (!allowedExtensions.get(file.type)?.some((extension) => name.endsWith(extension))) {
      this.correctionError.set('Choose a PDF, JPG or PNG file.');
      return;
    }

    if (file.size === 0 || file.size > 5 * 1024 * 1024) {
      this.correctionError.set('Choose a non-empty file no larger than 5 MiB.');
      return;
    }

    this.isUploadingCorrection.set(true);
    const generation = this.navigationSession.sessionGeneration();
    this.uploadGeneration = generation;

    this.registrationApi
      .uploadVerificationDocument(application.id, application.accessToken, documentType, file)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (this.uploadGeneration === generation) {
            this.uploadGeneration = null;
            this.isUploadingCorrection.set(false);
          }
        }),
      )
      .subscribe({
        next: () => {
          // Ignore responses from invalid or changed sessions.
          if (
            !this.isCurrentSession(generation, application.accessToken) ||
            this.rejectedApplication() !== application ||
            !this.canResubmit()
          ) {
            return;
          }

          input.value = '';

          this.correctionMessage.set('Corrected document uploaded.');
        },

        error: (response: unknown) => {
          // Do not let an old request affect the current session.
          if (
            !this.isCurrentSession(generation, application.accessToken) ||
            this.rejectedApplication() !== application
          ) {
            return;
          }

          if (response instanceof HttpErrorResponse && response.status === 401) {
            this.navigationSession.clear();
            this.syncSessionFeedback();

            this.correctionError.set('Please sign in again to upload your correction.');
            return;
          }

          if (!this.canResubmit()) {
            return;
          }

          const message =
            response instanceof HttpErrorResponse ? response.error?.error?.message : undefined;

          this.correctionError.set(
            typeof message === 'string' && message.trim()
              ? message.trim()
              : 'We could not upload your corrected document. Please try again.',
          );
        },
      });
  }

  resubmit(): void {
    this.syncSessionFeedback();
    if (!this.canResubmit()) {
      return;
    }

    const application = this.rejectedApplication();

    if (
      !application ||
      this.isSubmitting() ||
      this.isResubmitting() ||
      this.isUploadingCorrection()
    ) {
      return;
    }

    this.resubmitError.set(null);
    this.isResubmitting.set(true);
    const generation = this.navigationSession.sessionGeneration();
    this.resubmitGeneration = generation;

    this.registrationApi
      .resubmitApplication(application.id, application.accessToken)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (this.resubmitGeneration === generation) {
            this.resubmitGeneration = null;
            this.isResubmitting.set(false);
          }
        }),
      )
      .subscribe({
        next: (response) => {
          if (
            !this.isCurrentSession(generation, application.accessToken) ||
            this.rejectedApplication() !== application
          ) {
            return;
          }

          if (response?.data?.status !== 'pending_verification') {
            this.navigationSession.setError();
            this.syncSessionFeedback();
            this.resubmitError.set(
              'We could not confirm resubmission. Sign in again to check your application status.',
            );
            return;
          }

          this.rejectedApplication.set(null);
          this.correctionError.set(null);
          this.correctionMessage.set(null);

          this.loginMessage.set(this.getApplicationStatusMessage([response.data]));

          this.navigationSession
            .refreshAccountContext()
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe();
        },

        error: (response: unknown) => {
          if (
            !this.isCurrentSession(generation, application.accessToken) ||
            this.rejectedApplication() !== application
          ) {
            return;
          }

          if (response instanceof HttpErrorResponse && response.status === 401) {
            this.navigationSession.clear();
            this.syncSessionFeedback();

            this.resubmitError.set('Please sign in again to resubmit your application.');
            return;
          }

          const message =
            response instanceof HttpErrorResponse ? response.error?.error?.message : undefined;

          this.resubmitError.set(
            typeof message === 'string' && message.trim()
              ? message.trim()
              : 'We could not resubmit your application. Please try again.',
          );
        },
      });
  }

  private getApplicationStatusMessage(applications: unknown[]): string {
    if (applications.length === 0) {
      return 'You do not have an organization application yet.';
    }

    const application = applications[0];
    const status =
      application && typeof application === 'object' && 'status' in application
        ? application.status
        : undefined;

    switch (status) {
      case 'draft':
        return 'Your application is saved as a draft.';
      case 'pending_verification':
        return 'Pending Verification. Your application is awaiting admin review.';
      case 'verified':
        return 'Your organization application has been verified.';
      case 'rejected': {
        const reviewNote =
          application &&
          typeof application === 'object' &&
          'review_note' in application &&
          typeof application.review_note === 'string'
            ? application.review_note.trim()
            : '';

        const instructions =
          'Review the feedback and prepare the requested corrections before resubmitting.';

        return reviewNote
          ? `Your organization application was rejected. ${reviewNote} ${instructions}`
          : 'Your organization application was rejected. No review note is available.';
      }
      case 'suspended':
        return 'Your organization verification has been suspended.';
      default:
        return 'Your application status could not be determined.';
    }
  }
  private readonly router = inject(Router);
  readonly applicationResume = inject(ApplicationResume);

  readonly canContinueApplication = computed(() => {
    const context = this.applicationResume.context();

    if (
      !context ||
      this.navigationSession.sessionGeneration() !== this.feedbackGeneration ||
      this.navigationSession.accessToken() !== context.accessToken
    ) {
      return false;
    }

    return context.draft === null
      ? this.permissions.canStartNewApplication()
      : context.draft.status === 'draft' && this.permissions.canSubmitApplication();
  });

  continueApplication(): void {
    this.syncSessionFeedback();
    if (this.canContinueApplication()) {
      void this.router.navigateByUrl('/register');
    }
  }
}
