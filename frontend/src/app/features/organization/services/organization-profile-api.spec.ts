
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom, of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { OrganizationProfileApi } from './organization-profile-api';
import { RegistrationApi } from '../../auth/services/registration-api';

import {
  MyApplicationsResponse
} from '../models/organization-profile';

describe('MEAL-86 OrganizationProfileApi', () => {
  let service: OrganizationProfileApi;

  const accessToken = 'test-token';
  const applicationId = 1;

  const registrationApiMock = {
    getMyApplications: vi.fn(),
    updateRejectedApplication: vi.fn(),
    uploadVerificationDocument: vi.fn(),
    submitApplication: vi.fn(),
    resubmitApplication: vi.fn()
  };

  const profileResponse: MyApplicationsResponse = {
    data: [
      {
        application_id: applicationId,
        organization_id: 1,
        name: 'Demo Restaurant',
        status: 'draft',
        review_note: null,
        documents: [],
        draft_details: null
      }
    ],
    pagination: {
      page: 1,
      page_size: 20,
      total_items: 1,
      total_pages: 1
    }
  };

  const submissionResponse = {
    data: {
      status: 'pending_verification'
    }
  };

  function makeFile(): File {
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

  beforeEach(() => {
    vi.resetAllMocks();

    registrationApiMock.getMyApplications.mockReturnValue(
      of(profileResponse)
    );

    registrationApiMock.uploadVerificationDocument.mockReturnValue(
      of({
        data: {
          document_id: 10,
          document_type: 'registration_certificate',
          content_type: 'application/pdf',
          file_size_bytes: 100
        }
      })
    );

    registrationApiMock.submitApplication.mockReturnValue(
      of(submissionResponse)
    );

    registrationApiMock.resubmitApplication.mockReturnValue(
      of(submissionResponse)
    );

    TestBed.configureTestingModule({
      providers: [
        {
          provide: RegistrationApi,
          useValue: registrationApiMock
        }
      ]
    });

    service = TestBed.inject(OrganizationProfileApi);
  });


  it('delegates rejected application corrections', async () => {
    const payload = {
      organization_type: 'ngo' as const,
      name: 'Corrected NGO',
      contact_email: 'ngo@example.com',
      address_line: 'Updated address',
      city: 'Colombo',
      representative_name: 'Test Representative'
    };

    const response = {
      data: {
        application_id: applicationId,
        organization_id: applicationId,
        status: 'rejected'
      }
    };

    registrationApiMock.updateRejectedApplication.mockReturnValue(
      of(response)
    );

    const result = await firstValueFrom(
      service.updateRejected(applicationId, accessToken, payload)
    );

    expect(
      registrationApiMock.updateRejectedApplication
    ).toHaveBeenCalledTimes(1);

    expect(
      registrationApiMock.updateRejectedApplication
    ).toHaveBeenCalledWith(applicationId, payload, accessToken);

    expect(result).toEqual(response);
  });

  // Service initialization

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  // Authenticated profile retrieval

  it('should delegate profile retrieval with the access token', async () => {
    const result = await firstValueFrom(
      service.getMyProfile(accessToken)
    );

    expect(registrationApiMock.getMyApplications)
      .toHaveBeenCalledTimes(1);

    expect(registrationApiMock.getMyApplications)
      .toHaveBeenCalledWith(accessToken);

    expect(result).toEqual(profileResponse);
  });

  it('should return an empty application response unchanged', async () => {
    const emptyResponse: MyApplicationsResponse = {
      data: [],
      pagination: {
        page: 1,
        page_size: 20,
        total_items: 0,
        total_pages: 0
      }
    };

    registrationApiMock.getMyApplications.mockReturnValue(
      of(emptyResponse)
    );

    const result = await firstValueFrom(
      service.getMyProfile(accessToken)
    );

    expect(result).toEqual(emptyResponse);
    expect(result.data).toEqual([]);
  });

  it('should propagate profile authentication errors', async () => {
    const error = makeApiError(
      401,
      'UNAUTHORIZED',
      'Session expired.'
    );

    registrationApiMock.getMyApplications.mockReturnValue(
      throwError(() => error)
    );

    await expect(
      firstValueFrom(
        service.getMyProfile(accessToken)
      )
    ).rejects.toBe(error);
  });

  it('should propagate forbidden profile access errors', async () => {
    const error = makeApiError(
      403,
      'FORBIDDEN',
      'Access denied.'
    );

    registrationApiMock.getMyApplications.mockReturnValue(
      throwError(() => error)
    );

    await expect(
      firstValueFrom(
        service.getMyProfile(accessToken)
      )
    ).rejects.toBe(error);
  });

  // Verification document upload

  it('should delegate document upload with the correct parameters', async () => {
    const file = makeFile();

    const result = await firstValueFrom(
      service.uploadDocument(
        applicationId,
        accessToken,
        'registration_certificate',
        file
      )
    );

    expect(registrationApiMock.uploadVerificationDocument)
      .toHaveBeenCalledTimes(1);

    expect(registrationApiMock.uploadVerificationDocument)
      .toHaveBeenCalledWith(
        applicationId,
        accessToken,
        'registration_certificate',
        file
      );

    expect(result).toEqual({
      data: {
        document_id: 10,
        document_type: 'registration_certificate',
        content_type: 'application/pdf',
        file_size_bytes: 100
      }
    });
  });

  it.each([
    'registration_certificate',
    'representative_authorization',
    'supporting_document',
    'food_premises_certificate',
    'trade_licence'
  ])('should forward the document type %s', async documentType => {
    const file = makeFile();

    await firstValueFrom(
      service.uploadDocument(
        applicationId,
        accessToken,
        documentType,
        file
      )
    );

    expect(registrationApiMock.uploadVerificationDocument)
      .toHaveBeenCalledWith(
        applicationId,
        accessToken,
        documentType,
        file
      );
  });

  it('should propagate document upload validation errors', async () => {
    const error = makeApiError(
      422,
      'VALIDATION_ERROR',
      'Invalid document content.'
    );

    registrationApiMock.uploadVerificationDocument.mockReturnValue(
      throwError(() => error)
    );

    await expect(
      firstValueFrom(
        service.uploadDocument(
          applicationId,
          accessToken,
          'registration_certificate',
          makeFile()
        )
      )
    ).rejects.toBe(error);
  });

  it('should propagate document upload state conflicts', async () => {
    const error = makeApiError(
      409,
      'INVALID_STATE_TRANSITION',
      'Application state changed.'
    );

    registrationApiMock.uploadVerificationDocument.mockReturnValue(
      throwError(() => error)
    );

    await expect(
      firstValueFrom(
        service.uploadDocument(
          applicationId,
          accessToken,
          'registration_certificate',
          makeFile()
        )
      )
    ).rejects.toBe(error);
  });

  it('should propagate document ownership access errors', async () => {
    const error = makeApiError(
      404,
      'NOT_FOUND',
      'Application not found.'
    );

    registrationApiMock.uploadVerificationDocument.mockReturnValue(
      throwError(() => error)
    );

    await expect(
      firstValueFrom(
        service.uploadDocument(
          999,
          accessToken,
          'registration_certificate',
          makeFile()
        )
      )
    ).rejects.toBe(error);
  });

  // Draft application submission

  it('should delegate draft submission with the correct parameters', async () => {
    const result = await firstValueFrom(
      service.submitApplication(
        applicationId,
        accessToken
      )
    );

    expect(registrationApiMock.submitApplication)
      .toHaveBeenCalledTimes(1);

    expect(registrationApiMock.submitApplication)
      .toHaveBeenCalledWith(
        applicationId,
        accessToken
      );

    expect(registrationApiMock.resubmitApplication)
      .not.toHaveBeenCalled();

    expect(result).toEqual(submissionResponse);
  });

  it('should propagate draft submission validation errors', async () => {
    const error = makeApiError(
      422,
      'VALIDATION_ERROR',
      'Required verification documents are missing.'
    );

    registrationApiMock.submitApplication.mockReturnValue(
      throwError(() => error)
    );

    await expect(
      firstValueFrom(
        service.submitApplication(
          applicationId,
          accessToken
        )
      )
    ).rejects.toBe(error);
  });

  it('should propagate draft submission state conflicts', async () => {
    const error = makeApiError(
      409,
      'INVALID_STATE_TRANSITION',
      'Application cannot be submitted.'
    );

    registrationApiMock.submitApplication.mockReturnValue(
      throwError(() => error)
    );

    await expect(
      firstValueFrom(
        service.submitApplication(
          applicationId,
          accessToken
        )
      )
    ).rejects.toBe(error);
  });

  it('should propagate forbidden draft submission errors', async () => {
    const error = makeApiError(
      403,
      'FORBIDDEN',
      'Access denied.'
    );

    registrationApiMock.submitApplication.mockReturnValue(
      throwError(() => error)
    );

    await expect(
      firstValueFrom(
        service.submitApplication(
          applicationId,
          accessToken
        )
      )
    ).rejects.toBe(error);
  });

  // Rejected application resubmission

  it('should delegate rejected application resubmission', async () => {
    const result = await firstValueFrom(
      service.resubmitApplication(
        applicationId,
        accessToken
      )
    );

    expect(registrationApiMock.resubmitApplication)
      .toHaveBeenCalledTimes(1);

    expect(registrationApiMock.resubmitApplication)
      .toHaveBeenCalledWith(
        applicationId,
        accessToken
      );

    expect(registrationApiMock.submitApplication)
      .not.toHaveBeenCalled();

    expect(result).toEqual(submissionResponse);
  });

  it('should propagate resubmission validation errors', async () => {
    const error = makeApiError(
      422,
      'VALIDATION_ERROR',
      'Corrected verification evidence is required.'
    );

    registrationApiMock.resubmitApplication.mockReturnValue(
      throwError(() => error)
    );

    await expect(
      firstValueFrom(
        service.resubmitApplication(
          applicationId,
          accessToken
        )
      )
    ).rejects.toBe(error);
  });

  it('should propagate resubmission state conflicts', async () => {
    const error = makeApiError(
      409,
      'INVALID_STATE_TRANSITION',
      'Application cannot be resubmitted.'
    );

    registrationApiMock.resubmitApplication.mockReturnValue(
      throwError(() => error)
    );

    await expect(
      firstValueFrom(
        service.resubmitApplication(
          applicationId,
          accessToken
        )
      )
    ).rejects.toBe(error);
  });

  it('should propagate resubmission authentication errors', async () => {
    const error = makeApiError(
      401,
      'UNAUTHORIZED',
      'Session expired.'
    );

    registrationApiMock.resubmitApplication.mockReturnValue(
      throwError(() => error)
    );

    await expect(
      firstValueFrom(
        service.resubmitApplication(
          applicationId,
          accessToken
        )
      )
    ).rejects.toBe(error);
  });
});
