import { ComponentFixture, TestBed } from '@angular/core/testing';

import type { CreateApplicationRequest } from '../services/registration-api';
import { Register, type SelectedVerificationDocument } from './register';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';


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

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('renders field-level validation messages for invalid business name and registration number', () => {
    component.selectAccountType('business');
    component.businessForm.patchValue({
      businessName: '',
      registrationNumber: '',
    });
    component.currentStep.set(2);

    component.validateOrganizationDetails();
    fixture.detectChanges();

    const page = fixture.nativeElement as HTMLElement;

    expect(
      page.querySelector('#businessName')?.parentElement?.querySelector('[role="alert"]')?.textContent?.trim(),
    ).toBe('Enter a registered business name (up to 180 characters).');

    expect(
      page.querySelector('#businessRegistrationNumber')?.parentElement?.querySelector('[role="alert"]')?.textContent?.trim(),
    ).toBe('Enter a valid registration number (up to 100 characters).');
  });

  it('renders field-level validation messages for invalid NGO name and registration number', () => {
    component.selectAccountType('ngo');
    component.ngoForm.patchValue({
      ngoName: '',
      registrationNumber: '',
    });
    component.currentStep.set(2);

    component.validateOrganizationDetails();
    fixture.detectChanges();

    const page = fixture.nativeElement as HTMLElement;

    expect(
      page.querySelector('#ngoName')?.parentElement?.querySelector('[role="alert"]')?.textContent?.trim(),
    ).toBe('Enter a registered NGO name (up to 180 characters).');

    expect(
      page.querySelector('#ngoRegistrationNumber')?.parentElement?.querySelector('[role="alert"]')?.textContent?.trim(),
    ).toBe('Enter an NGO registration number (up to 100 characters).');
  });

  it('rejects missing and whitespace-only required account fields', () => {
    component.accountForm.patchValue({
      firstName: '   ',
      lastName: '',
      email: '',
      password: '',
      confirmPassword: '',
    });

    expect(component.accountForm.invalid).toBe(true);
    expect(component.accountForm.controls.firstName.hasError('pattern')).toBe(true);
    expect(component.accountForm.controls.lastName.hasError('required')).toBe(true);
    expect(component.accountForm.controls.email.hasError('required')).toBe(true);
    expect(component.accountForm.controls.password.hasError('required')).toBe(true);
  });

  it('validates trimmed first and last names against the 2–100 character limits', () => {
    const firstName = component.accountForm.controls.firstName;
    const lastName = component.accountForm.controls.lastName;

    firstName.setValue(' A ');
    lastName.setValue(' B ');

    expect(firstName.hasError('minlength')).toBe(true);
    expect(firstName.getError('minlength').actualLength).toBe(1);
    expect(lastName.hasError('minlength')).toBe(true);
    expect(lastName.getError('minlength').actualLength).toBe(1);

    firstName.setValue(' Ab ');
    lastName.setValue(' Cd ');

    expect(firstName.valid).toBe(true);
    expect(lastName.valid).toBe(true);

    firstName.setValue(` ${'A'.repeat(101)} `);
    lastName.setValue(` ${'B'.repeat(101)} `);

    expect(firstName.hasError('maxlength')).toBe(true);
    expect(firstName.getError('maxlength').actualLength).toBe(101);
    expect(lastName.hasError('maxlength')).toBe(true);
    expect(lastName.getError('maxlength').actualLength).toBe(101);
  });

  it('enforces password minimum and maximum lengths', () => {
    const password = component.accountForm.controls.password;

    password.setValue('short');
    expect(password.hasError('minlength')).toBe(true);

    password.setValue('a'.repeat(129));
    expect(password.hasError('maxlength')).toBe(true);

    password.setValue('a'.repeat(8));
    expect(password.valid).toBe(true);

    password.setValue('a'.repeat(128));
    expect(password.valid).toBe(true);
  });

  it('allows an empty optional account phone and rejects invalid phone formats', () => {
    const phone = component.accountForm.controls.phone;

    phone.setValue('');
    expect(phone.valid).toBe(true);

    phone.setValue('+94 77 123 4567');
    expect(phone.valid).toBe(true);

    phone.setValue('123ABC');
    expect(phone.hasError('pattern')).toBe(true);

    phone.setValue('12345');
    expect(phone.hasError('pattern')).toBe(true);

    phone.setValue('1'.repeat(26));
    expect(phone.hasError('maxlength')).toBe(true);
  });

  it('allows empty optional organization contact phone numbers and rejects invalid formats', () => {
    const businessPhone = component.businessForm.controls.contactPhone;
    const ngoPhone = component.ngoForm.controls.contactPhone;

    businessPhone.setValue('');
    ngoPhone.setValue('');

    expect(businessPhone.valid).toBe(true);
    expect(ngoPhone.valid).toBe(true);

    businessPhone.setValue('123ABC');
    ngoPhone.setValue('12345');

    expect(businessPhone.hasError('pattern')).toBe(true);
    expect(ngoPhone.hasError('pattern')).toBe(true);

    businessPhone.setValue('+94 77 123 4567');
    ngoPhone.setValue('+94 77 123 4567');

    expect(businessPhone.valid).toBe(true);
    expect(ngoPhone.valid).toBe(true);
  });

  it('rejects invalid and future NGO registration dates', () => {
    const date = component.ngoForm.controls.registrationDate;
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const futureDate = [
      tomorrow.getFullYear(),
      String(tomorrow.getMonth() + 1).padStart(2, '0'),
      String(tomorrow.getDate()).padStart(2, '0'),
    ].join('-');

    date.setValue('2025-02-30');
    expect(date.hasError('invalidDate')).toBe(true);

    date.setValue(futureDate);
    expect(date.hasError('futureDate')).toBe(true);

    date.setValue('2020-01-01');
    expect(date.valid).toBe(true);
  });

  it('does not send a registration request when account details are invalid', () => {
    const http = TestBed.inject(HttpTestingController);

    component.selectAccountType('ngo');
    component.accountForm.patchValue({
      firstName: '',
      lastName: '',
      email: 'invalid-email',
      password: 'short',
      confirmPassword: 'different',
    });
    component.currentStep.set(4);

    component.registerAccount();

    expect(component.accountForm.invalid).toBe(true);
    expect(component.isRegisteringAccount()).toBe(false);
    http.expectNone({ method: 'POST', url: '/api/v1/auth/register' });
    http.verify();
  });
  it('does not send API requests when the NGO organization form is invalid', () => {
    const http = TestBed.inject(HttpTestingController);

    component.selectAccountType('ngo');
    component.accountForm.setValue({
      firstName: 'Demo',
      lastName: 'Applicant',
      email: 'demo@example.com',
      password: 'ExamplePassword123!',
      confirmPassword: 'ExamplePassword123!',
      phone: '',
    });
    component.ngoForm.setValue({
      ngoName: '',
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

    const certificate = new File(['test certificate'], 'certificate.pdf', {
      type: 'application/pdf',
    });
    component.selectedDocuments.set([
      { type: 'registration_certificate', file: certificate },
    ]);
    component.setInformationDeclaration(true);
    component.setVerificationDeclaration(true);
    component.currentStep.set(4);

    component.submitApplication();

    expect(component.accountForm.valid).toBe(true);
    expect(component.ngoForm.invalid).toBe(true);
    expect(component.applicationSubmitError()).toBe(
      'Review your account and organization details before submitting.',
    );
    expect(http.match(() => true).length).toBe(0);
    http.verify();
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
});
