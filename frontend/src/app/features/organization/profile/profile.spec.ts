import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { of, throwError, Subject } from 'rxjs';
import { vi } from 'vitest';

import { Profile } from './profile';
import { OrganizationProfileApi } from '../services/organization-profile-api';
import { NavigationSessionService } from '../../../core/services/navigation-session';
import { ActionPermissionsService } from '../../../core/services/action-permissions';

import {
  ApplicationStatus,
  OrganizationApplication,
  MyApplicationsResponse,
  MAX_VERIFICATION_DOCUMENT_BYTES
} from '../models/organization-profile';

describe('MEAL-86 Organization Profile', () => {
  let fixture: ComponentFixture<Profile>;
  let component: Profile;

  const token = signal<string | null>('test-token');

  const profileApiMock = {
    getMyProfile: vi.fn(),
    updateDraft: vi.fn(),
    updateRejected: vi.fn(),
    uploadDocument: vi.fn(),
    submitApplication: vi.fn(),
    resubmitApplication: vi.fn()
  };

  const sessionMock = {
    account: () => ({ organizationId: 1 }),
    accessToken: token.asReadonly(),
    setError: vi.fn(() => token.set(null)),
    clear: vi.fn(),
    expireSessionIfNeeded: vi.fn(() => false),
    refreshAccountContext: vi.fn(() => of(true)),
    isAuthenticated: vi.fn(() => token() !== null)
  };

  const permissionsMock = {
    canViewOwnApplication: signal(true),
    canUploadApplicationDocuments: signal(true),
    canSubmitApplication: signal(true),
    canResubmitApplication: signal(true)
  };

  function makeApplication(
    status: ApplicationStatus
  ): OrganizationApplication {
    return {
      application_id: 1,
      organization_id: 1,
      name: 'Demo Restaurant',
      status,
      review_note:
        status === 'rejected'
          ? 'Please upload a clearer document.'
          : null,
      documents: [],
      draft_details:
        status === 'draft'
          ? {
              organization_type: 'business',
              business_subtype: 'restaurant',
              name: 'Demo Restaurant',
              contact_email: 'demo@example.com',
              address_line: 'Main Street',
              city: 'Colombo',
              representative_name: 'Test User'
            }
          : null
    };
  }

  function makeResponse(
    applications: OrganizationApplication[]
  ): MyApplicationsResponse {
    return {
      data: applications,
      pagination: {
        page: 1,
        page_size: 20,
        total_items: applications.length,
        total_pages: applications.length ? 1 : 0
      }
    };
  }

  function setApplicationStatus(
    status: ApplicationStatus
  ): void {
    profileApiMock.getMyProfile.mockReturnValue(
      of(makeResponse([makeApplication(status)]))
    );
  }

  function render(): void {
    fixture = TestBed.createComponent(Profile);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function pageText(): string {
    return (fixture.nativeElement as HTMLElement)
      .textContent ?? '';
  }

  function selectFile(file: File | null): void {
    const input = document.createElement('input');

    input.type = 'file';

    Object.defineProperty(input, 'files', {
      configurable: true,
      value: file ? [file] : []
    });

    input.addEventListener('change', event => {
      component.onFileSelected(event);
    });

    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  function selectDocumentType(value: string): void {
    const select = document.createElement('select');
    const option = document.createElement('option');

    option.value = value;
    select.appendChild(option);
    select.value = value;

    select.addEventListener('change', event => {
      component.onDocumentTypeChange(event);
    });

    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  function makeValidFile(): File {
    return new File(
      ['%PDF-1.4 test document'],
      'registration.pdf',
      { type: 'application/pdf' }
    );
  }

  function makeApiError(
    status: number,
    code: string,
    message: string
  ): HttpErrorResponse {
    return new HttpErrorResponse({
      status,
      error: {
        error: {
          code,
          message,
          fields: []
        }
      }
    });
  }


  it.each([
    'pending_verification',
    'verified',
    'rejected',
    'suspended'
  ] as const)(
    'displays organization details for %s without enabling draft editing',
    status => {
      const application = makeApplication(status);

      application.organization_details = {
        ...makeApplication('draft').draft_details!,
        contact_email: 'profile@example.com',
        address_line: 'Updated Main Street',
        representative_name: 'Profile Representative'
      };

      profileApiMock.getMyProfile.mockReturnValue(
        of(makeResponse([application]))
      );

      render();

      expect(pageText()).toContain('profile@example.com');
      expect(pageText()).toContain('Updated Main Street');
      expect(pageText()).toContain('Profile Representative');
      expect(component.canEditDraftDetails()).toBe(false);
      expect(component.canEditRejectedDetails()).toBe(
        status === 'rejected'
      );

      const editButton = fixture.nativeElement.querySelector(
        '#edit-organization-details'
      );

      if (status === 'rejected') {
        expect(editButton).not.toBeNull();
      } else {
        expect(editButton).toBeNull();
      }
    }
  );

  it('displays NGO operational profile details', () => {
    const application = makeApplication('verified');

    application.organization_details = {
      organization_type: 'ngo',
      name: application.name,
      contact_email: 'ngo@example.com',
      address_line: 'NGO Address',
      city: 'Colombo',
      representative_name: 'NGO Representative',
      registration_authority: 'Test Authority',
      operational_details: {
        operating_area: 'Western Province',
        distribution_area: 'Colombo',
        operational_capability: 'Community distribution'
      }
    };

    profileApiMock.getMyProfile.mockReturnValue(
      of(makeResponse([application]))
    );

    render();

    expect(pageText()).toContain('Test Authority');
    expect(pageText()).toContain('Western Province');
    expect(pageText()).toContain('Community distribution');
  });

  it('supports legacy profiles with a missing representative', () => {
    const application = makeApplication('verified');

    application.organization_details = {
      ...makeApplication('draft').draft_details!,
      representative_name: null
    };

    profileApiMock.getMyProfile.mockReturnValue(
      of(makeResponse([application]))
    );

    render();

    expect(component.application()).not.toBeNull();
    expect(pageText()).toContain('demo@example.com');
    expect(pageText()).toContain('Not provided');
  });

  it('rejects profile details with an inconsistent name', () => {
    const application = makeApplication('verified');

    application.organization_details = {
      ...makeApplication('draft').draft_details!,
      name: 'Different Organization'
    };

    profileApiMock.getMyProfile.mockReturnValue(
      of(makeResponse([application]))
    );

    render();

    expect(component.application()).toBeNull();
    expect(component.errorMessage()).toContain(
      'Invalid organization profile response'
    );
  });

  it('rejects malformed organization profile details', () => {
    const application = makeApplication('verified');

    const malformed = {
      ...application,
      organization_details: {
        ...makeApplication('draft').draft_details!,
        address_line: 12345
      }
    } as unknown as OrganizationApplication;

    profileApiMock.getMyProfile.mockReturnValue(
      of(makeResponse([malformed]))
    );

    render();

    expect(component.application()).toBeNull();
    expect(component.errorMessage()).toContain(
      'Invalid organization profile response'
    );
  });

  it('preserves draft details fallback for older responses', () => {
    setApplicationStatus('draft');

    render();

    expect(pageText()).toContain('demo@example.com');
    expect(component.canEditDraftDetails()).toBe(true);
  });

  beforeEach(async () => {
    token.set('test-token');
    vi.resetAllMocks();
    sessionMock.setError.mockImplementation(() => token.set(null));

    sessionMock.expireSessionIfNeeded.mockReturnValue(false);
    sessionMock.refreshAccountContext.mockReturnValue(of(true));

    permissionsMock.canViewOwnApplication.set(true);
    permissionsMock.canUploadApplicationDocuments.set(true);
    permissionsMock.canSubmitApplication.set(true);
    permissionsMock.canResubmitApplication.set(true);

    sessionMock.isAuthenticated.mockImplementation(
      () => token() !== null
    );

    sessionMock.clear.mockImplementation(
      () => token.set(null)
    );

    setApplicationStatus('draft');

    profileApiMock.uploadDocument.mockImplementation(
      (_id: number, _token: string, type: string, file: File) =>
        of({
          data: {
            document_id: 10,
            document_type: type,
            content_type: file.type,
            file_size_bytes: file.size
          }
        })
    );

    profileApiMock.submitApplication.mockReturnValue(
      of({
        data: {
          application_id: 1, organization_id: 1, status: 'pending_verification'
        }
      })
    );

    profileApiMock.resubmitApplication.mockReturnValue(
      of({
        data: {
          application_id: 1, organization_id: 1, status: 'pending_verification'
        }
      })
    );

    await TestBed.configureTestingModule({
      imports: [Profile],
      providers: [
        provideRouter([]),
        {
          provide: OrganizationProfileApi,
          useValue: profileApiMock
        },
        {
          provide: ActionPermissionsService,
          useValue: permissionsMock
        },
        {
          provide: NavigationSessionService,
          useValue: sessionMock
        }
      ]
    }).compileComponents();
  });

  it('rejects a profile belonging to another organization', () => {
    const foreignProfile = {
      ...makeApplication('draft'),
      application_id: 99,
      organization_id: 99,
      name: 'Other Organization'
    };

    profileApiMock.getMyProfile.mockReturnValue(
      of(makeResponse([foreignProfile]))
    );

    render();

    expect(component.application()).toBeNull();
    expect(component.errorMessage()).toContain(
      'Unable to confirm organization ownership'
    );
    expect(pageText()).not.toContain('Other Organization');
    expect(component.canEdit()).toBe(false);
  });

  it('rejects multiple application records', () => {
    profileApiMock.getMyProfile.mockReturnValue(
      of(makeResponse([
        makeApplication('draft'),
        makeApplication('rejected')
      ]))
    );

    render();

    expect(component.application()).toBeNull();
    expect(component.errorMessage()).toContain(
      'Invalid organization profile response'
    );
  });

  it('rejects a mismatched application identifier', () => {
    profileApiMock.getMyProfile.mockReturnValue(
      of(makeResponse([{
        ...makeApplication('draft'),
        application_id: 99
      }]))
    );

    render();

    expect(component.application()).toBeNull();
    expect(component.canEdit()).toBe(false);
  });

  it.each([
    { document_id: 0 },
    { document_type: 'trade_licence' },
    { content_type: 'image/png' },
    { file_size_bytes: 999 }
  ])('rejects invalid upload metadata %j', (invalid) => {
    const file = makeValidFile();

    profileApiMock.uploadDocument.mockReturnValue(
      of({
        data: {
          document_id: 10,
          document_type: 'registration_certificate',
          content_type: file.type,
          file_size_bytes: file.size,
          ...invalid
        }
      })
    );

    render();
    selectFile(file);
    component.uploadSelectedDocument();
    fixture.detectChanges();

    expect(component.application()).toBeNull();
    expect(component.uploading()).toBe(false);
    expect(component.documentSuccess()).toBe('');
    expect(component.errorMessage()).toContain(
      'Document upload could not be confirmed'
    );
  });

  it('rejects a mismatched submission application ID', () => {
    profileApiMock.submitApplication.mockReturnValue(
      of({
        data: {
          application_id: 99,
          organization_id: 1,
          status: 'pending_verification'
        }
      })
    );

    render();
    component.submitDraft();

    expect(component.application()).toBeNull();
    expect(component.successMessage()).toBeNull();
    expect(sessionMock.setError).toHaveBeenCalled();
  });

  it('rejects a mismatched resubmission organization ID', () => {
    setApplicationStatus('rejected');

    profileApiMock.resubmitApplication.mockReturnValue(
      of({
        data: {
          application_id: 1,
          organization_id: 99,
          status: 'pending_verification'
        }
      })
    );

    render();
    component.resubmitRejected();

    expect(component.application()).toBeNull();
    expect(component.successMessage()).toBeNull();
    expect(sessionMock.setError).toHaveBeenCalled();
  });

  it.each([
    ['document.exe', 'application/pdf'],
    ['document.png', 'application/pdf'],
    ['document.pdf', 'image/jpeg']
  ])('rejects mismatched file extension %s', (name, type) => {
    render();

    selectFile(new File(['test'], name, { type }));

    expect(component.selectedFile()).toBeNull();
    expect(component.documentError()).toContain(
      'The file extension must match'
    );

    component.uploadSelectedDocument();

    expect(profileApiMock.uploadDocument)
      .not.toHaveBeenCalled();
  });

  it('accepts uppercase supported file extensions', () => {
    render();

    const file = new File(
      ['%PDF-1.4 test'],
      'DOCUMENT.PDF',
      { type: 'application/pdf' }
    );

    selectFile(file);

    expect(component.selectedFile()).toBe(file);
    expect(component.documentError()).toBe('');
  });

  // Existing profile and status tests

  it('should create the profile component', () => {
    render();

    expect(component).toBeTruthy();
    expect(pageText()).toContain('Organization Profile');
  });

  it('should load the authenticated user profile', () => {
    render();

    expect(profileApiMock.getMyProfile)
      .toHaveBeenCalledWith('test-token');

    expect(pageText()).toContain('Demo Restaurant');
    expect(pageText()).toContain('Colombo');
    expect(pageText()).toContain('demo@example.com');
  });

  it('should display Draft status', () => {
    render();

    expect(component.statusLabel()).toBe('Draft');
    expect(component.canEdit()).toBe(true);
    expect(component.canSubmitDraft()).toBe(true);
    expect(pageText()).toContain('Draft');
  });

  it('should display Pending Verification status', () => {
    setApplicationStatus('pending_verification');

    render();

    expect(component.isPending()).toBe(true);
    expect(component.canEdit()).toBe(false);
    expect(pageText()).toContain('Pending Verification');
    expect(pageText()).toContain('awaiting Admin verification');
  });

  it('should display Verified status', () => {
    setApplicationStatus('verified');

    render();

    expect(component.isVerified()).toBe(true);
    expect(component.canEdit()).toBe(false);
    expect(pageText()).toContain('Verified / Approved');
  });

  it('should display Rejected status and admin feedback', () => {
    setApplicationStatus('rejected');

    render();

    expect(component.canResubmit()).toBe(true);
    expect(component.canEdit()).toBe(true);
    expect(pageText()).toContain('Rejected / Changes Required');

    expect(pageText()).toContain(
      'Please upload a clearer document.'
    );
  });

  it('should display Suspended status', () => {
    setApplicationStatus('suspended');

    render();

    expect(component.isSuspended()).toBe(true);
    expect(component.canEdit()).toBe(false);
    expect(pageText()).toContain('Suspended');
  });

  it('should handle an empty application response', () => {
    profileApiMock.getMyProfile.mockReturnValue(
      of(makeResponse([]))
    );

    render();

    expect(component.application()).toBeNull();

    expect(pageText()).toContain(
      'No organization application found'
    );
  });

  it('should block profile loading without a session', () => {
    token.set(null);

    render();

    expect(profileApiMock.getMyProfile)
      .not.toHaveBeenCalled();

    expect(pageText()).toContain(
      'Your authentication session is unavailable'
    );
  });

  it('should clear the session when the API returns 401', () => {
    profileApiMock.getMyProfile.mockReturnValue(
      throwError(() => new HttpErrorResponse({
        status: 401,
        statusText: 'Unauthorized'
      }))
    );

    render();

    expect(sessionMock.clear).toHaveBeenCalled();
    expect(pageText()).toContain('Your session has expired');
  });

  it('should show an unauthorized message for HTTP 403', () => {
    profileApiMock.getMyProfile.mockReturnValue(
      throwError(() => new HttpErrorResponse({
        status: 403,
        statusText: 'Forbidden'
      }))
    );

    render();

    expect(pageText()).toContain(
      'You are not authorized to access this organization profile'
    );
  });

  it('should show the approved API error message', () => {
    profileApiMock.getMyProfile.mockReturnValue(
      throwError(() => makeApiError(
        500,
        'INTERNAL_ERROR',
        'Unable to load the application.'
      ))
    );

    render();

    expect(pageText()).toContain(
      'Unable to load the application.'
    );
  });

  // Loading state

  it('should display the loading state while fetching the profile', () => {
    const response = new Subject<MyApplicationsResponse>();

    profileApiMock.getMyProfile.mockReturnValue(response);

    render();

    expect(component.loading()).toBe(true);

    expect(pageText()).toContain(
      'Loading your organization profile'
    );

    response.next(
      makeResponse([makeApplication('draft')])
    );
    response.complete();

    fixture.detectChanges();

    expect(component.loading()).toBe(false);
    expect(pageText()).toContain('Demo Restaurant');
  });

  // Document type selection

  it('should allow selecting a supported document type', () => {
    render();

    selectDocumentType('trade_licence');

    expect(component.selectedDocumentType())
      .toBe('trade_licence');
  });

  it('should ignore an unsupported document type', () => {
    render();

    selectDocumentType('invalid_document');

    expect(component.selectedDocumentType())
      .toBe('registration_certificate');
  });

  // Document file validation

  it.each([
    ['application/pdf', 'document.pdf'],
    ['image/jpeg', 'document.jpg'],
    ['image/png', 'document.png']
  ])('should accept a supported file type %s', (type, name) => {
    render();

    const file = new File(
      ['test document'],
      name,
      { type }
    );

    selectFile(file);

    expect(component.selectedFile()).toBe(file);
    expect(component.documentError()).toBe('');
    expect(pageText()).toContain(name);
  });

  it('should reject an unsupported file type', () => {
    render();

    const file = new File(
      ['test'],
      'document.txt',
      { type: 'text/plain' }
    );

    selectFile(file);

    expect(component.selectedFile()).toBeNull();

    expect(component.documentError()).toContain(
      'Only PDF, JPEG and PNG files are allowed.'
    );
  });

  it('should reject an empty document', () => {
    render();

    const file = new File(
      [],
      'empty.pdf',
      { type: 'application/pdf' }
    );

    selectFile(file);

    expect(component.selectedFile()).toBeNull();

    expect(component.documentError()).toContain(
      'Please select a file between 1 byte and 5 MiB.'
    );
  });

  it('should reject a document larger than 5 MiB', () => {
    render();

    const file = new File(
      [new Uint8Array(MAX_VERIFICATION_DOCUMENT_BYTES + 1)],
      'large.pdf',
      { type: 'application/pdf' }
    );

    selectFile(file);

    expect(component.selectedFile()).toBeNull();

    expect(component.documentError()).toContain(
      'Please select a file between 1 byte and 5 MiB.'
    );
  });

  it('should accept a document exactly 5 MiB in size', () => {
    render();

    const file = new File(
      [new Uint8Array(MAX_VERIFICATION_DOCUMENT_BYTES)],
      'maximum.pdf',
      { type: 'application/pdf' }
    );

    selectFile(file);

    expect(component.selectedFile()).toBe(file);
    expect(component.documentError()).toBe('');
  });

  it('should clear the selected document when no file is provided', () => {
    render();

    selectFile(makeValidFile());
    selectFile(null);

    expect(component.selectedFile()).toBeNull();
  });

  // Document upload

  it('should upload a valid verification document', () => {
    render();

    const file = makeValidFile();

    selectFile(file);
    component.uploadSelectedDocument();

    fixture.detectChanges();

    expect(profileApiMock.uploadDocument)
      .toHaveBeenCalledWith(
        1,
        'test-token',
        'registration_certificate',
        file
      );

    expect(component.uploading()).toBe(false);
    expect(component.selectedFile()).toBeNull();

    expect(pageText()).toContain(
      'Verification document uploaded successfully.'
    );
  });

  it('should upload corrected evidence for a rejected application', () => {
    setApplicationStatus('rejected');

    render();

    const file = makeValidFile();

    selectDocumentType('registration_certificate');
    selectFile(file);

    component.uploadSelectedDocument();

    expect(profileApiMock.uploadDocument)
      .toHaveBeenCalledWith(
        1,
        'test-token',
        'registration_certificate',
        file
      );

    expect(component.canResubmit()).toBe(true);
  });

  it('should not upload without a selected file', () => {
    render();

    component.uploadSelectedDocument();

    expect(profileApiMock.uploadDocument)
      .not.toHaveBeenCalled();

    expect(component.documentError()).toContain(
      'Please select a verification document.'
    );
  });

  it('should not upload without an authentication token', () => {
    render();

    selectFile(makeValidFile());
    token.set(null);

    component.uploadSelectedDocument();

    expect(profileApiMock.uploadDocument)
      .not.toHaveBeenCalled();

    expect(component.documentError()).toContain(
      'Your session is unavailable.'
    );
  });

  it('should prevent duplicate uploads while uploading', () => {
    const upload = new Subject<unknown>();

    profileApiMock.uploadDocument.mockReturnValue(upload);

    render();

    selectFile(makeValidFile());

    component.uploadSelectedDocument();
    component.uploadSelectedDocument();

    expect(component.uploading()).toBe(true);

    expect(profileApiMock.uploadDocument)
      .toHaveBeenCalledTimes(1);

    upload.next({ data: {} });
    upload.complete();

    expect(component.uploading()).toBe(false);
  });

  it('should display an upload validation error', () => {
    profileApiMock.uploadDocument.mockReturnValue(
      throwError(() => makeApiError(
        422,
        'VALIDATION_ERROR',
        'Invalid document content.'
      ))
    );

    render();

    selectFile(makeValidFile());
    component.uploadSelectedDocument();

    fixture.detectChanges();

    expect(component.uploading()).toBe(false);

    expect(pageText()).toContain(
      'Invalid document content.'
    );
  });

  it('should handle an unauthorized document upload', () => {
    profileApiMock.uploadDocument.mockReturnValue(
      throwError(() => makeApiError(
        403,
        'FORBIDDEN',
        'Access denied.'
      ))
    );

    render();

    selectFile(makeValidFile());
    component.uploadSelectedDocument();

    expect(component.documentError()).toContain(
      'You are not authorized to upload documents.'
    );
  });

  it('should clear the session after an upload returns 401', () => {
    profileApiMock.uploadDocument.mockReturnValue(
      throwError(() => makeApiError(
        401,
        'UNAUTHORIZED',
        'Session expired.'
      ))
    );

    render();

    selectFile(makeValidFile());
    component.uploadSelectedDocument();

    expect(sessionMock.clear).toHaveBeenCalled();
    expect(component.application()).toBeNull();
    expect(component.selectedFile()).toBeNull();

    expect(component.errorMessage()).toContain(
      'Your session has expired.'
    );
  });

  it('should reload the profile after an upload state conflict', () => {
    profileApiMock.uploadDocument.mockReturnValue(
      throwError(() => makeApiError(
        409,
        'INVALID_STATE_TRANSITION',
        'Application state changed.'
      ))
    );

    render();

    selectFile(makeValidFile());

    setApplicationStatus('pending_verification');

    component.uploadSelectedDocument();

    expect(profileApiMock.getMyProfile)
      .toHaveBeenCalledTimes(2);

    expect(component.isPending()).toBe(true);
    expect(component.selectedFile()).toBeNull();
  });

  // Draft submission

  it('should submit a draft and display Pending Verification', () => {
    render();

    setApplicationStatus('pending_verification');

    component.submitDraft();

    fixture.detectChanges();

    expect(profileApiMock.submitApplication)
      .toHaveBeenCalledWith(1, 'test-token');

    expect(profileApiMock.resubmitApplication)
      .not.toHaveBeenCalled();

    expect(component.isPending()).toBe(true);
    expect(component.canEdit()).toBe(false);
    expect(component.submitting()).toBe(false);

    expect(pageText()).toContain(
      'Application submitted successfully.'
    );
  });

  it('should prevent submission with an unuploaded selected file', () => {
    render();

    selectFile(makeValidFile());
    component.submitDraft();

    expect(profileApiMock.submitApplication)
      .not.toHaveBeenCalled();

    expect(component.documentError()).toContain(
      'Please upload the selected document before submitting.'
    );
  });

  it('should prevent submission without an authentication token', () => {
    render();

    token.set(null);
    component.submitDraft();

    expect(profileApiMock.submitApplication)
      .not.toHaveBeenCalled();

    expect(component.documentError()).toContain(
      'Your session is unavailable.'
    );
  });

  it('should prevent duplicate draft submissions', () => {
    const submission = new Subject<{
      data: {
        application_id: 1, organization_id: 1, status: 'pending_verification'
      }
    }>();

    profileApiMock.submitApplication.mockReturnValue(
      submission
    );

    render();

    component.submitDraft();
    component.submitDraft();

    expect(component.submitting()).toBe(true);

    expect(profileApiMock.submitApplication)
      .toHaveBeenCalledTimes(1);

    setApplicationStatus('pending_verification');

    submission.next({
      data: {
        application_id: 1, organization_id: 1, status: 'pending_verification'
      }
    });

    submission.complete();

    expect(component.submitting()).toBe(false);
    expect(component.isPending()).toBe(true);
  });

  it('should display a backend submission validation error', () => {
    profileApiMock.submitApplication.mockReturnValue(
      throwError(() => makeApiError(
        422,
        'VALIDATION_ERROR',
        'Required verification documents are missing.'
      ))
    );

    render();

    component.submitDraft();

    fixture.detectChanges();

    expect(component.submitting()).toBe(false);
    expect(component.canSubmitDraft()).toBe(true);

    expect(pageText()).toContain(
      'Required verification documents are missing.'
    );
  });

  // Rejected application resubmission

  it('should resubmit a rejected application successfully', () => {
    setApplicationStatus('rejected');

    render();

    setApplicationStatus('pending_verification');

    component.resubmitRejected();

    fixture.detectChanges();

    expect(profileApiMock.resubmitApplication)
      .toHaveBeenCalledWith(1, 'test-token');

    expect(profileApiMock.submitApplication)
      .not.toHaveBeenCalled();

    expect(component.isPending()).toBe(true);
    expect(component.canResubmit()).toBe(false);

    expect(pageText()).toContain(
      'Application resubmitted successfully.'
    );
  });

  it('should display a resubmission validation error', () => {
    setApplicationStatus('rejected');

    profileApiMock.resubmitApplication.mockReturnValue(
      throwError(() => makeApiError(
        422,
        'VALIDATION_ERROR',
        'Corrected verification evidence is required.'
      ))
    );

    render();

    component.resubmitRejected();

    fixture.detectChanges();

    expect(component.canResubmit()).toBe(true);
    expect(component.submitting()).toBe(false);

    expect(pageText()).toContain(
      'Corrected verification evidence is required.'
    );
  });

  it('should prevent draft submission for a rejected application', () => {
    setApplicationStatus('rejected');

    render();

    component.submitDraft();

    expect(profileApiMock.submitApplication)
      .not.toHaveBeenCalled();
  });

  it('should prevent resubmission for a draft application', () => {
    render();

    component.resubmitRejected();

    expect(profileApiMock.resubmitApplication)
      .not.toHaveBeenCalled();
  });

  // Submission authorization and state conflicts

  it('should handle a forbidden submission', () => {
    profileApiMock.submitApplication.mockReturnValue(
      throwError(() => makeApiError(
        403,
        'FORBIDDEN',
        'Access denied.'
      ))
    );

    render();

    component.submitDraft();

    expect(component.documentError()).toContain(
      'You are not authorized to submit this application.'
    );
  });

  it('should clear the session after submission returns 401', () => {
    profileApiMock.submitApplication.mockReturnValue(
      throwError(() => makeApiError(
        401,
        'UNAUTHORIZED',
        'Session expired.'
      ))
    );

    render();

    component.submitDraft();

    expect(sessionMock.clear).toHaveBeenCalled();
    expect(component.application()).toBeNull();

    expect(component.errorMessage()).toContain(
      'Your session has expired.'
    );
  });

  it('should refresh the profile after a submission state conflict', () => {
    profileApiMock.submitApplication.mockReturnValue(
      throwError(() => makeApiError(
        409,
        'INVALID_STATE_TRANSITION',
        'Application state changed.'
      ))
    );

    render();

    setApplicationStatus('pending_verification');

    component.submitDraft();

    expect(profileApiMock.getMyProfile)
      .toHaveBeenCalledTimes(2);

    expect(component.isPending()).toBe(true);
    expect(component.submitting()).toBe(false);
  });

  // Restricted application states

  const restrictedStatuses: ApplicationStatus[] = [
    'pending_verification',
    'verified',
    'suspended'
  ];

  it.each(restrictedStatuses)(
    'should prevent document and submission actions for %s',
    status => {
      setApplicationStatus(status);

      render();

      selectFile(makeValidFile());

      component.uploadSelectedDocument();
      component.submitDraft();
      component.resubmitRejected();

      expect(component.canEdit()).toBe(false);
      expect(component.selectedFile()).toBeNull();

      expect(profileApiMock.uploadDocument)
        .not.toHaveBeenCalled();

      expect(profileApiMock.submitApplication)
        .not.toHaveBeenCalled();

      expect(profileApiMock.resubmitApplication)
        .not.toHaveBeenCalled();

      const element = fixture.nativeElement as HTMLElement;

      expect(
        element.querySelector('#verification-document-file')
      ).toBeNull();

      expect(pageText()).not.toContain('Submit Application');
      expect(pageText()).not.toContain('Resubmit Application');
    }
  );

  // Template controls

  it('should display draft upload and submission controls', () => {
    render();

    const element = fixture.nativeElement as HTMLElement;

    expect(
      element.querySelector('#verification-document-type')
    ).not.toBeNull();

    expect(
      element.querySelector('#verification-document-file')
    ).not.toBeNull();

    expect(pageText()).toContain('Upload Document');
    expect(pageText()).toContain('Submit Application');
    expect(pageText()).not.toContain('Resubmit Application');
  });

  it('should display rejected correction and resubmission controls', () => {
    setApplicationStatus('rejected');

    render();

    expect(pageText()).toContain('Admin Feedback');

    expect(pageText()).toContain(
      'Upload Corrected Document'
    );

    expect(pageText()).toContain(
      'Resubmit Application'
    );
  });

  it('should disable the upload button until a file is selected', () => {
    render();

    const element = fixture.nativeElement as HTMLElement;

    const button = element.querySelector(
      '.document-form .form-actions button'
    ) as HTMLButtonElement;

    expect(button).not.toBeNull();
    expect(button.disabled).toBe(true);

    selectFile(makeValidFile());

    expect(button.disabled).toBe(false);
  });

  // MEAL-86 shared-session security tests

  it('blocks profile loading without view permission', () => {
    permissionsMock.canViewOwnApplication.set(false);

    render();

    expect(profileApiMock.getMyProfile)
      .not.toHaveBeenCalled();

    expect(component.application()).toBeNull();
  });

  it('blocks uploads when shared upload permission is denied', () => {
    render();

    permissionsMock.canUploadApplicationDocuments.set(false);

    selectFile(makeValidFile());
    component.uploadSelectedDocument();

    expect(component.canEdit()).toBe(false);

    expect(profileApiMock.uploadDocument)
      .not.toHaveBeenCalled();
  });

  it('blocks submission when shared submit permission is denied', () => {
    render();

    permissionsMock.canSubmitApplication.set(false);

    component.submitDraft();

    expect(profileApiMock.submitApplication)
      .not.toHaveBeenCalled();
  });

  it('blocks resubmission when shared permission is denied', () => {
    setApplicationStatus('rejected');

    render();

    permissionsMock.canResubmitApplication.set(false);

    component.resubmitRejected();

    expect(profileApiMock.resubmitApplication)
      .not.toHaveBeenCalled();
  });

  it('clears profile data after logout', () => {
    render();

    selectFile(makeValidFile());

    token.set(null);
    fixture.detectChanges();

    expect(component.application()).toBeNull();
    expect(component.selectedFile()).toBeNull();
  });

  it('clears previous profile data when the token changes', () => {
    render();

    selectFile(makeValidFile());

    token.set('different-account-token');
    fixture.detectChanges();

    expect(component.application()).toBeNull();
    expect(component.selectedFile()).toBeNull();

    component.uploadSelectedDocument();
    component.submitDraft();

    expect(profileApiMock.uploadDocument)
      .not.toHaveBeenCalled();

    expect(profileApiMock.submitApplication)
      .not.toHaveBeenCalled();
  });

  it('ignores a profile response from an old session', () => {
    const response = new Subject<MyApplicationsResponse>();

    profileApiMock.getMyProfile.mockReturnValue(response);

    render();

    token.set('new-session-token');

    response.next(
      makeResponse([makeApplication('draft')])
    );

    response.complete();
    fixture.detectChanges();

    expect(component.application()).toBeNull();
  });

  it('does not clear a new session when an old upload returns 401', () => {
    const upload = new Subject<unknown>();

    profileApiMock.uploadDocument.mockReturnValue(upload);

    render();

    selectFile(makeValidFile());
    component.uploadSelectedDocument();

    token.set('new-session-token');

    upload.error(
      makeApiError(401, 'UNAUTHORIZED', 'Expired session.')
    );

    fixture.detectChanges();

    expect(token()).toBe('new-session-token');
    expect(sessionMock.clear).not.toHaveBeenCalled();
    expect(component.application()).toBeNull();
  });

  it('fails closed on an unexpected submission status', () => {
    profileApiMock.submitApplication.mockReturnValue(
      of({
        data: {
          status: 'draft'
        }
      })
    );

    render();

    component.submitDraft();

    expect(sessionMock.setError).toHaveBeenCalled();
    expect(component.application()).toBeNull();
    expect(component.successMessage()).toBeNull();

    expect(sessionMock.refreshAccountContext).toHaveBeenCalledTimes(1);
  });

  it('waits for account context refresh before reloading the profile', () => {
    const refresh = new Subject<boolean>();

    render();

    sessionMock.refreshAccountContext.mockReturnValue(refresh);

    setApplicationStatus('pending_verification');

    component.submitDraft();

    expect(component.submitting()).toBe(true);

    expect(profileApiMock.getMyProfile)
      .toHaveBeenCalledTimes(1);

    refresh.next(true);
    refresh.complete();

    expect(component.submitting()).toBe(false);

    expect(profileApiMock.getMyProfile)
      .toHaveBeenCalledTimes(2);

    expect(component.isPending()).toBe(true);
  });

  it('does not reload the profile when account context refresh fails', () => {
    render();

    sessionMock.refreshAccountContext.mockReturnValue(of(false));

    component.submitDraft();

    expect(component.application()).toBeNull();
    expect(component.successMessage()).toBeNull();

    expect(profileApiMock.getMyProfile)
      .toHaveBeenCalledTimes(1);
  });


  // Review regression: refresh account permissions before profile data.
  it('refreshes permissions and shows correction actions after admin rejection', () => {
    setApplicationStatus('pending_verification');
    permissionsMock.canUploadApplicationDocuments.set(false);
    permissionsMock.canSubmitApplication.set(false);
    permissionsMock.canResubmitApplication.set(false);
    render();

    expect(component.isPending()).toBe(true);
    expect(component.canEdit()).toBe(false);
    expect(pageText()).not.toContain('Admin Feedback');

    const refresh = new Subject<boolean>();
    sessionMock.refreshAccountContext.mockReturnValue(refresh);
    setApplicationStatus('rejected');

    const element = fixture.nativeElement as HTMLElement;
    const button = element.querySelector('.page-header button') as HTMLButtonElement;
    button.click();
    fixture.detectChanges();

    expect(sessionMock.refreshAccountContext).toHaveBeenCalledTimes(2);
    expect(component.loading()).toBe(true);
    expect(button.disabled).toBe(true);
    expect(profileApiMock.getMyProfile).toHaveBeenCalledTimes(1);

    // Simulate the account context API updating shared permissions.
    permissionsMock.canUploadApplicationDocuments.set(true);
    permissionsMock.canResubmitApplication.set(true);
    refresh.next(true);
    refresh.complete();
    fixture.detectChanges();

    expect(profileApiMock.getMyProfile).toHaveBeenCalledTimes(2);
    expect(component.loading()).toBe(false);
    expect(component.statusLabel()).toBe('Rejected / Changes Required');
    expect(component.canEdit()).toBe(true);
    expect(component.canResubmit()).toBe(true);
    expect(component.canSubmitDraft()).toBe(false);
    expect(pageText()).toContain('Admin Feedback');
    expect(pageText()).toContain('Please upload a clearer document.');
    expect(pageText()).toContain('Upload Corrected Document');
    expect(pageText()).toContain('Resubmit Application');
  });

  it('fails closed when manual account context refresh fails', () => {
    render();
    selectFile(makeValidFile());
    sessionMock.refreshAccountContext.mockReturnValue(of(false));

    component.refreshProfile();
    fixture.detectChanges();

    expect(component.loading()).toBe(false);
    expect(component.application()).toBeNull();
    expect(component.selectedFile()).toBeNull();
    expect(component.canEdit()).toBe(false);
    expect(profileApiMock.getMyProfile).toHaveBeenCalledTimes(1);
    expect(pageText()).toContain('Unable to refresh your account permissions');
  });

  it('ignores manual refresh results from a previous login session', () => {
    render();
    const refresh = new Subject<boolean>();
    sessionMock.refreshAccountContext.mockReturnValue(refresh);

    component.refreshProfile();
    token.set('new-session-token');
    refresh.next(false);
    refresh.complete();
    fixture.detectChanges();

    expect(token()).toBe('new-session-token');
    expect(sessionMock.clear).not.toHaveBeenCalled();
    expect(sessionMock.setError).not.toHaveBeenCalled();
    expect(component.application()).toBeNull();
    expect(component.loading()).toBe(false);
    expect(profileApiMock.getMyProfile).toHaveBeenCalledTimes(1);
  });

  it('refreshes account context when Try Again is clicked', () => {
    profileApiMock.getMyProfile.mockReturnValue(
      throwError(() => makeApiError(500, 'INTERNAL_ERROR', 'Load failed.'))
    );
    render();
    setApplicationStatus('draft');

    const element = fixture.nativeElement as HTMLElement;
    const retry = element.querySelector('.notice.error button') as HTMLButtonElement;
    expect(retry).not.toBeNull();
    retry.click();
    fixture.detectChanges();

    expect(sessionMock.refreshAccountContext).toHaveBeenCalledTimes(2);
    expect(profileApiMock.getMyProfile).toHaveBeenCalledTimes(2);
    expect(component.errorMessage()).toBeNull();
    expect(component.application()?.status).toBe('draft');
  });

  // Review regression: never reuse a selected file under another document type.
  it.each(['draft', 'rejected'] as ApplicationStatus[])(
    'requires a new file after changing document type for %s', status => {
      setApplicationStatus(status);
      render();

      const original = makeValidFile();
      selectFile(original);
      const element = fixture.nativeElement as HTMLElement;
      const button = element.querySelector(
        '.document-form .form-actions button'
      ) as HTMLButtonElement;
      expect(button.disabled).toBe(false);

      const select = element.querySelector(
        '#verification-document-type'
      ) as HTMLSelectElement;
      select.value = 'trade_licence';
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();

      expect(component.selectedDocumentType()).toBe('trade_licence');
      expect(component.selectedFile()).toBeNull();
      expect(pageText()).not.toContain(original.name);
      expect(button.disabled).toBe(true);
      button.click();
      component.uploadSelectedDocument();
      expect(profileApiMock.uploadDocument).not.toHaveBeenCalled();

      const replacement = new File(['%PDF-1.4 licence'], 'licence.pdf', {
        type: 'application/pdf'
      });
      selectFile(replacement);
      expect(button.disabled).toBe(false);
      button.click();
      fixture.detectChanges();

      expect(profileApiMock.uploadDocument).toHaveBeenCalledTimes(1);
      expect(profileApiMock.uploadDocument).toHaveBeenCalledWith(
        1, 'test-token', 'trade_licence', replacement
      );
    }
  );


  // Second review: persisted document metadata and upload refresh.

  const existingDocument = {
    document_id: 101,
    document_type: 'registration_certificate' as const,
    original_filename: 'original-registration.pdf',
    content_type: 'application/pdf',
    file_size_bytes: 2048
  };

  it.each([
    'draft',
    'pending_verification',
    'rejected',
    'verified',
    'suspended'
  ] as ApplicationStatus[])(
    'displays persisted document metadata for %s', status => {
      const application = {
        ...makeApplication(status),
        documents: [existingDocument]
      };

      profileApiMock.getMyProfile.mockReturnValue(
        of(makeResponse([application]))
      );

      render();

      const element = fixture.nativeElement as HTMLElement;
      const documentCard = element.querySelector(
        '.uploaded-document'
      );

      expect(documentCard).not.toBeNull();

      const text = documentCard?.textContent ?? '';

      expect(text).toContain('Registration Certificate');
      expect(text).toContain('101');
      expect(text).toContain('original-registration.pdf');
      expect(text).toContain('application/pdf');
      expect(text).toContain('2.0 KiB');
    }
  );

  it('displays an empty document metadata state', () => {
    render();

    expect(pageText()).toContain(
      'No verification documents are currently available.'
    );

    expect(
      fixture.nativeElement.querySelectorAll('.uploaded-document').length
    ).toBe(0);
  });

  it('reloads persisted metadata after a successful upload', () => {
    render();

    profileApiMock.getMyProfile.mockReturnValue(
      of(makeResponse([{
        ...makeApplication('draft'),
        documents: [existingDocument]
      }]))
    );

    selectFile(makeValidFile());
    component.uploadSelectedDocument();
    fixture.detectChanges();

    expect(profileApiMock.getMyProfile)
      .toHaveBeenCalledTimes(2);

    expect(component.uploadedDocuments())
      .toEqual([existingDocument]);

    expect(pageText()).toContain(
      'original-registration.pdf'
    );
  });

  it('replaces old metadata after a corrected document upload', () => {
    profileApiMock.getMyProfile.mockReturnValue(
      of(makeResponse([{
        ...makeApplication('rejected'),
        documents: [existingDocument]
      }]))
    );

    render();

    const replacement = {
      ...existingDocument,
      document_id: 102,
      original_filename: 'corrected-registration.pdf',
      file_size_bytes: 4096
    };

    profileApiMock.getMyProfile.mockReturnValue(
      of(makeResponse([{
        ...makeApplication('rejected'),
        documents: [replacement]
      }]))
    );

    selectFile(makeValidFile());
    component.uploadSelectedDocument();
    fixture.detectChanges();

    expect(component.uploadedDocuments())
      .toEqual([replacement]);

    expect(pageText()).toContain('corrected-registration.pdf');
    expect(pageText()).not.toContain('original-registration.pdf');
    expect(pageText()).toContain('4.0 KiB');
  });

  it('does not refresh metadata after a failed upload', () => {
    render();

    profileApiMock.uploadDocument.mockReturnValue(
      throwError(() => makeApiError(
        422,
        'VALIDATION_ERROR',
        'Invalid document.'
      ))
    );

    selectFile(makeValidFile());
    component.uploadSelectedDocument();
    fixture.detectChanges();

    expect(profileApiMock.getMyProfile)
      .toHaveBeenCalledTimes(1);

    expect(component.documentError())
      .toContain('Invalid document.');
  });

  it('does not expose private document storage information', () => {
    const privateDocument = {
      ...existingDocument,
      storage_key: 'private-storage-key-test',
      storage_path: '/private/document.pdf',
      public_url: 'https://example.com/private-test.pdf'
    };
    profileApiMock.getMyProfile.mockReturnValue(
      of(makeResponse([{
        ...makeApplication('verified'),
        documents: [privateDocument]
      }]))
    );

    render();

    const html = fixture.nativeElement.innerHTML;

    expect(html).toContain('original-registration.pdf');
    expect(html).not.toContain('private-storage-key-test');
    expect(html).not.toContain('/private/document.pdf');
    expect(html).not.toContain(
      'https://example.com/private-test.pdf'
    );
  });

  it('clears document metadata when the login session changes', () => {
    profileApiMock.getMyProfile.mockReturnValue(
      of(makeResponse([{
        ...makeApplication('draft'),
        documents: [existingDocument]
      }]))
    );

    render();

    expect(pageText()).toContain('original-registration.pdf');

    token.set('different-session-token');
    fixture.detectChanges();

    expect(component.uploadedDocuments()).toEqual([]);
    expect(pageText()).not.toContain('original-registration.pdf');
  });

  it('formats document sizes correctly', () => {
    render();

    expect(component.formatDocumentSize(512)).toBe('512 B');
    expect(component.formatDocumentSize(1024)).toBe('1.0 KiB');
    expect(component.formatDocumentSize(1048576)).toBe('1.00 MiB');
    expect(component.formatDocumentSize(5242880)).toBe('5.00 MiB');
  });


  // MEAL-86 draft organization editing regression tests

  const draftUpdatePayload = {
    organization_type: 'business' as const,
    business_subtype: 'restaurant' as const,
    name: 'Updated Restaurant',
    contact_email: 'updated@example.com',
    address_line: 'Updated Street',
    city: 'Colombo',
    representative_name: 'QA Representative'
  };

  const updatedDraftResponse = {
    data: {
      application_id: 1,
      organization_id: 1,
      status: 'draft'
    }
  };


  function renderRejectedProfile(): void {
    const application = makeApplication('rejected');

    application.organization_details = {
      ...makeApplication('draft').draft_details!
    };

    profileApiMock.getMyProfile.mockReturnValue(
      of(makeResponse([application]))
    );

    render();
  }

  const correctionResponse = {
    data: {
      application_id: 1,
      organization_id: 1,
      status: 'rejected' as const
    }
  };

  it('allows editing a permitted rejected application', () => {
    renderRejectedProfile();

    expect(component.canEditDraftDetails()).toBe(false);
    expect(component.canEditRejectedDetails()).toBe(true);

    component.startDraftEditing();
    fixture.detectChanges();

    expect(component.editingDraft()).toBe(true);
    expect(
      fixture.nativeElement.querySelector(
        'app-organization-edit-form'
      )
    ).not.toBeNull();
  });

  it('saves rejected details through the correction endpoint', () => {
    renderRejectedProfile();

    profileApiMock.updateRejected.mockReturnValue(
      of(correctionResponse)
    );

    component.startDraftEditing();

    const persisted = makeApplication('rejected');
    persisted.name = draftUpdatePayload.name;
    persisted.organization_details = {
      ...draftUpdatePayload
    };

    profileApiMock.getMyProfile.mockReturnValue(
      of(makeResponse([persisted]))
    );

    component.saveDraftDetails(draftUpdatePayload);
    fixture.detectChanges();

    expect(profileApiMock.updateRejected)
      .toHaveBeenCalledExactlyOnceWith(
        1,
        'test-token',
        draftUpdatePayload
      );

    expect(profileApiMock.updateDraft).not.toHaveBeenCalled();
    expect(profileApiMock.resubmitApplication).not.toHaveBeenCalled();
    expect(component.application()?.status).toBe('rejected');
    expect(pageText()).toContain('Updated Street');
    expect(component.successMessage()).toContain('saved successfully');
  });

  it('blocks corrections when rejected editing permission is revoked', () => {
    renderRejectedProfile();
    component.startDraftEditing();

    permissionsMock.canResubmitApplication.set(false);

    component.saveDraftDetails(draftUpdatePayload);
    fixture.detectChanges();

    expect(profileApiMock.updateRejected).not.toHaveBeenCalled();
    expect(component.editingDraft()).toBe(false);
    expect(component.canEditRejectedDetails()).toBe(false);
  });

  it('blocks organization category changes for rejected applications', () => {
    renderRejectedProfile();
    component.startDraftEditing();

    component.saveDraftDetails({
      ...draftUpdatePayload,
      business_subtype: 'bakery'
    });

    expect(profileApiMock.updateRejected).not.toHaveBeenCalled();
    expect(component.editError()).toContain(
      'Organization type cannot be changed'
    );
  });

  it('rejects an unexpected correction response status', () => {
    renderRejectedProfile();

    profileApiMock.updateRejected.mockReturnValue(
      of({
        data: {
          application_id: 1,
          organization_id: 1,
          status: 'pending_verification'
        }
      })
    );

    component.startDraftEditing();
    component.saveDraftDetails(draftUpdatePayload);

    expect(component.application()).toBeNull();
    expect(component.successMessage()).toBeNull();
    expect(component.errorMessage()).toContain('Unable to confirm');
  });

  it('prevents duplicate corrections and resubmission while saving', () => {
    renderRejectedProfile();

    const request = new Subject<typeof correctionResponse>();

    profileApiMock.updateRejected.mockReturnValue(request);

    component.startDraftEditing();
    component.saveDraftDetails(draftUpdatePayload);
    component.saveDraftDetails(draftUpdatePayload);
    component.resubmitRejected();

    expect(profileApiMock.updateRejected).toHaveBeenCalledTimes(1);
    expect(profileApiMock.resubmitApplication).not.toHaveBeenCalled();

    request.next(correctionResponse);
    request.complete();
  });

  it('ignores correction responses from an expired session', () => {
    renderRejectedProfile();

    const request = new Subject<typeof correctionResponse>();

    profileApiMock.updateRejected.mockReturnValue(request);

    component.startDraftEditing();
    component.saveDraftDetails(draftUpdatePayload);

    token.set('different-session-token');
    fixture.detectChanges();

    request.next(correctionResponse);
    request.complete();

    fixture.detectChanges();

    expect(component.application()).toBeNull();
    expect(component.successMessage()).toBeNull();
  });


  it.each(['draft', 'rejected'] as const)(
    'displays and clears backend field errors for %s',
    status => {
      if (status === 'draft') {
        render();
      } else {
        renderRejectedProfile();
      }

      const apiMock = status === 'draft'
        ? profileApiMock.updateDraft
        : profileApiMock.updateRejected;

      apiMock.mockReturnValue(
        throwError(() => new HttpErrorResponse({
          status: 422,
          error: {
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Please correct the invalid request fields.',
              fields: [{
                field: 'business.contact_email',
                message: 'Enter a valid contact email.',
                code: 'invalid_email'
              }]
            }
          }
        }))
      );

      component.startDraftEditing();
      fixture.detectChanges();

      component.saveDraftDetails(draftUpdatePayload);
      fixture.detectChanges();

      const error = fixture.nativeElement.querySelector(
        '#error-contact_email'
      );

      expect(error?.textContent).toContain(
        'Enter a valid contact email.'
      );

      const input = fixture.nativeElement.querySelector(
        '#edit-contact_email'
      ) as HTMLInputElement;

      expect(input.getAttribute('aria-invalid')).toBe('true');

      input.value = 'corrected@example.com';
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      expect(component.editFieldErrors()).toEqual([]);
      expect(
        fixture.nativeElement.querySelector('#error-contact_email')
      ).toBeNull();
    }
  );

  it('allows editing an owned draft application', () => {
    render();

    expect(component.canEditDraftDetails()).toBe(true);

    const button = fixture.nativeElement.querySelector(
      '#edit-organization-details'
    ) as HTMLButtonElement;

    expect(button).not.toBeNull();

    button.click();
    fixture.detectChanges();

    expect(component.editingDraft()).toBe(true);
    expect(
      fixture.nativeElement.querySelector(
        'app-organization-edit-form'
      )
    ).not.toBeNull();
  });

  it.each([
    'pending_verification',
    'verified',
    'rejected',
    'suspended'
  ] as ApplicationStatus[])(
    'blocks organization editing for %s applications',
    status => {
      setApplicationStatus(status);
      render();

      component.startDraftEditing();
      component.saveDraftDetails(draftUpdatePayload);

      expect(component.editingDraft()).toBe(false);
      expect(profileApiMock.updateDraft).not.toHaveBeenCalled();
      expect(
        fixture.nativeElement.querySelector(
          '#edit-organization-details'
        )
      ).toBeNull();
    }
  );

  it('cancels editing without sending an update request', () => {
    render();

    component.startDraftEditing();
    component.cancelDraftEditing();
    fixture.detectChanges();

    expect(component.editingDraft()).toBe(false);
    expect(profileApiMock.updateDraft).not.toHaveBeenCalled();
    expect(component.application()?.name).toBe('Demo Restaurant');
  });

  it('saves draft details and reloads persisted organization data', () => {
    const persisted = makeApplication('draft');

    persisted.name = draftUpdatePayload.name;

    persisted.draft_details = {
      ...draftUpdatePayload
    };

    profileApiMock.updateDraft.mockReturnValue(
      of(updatedDraftResponse)
    );

    render();
    component.startDraftEditing();

    profileApiMock.getMyProfile.mockReturnValue(
      of(makeResponse([persisted]))
    );

    component.saveDraftDetails(draftUpdatePayload);
    fixture.detectChanges();

    expect(profileApiMock.updateDraft).toHaveBeenCalledExactlyOnceWith(
      1,
      'test-token',
      draftUpdatePayload
    );

    expect(profileApiMock.getMyProfile).toHaveBeenCalledTimes(2);
    expect(component.application()?.name).toBe('Updated Restaurant');
    expect(component.editingDraft()).toBe(false);
    expect(component.savingDraft()).toBe(false);
    expect(component.successMessage()).toContain('saved successfully');
  });

  it('rejects a mismatched draft update response', () => {
    profileApiMock.updateDraft.mockReturnValue(
      of({
        data: {
          application_id: 1,
          organization_id: 999,
          status: 'draft'
        }
      })
    );

    render();
    component.startDraftEditing();
    component.saveDraftDetails(draftUpdatePayload);

    expect(component.application()).toBeNull();
    expect(component.successMessage()).toBeNull();
    expect(component.errorMessage()).toContain('Unable to confirm');
  });

  it('prevents duplicate saves and submission during an update', () => {
    const request = new Subject<typeof updatedDraftResponse>();

    profileApiMock.updateDraft.mockReturnValue(request);

    render();
    component.startDraftEditing();

    component.saveDraftDetails(draftUpdatePayload);
    component.saveDraftDetails(draftUpdatePayload);
    component.submitDraft();

    expect(component.savingDraft()).toBe(true);
    expect(profileApiMock.updateDraft).toHaveBeenCalledTimes(1);
    expect(profileApiMock.submitApplication).not.toHaveBeenCalled();

    request.next(updatedDraftResponse);
    request.complete();
  });

  it('shows backend validation errors without claiming success', () => {
    profileApiMock.updateDraft.mockReturnValue(
      throwError(() => makeApiError(
        422,
        'VALIDATION_ERROR',
        'Invalid organization details.'
      ))
    );

    render();
    component.startDraftEditing();
    component.saveDraftDetails(draftUpdatePayload);

    expect(component.editingDraft()).toBe(true);
    expect(component.savingDraft()).toBe(false);
    expect(component.editError()).toContain('Invalid organization details');
    expect(component.successMessage()).toBeNull();
  });

  it('requires refresh when the backend rejects the application state', () => {
    profileApiMock.updateDraft.mockReturnValue(
      throwError(() => makeApiError(
        409,
        'INVALID_STATE_TRANSITION',
        'Only draft applications can be updated.'
      ))
    );

    render();
    component.startDraftEditing();
    component.saveDraftDetails(draftUpdatePayload);

    expect(component.application()).toBeNull();
    expect(component.editingDraft()).toBe(false);
    expect(component.successMessage()).toBeNull();
  });

  it('blocks draft updates after permission revocation', () => {
    render();
    component.startDraftEditing();

    permissionsMock.canSubmitApplication.set(false);

    component.saveDraftDetails(draftUpdatePayload);

    expect(profileApiMock.updateDraft).not.toHaveBeenCalled();
  });

  it('ignores a draft save response after the session changes', () => {
    const request = new Subject<typeof updatedDraftResponse>();

    profileApiMock.updateDraft.mockReturnValue(request);

    render();
    component.startDraftEditing();
    component.saveDraftDetails(draftUpdatePayload);

    token.set('another-session-token');
    fixture.detectChanges();

    request.next(updatedDraftResponse);
    request.complete();
    fixture.detectChanges();

    expect(component.application()).toBeNull();
    expect(component.successMessage()).toBeNull();
    expect(component.editingDraft()).toBe(false);
  });


  it('waits for initial account context before requesting profile data', () => {
    const refresh = new Subject<boolean>();

    sessionMock.refreshAccountContext.mockReturnValue(refresh);

    render();

    expect(component.loading()).toBe(true);
    expect(profileApiMock.getMyProfile).not.toHaveBeenCalled();

    refresh.next(true);
    refresh.complete();

    expect(profileApiMock.getMyProfile).toHaveBeenCalledTimes(1);
    expect(component.application()).not.toBeNull();
  });

  it('blocks initial profile loading when context refresh fails', () => {
    sessionMock.refreshAccountContext.mockReturnValue(of(false));

    render();

    expect(profileApiMock.getMyProfile).not.toHaveBeenCalled();
    expect(component.application()).toBeNull();
    expect(component.errorMessage()).toContain('Unable to refresh');
  });

  it('blocks initial loading when refreshed permissions are revoked', () => {
    const refresh = new Subject<boolean>();

    sessionMock.refreshAccountContext.mockReturnValue(refresh);

    render();

    permissionsMock.canViewOwnApplication.set(false);

    refresh.next(true);
    refresh.complete();

    expect(profileApiMock.getMyProfile).not.toHaveBeenCalled();
    expect(component.application()).toBeNull();
  });

  it.each([
    { status: 'unknown_status' },
    { documents: null },
    { draft_details: null },
    { name: 123 },
    { review_note: { invalid: true } },
    {
      documents: [{
        document_id: -1,
        document_type: 'registration_certificate',
        original_filename: 'test.pdf',
        content_type: 'application/pdf',
        file_size_bytes: 100
      }]
    }
  ])('rejects malformed profile data %j', invalid => {
    profileApiMock.getMyProfile.mockReturnValue(
      of({
        ...makeResponse([]),
        data: [{
          ...makeApplication('draft'),
          ...invalid
        }],
        pagination: {
          page: 1,
          page_size: 20,
          total_items: 1,
          total_pages: 1
        }
      })
    );

    render();

    expect(component.application()).toBeNull();
    expect(component.canEdit()).toBe(false);
    expect(component.canEditDraftDetails()).toBe(false);
    expect(component.errorMessage()).toContain(
      'Invalid organization profile response'
    );
  });

  it('rejects inconsistent profile pagination', () => {
    profileApiMock.getMyProfile.mockReturnValue(
      of({
        ...makeResponse([makeApplication('draft')]),
        pagination: {
          page: 1,
          page_size: 20,
          total_items: 2,
          total_pages: 1
        }
      })
    );

    render();

    expect(component.application()).toBeNull();
    expect(component.errorMessage()).toContain(
      'Invalid organization profile response'
    );
  });


  it('does not resubmit when the applicant cancels confirmation', () => {
    setApplicationStatus('rejected');
    render();

    const confirm = vi.spyOn(window, 'confirm')
      .mockReturnValue(false);

    try {
      component.confirmResubmission();

      expect(confirm).toHaveBeenCalledTimes(1);
      expect(profileApiMock.resubmitApplication)
        .not.toHaveBeenCalled();

      expect(component.application()?.status).toBe('rejected');
    } finally {
      confirm.mockRestore();
    }
  });

  it('resubmits after the applicant confirms the action', () => {
    setApplicationStatus('rejected');
    render();

    const confirm = vi.spyOn(window, 'confirm')
      .mockReturnValue(true);

    setApplicationStatus('pending_verification');

    try {
      component.confirmResubmission();

      expect(confirm).toHaveBeenCalledTimes(1);

      expect(profileApiMock.resubmitApplication)
        .toHaveBeenCalledExactlyOnceWith(1, 'test-token');

      expect(component.application()?.status)
        .toBe('pending_verification');
    } finally {
      confirm.mockRestore();
    }
  });

  it('closes the editor when draft editing permission is revoked', () => {
    render();

    component.startDraftEditing();
    fixture.detectChanges();

    expect(component.editingDraft()).toBe(true);

    permissionsMock.canSubmitApplication.set(false);
    fixture.detectChanges();

    expect(component.editingDraft()).toBe(false);
    expect(component.isBusy()).toBe(false);
    expect(profileApiMock.updateDraft).not.toHaveBeenCalled();
  });








});
