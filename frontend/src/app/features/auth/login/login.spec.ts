
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';

import { Login } from './login';
import { OrganizationProfileSession } from
  '../../organization/services/organization-profile-session';

describe('Login', () => {
  let component: Login;
  let fixture: ComponentFixture<Login>;
  let http: HttpTestingController;
  let router: Router;
  let profileSession: OrganizationProfileSession;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Login],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Login);
    component = fixture.componentInstance;

    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    profileSession = TestBed.inject(OrganizationProfileSession);

    await fixture.whenStable();
  });

  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
  });

  function page(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function profileButton(): HTMLButtonElement | null {
    return page().querySelector<HTMLButtonElement>(
      '#view-organization-profile'
    );
  }

  function continueButton(): HTMLButtonElement | null {
    return page().querySelector<HTMLButtonElement>(
      '#continue-application'
    );
  }

  function startLogin(
    role = 'ngo_staff',
    password = 'ExamplePassword123!'
  ): void {
    component.form.setValue({
      email: 'Demo@example.com',
      password,
    });

    component.submit();

    http.expectOne({
      method: 'POST',
      url: '/api/v1/auth/login',
    }).flush({
      data: {
        access_token: 'test-access-token',
        token_type: 'bearer',
        expires_in: 1800,
        user: {
          user_id: 1,
          email: 'demo@example.com',
          role,
        },
      },
    });
  }

  function flushApplications(applications: unknown[]): void {
    const request = http.expectOne({
      method: 'GET',
      url: '/api/v1/organization-applications/me',
    });

    expect(
      request.request.headers.get('Authorization')
    ).toBe('Bearer test-access-token');

    request.flush({
      data: applications,
      pagination: {
        page: 1,
        page_size: 20,
        total_items: applications.length,
        total_pages: 1,
      },
    });

    fixture.detectChanges();
  }

  function signInWithRejectedApplication(): HttpTestingController {
    startLogin();

    flushApplications([
      {
        application_id: 42,
        status: 'rejected',
        review_note:
          'Upload a clearer copy of the registration certificate.',
      },
    ]);

    return http;
  }

  function selectCorrection(
    element: HTMLElement,
    file: File
  ): HTMLButtonElement {
    const type =
      element.querySelector<HTMLSelectElement>(
        '#correction-type'
      )!;

    const input =
      element.querySelector<HTMLInputElement>(
        '#correction-file'
      )!;

    type.value = 'registration_certificate';

    Object.defineProperty(input, 'files', {
      value: {
        item: (index: number) =>
          index === 0 ? file : null,
      },
    });

    return element.querySelector<HTMLButtonElement>(
      'fieldset button'
    )!;
  }

  // ==========================================
  // Existing login functionality tests
  // ==========================================

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it.each([
    {
      application: {
        status: 'pending_verification',
      },
      expectedMessage:
        'Pending Verification. Your application is awaiting admin review.',
    },
    {
      application: {
        status: 'rejected',
        review_note:
          'Upload a clearer copy of the registration certificate.',
      },
      expectedMessage:
        'Your organization application was rejected. Upload a clearer copy of the registration certificate. Review the feedback and prepare the requested corrections before resubmitting.',
    },
  ])(
    'shows $application.status and clears the password after login',
    ({ application, expectedMessage }) => {
      component.form.setValue({
        email: 'Demo@example.com',
        password: 'ExamplePassword123!',
      });

      fixture.detectChanges();

      const button =
        page().querySelector<HTMLButtonElement>(
          'button[type="submit"]'
        )!;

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

      flushApplications([application]);

      expect(
        page()
          .querySelector('[role="status"]')
          ?.textContent?.trim()
      ).toBe(expectedMessage);

      expect(
        component.form.controls.password.value
      ).toBe('');

      expect(button.disabled).toBe(false);
    }
  );

  it('shows the API error and allows another attempt after a 401', () => {
    component.form.setValue({
      email: 'demo@example.com',
      password: 'WrongPassword123!',
    });

    fixture.detectChanges();

    const button =
      page().querySelector<HTMLButtonElement>(
        'button[type="submit"]'
      )!;

    button.click();

    http.expectOne({
      method: 'POST',
      url: '/api/v1/auth/login',
    }).flush(
      {
        error: {
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid email or password.',
          fields: [],
        },
      },
      {
        status: 401,
        statusText: 'Unauthorized',
      }
    );

    http.expectNone({
      method: 'GET',
      url: '/api/v1/organization-applications/me',
    });

    fixture.detectChanges();

    expect(
      page()
        .querySelector('[role="alert"]')
        ?.textContent?.trim()
    ).toBe('Invalid email or password.');

    expect(
      page().querySelector('[role="status"]')
    ).toBeNull();

    expect(button.disabled).toBe(false);
  });

  it('shows the login validation summary and the email field error', () => {
    component.form.setValue({
      email: 'demo@example.com',
      password: 'ExamplePassword123!',
    });

    fixture.detectChanges();

    page()
      .querySelector<HTMLButtonElement>(
        'button[type="submit"]'
      )!
      .click();

    http.expectOne({
      method: 'POST',
      url: '/api/v1/auth/login',
    }).flush(
      {
        error: {
          code: 'VALIDATION_ERROR',
          message:
            'Please correct the invalid request fields.',
          fields: [
            {
              field: 'email',
              message: 'Check the email address.',
              code: 'invalid_email',
            },
          ],
        },
      },
      {
        status: 422,
        statusText: 'Unprocessable Entity',
      }
    );

    fixture.detectChanges();

    expect(
      page()
        .querySelector('[role="alert"]')
        ?.textContent?.trim()
    ).toBe(
      'Please correct the invalid request fields.'
    );

    expect(
      page()
        .querySelector('#login-email-error')
        ?.textContent?.trim()
    ).toBe('Check the email address.');

    expect(
      page()
        .querySelector('#login-email')
        ?.getAttribute('aria-invalid')
    ).toBe('true');
  });

  it('resubmits the existing application and displays pending verification', () => {
    signInWithRejectedApplication();

    const button =
      page().querySelector<HTMLButtonElement>(
        '#resubmit-application'
      )!;

    expect(button.textContent?.trim()).toBe(
      'Resubmit for review'
    );

    button.click();
    fixture.detectChanges();

    expect(button.disabled).toBe(true);

    const request = http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications/42/resubmit',
    });

    expect(
      request.request.headers.get('Authorization')
    ).toBe('Bearer test-access-token');

    expect(request.request.body).toEqual({});

    expect(
      page().querySelector('[role="status"]')?.textContent
    ).toContain('was rejected');

    request.flush({
      data: {
        status: 'pending_verification',
      },
    });

    fixture.detectChanges();

    expect(
      page()
        .querySelector('[role="status"]')
        ?.textContent?.trim()
    ).toBe(
      'Pending Verification. Your application is awaiting admin review.'
    );

    expect(
      page().querySelector('#resubmit-application')
    ).toBeNull();
  });

  it('keeps the rejection feedback and allows retry when resubmission fails', () => {
    signInWithRejectedApplication();

    const button =
      page().querySelector<HTMLButtonElement>(
        '#resubmit-application'
      )!;

    const endpoint = {
      method: 'POST',
      url: '/api/v1/organization-applications/42/resubmit',
    };

    button.click();

    http.expectOne(endpoint).flush(
      {
        error: {
          code: 'VALIDATION_ERROR',
          message:
            'Upload the corrected certificate before resubmitting.',
          fields: [],
        },
      },
      {
        status: 422,
        statusText: 'Unprocessable Entity',
      }
    );

    fixture.detectChanges();

    expect(
      page()
        .querySelector('[role="alert"]')
        ?.textContent?.trim()
    ).toBe(
      'Upload the corrected certificate before resubmitting.'
    );

    expect(
      page().querySelector('[role="status"]')?.textContent
    ).toContain(
      'Upload a clearer copy of the registration certificate.'
    );

    expect(button.disabled).toBe(false);

    button.click();

    http.expectOne(endpoint).flush({
      data: {
        status: 'pending_verification',
      },
    });

    fixture.detectChanges();

    expect(
      page().querySelector('[role="alert"]')
    ).toBeNull();

    expect(
      page().querySelector('[role="status"]')?.textContent
    ).toContain('Pending Verification');
  });

  it('uploads a corrected document to the rejected application', () => {
    signInWithRejectedApplication();

    const file = new File(
      ['corrected certificate'],
      'certificate.pdf',
      {
        type: 'application/pdf',
      }
    );

    selectCorrection(page(), file).click();
    fixture.detectChanges();

    const resubmit =
      page().querySelector<HTMLButtonElement>(
        '#resubmit-application'
      )!;

    expect(resubmit.disabled).toBe(true);

    const upload = http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications/42/documents',
    });

    expect(
      upload.request.headers.get('Authorization')
    ).toBe('Bearer test-access-token');

    const body = upload.request.body as FormData;

    expect(body.get('document_type')).toBe(
      'registration_certificate'
    );

    expect(body.get('file')).toBe(file);

    http.expectNone(
      '/api/v1/organization-applications/42/resubmit'
    );

    upload.flush(null, {
      status: 201,
      statusText: 'Created',
    });

    fixture.detectChanges();

    expect(page().textContent).toContain(
      'Corrected document uploaded.'
    );

    expect(page().textContent).toContain(
      'Your organization application was rejected.'
    );

    expect(resubmit.disabled).toBe(false);
  });

  it('rejects an unsupported corrected file before sending an upload', () => {
    signInWithRejectedApplication();

    const file = new File(
      ['text'],
      'certificate.txt',
      {
        type: 'text/plain',
      }
    );

    selectCorrection(page(), file).click();
    fixture.detectChanges();

    expect(
      page()
        .querySelector('[role="alert"]')
        ?.textContent?.trim()
    ).toBe('Choose a PDF, JPG or PNG file.');

    http.expectNone(
      '/api/v1/organization-applications/42/documents'
    );
  });

  // ==========================================
  // MEAL-86 profile navigation tests
  // ==========================================

  it('hides the profile button before authentication', () => {
    fixture.detectChanges();

    expect(component.canViewProfile()).toBe(false);
    expect(profileButton()).toBeNull();
    expect(continueButton()).toBeNull();
  });

  it('stores the access token for a business applicant', () => {
    startLogin('business_staff');

    flushApplications([
      {
        application_id: 1,
        status: 'draft',
      },
    ]);

    expect(profileSession.accessToken()).toBe(
      'test-access-token'
    );

    expect(
      profileSession.isAuthenticated()
    ).toBe(true);

    expect(component.canViewProfile()).toBe(true);
  });

  it('stores the access token for an NGO applicant', () => {
    startLogin('ngo_staff');

    flushApplications([
      {
        application_id: 2,
        status: 'pending_verification',
      },
    ]);

    expect(profileSession.accessToken()).toBe(
      'test-access-token'
    );

    expect(component.canViewProfile()).toBe(true);
  });

  it('shows only continue application when no application exists', () => {
    startLogin('business_staff');
    flushApplications([]);

    expect(component.canViewProfile()).toBe(false);
    expect(profileButton()).toBeNull();
    expect(continueButton()).not.toBeNull();

    expect(page().textContent).toContain(
      'You do not have an organization application yet.'
    );
  });

  it('preserves both navigation options for a saved draft', () => {
    startLogin('business_staff');

    flushApplications([
      {
        application_id: 1,
        status: 'draft',
        draft_details: {
          organization_type: 'business',
          business_subtype: 'restaurant',
          name: 'MEAL86 Demo Restaurant',
          registration_number: 'TEST-MEAL86-001',
          contact_email: 'demo@example.com',
          address_line: 'Demo Street',
          city: 'Colombo',
          representative_name: 'Demo Restaurant',
        },
      },
    ]);

    expect(component.canViewProfile()).toBe(true);
    expect(profileButton()).not.toBeNull();
    expect(continueButton()).not.toBeNull();

    expect(page().textContent).toContain(
      'Your application is saved as a draft.'
    );
  });

  it.each([
    'draft',
    'pending_verification',
    'rejected',
    'verified',
    'suspended',
  ])(
    'shows the profile button for %s status',
    (status) => {
      startLogin('business_staff');

      flushApplications([
        {
          application_id: 1,
          status,
        },
      ]);

      expect(component.canViewProfile()).toBe(true);
      expect(profileButton()).not.toBeNull();
    }
  );

  it.each([
    'pending_verification',
    'rejected',
    'verified',
    'suspended',
  ])(
    'does not show the registration resume button for %s status',
    (status) => {
      startLogin('business_staff');

      flushApplications([
        {
          application_id: 1,
          status,
        },
      ]);

      expect(continueButton()).toBeNull();
      expect(profileButton()).not.toBeNull();
    }
  );

  it('navigates to the organization profile using Angular Router', () => {
    const navigate = vi
      .spyOn(router, 'navigateByUrl')
      .mockResolvedValue(true);

    startLogin('business_staff');

    flushApplications([
      {
        application_id: 1,
        status: 'draft',
      },
    ]);

    profileButton()!.click();

    expect(navigate).toHaveBeenCalledTimes(1);

    expect(navigate).toHaveBeenCalledWith(
      '/organization/profile'
    );

    expect(profileSession.accessToken()).toBe(
      'test-access-token'
    );
  });

  it('preserves registration navigation when no application exists', () => {
    const navigate = vi
      .spyOn(router, 'navigateByUrl')
      .mockResolvedValue(true);

    startLogin('business_staff');
    flushApplications([]);

    continueButton()!.click();

    expect(navigate).toHaveBeenCalledTimes(1);

    expect(navigate).toHaveBeenCalledWith(
      '/register'
    );
  });

  it('prevents profile navigation without an authenticated session', () => {
    const navigate = vi
      .spyOn(router, 'navigateByUrl')
      .mockResolvedValue(true);

    component.viewOrganizationProfile();

    expect(navigate).not.toHaveBeenCalled();
  });

  it('prevents profile navigation when no application exists', () => {
    const navigate = vi
      .spyOn(router, 'navigateByUrl')
      .mockResolvedValue(true);

    startLogin('business_staff');
    flushApplications([]);

    component.viewOrganizationProfile();

    expect(navigate).not.toHaveBeenCalled();
  });

  it('hides the profile button when the session is cleared', () => {
    startLogin('business_staff');

    flushApplications([
      {
        application_id: 1,
        status: 'draft',
      },
    ]);

    expect(profileButton()).not.toBeNull();

    profileSession.clearSession();
    fixture.detectChanges();

    expect(component.canViewProfile()).toBe(false);
    expect(profileButton()).toBeNull();
  });

  it('does not expose the organization profile for an admin login', () => {
    startLogin('admin');

    http.expectNone({
      method: 'GET',
      url: '/api/v1/organization-applications/me',
    });

    fixture.detectChanges();

    expect(profileSession.accessToken()).toBeNull();
    expect(component.canViewProfile()).toBe(false);
    expect(profileButton()).toBeNull();
    expect(continueButton()).toBeNull();
  });

  it('clears the profile session when loading applications fails', () => {
    startLogin('business_staff');

    http.expectOne({
      method: 'GET',
      url: '/api/v1/organization-applications/me',
    }).flush(
      {
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Unable to load applications.',
          fields: [],
        },
      },
      {
        status: 500,
        statusText: 'Internal Server Error',
      }
    );

    fixture.detectChanges();

    expect(profileSession.accessToken()).toBeNull();
    expect(component.canViewProfile()).toBe(false);
    expect(profileButton()).toBeNull();

    expect(component.loginError()).toBe(
      'You signed in, but we could not load your application status. Please try again.'
    );
  });

  it('clears the previous profile session on a new login attempt', () => {
    startLogin('business_staff');

    flushApplications([
      {
        application_id: 1,
        status: 'draft',
      },
    ]);

    expect(profileButton()).not.toBeNull();

    component.form.setValue({
      email: 'another@example.com',
      password: 'WrongPassword123!',
    });

    component.submit();
    fixture.detectChanges();

    expect(profileSession.accessToken()).toBeNull();
    expect(component.canViewProfile()).toBe(false);
    expect(profileButton()).toBeNull();

    http.expectOne({
      method: 'POST',
      url: '/api/v1/auth/login',
    }).flush(
      {
        error: {
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid email or password.',
          fields: [],
        },
      },
      {
        status: 401,
        statusText: 'Unauthorized',
      }
    );

    fixture.detectChanges();

    expect(profileButton()).toBeNull();
  });

  it.each([
    'isSubmitting',
    'isResubmitting',
    'isUploadingCorrection',
  ] as const)(
    'disables profile navigation while %s is active',
    (busyState) => {
      const navigate = vi
        .spyOn(router, 'navigateByUrl')
        .mockResolvedValue(true);

      startLogin('business_staff');

      flushApplications([
        {
          application_id: 1,
          status: 'draft',
        },
      ]);

      component[busyState].set(true);
      fixture.detectChanges();

      expect(profileButton()?.disabled).toBe(true);

      component.viewOrganizationProfile();

      expect(navigate).not.toHaveBeenCalled();

      component[busyState].set(false);
      fixture.detectChanges();

      expect(profileButton()?.disabled).toBe(false);
    }
  );

  it('clears profile access after a correction upload returns 401', () => {
    signInWithRejectedApplication();

    const file = new File(
      ['corrected certificate'],
      'certificate.pdf',
      {
        type: 'application/pdf',
      }
    );

    selectCorrection(page(), file).click();

    http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications/42/documents',
    }).flush(
      {
        error: {
          code: 'UNAUTHORIZED',
          message: 'Session expired.',
          fields: [],
        },
      },
      {
        status: 401,
        statusText: 'Unauthorized',
      }
    );

    fixture.detectChanges();

    expect(profileSession.accessToken()).toBeNull();
    expect(component.canViewProfile()).toBe(false);
    expect(profileButton()).toBeNull();
    expect(component.canResubmit()).toBe(false);
  });

  it('clears profile access after resubmission returns 401', () => {
    signInWithRejectedApplication();

    component.resubmit();

    http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications/42/resubmit',
    }).flush(
      {
        error: {
          code: 'UNAUTHORIZED',
          message: 'Session expired.',
          fields: [],
        },
      },
      {
        status: 401,
        statusText: 'Unauthorized',
      }
    );

    fixture.detectChanges();

    expect(profileSession.accessToken()).toBeNull();
    expect(component.canViewProfile()).toBe(false);
    expect(profileButton()).toBeNull();
    expect(component.canResubmit()).toBe(false);
  });

  it('preserves profile access after successful resubmission', () => {
    signInWithRejectedApplication();

    component.resubmit();

    http.expectOne({
      method: 'POST',
      url: '/api/v1/organization-applications/42/resubmit',
    }).flush({
      data: {
        status: 'pending_verification',
      },
    });

    fixture.detectChanges();

    expect(component.canViewProfile()).toBe(true);
    expect(profileButton()).not.toBeNull();
    expect(component.canResubmit()).toBe(false);

    expect(component.loginMessage()).toContain(
      'Pending Verification'
    );
  });
});
