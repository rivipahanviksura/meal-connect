import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { sessionAuthorizationInterceptor } from '../../../core/interceptors/session-authorization.interceptor';
import { NavigationSessionService } from '../../../core/services/navigation-session';
import { Login } from './login';

describe('MEAL-232 login session changes with authorization interceptor', () => {
  const token = 'same-token';
  const loginUrl = '/api/v1/auth/login';
  const contextUrl = '/api/v1/auth/me';
  const applicationsUrl = '/api/v1/organization-applications/me';
  const uploadUrl = '/api/v1/organization-applications/42/documents';
  const resubmitUrl = '/api/v1/organization-applications/42/resubmit';

  let fixture: ComponentFixture<Login>;
  let component: Login;
  let http: HttpTestingController;
  let session: NavigationSessionService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Login],
      providers: [
        provideHttpClient(withInterceptors([sessionAuthorizationInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(Login);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    session = TestBed.inject(NavigationSessionService);
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    session.clear();
  });

  function startLogin(): TestRequest {
    component.form.setValue({
      email: 'demo@example.com',
      password: 'ExamplePassword123!',
    });
    component.submit();
    return http.expectOne({ method: 'POST', url: loginUrl });
  }

  function completeCredentials(request: TestRequest): void {
    request.flush({
      data: {
        access_token: token,
        expires_in: 1800,
        user: { user_id: 1, email: 'demo@example.com', role: 'ngo_staff' },
      },
    });
  }

  function completeContext(request: TestRequest): void {
    expect(request.request.headers.get('Authorization')).toBe('Bearer ' + token);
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
        verification_status: 'rejected',
        application_status: 'rejected',
        can_access_organization_features: false,
      },
    });
  }

  function finishApplications(request: TestRequest): void {
    request.flush({
      data: [{ application_id: 42, status: 'rejected', review_note: 'Current feedback.' }],
    });
    fixture.detectChanges();
    expect(component.loginMessage()).toContain('Current feedback.');
    expect(component.canResubmit()).toBe(true);
    expect(component.isSubmitting()).toBe(false);
  }

  function signIn(): void {
    completeCredentials(startLogin());
    completeContext(http.expectOne(contextUrl));
    finishApplications(http.expectOne(applicationsUrl));
  }

  function correctionInput(): HTMLInputElement {
    const input = document.createElement('input');
    input.type = 'file';
    const file = new File(['corrected'], 'certificate.pdf', { type: 'application/pdf' });
    Object.defineProperty(input, 'files', { value: { item: () => file } });
    return input;
  }

  function startCorrection(kind: 'upload' | 'resubmit'): TestRequest {
    if (kind === 'upload') {
      component.uploadCorrection(correctionInput(), 'registration_certificate');
      expect(component.isUploadingCorrection()).toBe(true);
      return http.expectOne({ method: 'POST', url: uploadUrl });
    }
    component.resubmit();
    expect(component.isResubmitting()).toBe(true);
    return http.expectOne({ method: 'POST', url: resubmitUrl });
  }

  it.each(['credentials', 'context'] as const)(
    'allows a new login before old %s finishes and keeps the new operation busy',
    stage => {
      let stale = startLogin();
      if (stage === 'context') {
        completeCredentials(stale);
        stale = http.expectOne(contextUrl);
      }
      expect(component.isSubmitting()).toBe(true);
      session.clear();

      // Start immediately, before the generation-change effect has run.
      const current = startLogin();
      expect(component.isSubmitting()).toBe(true);
      if (stage === 'credentials') {
        completeCredentials(stale);
      } else {
        completeContext(stale);
      }
      http.expectNone(contextUrl);
      http.expectNone(applicationsUrl);
      expect(component.isSubmitting()).toBe(true);
      expect(session.session().status).toBe('loading');

      completeCredentials(current);
      completeContext(http.expectOne(contextUrl));
      finishApplications(http.expectOne(applicationsUrl));
    },
  );

  it.each([200, 401, 403])(
    'ignores stale application response %s while a replacement login uses the same token',
    status => {
      completeCredentials(startLogin());
      completeContext(http.expectOne(contextUrl));
      const stale = http.expectOne(applicationsUrl);
      session.clear();

      completeCredentials(startLogin());
      completeContext(http.expectOne(contextUrl));
      const current = http.expectOne(applicationsUrl);
      const generation = session.sessionGeneration();

      if (status === 200) {
        stale.flush({ data: [{ application_id: 99, status: 'rejected', review_note: 'Old feedback.' }] });
      } else {
        stale.flush({}, { status, statusText: 'Denied' });
      }
      expect(session.sessionGeneration()).toBe(generation);
      expect(session.accessToken()).toBe(token);
      expect(session.isAuthenticated()).toBe(true);
      expect(component.isSubmitting()).toBe(true);
      expect(component.loginMessage()).toBeNull();
      http.expectNone(contextUrl);
      finishApplications(current);
    },
  );

  it.each([
    ['upload', 200], ['upload', 401], ['upload', 403],
    ['resubmit', 200], ['resubmit', 401], ['resubmit', 403],
  ] as const)(
    'releases stale %s, permits a same-token login, and isolates delayed response %s',
    (kind, status) => {
      signIn();
      const stale = startCorrection(kind);
      session.clear();

      // No detectChanges here: submit must release the stale operation synchronously.
      signIn();
      const current = startCorrection(kind);
      const generation = session.sessionGeneration();

      if (status === 200) {
        stale.flush(kind === 'upload' ? null : { data: { status: 'pending_verification' } });
      } else {
        stale.flush({}, { status, statusText: 'Denied' });
      }
      fixture.detectChanges();

      expect(session.sessionGeneration()).toBe(generation);
      expect(session.accessToken()).toBe(token);
      expect(session.isAuthenticated()).toBe(true);
      expect(component.loginMessage()).toContain('Current feedback.');
      expect(component.correctionError()).toBeNull();
      expect(component.correctionMessage()).toBeNull();
      expect(component.resubmitError()).toBeNull();
      expect(component.canResubmit()).toBe(true);
      expect(kind === 'upload' ? component.isUploadingCorrection() : component.isResubmitting()).toBe(true);
      http.expectNone(contextUrl);

      // Completing the current operation releases its own busy state.
      current.flush({}, { status: 422, statusText: 'Validation Error' });
      expect(component.isUploadingCorrection()).toBe(false);
      expect(component.isResubmitting()).toBe(false);
    },
  );

  it('releases the pending operation when the session changes, even without another submit', () => {
    signIn();
    const stale = startCorrection('upload');
    session.clear();
    fixture.detectChanges();

    expect(component.isUploadingCorrection()).toBe(false);
    expect(component.canResubmit()).toBe(false);
    expect(component.loginMessage()).toBeNull();
    stale.flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(session.session().status).toBe('anonymous');
    signIn();
  });

  it('still invalidates the current session when a protected request returns 401', () => {
    signIn();
    startCorrection('resubmit').flush({}, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();

    expect(session.session().status).toBe('error');
    expect(session.accessToken()).toBeNull();
    expect(component.isResubmitting()).toBe(false);
    expect(component.canResubmit()).toBe(false);
    signIn();
  });
});
