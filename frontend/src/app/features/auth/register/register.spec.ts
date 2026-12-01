import { ComponentFixture, TestBed } from '@angular/core/testing';

import type { CreateApplicationRequest } from '../services/registration-api';
import { Register, type SelectedVerificationDocument } from './register';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';

import { vi } from 'vitest';
import { NavigationSessionService } from '../../../core/services/navigation-session';
import { ApplicationResume } from '../services/application-resume';
import type { NavigationAccount } from '../../../core/models/navigation-account';


describe('Register', () => {
  let component: Register;
  let fixture: ComponentFixture<Register>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Register],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(Register);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });
  afterEach(() => {
    TestBed.inject(NavigationSessionService).clear();
    TestBed.inject(ApplicationResume).context.set(null);
    vi.useRealTimers();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
  it('shows the API error summary and the email field error after a 422 response', () => {
    const fixture = TestBed.createComponent(Register);
    const component = fixture.componentInstance;
    const page = fixture.nativeElement as HTMLElement;
    const http = TestBed.inject(HttpTestingController);

    component.selectAccountType('ngo');
    component.accountForm.patchValue({
      firstName: 'Demo',
      lastName: 'Applicant',
      email: 'demo@example.com',
      password: 'ExamplePassword123!',
      confirmPassword: 'ExamplePassword123!',
    });
    component.currentStep.set(4);

    component.registerAccount();

    const request = http.expectOne({
      method: 'POST',
      url: '/api/v1/auth/register',
    });

    request.flush(
      {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Please correct the invalid request fields.',
          fields: [
            {
              field: 'email',
              message: 'Enter a valid email address.',
              code: 'invalid_email',
            },
          ],
        },
      },
      { status: 422, statusText: 'Unprocessable Entity' },
    );

    fixture.detectChanges();

    expect(component.currentStep()).toBe(1);
    expect(component.isRegisteringAccount()).toBe(false);
    expect(component.accountCreated()).toBe(false);
    expect(page.querySelector('#registration-api-error')?.textContent?.trim())
      .toBe('Please correct the invalid request fields.');
    expect(page.querySelector('#email-error')?.textContent?.trim())
      .toBe('Enter a valid email address.');
    expect(page.querySelector('#email')?.getAttribute('aria-invalid'))
      .toBe('true');
    expect(component.accountForm.controls.email.value).toBe('demo@example.com');

    http.verify();
  });
  it('marks the account as created after 201 and prevents duplicate requests', () => {
    const fixture = TestBed.createComponent(Register);
    const component = fixture.componentInstance;
    const http = TestBed.inject(HttpTestingController);
    const endpoint = '/api/v1/auth/register';

    component.selectAccountType('ngo');
    component.accountForm.patchValue({
      firstName: 'Demo',
      lastName: 'Applicant',
      email: 'demo@example.com',
      password: 'ExamplePassword123!',
      confirmPassword: 'ExamplePassword123!',
    });
    component.currentStep.set(4);

    component.registerAccount();
    component.registerAccount();

    const request = http.expectOne({ method: 'POST', url: endpoint });

    expect(component.isRegisteringAccount()).toBe(true);
    expect(component.accountCreated()).toBe(false);

    request.flush(null, { status: 201, statusText: 'Created' });

    expect(component.isRegisteringAccount()).toBe(false);
    expect(component.accountCreated()).toBe(true);
    expect(component.registrationError()).toBeNull();

    component.registerAccount();
    http.expectNone({ method: 'POST', url: endpoint });
    http.verify();
  });

  function startNgoSubmission(
    http: HttpTestingController,
    page: HTMLElement,
    additionalDocuments: SelectedVerificationDocument[] = [],
  ): File {
    component.ngoForm.setValue({
      ngoName: 'Community Relief Foundation',
      registrationNumber: 'EXAMPLE-123',
      registrationAuthority: 'Example Registration Authority',
      registrationDate: '2020-01-01',
      registeredAddress: '10 Example Street',
      city: 'Colombo',
      operatingArea: 'Western Province',
      contactEmail: 'contact@example.com',
      contactPhone: '0112345678',
      representativeDesignation: 'Coordinator',
      distributionArea: 'Colombo District',
      operationalCapability: 'Local food distribution',
    });

    return startSubmission(http, page, {
      organization_type: 'ngo',
      representative_designation: 'Coordinator',
      registration_authority: 'Example Registration Authority',
      registration_date: '2020-01-01',
      operational_details: {
        operating_area: 'Western Province',
        distribution_area: 'Colombo District',
        operational_capability: 'Local food distribution',
      },
      name: 'Community Relief Foundation',
      registration_number: 'EXAMPLE-123',
      contact_email: 'contact@example.com',
      contact_phone: '0112345678',
      address_line: '10 Example Street',
      city: 'Colombo',
      representative_name: 'Demo Applicant',
    }, additionalDocuments);
  }

  function startSubmission(
    http: HttpTestingController,
    page: HTMLElement,
    application: CreateApplicationRequest,
    additionalDocuments: SelectedVerificationDocument[] = [],
  ): File {
    component.selectAccountType(application.organization_type);
    component.accountForm.setValue({
      firstName: 'Demo',
      lastName: 'Applicant',
      email: 'demo@example.com',
      password: 'ExamplePassword123!',
      confirmPassword: 'ExamplePassword123!',
      phone: '',
    });

    const certificate = new File(['test certificate'], 'certificate.pdf', {
      type: 'application/pdf',
    });

    component.selectedDocuments.set([
      { type: 'registration_certificate', file: certificate },
      ...additionalDocuments,
    ]);
    component.setInformationDeclaration(true);
    component.setVerificationDeclaration(true);
    component.currentStep.set(4);
    fixture.detectChanges();

    const submitButton = Array.from(page.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Submit Application',
    );

    expect(submitButton?.disabled).toBe(false);
    submitButton!.click();

    const register = http.expectOne({
      method: 'POST',
      url: '/api/v1/auth/register',
    });
    expect(register.request.body.account_type).toBe(application.organization_type);
    register.flush(null, { status: 201, statusText: 'Created' });

    const login = http.expectOne({
      method: 'POST',
      url: '/api/v1/auth/login',
    });
    expect(login.request.body).toEqual({
      email: 'demo@example.com',
      password: 'ExamplePassword123!',
    });
    login.flush({
      data: {
        access_token: 'test-access-token',
        token_type: 'bearer',
        expires_in: 1800,
        user: {
          user_id: 1,
          email: 'demo@example.com',
          role: application.organization_type === 'ngo' ? 'ngo_staff' : 'business_staff',
        },
      },
    });

    const draft = http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications',
    });
    expect(draft.request.headers.get('Authorization'))
      .toBe('Bearer test-access-token');
    expect(draft.request.body).toEqual(application);
    draft.flush(
      { data: { application_id: 42, organization_id: 42, status: 'draft' } },
      { status: 201, statusText: 'Created' },
    );

    return certificate;
  }

  it('submits an NGO application and shows Pending Verification after confirmation', () => {
    const page = fixture.nativeElement as HTMLElement;
    const http = TestBed.inject(HttpTestingController);
    const certificate = startNgoSubmission(http, page);

    expectSubmittedApplication(http, page, certificate);
  });

  it.each(['restaurant', 'bakery'] as const)(
    'submits a %s application and shows Pending Verification after confirmation',
    (businessType) => {
      const page = fixture.nativeElement as HTMLElement;
      const http = TestBed.inject(HttpTestingController);

      component.businessForm.setValue({
        businessName: 'Example Food Business',
        registrationNumber: 'EXAMPLE-456',
        businessType,
        registeredAddress: '20 Example Street',
        city: 'Colombo',
        pickupLocation: 'Rear entrance',
        contactEmail: 'business@example.com',
        contactPhone: '0112345678',
        representativeDesignation: 'Owner',
      });

      const certificate = startSubmission(http, page, {
        organization_type: 'business',
        business_subtype: businessType,
        pickup_location: 'Rear entrance',
        representative_designation: 'Owner',
        name: 'Example Food Business',
        registration_number: 'EXAMPLE-456',
        contact_email: 'business@example.com',
        contact_phone: '0112345678',
        address_line: '20 Example Street',
        city: 'Colombo',
        representative_name: 'Demo Applicant',
      });

      expectSubmittedApplication(http, page, certificate);
    },
  );

  function expectSubmittedApplication(
    http: HttpTestingController,
    page: HTMLElement,
    certificate: File,
  ): void {
    const upload = http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications/42/documents',
    });
    const uploadBody = upload.request.body as FormData;
    expect(uploadBody.get('document_type')).toBe('registration_certificate');
    expect(uploadBody.get('file')).toBe(certificate);

    const submitEndpoint = {
      method: 'POST',
      url: '/api/v1/organization-applications/42/submit',
    };
    http.expectNone(submitEndpoint);

    upload.flush(null, { status: 201, statusText: 'Created' });

    const submit = http.expectOne(submitEndpoint);
    expect(submit.request.headers.get('Authorization'))
      .toBe('Bearer test-access-token');
    expect(submit.request.body).toEqual({});
    fixture.detectChanges();

    expect(component.applicationSubmitted()).toBe(false);
    expect(page.textContent).not.toContain('Application submitted. Pending Verification.');

    submit.flush({ data: { status: 'pending_verification' } });
    fixture.detectChanges();

    expect(component.applicationSubmitted()).toBe(true);
    expect(component.isSubmittingApplication()).toBe(false);
    expect(page.textContent).toContain('Application submitted. Pending Verification.');
    expect(component.accountForm.controls.password.value).toBe('');
    expect(component.selectedDocuments()).toEqual([]);

    http.verify();
  }

  it.each([
    { status: 503, statusText: 'Service Unavailable' },
    { status: 422, statusText: 'Unprocessable Entity' },
  ])('retries only the failed document upload on the existing draft after $status', ({ status, statusText }) => {
    const page = fixture.nativeElement as HTMLElement;
    const http = TestBed.inject(HttpTestingController);
    const authorization = new File(['test authorization'], 'authorization.pdf', {
      type: 'application/pdf',
    });
    const certificate = startNgoSubmission(http, page, [
      { type: 'representative_authorization', file: authorization },
    ]);

    const documentEndpoint = {
      method: 'POST',
      url: '/api/v1/organization-applications/42/documents',
    };
    const submitEndpoint = {
      method: 'POST',
      url: '/api/v1/organization-applications/42/submit',
    };
    const firstUpload = http.expectOne(documentEndpoint);
    expect((firstUpload.request.body as FormData).get('file')).toBe(certificate);
    firstUpload.flush(null, { status: 201, statusText: 'Created' });

    const failedUpload = http.expectOne(documentEndpoint);
    expect((failedUpload.request.body as FormData).get('file')).toBe(authorization);
    failedUpload.flush(
      {
        error: {
          code: 'UPLOAD_FAILED',
          message: 'The document upload failed. Please try again.',
          fields: [],
        },
      },
      { status, statusText },
    );
    fixture.detectChanges();

    http.expectNone(submitEndpoint);
    expect(component.applicationSubmitted()).toBe(false);
    const alerts = Array.from(page.querySelectorAll('[role="alert"]'));
    expect(alerts.map((alert) => alert.textContent?.trim()))
      .toContain('The document upload failed. Please try again.');

    let fileToRetry = authorization;
    if (status === 422) {
      const findButton = (label: string) => Array.from(page.querySelectorAll('button')).find(
        (button) => button.textContent?.trim() === label,
      );

      expect(findButton('Back to Documents')?.disabled).toBe(false);
      findButton('Back to Documents')!.click();
      fixture.detectChanges();

      expect(findButton('Back')?.disabled).toBe(true);
      expect(page.querySelector<HTMLInputElement>('#registrationCertificate')?.disabled)
        .toBe(true);
      expect(page.querySelector<HTMLButtonElement>('[aria-label="Remove registration certificate"]')?.disabled)
        .toBe(true);

      const input = page.querySelector<HTMLInputElement>('#representativeAuthorization')!;
      expect(input.disabled).toBe(false);
      expect(page.querySelector<HTMLButtonElement>('[aria-label="Remove authorization document"]')?.disabled)
        .toBe(false);

      const replacement = new File(['corrected authorization'], 'corrected.pdf', {
        type: 'application/pdf',
      });
      Object.defineProperty(input, 'files', {
        value: { item: (index: number) => index === 0 ? replacement : null },
      });
      input.dispatchEvent(new Event('change'));
      fixture.detectChanges();

      expect(page.textContent).toContain('corrected.pdf');
      fileToRetry = replacement;
      findButton('Continue to Review')!.click();
      fixture.detectChanges();
    }

    const retryButton = Array.from(page.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Submit Application',
    );
    expect(retryButton?.disabled).toBe(false);
    retryButton!.click();

    http.expectNone({ method: 'POST', url: '/api/v1/auth/register' });
    const retryLogin = http.expectOne({
      method: 'POST',
      url: '/api/v1/auth/login',
    });
    retryLogin.flush({
      data: {
        access_token: 'retry-access-token',
        token_type: 'bearer',
        expires_in: 1800,
        user: {
          user_id: 1,
          email: 'demo@example.com',
          role: 'ngo_staff',
        },
      },
    });
    http.expectNone({ method: 'POST', url: '/api/v1/organization-applications' });

    const retriedUpload = http.expectOne(documentEndpoint);
    const retryBody = retriedUpload.request.body as FormData;
    expect(retriedUpload.request.headers.get('Authorization'))
      .toBe('Bearer retry-access-token');
    expect(retryBody.get('document_type')).toBe('representative_authorization');
    expect(retryBody.get('file')).toBe(fileToRetry);
    http.expectNone(submitEndpoint);

    retriedUpload.flush(null, { status: 201, statusText: 'Created' });
    http.expectNone(documentEndpoint);

    const submit = http.expectOne(submitEndpoint);
    expect(submit.request.headers.get('Authorization')).toBe('Bearer retry-access-token');
    submit.flush({ data: { status: 'pending_verification' } });
    fixture.detectChanges();

    expect(component.applicationSubmitted()).toBe(true);
    expect(component.isSubmittingApplication()).toBe(false);
    expect(page.textContent).toContain('Application submitted. Pending Verification.');
    http.verify();
  });

  const applicantAccount: NavigationAccount = {
    userId: 1,
    role: 'ngo_staff',
    isActive: true,
    accountStatus: 'active',
    canAccessOrganizationFeatures: false,
  };

  function prepareResumedApplication() {
    const session = TestBed.inject(
      NavigationSessionService
    );

    const applicationResume = TestBed.inject(
      ApplicationResume
    );

    const http = TestBed.inject(HttpTestingController);

    session.establishSession(
      applicantAccount,
      'resume-token',
      1800
    );

    applicationResume.context.set({
      draft: null,
      accountType: 'ngo',
      email: 'demo@example.com',
      accessToken: 'resume-token',
    });

    const resumedFixture = TestBed.createComponent(Register);
    const resumedComponent = resumedFixture.componentInstance;

    resumedComponent.ngoForm.setValue({
      ngoName: 'Community Relief Foundation',
      registrationNumber: 'EXAMPLE-123',
      registrationAuthority: 'Example Registration Authority',
      registrationDate: '2020-01-01',
      registeredAddress: '10 Example Street',
      city: 'Colombo',
      operatingArea: 'Western Province',
      contactEmail: 'contact@example.com',
      contactPhone: '0112345678',
      representativeDesignation: 'Coordinator',
      distributionArea: 'Colombo District',
      operationalCapability: 'Local food distribution',
    });

    resumedComponent.resumeRepresentativeName.setValue(
      'Demo Applicant'
    );

    resumedComponent.selectedDocuments.set([
      {
        type: 'registration_certificate',
        file: new File(
          ['test certificate'],
          'certificate.pdf',
          { type: 'application/pdf' }
        ),
      },
    ]);

    resumedComponent.setInformationDeclaration(true);
    resumedComponent.setVerificationDeclaration(true);
    resumedComponent.currentStep.set(4);

    resumedFixture.detectChanges();

    return {
      session,
      http,
      resumedFixture,
      resumedComponent,
    };
  }

  it('blocks resumed application submission after logout', () => {
    const {
      session,
      http,
      resumedComponent,
    } = prepareResumedApplication();

    session.clear();

    resumedComponent.submitApplication();

    http.expectNone({
      method: 'POST',
      url: '/api/v1/organization-applications',
    });

    expect(
      resumedComponent.applicationSubmitted()
    ).toBe(false);

    expect(
      resumedComponent.applicationSubmitError()
    ).toContain('current session does not allow');

    http.verify();
  });

  it('blocks resumed application submission after token expiration', () => {
    vi.useFakeTimers();

    const {
      session,
      http,
      resumedComponent,
    } = prepareResumedApplication();

    vi.advanceTimersByTime(1800 * 1000);

    expect(session.isAuthenticated()).toBe(false);
    expect(session.accessToken()).toBeNull();

    resumedComponent.submitApplication();

    http.expectNone({
      method: 'POST',
      url: '/api/v1/organization-applications',
    });

    expect(
      resumedComponent.applicationSubmitted()
    ).toBe(false);

    http.verify();
  });

  it('blocks resumed application submission with a different session token', () => {
    const {
      session,
      http,
      resumedComponent,
    } = prepareResumedApplication();

    session.establishSession(
      applicantAccount,
      'different-token',
      1800
    );

    resumedComponent.submitApplication();

    http.expectNone({
      method: 'POST',
      url: '/api/v1/organization-applications',
    });

    expect(
      resumedComponent.applicationSubmitError()
    ).toContain('current session does not allow');

    http.verify();
  });

  it('blocks resumed application submission after permissions change', () => {
    const {
      session,
      http,
      resumedComponent,
    } = prepareResumedApplication();

    session.setAuthenticatedAccount({
      ...applicantAccount,
      organizationId: 42,
      organizationType: 'ngo',
      membershipRole: 'owner',
      membershipStatus: 'invited',
      membershipActive: false,
      verificationStatus: 'pending',
      applicationStatus: 'pending_verification',
    });

    resumedComponent.submitApplication();

    http.expectNone({
      method: 'POST',
      url: '/api/v1/organization-applications',
    });

    expect(
      resumedComponent.applicationSubmitted()
    ).toBe(false);

    http.verify();
  });

  it('blocks resumed application submission by an Admin', () => {
    const {
      session,
      http,
      resumedComponent,
    } = prepareResumedApplication();

    session.establishSession({
      userId: 3,
      role: 'admin',
      isActive: true,
      accountStatus: 'active',
    }, 'admin-token', 1800);

    resumedComponent.submitApplication();

    http.expectNone({
      method: 'POST',
      url: '/api/v1/organization-applications',
    });

    expect(
      resumedComponent.applicationSubmitted()
    ).toBe(false);

    http.verify();
  });

  it('stops document uploads if logout occurs during application creation', () => {
    const {
      session,
      http,
      resumedComponent,
    } = prepareResumedApplication();

    resumedComponent.submitApplication();

    const create = http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications',
    });

    expect(
      create.request.headers.get('Authorization')
    ).toBe('Bearer resume-token');

    session.clear();

    create.flush({
      data: {
        application_id: 42,
        organization_id: 42,
        status: 'draft',
      },
    }, {
      status: 201,
      statusText: 'Created',
    });

    http.expectNone(
      '/api/v1/organization-applications/42/documents'
    );

    http.expectNone(
      '/api/v1/organization-applications/42/submit'
    );

    expect(
      resumedComponent.applicationSubmitted()
    ).toBe(false);

    http.verify();
  });

  it('stops final submission if logout occurs during document upload', () => {
    const {
      session,
      http,
      resumedComponent,
    } = prepareResumedApplication();

    resumedComponent.submitApplication();

    http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications',
    }).flush({
      data: {
        application_id: 42,
        organization_id: 42,
        status: 'draft',
      },
    }, {
      status: 201,
      statusText: 'Created',
    });

    const contextRequest = http.expectOne({
      method: 'GET',
      url: '/api/v1/auth/me',
    });

    expect(
      contextRequest.request.headers.get('Authorization')
    ).toBe('Bearer resume-token');

    contextRequest.flush({
      data: {
        user_id: 1,
        role: 'ngo_staff',
        account_status: 'active',
        is_active: true,
        organization_id: 42,
        organization_type: 'ngo',
        membership_status: 'invited',
        membership_role: 'owner',
        membership_active: false,
        verification_status: 'pending',
        application_status: 'draft',
        can_access_organization_features: false,
      },
    });

    const upload = http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications/42/documents',
    });

    session.clear();

    upload.flush(null, {
      status: 201,
      statusText: 'Created',
    });

    http.expectNone(
      '/api/v1/organization-applications/42/submit'
    );

    expect(
      resumedComponent.applicationSubmitted()
    ).toBe(false);

    http.verify();
  });

  function flushResumedAccountContext(
    http: HttpTestingController,
    status: 'draft' | 'pending_verification'
  ): void {
    const request = http.expectOne({
      method: 'GET',
      url: '/api/v1/auth/me',
    });

    expect(
      request.request.headers.get('Authorization')
    ).toBe('Bearer resume-token');

    request.flush({
      data: {
        user_id: 1,
        role: 'ngo_staff',
        account_status: 'active',
        is_active: true,
        organization_id: 42,
        organization_type: 'ngo',
        membership_status: 'invited',
        membership_role: 'owner',
        membership_active: false,
        verification_status: 'pending',
        application_status: status,
        can_access_organization_features: false,
      },
    });
  }

  it('successfully submits a resumed application and refreshes permissions', () => {
    const {
      session,
      http,
      resumedComponent,
    } = prepareResumedApplication();

    resumedComponent.submitApplication();

    http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications',
    }).flush({
      data: {
        application_id: 42,
        organization_id: 42,
        status: 'draft',
      },
    }, {
      status: 201,
      statusText: 'Created',
    });

    flushResumedAccountContext(http, 'draft');

    const upload = http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications/42/documents',
    });

    expect(
      upload.request.headers.get('Authorization')
    ).toBe('Bearer resume-token');

    upload.flush(null, {
      status: 201,
      statusText: 'Created',
    });

    const submit = http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications/42/submit',
    });

    expect(
      submit.request.headers.get('Authorization')
    ).toBe('Bearer resume-token');

    submit.flush({
      data: {
        status: 'pending_verification',
      },
    });

    flushResumedAccountContext(
      http,
      'pending_verification'
    );

    expect(
      resumedComponent.applicationSubmitted()
    ).toBe(true);

    expect(session.isAuthenticated()).toBe(true);

    expect(
      session.account()?.applicationStatus
    ).toBe('pending_verification');

    expect(
      session.canAccessOrganizationFeatures()
    ).toBe(false);

    http.verify();
  });

  it('successfully submits a resumed application and refreshes permissions', () => {
    const {
      session,
      http,
      resumedComponent,
    } = prepareResumedApplication();

    resumedComponent.submitApplication();

    http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications',
    }).flush({
      data: {
        application_id: 42,
        organization_id: 42,
        status: 'draft',
      },
    }, {
      status: 201,
      statusText: 'Created',
    });

    flushResumedAccountContext(http, 'draft');

    const upload = http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications/42/documents',
    });

    expect(
      upload.request.headers.get('Authorization')
    ).toBe('Bearer resume-token');

    upload.flush(null, {
      status: 201,
      statusText: 'Created',
    });

    const submit = http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications/42/submit',
    });

    expect(
      submit.request.headers.get('Authorization')
    ).toBe('Bearer resume-token');

    submit.flush({
      data: {
        status: 'pending_verification',
      },
    });

    flushResumedAccountContext(
      http,
      'pending_verification'
    );

    expect(
      resumedComponent.applicationSubmitted()
    ).toBe(true);

    expect(session.isAuthenticated()).toBe(true);

    expect(
      session.account()?.applicationStatus
    ).toBe('pending_verification');

    expect(
      session.canAccessOrganizationFeatures()
    ).toBe(false);

    http.verify();
  });

  it('blocks document uploads when account context refresh fails', () => {
    const {
      session,
      http,
      resumedComponent,
    } = prepareResumedApplication();

    resumedComponent.submitApplication();

    http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications',
    }).flush({
      data: {
        application_id: 42,
        organization_id: 42,
        status: 'draft',
      },
    }, {
      status: 201,
      statusText: 'Created',
    });

    http.expectOne({
      method: 'GET',
      url: '/api/v1/auth/me',
    }).flush(
      {
        error: {
          message: 'Account context unavailable',
        },
      },
      {
        status: 500,
        statusText: 'Internal Server Error',
      }
    );

    http.expectNone(
      '/api/v1/organization-applications/42/documents'
    );

    http.expectNone(
      '/api/v1/organization-applications/42/submit'
    );

    expect(session.session().status).toBe('error');
    expect(session.accessToken()).toBeNull();

    expect(
      resumedComponent.applicationSubmitted()
    ).toBe(false);

    http.verify();
  });

  it('blocks document uploads when refreshed application is not editable', () => {
    const {
      session,
      http,
      resumedComponent,
    } = prepareResumedApplication();

    resumedComponent.submitApplication();

    http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications',
    }).flush({
      data: {
        application_id: 42,
        organization_id: 42,
        status: 'draft',
      },
    }, {
      status: 201,
      statusText: 'Created',
    });

    flushResumedAccountContext(
      http,
      'pending_verification'
    );

    http.expectNone(
      '/api/v1/organization-applications/42/documents'
    );

    http.expectNone(
      '/api/v1/organization-applications/42/submit'
    );

    expect(
      resumedComponent.applicationSubmitted()
    ).toBe(false);

    expect(
      session.account()?.applicationStatus
    ).toBe('pending_verification');

    http.verify();
  });

  it('ignores final submission responses received after logout', () => {
    const {
      session,
      http,
      resumedComponent,
    } = prepareResumedApplication();

    resumedComponent.submitApplication();

    http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications',
    }).flush({
      data: {
        application_id: 42,
        organization_id: 42,
        status: 'draft',
      },
    }, {
      status: 201,
      statusText: 'Created',
    });

    flushResumedAccountContext(http, 'draft');

    http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications/42/documents',
    }).flush(null, {
      status: 201,
      statusText: 'Created',
    });

    const submit = http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications/42/submit',
    });

    session.clear();

    submit.flush({
      data: {
        status: 'pending_verification',
      },
    });

    expect(session.session().status).toBe('anonymous');
    expect(session.accessToken()).toBeNull();

    expect(
      resumedComponent.applicationSubmitted()
    ).toBe(false);

    http.expectNone('/api/v1/auth/me');

    http.verify();
  });

});
