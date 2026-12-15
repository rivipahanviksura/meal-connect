import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { NavigationSessionService } from '../../../core/services/navigation-session';

import { Login } from './login';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';

describe('Login', () => {
  let component: Login;
  let fixture: ComponentFixture<Login>;

  function flushAccountContext(
    http: HttpTestingController,
    status: 'pending_verification' | 'rejected' | 'verified',
  ): void {
    const request = http.expectOne({
      method: 'GET',
      url: '/api/v1/auth/me',
    });

    expect(request.request.headers.get('Authorization')).toBe('Bearer test-access-token');

    request.flush({
      data: {
        user_id: 1,
        role: 'ngo_staff',
        account_status: 'active',
        is_active: true,
        organization_id: 20,
        organization_type: 'ngo',
        membership_status: 'invited',
        membership_role: 'owner',
        membership_active: false,
        verification_status: {
          pending_verification: 'pending',
          rejected: 'rejected',
          verified: 'approved',
        }[status],
        application_status: status,
        can_access_organization_features: false,
      },
    });
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Login],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    fixture = TestBed.createComponent(Login);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });
  afterEach(() => {
    TestBed.inject(NavigationSessionService).clear();
    vi.restoreAllMocks();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('marks invalid login fields and prevents an API request', () => {
    const http = TestBed.inject(HttpTestingController);

    component.form.setValue({
      email: 'invalid-email',
      password: '',
    });

    component.submit();

    expect(component.form.invalid).toBe(true);
    expect(component.form.controls.email.touched).toBe(true);
    expect(component.form.controls.password.touched).toBe(true);
    expect(component.form.controls.email.hasError('email')).toBe(true);
    expect(component.form.controls.password.hasError('required')).toBe(true);
    expect(component.isSubmitting()).toBe(false);

    http.expectNone({
      method: 'POST',
      url: '/api/v1/auth/login',
    });
    http.verify();
  });
  it.each([
    {
      application: { status: 'pending_verification' },
      expectedMessage: 'Pending Verification. Your application is awaiting admin review.',
    },
    {
      application: { status: 'verified' },
      expectedMessage: 'Your organization application has been verified.',
    },
    {
      application: {
        status: 'rejected',
        review_note: 'Upload a clearer copy of the registration certificate.',
      },
      expectedMessage:
        'Your organization application was rejected. Upload a clearer copy of the registration certificate. Review the feedback and prepare the requested corrections before resubmitting.',
    },
  ] as const)(
    'shows $application.status after login and clears the feedback on logout',
    ({ application, expectedMessage }) => {
      const http = TestBed.inject(HttpTestingController);
      const page = fixture.nativeElement as HTMLElement;

      fixture.componentInstance.form.setValue({
        email: 'Demo@example.com',
        password: 'ExamplePassword123!',
      });
      fixture.detectChanges();

      const button = page.querySelector<HTMLButtonElement>('button[type="submit"]')!;
      button.click();
      fixture.detectChanges();

      expect(button.disabled).toBe(true);

      const request = http.expectOne({
        method: 'POST',
        url: '/api/v1/auth/login',
      });

      expect(request.request.body).toEqual({
        email: 'demo@example.com',
        password: 'ExamplePassword123!',
      });

      request.flush({
        data: {
          access_token: 'test-access-token',
          token_type: 'bearer',
          expires_in: 1800,
          user: {
            user_id: 1,
            email: 'demo@example.com',
            role: 'ngo_staff',
          },
        },
      });

      flushAccountContext(http, application.status);

      const applications = http.expectOne({
        method: 'GET',
        url: '/api/v1/organization-applications/me',
      });

      expect(applications.request.headers.get('Authorization')).toBe('Bearer test-access-token');

      applications.flush({
        data: [application],
        pagination: {
          page: 1,
          page_size: 20,
          total_items: 1,
          total_pages: 1,
        },
      });
      fixture.detectChanges();

      expect(page.querySelector('[role="status"]')?.textContent?.trim()).toBe(expectedMessage);
      expect(fixture.componentInstance.form.controls.password.value).toBe('');
      expect(button.disabled).toBe(false);
      expect(TestBed.inject(Router).navigateByUrl).not.toHaveBeenCalled();

      TestBed.inject(NavigationSessionService).clear();
      fixture.detectChanges();

      expect(component.loginMessage()).toBeNull();
      expect(page.textContent).not.toContain(expectedMessage);
      http.verify();
    },
  );

  it('shows the API error and allows another attempt after a 401', () => {
    const http = TestBed.inject(HttpTestingController);
    const page = fixture.nativeElement as HTMLElement;

    fixture.componentInstance.form.setValue({
      email: 'demo@example.com',
      password: 'WrongPassword123!',
    });
    fixture.detectChanges();

    const button = page.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    button.click();

    const request = http.expectOne({
      method: 'POST',
      url: '/api/v1/auth/login',
    });

    request.flush(
      {
        error: {
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid email or password.',
          fields: [],
        },
      },
      { status: 401, statusText: 'Unauthorized' },
    );
    http.expectNone({
      method: 'GET',
      url: '/api/v1/organization-applications/me',
    });
    fixture.detectChanges();

    expect(page.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'Invalid email or password.',
    );
    expect(page.querySelector('[role="status"]')).toBeNull();
    expect(button.disabled).toBe(false);
    expect(TestBed.inject(Router).navigateByUrl).not.toHaveBeenCalled();
    http.verify();
  });
  it('shows the login validation summary and the email field error', () => {
    const http = TestBed.inject(HttpTestingController);
    const page = fixture.nativeElement as HTMLElement;

    fixture.componentInstance.form.setValue({
      email: 'demo@example.com',
      password: 'ExamplePassword123!',
    });
    fixture.detectChanges();

    page.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();

    http.expectOne({ method: 'POST', url: '/api/v1/auth/login' }).flush(
      {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Please correct the invalid request fields.',
          fields: [
            {
              field: 'email',
              message: 'Check the email address.',
              code: 'invalid_email',
            },
          ],
        },
      },
      { status: 422, statusText: 'Unprocessable Entity' },
    );
    fixture.detectChanges();

    expect(page.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'Please correct the invalid request fields.',
    );
    expect(page.querySelector('#login-email-error')?.textContent?.trim()).toBe(
      'Check the email address.',
    );
    expect(page.querySelector('#login-email')?.getAttribute('aria-invalid')).toBe('true');

    http.verify();
  });

  function signInWithRejectedApplication(): HttpTestingController {
    const http = TestBed.inject(HttpTestingController);
    component.form.setValue({
      email: 'demo@example.com',
      password: 'ExamplePassword123!',
    });
    component.submit();

    http.expectOne({ method: 'POST', url: '/api/v1/auth/login' }).flush({
      data: {
        access_token: 'test-access-token',
        token_type: 'bearer',
        expires_in: 1800,
        user: { user_id: 1, email: 'demo@example.com', role: 'ngo_staff' },
      },
    });
    flushAccountContext(http, 'rejected');
    http
      .expectOne({
        method: 'GET',
        url: '/api/v1/organization-applications/me',
      })
      .flush({
        data: [
          {
            application_id: 42,
            status: 'rejected',
            review_note: 'Upload a clearer copy of the registration certificate.',
          },
        ],
        pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
      });
    fixture.detectChanges();
    return http;
  }

  it('resubmits the existing application and displays pending verification', () => {
    const http = signInWithRejectedApplication();
    const page = fixture.nativeElement as HTMLElement;
    const button = page.querySelector<HTMLButtonElement>('#resubmit-application')!;

    expect(button.textContent?.trim()).toBe('Resubmit for review');
    button.click();
    fixture.detectChanges();
    expect(button.disabled).toBe(true);

    const request = http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications/42/resubmit',
    });
    expect(request.request.headers.get('Authorization')).toBe('Bearer test-access-token');
    expect(request.request.body).toEqual({});
    expect(page.querySelector('[role="status"]')?.textContent).toContain('was rejected');

    request.flush({ data: { status: 'pending_verification' } });
    flushAccountContext(http, 'pending_verification');
    fixture.detectChanges();

    expect(page.querySelector('[role="status"]')?.textContent?.trim()).toBe(
      'Pending Verification. Your application is awaiting admin review.',
    );
    expect(page.querySelector('#resubmit-application')).toBeNull();
    http.verify();
  });

  it('keeps the rejection feedback and allows retry when resubmission fails', () => {
    const http = signInWithRejectedApplication();
    const page = fixture.nativeElement as HTMLElement;
    const button = page.querySelector<HTMLButtonElement>('#resubmit-application')!;
    const endpoint = { method: 'POST', url: '/api/v1/organization-applications/42/resubmit' };

    button.click();
    http.expectOne(endpoint).flush(
      {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Upload the corrected certificate before resubmitting.',
          fields: [],
        },
      },
      { status: 422, statusText: 'Unprocessable Entity' },
    );
    fixture.detectChanges();

    expect(page.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'Upload the corrected certificate before resubmitting.',
    );
    expect(page.querySelector('[role="status"]')?.textContent).toContain(
      'Upload a clearer copy of the registration certificate.',
    );
    expect(button.disabled).toBe(false);

    button.click();
    http.expectOne(endpoint).flush({ data: { status: 'pending_verification' } });
    flushAccountContext(http, 'pending_verification');
    fixture.detectChanges();

    expect(page.querySelector('[role="alert"]')).toBeNull();
    expect(page.querySelector('[role="status"]')?.textContent).toContain('Pending Verification');
    http.verify();
  });
  function selectCorrection(page: HTMLElement, file: File): HTMLButtonElement {
    const type = page.querySelector<HTMLSelectElement>('#correction-type')!;
    const input = page.querySelector<HTMLInputElement>('#correction-file')!;
    type.value = 'registration_certificate';
    Object.defineProperty(input, 'files', {
      value: { item: (index: number) => (index === 0 ? file : null) },
    });
    return page.querySelector<HTMLButtonElement>('fieldset button')!;
  }

  it('uploads a corrected document to the rejected application', () => {
    const http = signInWithRejectedApplication();
    const page = fixture.nativeElement as HTMLElement;
    const file = new File(['corrected certificate'], 'certificate.pdf', {
      type: 'application/pdf',
    });

    selectCorrection(page, file).click();
    fixture.detectChanges();
    const resubmit = page.querySelector<HTMLButtonElement>('#resubmit-application')!;
    expect(resubmit.disabled).toBe(true);

    const upload = http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications/42/documents',
    });
    expect(upload.request.headers.get('Authorization')).toBe('Bearer test-access-token');
    const body = upload.request.body as FormData;
    expect(body.get('document_type')).toBe('registration_certificate');
    expect(body.get('file')).toBe(file);
    http.expectNone('/api/v1/organization-applications/42/resubmit');

    upload.flush(null, { status: 201, statusText: 'Created' });
    fixture.detectChanges();

    expect(page.textContent).toContain('Corrected document uploaded.');
    expect(page.textContent).toContain('Your organization application was rejected.');
    expect(resubmit.disabled).toBe(false);
    http.verify();
  });

  it('rejects an unsupported corrected file before sending an upload', () => {
    const http = signInWithRejectedApplication();
    const page = fixture.nativeElement as HTMLElement;
    const file = new File(['text'], 'certificate.txt', { type: 'text/plain' });

    selectCorrection(page, file).click();
    fixture.detectChanges();

    expect(page.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'Choose a PDF, JPG or PNG file.',
    );
    http.expectNone('/api/v1/organization-applications/42/documents');
    http.verify();
  });

  it('hides rejected application actions after logout', () => {
    const http = signInWithRejectedApplication();
    const session = TestBed.inject(NavigationSessionService);
    const page = fixture.nativeElement as HTMLElement;

    expect(page.querySelector('#resubmit-application')).not.toBeNull();

    session.clear();
    fixture.detectChanges();

    expect(page.querySelector('#resubmit-application')).toBeNull();

    expect(page.querySelector('#correction-file')).toBeNull();

    http.verify();
  });

  it('clears verification feedback and the application context on logout', () => {
    const http = signInWithRejectedApplication();
    const page = fixture.nativeElement as HTMLElement;
    const session = TestBed.inject(NavigationSessionService);
    const file = new File(['bad file'], 'certificate.txt', { type: 'text/plain' });

    selectCorrection(page, file).click();
    component.applicationResume.context.set({
      draft: null,
      accountType: 'ngo',
      email: 'demo@example.com',
      accessToken: 'test-access-token',
    });
    fixture.detectChanges();
    expect(page.textContent).toContain('Your organization application was rejected.');
    expect(component.correctionError()).toBe('Choose a PDF, JPG or PNG file.');

    session.clear();
    fixture.detectChanges();

    expect(component.loginMessage()).toBeNull();
    expect(component.correctionError()).toBeNull();
    expect(component.correctionMessage()).toBeNull();
    expect(component.resubmitError()).toBeNull();
    expect(component.applicationResume.context()).toBeNull();
    expect(page.textContent).not.toContain('Upload a clearer copy');
    http.verify();
  });

  it('clears verification feedback when the session expires', () => {
    vi.useFakeTimers();
    try {
      const http = signInWithRejectedApplication();
      const session = TestBed.inject(NavigationSessionService);
      expect(component.loginMessage()).toContain('was rejected');

      vi.advanceTimersByTime(1800 * 1000);
      fixture.detectChanges();

      expect(session.session().status).toBe('anonymous');
      expect(component.loginMessage()).toBeNull();
      expect(component.canResubmit()).toBe(false);
      http.verify();
    } finally {
      vi.useRealTimers();
    }
  });

  it('clears feedback when a different account replaces the session', () => {
    const http = signInWithRejectedApplication();
    const session = TestBed.inject(NavigationSessionService);
    const previous = session.account()!;
    expect(component.loginMessage()).toContain('was rejected');

    session.establishSession({ ...previous, userId: 2 }, 'replacement-token', 1800);
    fixture.detectChanges();

    expect(session.account()?.userId).toBe(2);
    expect(component.loginMessage()).toBeNull();
    expect(component.canResubmit()).toBe(false);
    http.verify();
  });

  it('ignores application feedback from an invalidated session', () => {
    const http = TestBed.inject(HttpTestingController);
    const session = TestBed.inject(NavigationSessionService);
    component.form.setValue({ email: 'demo@example.com', password: 'ExamplePassword123!' });
    component.submit();

    http.expectOne({ method: 'POST', url: '/api/v1/auth/login' }).flush({
      data: {
        access_token: 'test-access-token',
        expires_in: 1800,
        user: { user_id: 1, email: 'demo@example.com', role: 'ngo_staff' },
      },
    });
    flushAccountContext(http, 'rejected');
    const applications = http.expectOne('/api/v1/organization-applications/me');

    const previous = session.account()!;
    session.clear();
    session.establishSession(previous, 'test-access-token', 1800);
    applications.flush({
      data: [{ application_id: 42, status: 'rejected', review_note: 'Old session feedback.' }],
    });
    fixture.detectChanges();

    expect(component.loginMessage()).toBeNull();
    expect(component.canResubmit()).toBe(false);
    expect(session.isAuthenticated()).toBe(true);
    http.verify();
  });

  it('ignores a delayed account-context response after logout during login', () => {
    const http = TestBed.inject(HttpTestingController);
    const session = TestBed.inject(NavigationSessionService);
    component.form.setValue({ email: 'demo@example.com', password: 'ExamplePassword123!' });
    component.submit();

    http.expectOne({ method: 'POST', url: '/api/v1/auth/login' }).flush({
      data: {
        access_token: 'test-access-token',
        expires_in: 1800,
        user: { user_id: 1, email: 'demo@example.com', role: 'ngo_staff' },
      },
    });
    session.clear();
    flushAccountContext(http, 'rejected');
    fixture.detectChanges();

    http.expectNone('/api/v1/organization-applications/me');
    expect(session.session().status).toBe('anonymous');
    expect(component.loginMessage()).toBeNull();
    http.verify();
  });

  it('blocks direct resubmission attempts after logout', () => {
    const http = signInWithRejectedApplication();
    const session = TestBed.inject(NavigationSessionService);

    session.clear();

    component.resubmit();

    http.expectNone('/api/v1/organization-applications/42/resubmit');

    http.verify();
  });

  it('blocks resubmission when the session token changes', () => {
    const http = signInWithRejectedApplication();
    const session = TestBed.inject(NavigationSessionService);
    const account = session.account()!;

    session.establishSession(account, 'different-token', 60);

    component.resubmit();

    http.expectNone('/api/v1/organization-applications/42/resubmit');

    http.verify();
  });

  it('blocks resubmission when application status becomes pending', () => {
    const http = signInWithRejectedApplication();
    const session = TestBed.inject(NavigationSessionService);

    session.setAuthenticatedAccount({
      ...session.account()!,
      verificationStatus: 'pending',
      applicationStatus: 'pending_verification',
      canAccessOrganizationFeatures: false,
    });

    component.resubmit();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('#resubmit-application')).toBeNull();

    http.expectNone('/api/v1/organization-applications/42/resubmit');

    http.verify();
  });

  it('clears the session when resubmission returns 401', () => {
    const http = signInWithRejectedApplication();
    const session = TestBed.inject(NavigationSessionService);

    component.resubmit();

    http
      .expectOne({
        method: 'POST',
        url: '/api/v1/organization-applications/42/resubmit',
      })
      .flush(
        {
          error: {
            message: 'Unauthorized',
          },
        },
        {
          status: 401,
          statusText: 'Unauthorized',
        },
      );

    fixture.detectChanges();

    expect(session.session().status).toBe('anonymous');
    expect(session.accessToken()).toBeNull();
    expect(session.account()).toBeNull();

    expect(fixture.nativeElement.querySelector('#resubmit-application')).toBeNull();

    http.verify();
  });

  it('ignores a successful resubmission response after logout', () => {
    const http = signInWithRejectedApplication();
    const session = TestBed.inject(NavigationSessionService);

    component.resubmit();

    const request = http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications/42/resubmit',
    });

    session.clear();

    request.flush({
      data: {
        status: 'pending_verification',
      },
    });

    expect(session.session().status).toBe('anonymous');
    expect(session.accessToken()).toBeNull();

    http.expectNone('/api/v1/auth/me');
    http.verify();
  });

  it('fails closed when resubmission returns an unexpected status', () => {
    const http = signInWithRejectedApplication();
    const session = TestBed.inject(NavigationSessionService);

    component.resubmit();

    http
      .expectOne({
        method: 'POST',
        url: '/api/v1/organization-applications/42/resubmit',
      })
      .flush({
        data: {
          status: 'rejected',
        },
      });

    fixture.detectChanges();

    expect(session.session().status).toBe('error');
    expect(session.accessToken()).toBeNull();
    expect(session.isAuthenticated()).toBe(false);

    http.expectNone('/api/v1/auth/me');
    http.verify();
  });

  it.each([
    ['business_staff', 'restaurant', 'staff'],
    ['business_staff', 'bakery', 'staff'],
    ['ngo_staff', 'ngo', 'staff'],
    ['business_staff', 'restaurant', 'owner'],
    ['business_staff', 'bakery', 'owner'],
    ['ngo_staff', 'ngo', 'owner'],
  ] as const)(
    'redirects approved %s (%s, %s) without application lookup',
    (role, organizationType, membershipRole) => {
      const http = TestBed.inject(HttpTestingController);
      const session = TestBed.inject(NavigationSessionService);

      component.form.setValue({
        email: 'staff@example.com',
        password: 'Test-Password!2026',
      });

      component.submit();

      http
        .expectOne({
          method: 'POST',
          url: '/api/v1/auth/login',
        })
        .flush({
          data: {
            access_token: 'staff-test-token',
            token_type: 'bearer',
            expires_in: 1800,
            user: {
              user_id: 5,
              email: 'staff@example.com',
              role,
            },
          },
        });

      const contextRequest = http.expectOne({
        method: 'GET',
        url: '/api/v1/auth/me',
      });

      expect(contextRequest.request.headers.get('Authorization')).toBe('Bearer staff-test-token');

      contextRequest.flush({
        data: {
          user_id: 5,
          role,
          account_status: 'active',
          is_active: true,
          organization_id: 20,
          organization_type: organizationType,
          membership_status: 'active',
          membership_role: membershipRole,
          membership_active: true,
          verification_status: 'approved',
          application_status: 'verified',
          can_access_organization_features: true,
        },
      });

      http.expectNone('/api/v1/organization-applications/me');

      expect(session.isAuthenticated()).toBe(true);
      expect(session.accessToken()).toBe('staff-test-token');
      expect(session.canAccessOrganizationFeatures()).toBe(true);
      expect(component.loginMessage()).toBe('Credentials verified.');
      expect(component.loginError()).toBeNull();
      expect(TestBed.inject(Router).navigateByUrl).toHaveBeenCalledExactlyOnceWith(
        role === 'business_staff' ? '/restaurant/dashboard' : '/ngo/dashboard',
        { replaceUrl: true },
      );

      http.verify();
    },
  );

  it('allows Admin login without organization application lookup', () => {
    const http = TestBed.inject(HttpTestingController);
    const session = TestBed.inject(NavigationSessionService);

    component.form.setValue({
      email: 'admin@example.com',
      password: 'Test-Password!2026',
    });

    component.submit();

    http
      .expectOne({
        method: 'POST',
        url: '/api/v1/auth/login',
      })
      .flush({
        data: {
          access_token: 'admin-test-token',
          token_type: 'bearer',
          expires_in: 1800,
          user: {
            user_id: 10,
            email: 'admin@example.com',
            role: 'admin',
          },
        },
      });

    http
      .expectOne({
        method: 'GET',
        url: '/api/v1/auth/me',
      })
      .flush({
        data: {
          user_id: 10,
          role: 'admin',
          account_status: 'active',
          is_active: true,
          organization_id: null,
          organization_type: null,
          membership_status: null,
          membership_role: null,
          membership_active: false,
          verification_status: null,
          application_status: null,
          can_access_organization_features: false,
        },
      });

    http.expectNone('/api/v1/organization-applications/me');

    expect(session.isAuthenticated()).toBe(true);
    expect(session.isAdmin()).toBe(true);
    expect(TestBed.inject(Router).navigateByUrl).toHaveBeenCalledExactlyOnceWith(
      '/admin/dashboard',
      { replaceUrl: true },
    );
    expect(session.canAccessOrganizationFeatures()).toBe(false);
    expect(component.loginMessage()).toBe('Credentials verified.');
    expect(component.loginError()).toBeNull();

    http.verify();
  });

  function createCorrectionInput(): HTMLInputElement {
    const input = document.createElement('input');
    input.type = 'file';

    const file = new File(['test certificate'], 'corrected-certificate.pdf', {
      type: 'application/pdf',
    });

    Object.defineProperty(input, 'files', {
      value: {
        item: (index: number) => (index === 0 ? file : null),
      },
    });

    return input;
  }

  it('blocks document uploads after logout', () => {
    const http = signInWithRejectedApplication();
    const session = TestBed.inject(NavigationSessionService);
    const input = createCorrectionInput();

    session.clear();

    component.uploadCorrection(input, 'registration_certificate');

    http.expectNone('/api/v1/organization-applications/42/documents');

    http.verify();
  });

  it('ignores successful document upload responses after logout', () => {
    const http = signInWithRejectedApplication();
    const session = TestBed.inject(NavigationSessionService);
    const input = createCorrectionInput();

    component.uploadCorrection(input, 'registration_certificate');

    const upload = http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications/42/documents',
    });

    session.clear();

    upload.flush(null, {
      status: 201,
      statusText: 'Created',
    });

    expect(component.correctionMessage()).toBeNull();
    expect(session.isAuthenticated()).toBe(false);
    expect(session.accessToken()).toBeNull();
    expect(component.isUploadingCorrection()).toBe(false);

    http.verify();
  });

  it('ignores document upload errors after logout', () => {
    const http = signInWithRejectedApplication();
    const session = TestBed.inject(NavigationSessionService);
    const input = createCorrectionInput();

    component.uploadCorrection(input, 'registration_certificate');

    const upload = http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications/42/documents',
    });

    session.clear();

    upload.flush(
      {
        error: {
          message: 'Upload failed',
        },
      },
      {
        status: 500,
        statusText: 'Internal Server Error',
      },
    );

    expect(component.correctionError()).toBeNull();
    expect(session.session().status).toBe('anonymous');
    expect(component.isUploadingCorrection()).toBe(false);

    http.verify();
  });

  it('does not clear a new session when an old upload returns 401', () => {
    const http = signInWithRejectedApplication();
    const session = TestBed.inject(NavigationSessionService);
    const input = createCorrectionInput();

    component.uploadCorrection(input, 'registration_certificate');

    const upload = http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications/42/documents',
    });

    const account = session.account()!;

    session.establishSession(account, 'new-session-token', 1800);

    upload.flush(
      {
        error: {
          message: 'Unauthorized',
        },
      },
      {
        status: 401,
        statusText: 'Unauthorized',
      },
    );

    expect(session.isAuthenticated()).toBe(true);
    expect(session.accessToken()).toBe('new-session-token');
    expect(component.correctionError()).toBeNull();

    http.verify();
  });

  it('ignores upload success after application permissions change', () => {
    const http = signInWithRejectedApplication();
    const session = TestBed.inject(NavigationSessionService);
    const input = createCorrectionInput();

    component.uploadCorrection(input, 'registration_certificate');

    const upload = http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications/42/documents',
    });

    session.setAuthenticatedAccount({
      ...session.account()!,
      verificationStatus: 'pending',
      applicationStatus: 'pending_verification',
      canAccessOrganizationFeatures: false,
    });

    upload.flush(null, {
      status: 201,
      statusText: 'Created',
    });

    expect(component.correctionMessage()).toBeNull();
    expect(component.canResubmit()).toBe(false);
    expect(session.isAuthenticated()).toBe(true);

    http.verify();
  });

  it('clears the current session when document upload returns 401', () => {
    const http = signInWithRejectedApplication();
    const session = TestBed.inject(NavigationSessionService);
    const input = createCorrectionInput();

    component.uploadCorrection(input, 'registration_certificate');

    http
      .expectOne({
        method: 'POST',
        url: '/api/v1/organization-applications/42/documents',
      })
      .flush(
        {
          error: {
            message: 'Unauthorized',
          },
        },
        {
          status: 401,
          statusText: 'Unauthorized',
        },
      );

    expect(session.session().status).toBe('anonymous');
    expect(session.accessToken()).toBeNull();
    expect(session.account()).toBeNull();
    expect(component.canResubmit()).toBe(false);

    expect(component.correctionError()).toContain('Please sign in again');

    http.verify();
  });
});
