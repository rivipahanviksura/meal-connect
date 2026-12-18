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

  it('counts restored documents and accepts them for mandatory-document validation', () => {
    component.selectAccountType('business');
    component.persistedDocuments.set([
      { document_id: 11, document_type: 'registration_certificate', original_filename: 'registration.pdf', content_type: 'application/pdf', file_size_bytes: 1200 },
      { document_id: 12, document_type: 'food_premises_certificate', original_filename: 'food-premises.pdf', content_type: 'application/pdf', file_size_bytes: 1300 },
      { document_id: 13, document_type: 'trade_licence', original_filename: 'trade-licence.pdf', content_type: 'application/pdf', file_size_bytes: 1400 },
    ]);

    expect(component.documentCount()).toBe(3);
    expect(component.hasRequiredDocuments()).toBe(true);
    expect(component.isDocumentUploaded('registration_certificate')).toBe(true);
    expect(component.isDocumentUploaded('food_premises_certificate')).toBe(true);
    expect(component.isDocumentUploaded('trade_licence')).toBe(true);
  });

  it('does not queue a restored document for another upload', () => {
    component.persistedDocuments.set([
      { document_id: 41, document_type: 'registration_certificate', original_filename: 'already-uploaded.pdf', content_type: 'application/pdf', file_size_bytes: 1200 },
    ]);
    const restoredTypeDuplicate = new File(['replacement'], 'registration-copy.pdf', { type: 'application/pdf' });
    const newDocument = new File(['new'], 'supporting.pdf', { type: 'application/pdf' });
    component.selectedDocuments.set([
      { type: 'registration_certificate', file: restoredTypeDuplicate },
      { type: 'supporting_document', file: newDocument },
    ]);

    expect(component.documentsPendingUpload()).toEqual([
      { type: 'supporting_document', file: newDocument },
    ]);
  });

  it('does not require business-specific documents for an NGO with a restored registration certificate', () => {
    component.selectAccountType('ngo');
    component.persistedDocuments.set([
      { document_id: 21, document_type: 'registration_certificate', original_filename: 'ngo-registration.pdf', content_type: 'application/pdf', file_size_bytes: 1500 },
    ]);

    expect(component.hasRequiredDocuments()).toBe(true);
    expect(component.documentCount()).toBe(1);
  });

  it('blocks business review when any mandatory document is missing from both restored and selected files', () => {
    component.selectAccountType('business');
    component.persistedDocuments.set([
      { document_id: 31, document_type: 'registration_certificate', original_filename: 'registration.pdf', content_type: 'application/pdf', file_size_bytes: 1500 },
      { document_id: 32, document_type: 'food_premises_certificate', original_filename: 'food.pdf', content_type: 'application/pdf', file_size_bytes: 1500 },
    ]);

    expect(component.hasRequiredDocuments()).toBe(false);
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
    ).toBe('Enter your registered business name.');

    expect(
      page.querySelector('#businessRegistrationNumber')?.parentElement?.querySelector('[role="alert"]')?.textContent?.trim(),
    ).toBe('Enter a valid registration number.');
  });
  it('renders persisted and newly selected documents on the review page', () => {
    component.selectAccountType('business');

    component.persistedDocuments.set([
      {
        document_id: 330,
        document_type: 'registration_certificate',
        original_filename: 'registration.pdf',
        content_type: 'application/pdf',
        file_size_bytes: 1200,
      },
      {
        document_id: 331,
        document_type: 'representative_authorization',
        original_filename: 'authorization.pdf',
        content_type: 'application/pdf',
        file_size_bytes: 1300,
      },
      {
        document_id: 332,
        document_type: 'supporting_document',
        original_filename: 'supporting.pdf',
        content_type: 'application/pdf',
        file_size_bytes: 1400,
      },
    ]);

    component.selectedDocuments.set([
      {
        type: 'food_premises_certificate',
        file: new File(['food'], 'food-premises.pdf', {
          type: 'application/pdf',
        }),
      },
      {
        type: 'trade_licence',
        file: new File(['trade'], 'trade-licence.pdf', {
          type: 'application/pdf',
        }),
      },
    ]);

    component.currentStep.set(4);
    fixture.detectChanges();

    const items = Array.from(
      fixture.nativeElement.querySelectorAll(
        '.review-documents li'
      )
    ) as HTMLElement[];

    expect(items.length).toBe(5);

    const text = items
      .map(item => item.textContent)
      .join(' ');

    expect(text).toContain('registration.pdf');
    expect(text).toContain('authorization.pdf');
    expect(text).toContain('supporting.pdf');
    expect(text).toContain('food-premises.pdf');
    expect(text).toContain('trade-licence.pdf');
  });
  it('does not duplicate persisted document types in the review summary', () => {
    component.persistedDocuments.set([
      {
        document_id: 330,
        document_type: 'registration_certificate',
        original_filename: 'original-registration.pdf',
        content_type: 'application/pdf',
        file_size_bytes: 1200,
      },
    ]);

    component.selectedDocuments.set([
      {
        type: 'registration_certificate',
        file: new File(['duplicate'], 'duplicate.pdf', {
          type: 'application/pdf',
        }),
      },
    ]);

    expect(component.reviewDocuments()).toEqual([
      {
        type: 'registration_certificate',
        filename: 'original-registration.pdf',
      },
    ]);

    expect(component.documentCount()).toBe(1);
  });
  it('includes persisted documents in the visible document counter', () => {
    component.selectAccountType('business');

    component.persistedDocuments.set([
      {
        document_id: 330,
        document_type: 'registration_certificate',
        original_filename: 'registration.pdf',
        content_type: 'application/pdf',
        file_size_bytes: 1200,
      },
    ]);

    component.selectedDocuments.set([
      {
        type: 'food_premises_certificate',
        file: new File(['food'], 'food-premises.pdf', {
          type: 'application/pdf',
        }),
      },
    ]);

    component.currentStep.set(3);
    fixture.detectChanges();

    const summary: HTMLElement =
      fixture.nativeElement.querySelector('.document-summary');

    expect(summary.textContent?.replace(/\s+/g, ' ').trim())
      .toContain('2 of 5 documents added');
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
    ).toBe('Enter your registered organization name.');

    expect(
      page.querySelector('#ngoRegistrationNumber')?.parentElement?.querySelector('[role="alert"]')?.textContent?.trim(),
    ).toBe('Enter your NGO registration number.');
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

    const docs: SelectedVerificationDocument[] = [
      { type: 'registration_certificate', file: certificate },
    ];

    if (application.organization_type === 'business') {
      const foodCert = new File(['test food cert'], 'food-premises.pdf', { type: 'application/pdf' });
      const tradeLic = new File(['test trade licence'], 'trade-licence.pdf', { type: 'application/pdf' });
      docs.push({ type: 'food_premises_certificate', file: foodCert });
      docs.push({ type: 'trade_licence', file: tradeLic });
    }

    component.selectedDocuments.set([
      ...docs,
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
    const isBusiness = component.selectedAccountType() === 'business';
    const documentTypes = isBusiness
      ? ['registration_certificate', 'food_premises_certificate', 'trade_licence']
      : ['registration_certificate'];

    const submitEndpoint = {
      method: 'POST',
      url: '/api/v1/organization-applications/42/submit',
    };

    for (let i = 0; i < documentTypes.length; i++) {
      const docType = documentTypes[i];
      const upload = http.expectOne({
        method: 'POST',
        url: '/api/v1/organization-applications/42/documents',
      });
      const uploadBody = upload.request.body as FormData;
      expect(uploadBody.get('document_type')).toBe(docType);
      if (docType === 'registration_certificate') {
        expect(uploadBody.get('file')).toBe(certificate);
      }

      if (i === documentTypes.length - 1) {
        http.expectNone(submitEndpoint);
      }

      upload.flush(null, { status: 201, statusText: 'Created' });
    }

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

  it('blocks document uploads but preserves session after temporary context failure', () => {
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

    expect(session.session().status).toBe('authenticated');
    expect(session.accessToken()).toBe('resume-token');
    expect(session.isAuthenticated()).toBe(true);

    expect(
      resumedComponent.applicationSubmitted()
    ).toBe(false);

    http.verify();
  });

  it('revalidates permissions before retrying an application after a temporary context failure', () => {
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

    http.expectOne('/api/v1/auth/me').flush({}, {
      status: 503,
      statusText: 'Service Unavailable',
    });

    expect(session.isAuthenticated()).toBe(true);
    expect(resumedComponent.applicationSubmitted()).toBe(false);

    http.expectNone(
      '/api/v1/organization-applications/42/documents'
    );

    // Retry the existing draft without creating another one.
    resumedComponent.submitApplication();

    http.expectNone({
      method: 'POST',
      url: '/api/v1/organization-applications',
    });

    http.expectNone(
      '/api/v1/organization-applications/42/documents'
    );

    // A second temporary failure still blocks mutations.
    http.expectOne('/api/v1/auth/me').flush({}, {
      status: 503,
      statusText: 'Service Unavailable',
    });

    expect(session.isAuthenticated()).toBe(true);

    http.expectNone(
      '/api/v1/organization-applications/42/documents'
    );

    http.expectNone(
      '/api/v1/organization-applications/42/submit'
    );

    // Retry again when account context becomes available.
    resumedComponent.submitApplication();

    http.expectNone({
      method: 'POST',
      url: '/api/v1/organization-applications',
    });

    flushResumedAccountContext(http, 'draft');

    http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications/42/documents',
    }).flush(null, {
      status: 201,
      statusText: 'Created',
    });

    http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications/42/submit',
    }).flush({
      data: {
        status: 'pending_verification',
      },
    });

    flushResumedAccountContext(
      http,
      'pending_verification',
    );

    expect(resumedComponent.applicationSubmitted()).toBe(true);

    expect(session.account()?.applicationStatus)
      .toBe('pending_verification');

    http.verify();
  });

  it('invalidates the session and blocks uploads after authoritative context denial', () => {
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

    http.expectOne('/api/v1/auth/me').flush({}, {
      status: 403,
      statusText: 'Forbidden',
    });

    expect(session.session().status).toBe('error');
    expect(session.accessToken()).toBeNull();
    expect(resumedComponent.applicationSubmitted()).toBe(false);

    http.expectNone(
      '/api/v1/organization-applications/42/documents'
    );

    http.expectNone(
      '/api/v1/organization-applications/42/submit'
    );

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
