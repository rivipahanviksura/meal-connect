
import {Component, computed, signal, DestroyRef, inject} from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators
} from '@angular/forms';

import {
  RegisterAccountRequest,
  ApiFieldError,
  mapRegistrationFieldError,
  RegistrationApi,
  type CreateBusinessApplicationRequest,
  type CreateNgoApplicationRequest
} from '../services/registration-api';

import { HttpErrorResponse } from '@angular/common/http';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import { concatMap, finalize, from, last, map, of, startWith, tap } from 'rxjs';
import { ApplicationResume, type SavedApplicationDocument } from '../services/application-resume';
import { BusinessOrganizationForm } from './components/business-organization-form/business-organization-form';
import { NgoOrganizationForm } from './components/ngo-organization-form/ngo-organization-form';
import { NavigationSessionService } from '../../../core/services/navigation-session';
import { ActionPermissionsService } from '../../../core/services/action-permissions';


export type AccountType = 'business' | 'ngo';

export type VerificationDocumentType =
  | 'registration_certificate'
  | 'representative_authorization'
  | 'supporting_document'
  | 'food_premises_certificate'
  | 'trade_licence';

export interface SelectedVerificationDocument {
  type: VerificationDocumentType;
  file: File;
}


function passwordsMatch(
  control: AbstractControl
): ValidationErrors | null {
  const password = control.get('password')?.value;
  const confirmPassword = control.get('confirmPassword')?.value;

  if (!password || !confirmPassword) {
    return null;
  }

  return password === confirmPassword
    ? null
    : { passwordMismatch: true };
}

function trimmedNameLength(
  control: AbstractControl
): ValidationErrors | null {
  const value = typeof control.value === 'string'
    ? control.value.trim()
    : '';

  if (!value) {
    return null;
  }

  if (value.length < 2) {
    return {
      minlength: {
        requiredLength: 2,
        actualLength: value.length,
      },
    };
  }

  if (value.length > 100) {
    return {
      maxlength: {
        requiredLength: 100,
        actualLength: value.length,
      },
    };
  }

  return null;
}

function registrationDateValidator(
  control: AbstractControl
): ValidationErrors | null {
  const value = control.value as string;

  if (!value) {
    return null;
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return { invalidDate: true };
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsedDate = new Date(Date.UTC(year, month - 1, day));

  if (
    parsedDate.getUTCFullYear() !== year ||
    parsedDate.getUTCMonth() !== month - 1 ||
    parsedDate.getUTCDate() !== day
  ) {
    return { invalidDate: true };
  }

  const today = new Date();
  const todayValue = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, '0'),
    String(today.getDate()).padStart(2, '0'),
  ].join('-');

  return value > todayValue ? { futureDate: true } : null;
}

const requiredText = (maxLength = 255) =>
  new FormControl('', {
    nonNullable: true,
    validators: [
      Validators.required,
      Validators.pattern(/\S/),
      Validators.maxLength(maxLength)
    ]
  });

const optionalPhone = () =>
  new FormControl('', {
    nonNullable: true,
    validators: [
      Validators.maxLength(25),
      // Accept common international formats; require 7–15 digits when supplied.
      Validators.pattern(/^(?=(?:\D*\d){7,15}\D*$)\+?[0-9\s().-]{7,25}$/),
    ]
  });

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [ReactiveFormsModule, BusinessOrganizationForm, NgoOrganizationForm],
  templateUrl: './register.html',
  styleUrl: './register.scss'
})
export class Register {
  readonly selectedAccountType =
    signal<AccountType | null>(null);

  // 0: Account Type
  // 1: Account Details
  // 2: Organization Details
  readonly currentStep = signal(0);
  readonly resumeRepresentativeName = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/\S/), Validators.maxLength(180)],
  });
  readonly registrationError = signal<string | null>(null);

  readonly accountForm = new FormGroup(
    {
      firstName: new FormControl('', {
        nonNullable: true,
        validators: [
          Validators.required,
          Validators.pattern(/\S/),
          trimmedNameLength
        ]
      }),

      lastName: new FormControl('', {
        nonNullable: true,
        validators: [
          Validators.required,
          Validators.pattern(/\S/),
          trimmedNameLength
        ]
      }),

      email: new FormControl('', {
        nonNullable: true,
        validators: [
          Validators.required,
          Validators.email
        ]
      }),

      password: new FormControl('', {
        nonNullable: true,
        validators: [
          Validators.required,
          Validators.minLength(8),
          Validators.maxLength(128)
        ]
      }),

      confirmPassword: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required]
      }),

      phone: optionalPhone()
    },
    { validators: passwordsMatch }
  );

  readonly businessForm = new FormGroup({
    businessName: requiredText(180),
    registrationNumber: requiredText(100),

    businessType: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required]
    }),

    registeredAddress: requiredText(),
    city: requiredText(120),
    pickupLocation: requiredText(),

    contactEmail: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.email
      ]
    }),

    contactPhone: optionalPhone(),
    representativeDesignation: requiredText(100)
  });

  readonly ngoForm = new FormGroup({
    ngoName: requiredText(180),
    registrationNumber: requiredText(100),
    registrationAuthority: requiredText(180),

    registrationDate: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        registrationDateValidator
      ]
    }),

    registeredAddress: requiredText(),
    city: requiredText(120),
    operatingArea: requiredText(),

    contactEmail: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.email
      ]
    }),

    contactPhone: optionalPhone(),
    representativeDesignation: requiredText(100),
    distributionArea: requiredText(),
    operationalCapability: requiredText()
  });

  selectAccountType(type: AccountType): void {
    this.selectedAccountType.set(type);
  }

  continueToAccountDetails(): void {
    if (!this.selectedAccountType()) {
      return;
    }

    this.currentStep.set(1);
  }

  validateAccountDetails(): boolean {
    this.accountForm.markAllAsTouched();

    if (this.accountForm.invalid) {
      return false;
    }

    this.currentStep.set(2);
    return true;
  }

  validateOrganizationDetails(): boolean {
    const type = this.selectedAccountType();

    if (!type) {
      return false;
    }

    const form =
      type === 'business'
        ? this.businessForm
        : this.ngoForm;

    form.markAllAsTouched();
    if (this.resumedApplication?.draft === null) {
      this.resumeRepresentativeName.markAsTouched();

      if (this.resumeRepresentativeName.invalid) {
        return false;
      }
    }

    if (form.invalid) {
      return false;
    }

    // Proceed only after successful validation.
    this.currentStep.set(3);

    return true;
  }


  backToAccountDetails(): void {
    this.currentStep.set(1);
  }

// Provisional limits from the API contract.
// Confirm with the backend team before final integration.
  readonly maxDocumentSize = 5 * 1024 * 1024;
  readonly maxDocumentCount = 5;

  readonly selectedDocuments =
    signal<SelectedVerificationDocument[]>([]);
  readonly persistedDocuments = signal<SavedApplicationDocument[]>([]);
  readonly reviewDocuments = computed(() => {
    const documents = new Map<
      VerificationDocumentType,
      { type: VerificationDocumentType; filename: string }
    >();

    for (const document of this.persistedDocuments()) {
      documents.set(document.document_type, {
        type: document.document_type,
        filename: document.original_filename,
      });
    }

    for (const document of this.selectedDocuments()) {
      if (!documents.has(document.type)) {
        documents.set(document.type, {
          type: document.type,
          filename: document.file.name,
        });
      }
    }

    return Array.from(documents.values());
  });

  readonly documentCount = computed(() =>
    this.persistedDocuments().length + this.selectedDocuments().filter(
      selected => !this.persistedDocuments().some(
        persisted => persisted.document_type === selected.type,
      ),
    ).length,
  );

  readonly documentError = signal<string | null>(null);

  onDocumentSelected(
    event: Event,
    documentType: VerificationDocumentType
  ): void {
    if (this.isSubmittingApplication() || this.isDocumentUploaded(documentType)) {
      return;
    }
    const input = event.target as HTMLInputElement;
    const file = input.files?.item(0);

    this.documentError.set(null);

    if (!file) {
      return;
    }

    const allowedTypes = new Map([
      ['application/pdf', '.pdf'],
      ['image/jpeg', '.jpg'],
      ['image/png', '.png']
    ]);

    const extension = file.name
      .slice(file.name.lastIndexOf('.'))
      .toLowerCase();

    const expectedExtensions = new Map([
      ['application/pdf', ['.pdf']],
      ['image/jpeg', ['.jpg', '.jpeg']],
      ['image/png', ['.png']]
    ]);

    const validMimeType = allowedTypes.has(file.type);

    const validExtension =
      expectedExtensions.get(file.type)?.includes(extension) ?? false;

    if (!validMimeType || !validExtension) {
      this.documentError.set(
        'Only PDF, JPG and PNG documents are allowed.'
      );
      input.value = '';
      return;
    }

    if (file.size === 0 || file.size > this.maxDocumentSize) {
      this.documentError.set(
        'Each document must be larger than 0 bytes and no more than 5 MiB.'
      );
      input.value = '';
      return;
    }

    const existingDocuments = this.selectedDocuments()
      .filter(document => document.type !== documentType);

    if (this.persistedDocuments().length + existingDocuments.length >= this.maxDocumentCount) {
      this.documentError.set(
        `You can select a maximum of ${this.maxDocumentCount} documents.`
      );
      input.value = '';
      return;
    }

    this.selectedDocuments.set([
      ...existingDocuments,
      { type: documentType, file }
    ]);

    // Clear the native input so the same file can be selected again.
    input.value = '';
  }

  removeDocument(documentType: VerificationDocumentType): void {
    if (this.isSubmittingApplication() || this.isDocumentUploaded(documentType)) {
      return;
    }
    this.selectedDocuments.update(documents =>
      documents.filter(document => document.type !== documentType)
    );

    this.documentError.set(null);
  }

  backToOrganizationDetails(): void {
    this.currentStep.set(2);
  }

  hasRequiredDocuments(): boolean {
    const hasDocument = (type: VerificationDocumentType) =>
      this.persistedDocuments().some(document => document.document_type === type) ||
      this.selectedDocuments().some(document => document.type === type);
    const hasRegistration = hasDocument('registration_certificate');

    if (!hasRegistration) {
      return false;
    }

    if (this.selectedAccountType() === 'business') {
      const hasFoodPremises = hasDocument('food_premises_certificate');
      const hasTradeLicence = hasDocument('trade_licence');
      return hasFoodPremises && hasTradeLicence;
    }

    return true;
  }

  continueToReview(): void {
    this.documentError.set(null);

    if (!this.hasRequiredDocuments()) {
      this.documentError.set(
        this.selectedAccountType() === 'business'
          ? 'Please select your registration certificate, food premises certificate, and trade licence before continuing.'
          : 'Please select your organization registration certificate before continuing.'
      );
      return;
    }

    this.currentStep.set(4);
  }

  backToDocuments(): void {
    this.currentStep.set(3);
  }

  readonly informationDeclarationAccepted = signal(false);

  readonly verificationDeclarationAccepted = signal(false);

  readonly declarationsAccepted = computed(() =>
    this.informationDeclarationAccepted() &&
    this.verificationDeclarationAccepted()
  );

  setInformationDeclaration(checked: boolean): void {
    this.informationDeclarationAccepted.set(checked);
  }

  setVerificationDeclaration(checked: boolean): void {
    this.verificationDeclarationAccepted.set(checked);
  }
  buildAccountRegistrationRequest(): RegisterAccountRequest | null {
    const accountType = this.selectedAccountType();

    if (!accountType || this.accountForm.invalid) {
      return null;
    }

    const form = this.accountForm.getRawValue();

    return {
      first_name: form.firstName.trim(),
      last_name: form.lastName.trim(),
      email: form.email.trim().toLowerCase(),
      password: form.password,
      phone: form.phone.trim() || null,
      account_type: accountType
    };
  }
  buildNgoApplicationRequest(): CreateNgoApplicationRequest | null {
    if (this.selectedAccountType() !== 'ngo' || this.ngoForm.invalid) {
      return null;
    }

    const organization = this.ngoForm.getRawValue();
    const account = this.accountForm.getRawValue();

    const name = organization.ngoName.trim();
    const addressLine = organization.registeredAddress.trim();
    const city = organization.city.trim();
    const representativeName = this.resumedApplication?.draft === null
      ? this.resumeRepresentativeName.value.trim()
      : `${account.firstName.trim()} ${account.lastName.trim()}`.trim();

    if (!name || !addressLine || !city || !representativeName) {
      return null;
    }

    return {
      organization_type: 'ngo',
      registration_authority: organization.registrationAuthority.trim(),
      registration_date: organization.registrationDate,
      operational_details: {
        operating_area: organization.operatingArea.trim(),
        distribution_area: organization.distributionArea.trim(),
        operational_capability: organization.operationalCapability.trim(),
      },
      name,
      registration_number: organization.registrationNumber.trim() || undefined,
      contact_email: organization.contactEmail.trim().toLowerCase(),
      contact_phone: organization.contactPhone.trim() || undefined,
      address_line: addressLine,
      city,
      representative_name: representativeName,
      representative_designation: organization.representativeDesignation.trim(),
    };
  }
  buildBusinessApplicationRequest(): CreateBusinessApplicationRequest | null {
    if (this.selectedAccountType() !== 'business' || this.businessForm.invalid) {
      return null;
    }

    const organization = this.businessForm.getRawValue();
    const account = this.accountForm.getRawValue();
    const subtype = organization.businessType;

    if (subtype !== 'restaurant' && subtype !== 'bakery') {
      return null;
    }

    const name = organization.businessName.trim();
    const addressLine = organization.registeredAddress.trim();
    const city = organization.city.trim();
    const representativeName = this.resumedApplication?.draft === null
      ? this.resumeRepresentativeName.value.trim()
      : `${account.firstName.trim()} ${account.lastName.trim()}`.trim();

    if (!name || !addressLine || !city || !representativeName) {
      return null;
    }

    return {
      organization_type: 'business',
      business_subtype: subtype,
      pickup_location: organization.pickupLocation.trim(),
      name,
      registration_number: organization.registrationNumber.trim() || undefined,
      contact_email: organization.contactEmail.trim().toLowerCase(),
      contact_phone: organization.contactPhone.trim() || undefined,
      address_line: addressLine,
      city,
      representative_name: representativeName,
      representative_designation: organization.representativeDesignation.trim(),
    };
  }

  handleAccountRegistrationError(response: unknown): void {
    const error = response instanceof HttpErrorResponse
      ? response.error?.error
      : undefined;

    const message = typeof error?.message === 'string'
      ? error.message.trim()
      : '';

    this.registrationError.set(
      message || 'We could not create your account. Please try again.'
    );

    if (Array.isArray(error?.fields)) {
      const fields = error.fields.filter(
        (field: Partial<ApiFieldError> | null): field is ApiFieldError =>
          typeof field?.field === 'string' &&
          typeof field?.message === 'string' &&
          typeof field?.code === 'string'
      );

      this.applyAccountServerErrors(fields);
    }

    this.currentStep.set(1);
  }

  private readonly accountServerErrors = new WeakMap<
    AbstractControl,
    { value: string; message: string }
  >();

  private readonly validateAccountServerError = (
    control: AbstractControl
  ): ValidationErrors | null => {
    const error = this.accountServerErrors.get(control);

    if (!error) {
      return null;
    }

    if (control.value !== error.value) {
      this.accountServerErrors.delete(control);
      return null;
    }

    return { server: error.message };
  };

  applyAccountServerErrors(fields: ApiFieldError[]): void {
    for (const fieldError of fields) {
      const controlName = mapRegistrationFieldError(fieldError.field);

      if (!controlName) {
        continue;
      }

      const control = this.accountForm.controls[controlName];
      this.accountServerErrors.set(control, {
        value: control.value,
        message: fieldError.message
      });

      control.addValidators(this.validateAccountServerError);
      control.markAsTouched();
      control.updateValueAndValidity();
    }
  }
  private readonly registrationApi = inject(RegistrationApi);
  private readonly navigationSession = inject(
    NavigationSessionService
  );

  private readonly permissions = inject(
    ActionPermissionsService
  );
  private readonly destroyRef = inject(DestroyRef);

  readonly isRegisteringAccount = signal(false);
  readonly accountCreated = signal(false);

  registerAccount(): void {
    if (this.isRegisteringAccount() || this.accountCreated()) {
      return;
    }

    this.accountForm.markAllAsTouched();
    const request = this.buildAccountRegistrationRequest();

    if (!request) {
      this.currentStep.set(1);
      return;
    }

    this.registrationError.set(null);
    this.isRegisteringAccount.set(true);

    this.registrationApi.registerAccount(request)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isRegisteringAccount.set(false)),
      )
      .subscribe({
        next: () => this.accountCreated.set(true),
        error: (response: unknown) => this.handleAccountRegistrationError(response),
      });
  }
  readonly isSubmittingApplication = signal(false);
  readonly applicationSubmitted = signal(false);
  readonly applicationSubmitError = signal<string | null>(null);
  readonly draftApplicationId = signal<number | null>(null);

  private readonly uploadedDocuments = new Set<SelectedVerificationDocument>();

  isDocumentUploaded(documentType: VerificationDocumentType): boolean {
    return this.persistedDocuments().some(
      document => document.document_type === documentType,
    ) || this.selectedDocuments().some(
      document => document.type === documentType && this.uploadedDocuments.has(document),
    );
  }

  persistedDocument(documentType: VerificationDocumentType): SavedApplicationDocument | undefined {
    return this.persistedDocuments().find(document => document.document_type === documentType);
  }

  documentsPendingUpload(): SelectedVerificationDocument[] {
    const persistedTypes = new Set(
      this.persistedDocuments().map(document => document.document_type),
    );
    return this.selectedDocuments().filter(
      document => !persistedTypes.has(document.type) && !this.uploadedDocuments.has(document),
    );
  }

  submitApplication(): void {
    if (
      this.currentStep() !== 4 ||
      this.isRegisteringAccount() ||
      this.isSubmittingApplication() ||
      this.applicationSubmitted() ||
      !this.declarationsAccepted() ||
      !this.hasRequiredDocuments()
    ) {
      return;
    }
    if (!this.canAttemptApplicationSubmission()) {
      this.applicationSubmitError.set(
        'Your current session does not allow this action. Please log in again.'
      );
      return;
    }
    const resume = this.resumedApplication;
    const account = resume ? null : this.buildAccountRegistrationRequest();
    const application = this.selectedAccountType() === 'business'
      ? this.buildBusinessApplicationRequest()
      : this.buildNgoApplicationRequest();

    if ((!resume && !account) || (this.draftApplicationId() === null && !application)) {
      this.applicationSubmitError.set(
        'Review your account and organization details before submitting.',
      );
      return;
    }

    this.registrationError.set(null);
    this.applicationSubmitError.set(null);
    this.isSubmittingApplication.set(true);

    const accessToken$ = resume
      ? of(resume.accessToken)
      : (this.accountCreated()
          ? of(null)
          : this.registrationApi.registerAccount(account!).pipe(
            tap(() => this.accountCreated.set(true)),
          )
      ).pipe(
        concatMap(() => this.registrationApi.login({
          email: account!.email,
          password: account!.password,
        })),
        map(({ data }) => data.access_token),
      );

    accessToken$.pipe(
      concatMap((token) => {
        if (
          resume &&
          (
            !this.canAttemptApplicationSubmission() ||
            this.navigationSession.accessToken() !== token
          )
        ) {
          throw new Error('Application session is no longer valid.');
        }

        const draftId = this.draftApplicationId();

        const applicationId$ = draftId !== null
          ? of(draftId)
          : this.registrationApi
            .createApplication(application!, token)
            .pipe(
              map(({ data: draft }) => {
                if (
                  resume &&
                  (
                    !this.navigationSession.isAuthenticated() ||
                    this.navigationSession.accessToken() !== token
                  )
                ) {
                  throw new Error(
                    'Application session is no longer valid.'
                  );
                }

                if (
                  !Number.isSafeInteger(draft.application_id) ||
                  draft.application_id <= 0
                ) {
                  throw new Error(
                    'Invalid application ID received.'
                  );
                }

                this.draftApplicationId.set(
                  draft.application_id
                );

                return draft.application_id;
              })
            );


        return applicationId$.pipe(
          concatMap(applicationId => {
            // Both new drafts and resumed drafts require
            // fresh permissions before document uploads.
            if (!resume) {
              return of(applicationId);
            }

            return this.navigationSession
              .refreshAccountContext()
              .pipe(
                map(refreshed => {
                  if (
                    !refreshed ||
                    this.navigationSession.accessToken() !== token ||
                    !this.canProceedWithApplication()
                  ) {
                    throw new Error(
                      'Unable to confirm application permissions.'
                    );
                  }

                  return applicationId;
                }),
              );
          }),

          concatMap((applicationId) => {
            const remainingDocuments = this.documentsPendingUpload();

            return from(remainingDocuments).pipe(

              concatMap((document) => {
                if (resume && !this.canProceedWithApplication()) {
                  throw new Error('Application session is no longer valid.');
                }

                return this.registrationApi.uploadVerificationDocument(
                  applicationId,
                  token,
                  document.type,
                  document.file,
                ).pipe(

                  tap(() => {
                    if (
                      resume &&
                      (
                        this.navigationSession.accessToken() !== token ||
                        !this.canProceedWithApplication()
                      )
                    ) {
                      throw new Error(
                        'Application session is no longer valid.'
                      );
                    }

                    this.uploadedDocuments.add(document);
                  })

                );
              }),
              startWith(null),
              last(),

              concatMap(() => {
                if (resume && !this.canProceedWithApplication()) {
                  throw new Error('Application session is no longer valid.');
                }

                return this.registrationApi.submitApplication(
                  applicationId,
                  token
                );
              }),

            );
          }),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.isSubmittingApplication.set(false)),
    ).subscribe({
      next: (response) => {

        if (
          resume &&
          (
            !this.navigationSession.isAuthenticated() ||
            this.navigationSession.accessToken() !==
            resume.accessToken
          )
        ) {
          return;
        }

        if (response?.data?.status !== 'pending_verification') {
          this.applicationSubmitError.set(
            'We could not confirm submission. Check your application status.',
          );
          return;
        }

        this.applicationSubmitted.set(true);
        this.accountForm.controls.password.reset();
        this.accountForm.controls.confirmPassword.reset();
        this.selectedDocuments.set([]);
        this.persistedDocuments.set([]);
        this.uploadedDocuments.clear();

        if (
          resume &&
          this.navigationSession.accessToken() === resume.accessToken
        ) {
          this.navigationSession
            .refreshAccountContext()
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe();
        }

      },
      error: (response: unknown) => {

        if (
          resume &&
          this.navigationSession.accessToken() !==
          resume.accessToken
        ) {
          return;
        }

        if (!this.accountCreated()) {
          this.handleAccountRegistrationError(response);
          return;
        }


        if (
          resume &&
          response instanceof HttpErrorResponse &&
          response.status === 401
        ) {
          this.navigationSession.clear();
          this.applicationResume.context.set(null);

          this.applicationSubmitError.set(
            'Your session has expired. Log in again to continue your application.'
          );

          return;
        }


        const message = response instanceof HttpErrorResponse
          ? response.error?.error?.message
          : undefined;

        this.applicationSubmitError.set(
          typeof message === 'string' && message.trim()
            ? message.trim()
            : 'We could not submit your application. Please try again.',
        );
      },
    });
  }
  private readonly applicationResume = inject(ApplicationResume);
  readonly resumedApplication = this.applicationResume.context();

  private canAttemptApplicationSubmission(): boolean {
    if (this.canProceedWithApplication()) {
      return true;
    }

    const resume = this.resumedApplication;

    // A newly created draft may exist locally while the
    // previous account context refresh has failed temporarily.
    // Allow revalidation only, not document upload or submission.
    return (
      resume !== null &&
      resume.draft === null &&
      this.draftApplicationId() !== null &&
      this.navigationSession.isAuthenticated() &&
      this.navigationSession.accessToken() === resume.accessToken &&
      this.permissions.canStartNewApplication()
    );
  }

  private canProceedWithApplication(): boolean {
    const resume = this.resumedApplication;

    // Preserve the public registration workflow.

    if (!resume) {
      const status = this.navigationSession.session().status;

      return (
        (status === 'anonymous' || status === 'error') &&
        this.navigationSession.accessToken() === null
      );
    }


    // Validate the current authenticated session.
    if (
      !this.navigationSession.isAuthenticated() ||
      this.navigationSession.accessToken() !== resume.accessToken
    ) {
      return false;
    }

    // Once an application exists, draft permissions are required.
    if (this.draftApplicationId() !== null) {
      return this.permissions.canSubmitApplication();
    }

    // Existing account without an application.
    return (
      resume.draft === null &&
      this.permissions.canStartNewApplication()
    );
  }

  constructor() {
    const resume = this.resumedApplication;

    if (resume) {
      this.applicationResume.context.set(null);
      this.accountCreated.set(true);
      this.accountForm.controls.email.setValue(resume.email);

      if (resume.draft === null) {
        this.selectedAccountType.set(resume.accountType);
        this.currentStep.set(2);
      } else {
        this.selectedAccountType.set(resume.draft.draft_details.organization_type);
        this.draftApplicationId.set(resume.draft.application_id);
        this.persistedDocuments.set(resume.draft.documents ?? []);
        this.currentStep.set(3);
      }
    }
  }


}
