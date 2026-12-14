import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { of, Subject, throwError } from 'rxjs';
import { vi } from 'vitest';
import { OrganizationFeedback } from './organization-feedback';
import { RegistrationApi } from '../auth/services/registration-api';
import { NavigationSessionService } from '../../core/services/navigation-session';
import type { NavigationAccount } from '../../core/models/navigation-account';

describe('OrganizationFeedback', () => {
  let fixture: ComponentFixture<OrganizationFeedback>;
  let component: OrganizationFeedback;
  let account: ReturnType<typeof signal<NavigationAccount | null>>;
  let token: ReturnType<typeof signal<string | null>>;
  let api: {
    getMyApplications: ReturnType<typeof vi.fn>;
    uploadVerificationDocument: ReturnType<typeof vi.fn>;
    resubmitApplication: ReturnType<typeof vi.fn>;
  };
  let refresh: ReturnType<typeof vi.fn>;
  let expire: ReturnType<typeof vi.fn>;
  const rejected: NavigationAccount = {
    userId: 1,
    role: 'business_staff',
    isActive: true,
    accountStatus: 'active',
    organizationId: 22,
    organizationType: 'restaurant',
    membershipRole: 'owner',
    membershipStatus: 'invited',
    membershipActive: false,
    applicationStatus: 'rejected',
    verificationStatus: 'rejected',
    canAccessOrganizationFeatures: false,
  };
  const summary = {
    application_id: 22,
    organization_id: 22,
    name: 'Green Valley Foods',
    status: 'rejected',
    review_note: 'Upload registration certificate.',
  };
  const response = (data: unknown[]) => ({
    data,
    pagination: {
      page: 1,
      page_size: 20,
      total_items: data.length,
      total_pages: data.length ? 1 : 0,
    },
  });
  const uploadedDocument = {
    document_id: 31,
    document_type: 'registration_certificate',
    content_type: 'application/pdf',
    file_size_bytes: 11,
  };
  const submittedApplication = {
    application_id: 22,
    organization_id: 22,
    status: 'pending_verification',
  };
  function start() {
    fixture = TestBed.createComponent(OrganizationFeedback);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }
  function fileInput(file: File) {
    const input = document.createElement('input');
    Object.defineProperty(input, 'files', { value: [file] });
    return input;
  }
  beforeEach(async () => {
    account = signal<NavigationAccount | null>({ ...rejected });
    token = signal<string | null>('qa-token');
    refresh = vi.fn(() => of(true));
    expire = vi.fn(() => false);
    api = {
      getMyApplications: vi.fn(() => of(response([summary]))),
      uploadVerificationDocument: vi.fn(() => of({ data: uploadedDocument })),
      resubmitApplication: vi.fn(() => of({ data: submittedApplication })),
    };
    await TestBed.configureTestingModule({
      imports: [OrganizationFeedback],
      providers: [
        provideRouter([]),
        { provide: RegistrationApi, useValue: api },
        {
          provide: NavigationSessionService,
          useValue: {
            account,
            accessToken: token,
            isAuthenticated: () => !!account()?.isActive,
            canAccessOrganizationFeatures: () => account()?.canAccessOrganizationFeatures === true,
            expireSessionIfNeeded: expire,
            refreshAccountContext: refresh,
            clear: () => {
              token.set(null);
              account.set(null);
            },
          },
        },
      ],
    }).compileComponents();
  });
  afterEach(() => vi.restoreAllMocks());
  it('shows own rejection feedback and correction actions', () => {
    start();
    expect(fixture.nativeElement.textContent).toContain(summary.review_note);
    expect(component.canResubmit()).toBe(true);
    expect(api.getMyApplications).toHaveBeenCalledWith('qa-token');
  });
  it('rejects an application belonging to another organization', () => {
    api.getMyApplications.mockReturnValue(of(response([{ ...summary, organization_id: 99 }])));
    start();
    expect(component.application()).toBeNull();
    expect(component.canResubmit()).toBe(false);
  });
  it('does not load applications for non-owners', () => {
    account.set({ ...rejected, membershipRole: 'staff' });
    start();
    expect(api.getMyApplications).not.toHaveBeenCalled();
  });
  it('shows pending status without resubmission actions', () => {
    account.set({
      ...rejected,
      applicationStatus: 'pending_verification',
      verificationStatus: 'pending',
    });
    api.getMyApplications.mockReturnValue(
      of(response([{ ...summary, status: 'pending_verification' }])),
    );
    start();
    expect(component.application()?.status).toBe('pending_verification');
    component.onResubmit();
    expect(api.resubmitApplication).not.toHaveBeenCalled();
  });
  it('does not unlock verified features without backend account permission', () => {
    account.set({ ...rejected, applicationStatus: 'verified', verificationStatus: 'approved' });
    api.getMyApplications.mockReturnValue(of(response([{ ...summary, status: 'verified' }])));
    start();
    expect(component.unlocked()).toBe(false);
  });
  it('shows verified access when backend account permissions allow it', () => {
    account.set({
      ...rejected,
      applicationStatus: 'verified',
      verificationStatus: 'approved',
      membershipStatus: 'active',
      membershipActive: true,
      canAccessOrganizationFeatures: true,
    });
    api.getMyApplications.mockReturnValue(of(response([{ ...summary, status: 'verified' }])));
    start();
    expect(component.unlocked()).toBe(true);
  });
  it('uploads a valid file without automatically resubmitting', () => {
    start();
    const file = new File(['certificate'], 'certificate.pdf', { type: 'application/pdf' });
    component.uploadCorrection(fileInput(file));
    expect(api.uploadVerificationDocument).toHaveBeenCalledWith(
      22,
      'qa-token',
      'registration_certificate',
      file,
    );
    expect(api.resubmitApplication).not.toHaveBeenCalled();
    expect(component.feedbackMessage()).toContain('Corrected document uploaded');
  });
  it.each([
    null,
    {},
    { data: { ...uploadedDocument, document_id: 0 } },
    { data: { ...uploadedDocument, document_type: 'trade_licence' } },
    { data: { ...uploadedDocument, content_type: 'image/png' } },
    { data: { ...uploadedDocument, file_size_bytes: 12 } },
  ])('rejects malformed or mismatched upload response %#', (result) => {
    api.uploadVerificationDocument.mockReturnValue(of(result));
    start();
    const file = new File(['certificate'], 'certificate.pdf', { type: 'application/pdf' });
    component.uploadCorrection(fileInput(file));
    expect(component.feedbackMessage()).toBeNull();
    expect(component.errorMessage()).toContain('upload could not be confirmed');
    expect(component.canResubmit()).toBe(false);
    expect(api.resubmitApplication).not.toHaveBeenCalled();
  });
  it('rejects unsupported, empty and oversized files', () => {
    start();
    for (const file of [
      new File(['x'], 'file.exe', { type: 'application/pdf' }),
      new File([], 'file.pdf', { type: 'application/pdf' }),
      new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'file.pdf', { type: 'application/pdf' }),
    ])
      component.uploadCorrection(fileInput(file));
    expect(api.uploadVerificationDocument).not.toHaveBeenCalled();
  });
  it('refreshes backend status after confirmed resubmission', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    start();
    refresh.mockImplementation(() => {
      account.set({
        ...rejected,
        applicationStatus: 'pending_verification',
        verificationStatus: 'pending',
      });
      return of(true);
    });
    api.getMyApplications.mockReturnValue(
      of(response([{ ...summary, status: 'pending_verification' }])),
    );
    component.onResubmit();
    expect(api.resubmitApplication).toHaveBeenCalledWith(22, 'qa-token');
    expect(component.application()?.status).toBe('pending_verification');
    expect(component.canResubmit()).toBe(false);
  });
  it('does not resubmit if confirmation is cancelled', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    start();
    component.onResubmit();
    expect(api.resubmitApplication).not.toHaveBeenCalled();
  });
  it('rejects an unexpected resubmission response', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    api.resubmitApplication.mockReturnValue(
      of({ data: { ...submittedApplication, status: 'rejected' } }),
    );
    start();
    component.onResubmit();
    expect(component.feedbackMessage()).toBeNull();
    expect(component.application()).toBeNull();
    expect(component.errorMessage()).toContain('could not be confirmed');
  });
  it.each([
    null,
    { data: { status: 'pending_verification' } },
    { data: { ...submittedApplication, application_id: 99 } },
    { data: { ...submittedApplication, organization_id: 99 } },
  ])('rejects unconfirmed resubmission response %#', (result) => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    api.resubmitApplication.mockReturnValue(of(result));
    start();
    component.onResubmit();
    expect(component.feedbackMessage()).toBeNull();
    expect(component.application()).toBeNull();
    expect(component.errorMessage()).toContain('could not be confirmed');
    expect(refresh).toHaveBeenCalledTimes(1);
  });
  it('prevents duplicate requests while resubmission is pending', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const pending = new Subject<unknown>();
    api.resubmitApplication.mockReturnValue(pending);
    start();
    component.onResubmit();
    component.onResubmit();
    expect(api.resubmitApplication).toHaveBeenCalledTimes(1);
  });
  it('ignores an old application response after logout', () => {
    const pending = new Subject<unknown>();
    api.getMyApplications.mockReturnValue(pending);
    start();
    token.set(null);
    account.set(null);
    pending.next(response([summary]));
    pending.complete();
    fixture.detectChanges();
    expect(component.application()).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain(summary.review_note);
  });
  it('blocks protected mutations when expiration is detected', () => {
    start();
    expire.mockReturnValue(true);
    component.onResubmit();
    expect(api.resubmitApplication).not.toHaveBeenCalled();
  });
  it('renders structured validation errors', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    api.resubmitApplication.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 422,
            error: {
              error: {
                code: 'VALIDATION_ERROR',
                message: 'Correct the documents.',
                fields: [
                  { field: 'documents', message: 'Certificate required.', code: 'required' },
                ],
              },
            },
          }),
      ),
    );
    start();
    component.onResubmit();
    expect(component.errorMessage()).toBe('Correct the documents.');
    expect(component.fieldErrors()).toEqual(['documents: Certificate required.']);
  });
});
