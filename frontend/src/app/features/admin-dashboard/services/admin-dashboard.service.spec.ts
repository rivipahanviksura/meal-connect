import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { TestBed } from '@angular/core/testing';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminDashboardService } from './admin-dashboard.service';

import { NavigationSessionService } from '../../../core/services/navigation-session';

describe('AdminDashboardService - Authentication', () => {
  let service: AdminDashboardService;
  let session: NavigationSessionService;
  let httpMock: HttpTestingController;

  const baseUrl = '/api/v1/admin/organization-applications';
  const token = 'test-admin-token';

  function establishAdminSession(expiresIn = 60): void {
    session.establishSession(
      {
        userId: 1,
        role: 'admin',
        isActive: true,
        accountStatus: 'active',
      },
      token,
      expiresIn,
    );
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    service = TestBed.inject(AdminDashboardService);
    session = TestBed.inject(NavigationSessionService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    session.clear();
    vi.restoreAllMocks();
    httpMock.verify();
  });

  it('should attach Bearer token to application queue requests', () => {
    establishAdminSession();

    service.getApplications().subscribe();

    const request = httpMock.expectOne((req) => req.url === baseUrl);

    expect(request.request.method).toBe('GET');

    expect(request.request.headers.get('Authorization')).toBe(`Bearer ${token}`);

    request.flush({
      data: [],
      pagination: {
        page: 1,
        page_size: 20,
        total_items: 0,
        total_pages: 0,
      },
    });
  });

  it('should attach Bearer token to application detail requests', () => {
    establishAdminSession();

    service.getApplicationDetail(1).subscribe();

    const request = httpMock.expectOne(`${baseUrl}/1`);

    expect(request.request.method).toBe('GET');

    expect(request.request.headers.get('Authorization')).toBe(`Bearer ${token}`);

    request.flush({ data: {} });
  });

  it('should attach Bearer token to decision requests', () => {
    establishAdminSession();

    service
      .submitDecision(1, {
        decision: 'approved',
        review_note: '  All required documents verified.  ',
      })
      .subscribe();

    const request = httpMock.expectOne(`${baseUrl}/1/decision`);

    expect(request.request.method).toBe('POST');

    expect(request.request.headers.get('Authorization')).toBe(`Bearer ${token}`);

    expect(request.request.body).toEqual({
      decision: 'approved',
      review_note: 'All required documents verified.',
    });

    request.flush({ data: {} });
  });

  it('should attach Bearer token to document download requests', () => {
    establishAdminSession();

    service.downloadDocument(1, 2).subscribe();

    const request = httpMock.expectOne(`${baseUrl}/1/documents/2`);

    expect(request.request.method).toBe('GET');
    expect(request.request.responseType).toBe('blob');

    expect(request.request.headers.get('Authorization')).toBe(`Bearer ${token}`);

    request.flush(
      new Blob(['test document'], {
        type: 'application/pdf',
      }),
    );
  });

  it('should block unauthenticated requests', () => {
    const errorHandler = vi.fn();

    service.getApplications().subscribe({
      error: errorHandler,
    });

    expect(errorHandler).toHaveBeenCalledOnce();

    httpMock.expectNone((req) => req.url === baseUrl);
  });

  it('should block non-admin requests', () => {
    session.establishSession(
      {
        userId: 2,
        role: 'business_staff',
        isActive: true,
        accountStatus: 'active',
      },
      'test-business-token',
      60,
    );

    const errorHandler = vi.fn();

    service.getApplications().subscribe({
      error: errorHandler,
    });

    expect(errorHandler).toHaveBeenCalledOnce();

    httpMock.expectNone((req) => req.url === baseUrl);
  });

  it('should block requests after session expiration', () => {
    const startTime = Date.now();

    vi.spyOn(Date, 'now').mockReturnValue(startTime);

    establishAdminSession(1);

    vi.mocked(Date.now).mockReturnValue(startTime + 2000);

    const errorHandler = vi.fn();

    service.getApplications().subscribe({
      error: errorHandler,
    });

    expect(errorHandler).toHaveBeenCalledOnce();

    expect(session.accessToken()).toBeNull();

    httpMock.expectNone((req) => req.url === baseUrl);
  });

  it('should block admin requests without an access token', () => {
    session.setAuthenticatedAccount({
      userId: 1,
      role: 'admin',
      isActive: true,
      accountStatus: 'active',
    });

    const errorHandler = vi.fn();

    service.getApplications().subscribe({
      error: errorHandler,
    });

    expect(errorHandler).toHaveBeenCalledOnce();

    httpMock.expectNone((req) => req.url === baseUrl);
  });

  // ==========================================
  // MEAL-143 Admin Overview and Record APIs
  // ==========================================

  it('should retrieve admin dashboard statistics', () => {
    establishAdminSession();

    const overview = {
      users: {
        total: 10,
        active: 8,
        suspended: 1,
        disabled: 1,
      },
      organizations: {
        total: 5,
        draft: 1,
        pending: 1,
        approved: 2,
        rejected: 1,
        suspended: 0,
      },
      donations: {
        total: 6,
        draft: 1,
        available: 2,
        partially_allocated: 1,
        fully_allocated: 0,
        collected: 1,
        expired: 1,
        cancelled: 0,
      },
      requests: {
        total: 3,
        pending: 1,
        approved: 1,
        rejected: 0,
        cancelled: 0,
        fulfilled: 1,
      },
      generated_at: '2026-12-12T10:00:00Z',
    };

    const result = vi.fn();

    service.getOverview().subscribe(result);

    const request = httpMock.expectOne('/api/v1/admin/overview');

    expect(request.request.method).toBe('GET');

    expect(request.request.headers.get('Authorization')).toBe(`Bearer ${token}`);

    request.flush({ data: overview });

    expect(result).toHaveBeenCalledWith(overview);
  });

  it('should retrieve paginated user records with filters', () => {
    establishAdminSession();

    const response = {
      data: [
        {
          user_id: 5,
          first_name: 'Test',
          last_name: 'User',
          email: 'user@example.com',
          role: 'business_staff',
          account_status: 'active',
          created_at: '2026-12-01T10:00:00Z',
          updated_at: '2026-12-12T10:00:00Z',
        },
      ],
      pagination: {
        page: 2,
        page_size: 10,
        total_items: 11,
        total_pages: 2,
      },
    };

    const result = vi.fn();

    service
      .getUsers({
        page: 2,
        page_size: 10,
        search: '  Test  ',
        role: 'business_staff',
        account_status: 'active',
      })
      .subscribe(result);

    const request = httpMock.expectOne((req) => req.url === '/api/v1/admin/users');

    expect(request.request.method).toBe('GET');

    expect(request.request.headers.get('Authorization')).toBe(`Bearer ${token}`);

    expect(request.request.params.get('page')).toBe('2');
    expect(request.request.params.get('page_size')).toBe('10');
    expect(request.request.params.get('search')).toBe('Test');
    expect(request.request.params.get('role')).toBe('business_staff');
    expect(request.request.params.get('account_status')).toBe('active');

    request.flush(response);

    expect(result).toHaveBeenCalledWith(response);
  });

  it('should retrieve organizations with verification filters', () => {
    establishAdminSession();

    const response = {
      data: [],
      pagination: {
        page: 1,
        page_size: 20,
        total_items: 0,
        total_pages: 0,
      },
    };

    const result = vi.fn();

    service
      .getOrganizations({
        organization_type: 'restaurant',
        verification_status: 'approved',
        is_draft: false,
      })
      .subscribe(result);

    const request = httpMock.expectOne((req) => req.url === '/api/v1/admin/organizations');

    expect(request.request.method).toBe('GET');

    expect(request.request.headers.get('Authorization')).toBe(`Bearer ${token}`);

    expect(request.request.params.get('organization_type')).toBe('restaurant');

    expect(request.request.params.get('verification_status')).toBe('approved');

    expect(request.request.params.get('is_draft')).toBe('false');

    expect(request.request.params.get('page')).toBe('1');
    expect(request.request.params.get('page_size')).toBe('20');

    request.flush(response);

    expect(result).toHaveBeenCalledWith(response);
  });

  it('should retrieve donation records with filters', () => {
    establishAdminSession();

    const response = {
      data: [],
      pagination: {
        page: 1,
        page_size: 20,
        total_items: 0,
        total_pages: 0,
      },
    };

    const result = vi.fn();

    service
      .getDonationRecords({
        status: 'available',
        organization_id: 10,
        city: 'Colombo',
        search: 'Rice',
      })
      .subscribe(result);

    const request = httpMock.expectOne((req) => req.url === '/api/v1/admin/donations');

    expect(request.request.method).toBe('GET');

    expect(request.request.headers.get('Authorization')).toBe(`Bearer ${token}`);

    expect(request.request.params.get('status')).toBe('available');
    expect(request.request.params.get('organization_id')).toBe('10');
    expect(request.request.params.get('city')).toBe('Colombo');
    expect(request.request.params.get('search')).toBe('Rice');

    request.flush(response);

    expect(result).toHaveBeenCalledWith(response);
  });

  it('should retrieve donation request records with filters', () => {
    establishAdminSession();

    const response = {
      data: [],
      pagination: {
        page: 1,
        page_size: 20,
        total_items: 0,
        total_pages: 0,
      },
    };

    const result = vi.fn();

    service
      .getRequestRecords({
        status: 'pending',
        donation_id: 5,
        ngo_organization_id: 12,
      })
      .subscribe(result);

    const request = httpMock.expectOne((req) => req.url === '/api/v1/admin/requests');

    expect(request.request.method).toBe('GET');

    expect(request.request.headers.get('Authorization')).toBe(`Bearer ${token}`);

    expect(request.request.params.get('status')).toBe('pending');
    expect(request.request.params.get('donation_id')).toBe('5');
    expect(request.request.params.get('ngo_organization_id')).toBe('12');

    request.flush(response);

    expect(result).toHaveBeenCalledWith(response);
  });

  it('should omit empty and undefined query filters', () => {
    establishAdminSession();

    service
      .getUsers({
        search: '   ',
        role: undefined,
        account_status: undefined,
      })
      .subscribe();

    const request = httpMock.expectOne((req) => req.url === '/api/v1/admin/users');

    expect(request.request.params.has('search')).toBe(false);
    expect(request.request.params.has('role')).toBe(false);
    expect(request.request.params.has('account_status')).toBe(false);

    expect(request.request.params.get('page')).toBe('1');
    expect(request.request.params.get('page_size')).toBe('20');

    request.flush({
      data: [],
      pagination: {
        page: 1,
        page_size: 20,
        total_items: 0,
        total_pages: 0,
      },
    });
  });

  it('should block all MEAL-143 APIs without authentication', () => {
    const errorHandler = vi.fn();

    service.getOverview().subscribe({
      error: errorHandler,
    });

    service.getUsers().subscribe({
      error: errorHandler,
    });

    service.getOrganizations().subscribe({
      error: errorHandler,
    });

    service.getDonationRecords().subscribe({
      error: errorHandler,
    });

    service.getRequestRecords().subscribe({
      error: errorHandler,
    });

    expect(errorHandler).toHaveBeenCalledTimes(5);

    httpMock.expectNone((req) => req.url.startsWith('/api/v1/admin/'));
  });

  it('should handle backend API errors', () => {
    establishAdminSession();

    const errorHandler = vi.fn();

    service.getOverview().subscribe({
      error: errorHandler,
    });

    const request = httpMock.expectOne('/api/v1/admin/overview');

    request.flush(
      {
        error: {
          message: 'Access denied.',
        },
      },
      {
        status: 403,
        statusText: 'Forbidden',
      },
    );

    expect(errorHandler).toHaveBeenCalledOnce();

    expect(errorHandler.mock.calls[0][0].message).toBe('Access denied.');
  });

  // ==========================================
  // MEAL-144 Account Moderation API
  // ==========================================

  const moderationUrl = '/api/v1/admin/accounts';

  const suspendedAccount = {
    user_id: 5,
    first_name: 'Test',
    last_name: 'User',
    email: 'user@example.com',
    role: 'business_staff',
    account_status: 'suspended',
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-12T10:00:00Z',
  };

  it('should suspend an account using the backend API', () => {
    establishAdminSession();

    const result = vi.fn();

    service
      .updateAccountStatus(5, {
        account_status: 'suspended',
        reason: '  Account violated platform policies.  ',
      })
      .subscribe(result);

    const request = httpMock.expectOne(`${moderationUrl}/5/status`);

    expect(request.request.method).toBe('PATCH');

    expect(request.request.headers.get('Authorization')).toBe(`Bearer ${token}`);

    expect(request.request.body).toEqual({
      account_status: 'suspended',
      reason: 'Account violated platform policies.',
    });

    request.flush({
      data: suspendedAccount,
    });

    expect(result).toHaveBeenCalledWith(suspendedAccount);
  });

  it('should activate or reactivate an account', () => {
    establishAdminSession();

    const result = vi.fn();

    const activeAccount = {
      ...suspendedAccount,
      account_status: 'active',
    };

    service
      .updateAccountStatus(5, {
        account_status: 'active',
        reason: 'Account eligibility has been verified.',
      })
      .subscribe(result);

    const request = httpMock.expectOne(`${moderationUrl}/5/status`);

    expect(request.request.method).toBe('PATCH');

    expect(request.request.body).toEqual({
      account_status: 'active',
      reason: 'Account eligibility has been verified.',
    });

    request.flush({
      data: activeAccount,
    });

    expect(result).toHaveBeenCalledWith(activeAccount);
  });

  it('should reject a moderation reason shorter than 10 characters', () => {
    establishAdminSession();

    const errorHandler = vi.fn();

    service
      .updateAccountStatus(5, {
        account_status: 'suspended',
        reason: '  Short  ',
      })
      .subscribe({
        error: errorHandler,
      });

    expect(errorHandler).toHaveBeenCalledOnce();

    expect(errorHandler.mock.calls[0][0].message).toContain('10 and 2000 characters');

    httpMock.expectNone((req) => req.url.startsWith(moderationUrl));
  });

  it('should reject a moderation reason exceeding 2000 characters', () => {
    establishAdminSession();

    const errorHandler = vi.fn();

    service
      .updateAccountStatus(5, {
        account_status: 'suspended',
        reason: 'A'.repeat(2001),
      })
      .subscribe({
        error: errorHandler,
      });

    expect(errorHandler).toHaveBeenCalledOnce();

    httpMock.expectNone((req) => req.url.startsWith(moderationUrl));
  });

  it('should accept moderation reasons at valid length boundaries', () => {
    establishAdminSession();

    for (const length of [10, 2000]) {
      const result = vi.fn();

      service
        .updateAccountStatus(5, {
          account_status: 'suspended',
          reason: 'A'.repeat(length),
        })
        .subscribe(result);

      const request = httpMock.expectOne(`${moderationUrl}/5/status`);

      expect(request.request.body.reason.length).toBe(length);

      request.flush({
        data: suspendedAccount,
      });

      expect(result).toHaveBeenCalledWith(suspendedAccount);
    }
  });

  it('should reject invalid account IDs', () => {
    establishAdminSession();

    const errorHandler = vi.fn();

    const invalidIds = [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1];

    for (const accountId of invalidIds) {
      service
        .updateAccountStatus(accountId, {
          account_status: 'suspended',
          reason: 'Account moderation test reason.',
        })
        .subscribe({
          error: errorHandler,
        });
    }

    expect(errorHandler).toHaveBeenCalledTimes(invalidIds.length);

    httpMock.expectNone((req) => req.url.startsWith(moderationUrl));
  });

  it('should reject unsupported target account statuses', () => {
    establishAdminSession();

    const errorHandler = vi.fn();

    service
      .updateAccountStatus(5, {
        account_status: 'disabled' as unknown as 'active',
        reason: 'Account moderation test reason.',
      })
      .subscribe({
        error: errorHandler,
      });

    expect(errorHandler).toHaveBeenCalledOnce();

    expect(errorHandler.mock.calls[0][0].message).toBe('Invalid account status.');

    httpMock.expectNone((req) => req.url.startsWith(moderationUrl));
  });

  it('should block unauthenticated account moderation', () => {
    const errorHandler = vi.fn();

    service
      .updateAccountStatus(5, {
        account_status: 'suspended',
        reason: 'Account moderation test reason.',
      })
      .subscribe({
        error: errorHandler,
      });

    expect(errorHandler).toHaveBeenCalledOnce();

    httpMock.expectNone((req) => req.url.startsWith(moderationUrl));
  });

  it('should block account moderation by non-admin users', () => {
    session.establishSession(
      {
        userId: 2,
        role: 'business_staff',
        isActive: true,
        accountStatus: 'active',
      },
      'test-business-token',
      60,
    );

    const errorHandler = vi.fn();

    service
      .updateAccountStatus(5, {
        account_status: 'suspended',
        reason: 'Account moderation test reason.',
      })
      .subscribe({
        error: errorHandler,
      });

    expect(errorHandler).toHaveBeenCalledOnce();

    httpMock.expectNone((req) => req.url.startsWith(moderationUrl));
  });

  it('should handle account not found errors', () => {
    establishAdminSession();

    const errorHandler = vi.fn();

    service
      .updateAccountStatus(999, {
        account_status: 'suspended',
        reason: 'Account moderation test reason.',
      })
      .subscribe({
        error: errorHandler,
      });

    const request = httpMock.expectOne(`${moderationUrl}/999/status`);

    request.flush(
      { detail: 'NOT_FOUND' },
      {
        status: 404,
        statusText: 'Not Found',
      },
    );

    expect(errorHandler).toHaveBeenCalledOnce();

    expect(errorHandler.mock.calls[0][0].message).toBe('The requested record was not found.');
  });

  it('should handle forbidden account moderation errors', () => {
    establishAdminSession();

    const errorHandler = vi.fn();

    service
      .updateAccountStatus(1, {
        account_status: 'suspended',
        reason: 'Account moderation test reason.',
      })
      .subscribe({
        error: errorHandler,
      });

    const request = httpMock.expectOne(`${moderationUrl}/1/status`);

    request.flush(
      { detail: 'FORBIDDEN' },
      {
        status: 403,
        statusText: 'Forbidden',
      },
    );

    expect(errorHandler).toHaveBeenCalledOnce();

    expect(errorHandler.mock.calls[0][0].message).toBe(
      'You are not authorized to perform this action.',
    );
  });

  it('should handle invalid account status transitions', () => {
    establishAdminSession();

    const errorHandler = vi.fn();

    service
      .updateAccountStatus(5, {
        account_status: 'suspended',
        reason: 'Account moderation test reason.',
      })
      .subscribe({
        error: errorHandler,
      });

    const request = httpMock.expectOne(`${moderationUrl}/5/status`);

    request.flush(
      {
        error: {
          code: 'INVALID_STATE_TRANSITION',
          message: 'Invalid transition.',
        },
      },
      {
        status: 409,
        statusText: 'Conflict',
      },
    );

    expect(errorHandler).toHaveBeenCalledOnce();

    expect(errorHandler.mock.calls[0][0].message).toBe(
      'This account status transition is not allowed.',
    );
  });

  // ==========================================
  // MEAL-89 Document Review API
  // ==========================================

  const documentReviewUrl = `${baseUrl}/10/documents/25/review`;

  const approvedDocument = {
    application_id: 10,
    document_id: 25,
    review_status: 'approved',
    reviewed_by_user_id: 1,
    reviewed_at: '2026-12-12T10:00:00Z',
    review_note: 'Registration document has been verified.',
  };

  it('should approve a document using the backend API', () => {
    establishAdminSession();

    const result = vi.fn();

    service
      .reviewDocument(10, 25, {
        decision: 'approved',
        review_note: '  Registration document has been verified.  ',
      })
      .subscribe(result);

    const request = httpMock.expectOne(documentReviewUrl);

    expect(request.request.method).toBe('POST');

    expect(request.request.headers.get('Authorization')).toBe(`Bearer ${token}`);

    expect(request.request.body).toEqual({
      decision: 'approved',
      review_note: 'Registration document has been verified.',
    });

    request.flush({
      data: approvedDocument,
    });

    expect(result).toHaveBeenCalledWith(approvedDocument);
  });

  it('should reject a document using the backend API', () => {
    establishAdminSession();

    const result = vi.fn();

    const rejectedDocument = {
      ...approvedDocument,
      review_status: 'rejected',
      review_note: 'The uploaded registration document has expired.',
    };

    service
      .reviewDocument(10, 25, {
        decision: 'rejected',
        review_note: rejectedDocument.review_note,
      })
      .subscribe(result);

    const request = httpMock.expectOne(documentReviewUrl);

    expect(request.request.method).toBe('POST');

    expect(request.request.body).toEqual({
      decision: 'rejected',
      review_note: rejectedDocument.review_note,
    });

    request.flush({
      data: rejectedDocument,
    });

    expect(result).toHaveBeenCalledWith(rejectedDocument);
  });

  it('should reject invalid application IDs', () => {
    establishAdminSession();

    const errorHandler = vi.fn();

    const invalidIds = [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1];

    for (const id of invalidIds) {
      service
        .reviewDocument(id, 25, {
          decision: 'approved',
          review_note: 'Valid document review note.',
        })
        .subscribe({
          error: errorHandler,
        });
    }

    expect(errorHandler).toHaveBeenCalledTimes(invalidIds.length);

    expect(errorHandler.mock.calls[0][0].message).toBe('Invalid application ID.');

    httpMock.expectNone((req) => req.url.startsWith(baseUrl));
  });

  it('should reject invalid document IDs', () => {
    establishAdminSession();

    const errorHandler = vi.fn();

    const invalidIds = [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1];

    for (const id of invalidIds) {
      service
        .reviewDocument(10, id, {
          decision: 'approved',
          review_note: 'Valid document review note.',
        })
        .subscribe({
          error: errorHandler,
        });
    }

    expect(errorHandler).toHaveBeenCalledTimes(invalidIds.length);

    expect(errorHandler.mock.calls[0][0].message).toBe('Invalid document ID.');

    httpMock.expectNone((req) => req.url.startsWith(baseUrl));
  });

  it('should reject unsupported document decisions', () => {
    establishAdminSession();

    const errorHandler = vi.fn();

    service
      .reviewDocument(10, 25, {
        decision: 'pending' as unknown as 'approved',
        review_note: 'Valid document review note.',
      })
      .subscribe({
        error: errorHandler,
      });

    expect(errorHandler).toHaveBeenCalledOnce();

    expect(errorHandler.mock.calls[0][0].message).toBe('Invalid document review decision.');

    httpMock.expectNone(documentReviewUrl);
  });

  it('should reject a document review note shorter than 10 characters', () => {
    establishAdminSession();

    const errorHandler = vi.fn();

    service
      .reviewDocument(10, 25, {
        decision: 'approved',
        review_note: '  Short  ',
      })
      .subscribe({
        error: errorHandler,
      });

    expect(errorHandler).toHaveBeenCalledOnce();

    expect(errorHandler.mock.calls[0][0].message).toContain('10 and 2000 characters');

    httpMock.expectNone(documentReviewUrl);
  });

  it('should reject a document review note exceeding 2000 characters', () => {
    establishAdminSession();

    const errorHandler = vi.fn();

    service
      .reviewDocument(10, 25, {
        decision: 'approved',
        review_note: 'A'.repeat(2001),
      })
      .subscribe({
        error: errorHandler,
      });

    expect(errorHandler).toHaveBeenCalledOnce();

    httpMock.expectNone(documentReviewUrl);
  });

  it('should accept valid document review note boundaries', () => {
    establishAdminSession();

    for (const length of [10, 2000]) {
      const result = vi.fn();

      service
        .reviewDocument(10, 25, {
          decision: 'approved',
          review_note: 'A'.repeat(length),
        })
        .subscribe(result);

      const request = httpMock.expectOne(documentReviewUrl);

      expect(request.request.body.review_note.length).toBe(length);

      request.flush({
        data: {
          ...approvedDocument,
          review_note: 'A'.repeat(length),
        },
      });

      expect(result).toHaveBeenCalledOnce();
    }
  });

  it('should block unauthenticated document reviews', () => {
    const errorHandler = vi.fn();

    service
      .reviewDocument(10, 25, {
        decision: 'approved',
        review_note: 'Valid document review note.',
      })
      .subscribe({
        error: errorHandler,
      });

    expect(errorHandler).toHaveBeenCalledOnce();

    httpMock.expectNone(documentReviewUrl);
  });

  it('should block document reviews by non-admin users', () => {
    session.establishSession(
      {
        userId: 2,
        role: 'business_staff',
        isActive: true,
        accountStatus: 'active',
      },
      'test-business-token',
      60,
    );

    const errorHandler = vi.fn();

    service
      .reviewDocument(10, 25, {
        decision: 'approved',
        review_note: 'Valid document review note.',
      })
      .subscribe({
        error: errorHandler,
      });

    expect(errorHandler).toHaveBeenCalledOnce();

    httpMock.expectNone(documentReviewUrl);
  });

  it('should handle document not found errors', () => {
    establishAdminSession();

    const errorHandler = vi.fn();

    service
      .reviewDocument(10, 25, {
        decision: 'approved',
        review_note: 'Valid document review note.',
      })
      .subscribe({
        error: errorHandler,
      });

    const request = httpMock.expectOne(documentReviewUrl);

    request.flush(
      { detail: 'NOT_FOUND' },
      {
        status: 404,
        statusText: 'Not Found',
      },
    );

    expect(errorHandler).toHaveBeenCalledOnce();

    expect(errorHandler.mock.calls[0][0].message).toBe('The requested record was not found.');
  });

  it('should handle invalid document review state errors', () => {
    establishAdminSession();

    const errorHandler = vi.fn();

    service
      .reviewDocument(10, 25, {
        decision: 'approved',
        review_note: 'Valid document review note.',
      })
      .subscribe({
        error: errorHandler,
      });

    const request = httpMock.expectOne(documentReviewUrl);

    request.flush(
      {
        error: {
          message: 'Application is not pending verification.',
        },
      },
      {
        status: 409,
        statusText: 'Conflict',
      },
    );

    expect(errorHandler).toHaveBeenCalledOnce();

    expect(errorHandler.mock.calls[0][0].message).toBe('Application is not pending verification.');
  });

  // ==========================================
  // Organization Decision Validation
  // ==========================================

  it('should reject invalid application IDs for decisions', () => {
    establishAdminSession();

    const errorHandler = vi.fn();

    service
      .submitDecision(0, {
        decision: 'approved',
        review_note: 'Valid application review note.',
      })
      .subscribe({
        error: errorHandler,
      });

    expect(errorHandler).toHaveBeenCalledOnce();

    expect(errorHandler.mock.calls[0][0].message).toBe('Invalid application ID.');

    httpMock.expectNone((req) => req.url.endsWith('/decision'));
  });

  it('should reject unsupported application decisions', () => {
    establishAdminSession();

    const errorHandler = vi.fn();

    service
      .submitDecision(10, {
        decision: 'pending' as unknown as 'approved',
        review_note: 'Valid application review note.',
      })
      .subscribe({
        error: errorHandler,
      });

    expect(errorHandler).toHaveBeenCalledOnce();

    expect(errorHandler.mock.calls[0][0].message).toBe('Invalid application decision.');

    httpMock.expectNone((req) => req.url.endsWith('/decision'));
  });

  it('should reject short application review notes', () => {
    establishAdminSession();

    const errorHandler = vi.fn();

    service
      .submitDecision(10, {
        decision: 'approved',
        review_note: 'Short',
      })
      .subscribe({
        error: errorHandler,
      });

    expect(errorHandler).toHaveBeenCalledOnce();

    expect(errorHandler.mock.calls[0][0].message).toContain('10 and 2000 characters');

    httpMock.expectNone((req) => req.url.endsWith('/decision'));
  });

  it('should reject application review notes exceeding 2000 characters', () => {
    establishAdminSession();

    const errorHandler = vi.fn();

    service
      .submitDecision(10, {
        decision: 'approved',
        review_note: 'A'.repeat(2001),
      })
      .subscribe({
        error: errorHandler,
      });

    expect(errorHandler).toHaveBeenCalledOnce();

    httpMock.expectNone((req) => req.url.endsWith('/decision'));
  });

  it('should submit a rejected application decision', () => {
    establishAdminSession();

    const result = vi.fn();

    const response = {
      application_id: 10,
      organization_id: 5,
      action: 'reject',
      status: 'rejected',
      reviewed_by_user_id: 1,
      reviewed_at: '2026-12-12T10:00:00Z',
      reason: 'Required verification evidence is invalid.',
    };

    service
      .submitDecision(10, {
        decision: 'rejected',
        review_note: response.reason,
      })
      .subscribe(result);

    const request = httpMock.expectOne(`${baseUrl}/10/decision`);

    expect(request.request.method).toBe('POST');

    expect(request.request.body).toEqual({
      decision: 'rejected',
      review_note: response.reason,
    });

    request.flush({
      data: response,
    });

    expect(result).toHaveBeenCalledWith(response);
  });

  it('should submit a request for application corrections', () => {
    establishAdminSession();

    const result = vi.fn();

    const response = {
      application_id: 10,
      organization_id: 5,
      action: 'request_corrections',
      status: 'rejected',
      reviewed_by_user_id: 1,
      reviewed_at: '2026-12-12T10:00:00Z',
      reason: 'Please upload updated registration evidence.',
    };

    service
      .submitDecision(10, {
        decision: 'request_corrections',
        review_note: response.reason,
      })
      .subscribe(result);

    const request = httpMock.expectOne(`${baseUrl}/10/decision`);

    expect(request.request.method).toBe('POST');

    expect(request.request.body).toEqual({
      decision: 'request_corrections',
      review_note: response.reason,
    });

    request.flush({
      data: response,
    });

    expect(result).toHaveBeenCalledWith(response);
  });

  // ==========================================
  // MEAL-88 Queue Pagination Service Tests
  // ==========================================

  it('should return application queue data and pagination metadata', () => {
    establishAdminSession();

    const result = vi.fn();

    service.getApplications('pending', 'restaurant', 2, 20).subscribe(result);

    const request = httpMock.expectOne((req) => req.url === baseUrl);

    expect(request.request.method).toBe('GET');

    expect(request.request.params.get('status')).toBe('pending');

    expect(request.request.params.get('organization_type')).toBe('restaurant');

    expect(request.request.params.get('page')).toBe('2');

    expect(request.request.params.get('page_size')).toBe('20');

    const response = {
      data: [],
      pagination: {
        page: 2,
        page_size: 20,
        total_items: 40,
        total_pages: 2,
      },
    };

    request.flush(response);

    expect(result).toHaveBeenCalledWith(response);
  });

  it('should reject invalid application queue page numbers', () => {
    establishAdminSession();

    const errorHandler = vi.fn();

    const invalidPages = [0, -1, 1.5, NaN, Infinity];

    for (const page of invalidPages) {
      service.getApplications('pending', '', page).subscribe({
        error: errorHandler,
      });
    }

    expect(errorHandler).toHaveBeenCalledTimes(invalidPages.length);

    httpMock.expectNone((req) => req.url === baseUrl);
  });

  it('should reject unsupported application queue page sizes', () => {
    establishAdminSession();

    const errorHandler = vi.fn();

    const invalidSizes = [0, -1, 1.5, 101, NaN];

    for (const size of invalidSizes) {
      service.getApplications('pending', '', 1, size).subscribe({
        error: errorHandler,
      });
    }

    expect(errorHandler).toHaveBeenCalledTimes(invalidSizes.length);

    httpMock.expectNone((req) => req.url === baseUrl);
  });

  it('should accept the maximum supported queue page size', () => {
    establishAdminSession();

    const result = vi.fn();

    service.getApplications('pending', '', 1, 100).subscribe(result);

    const request = httpMock.expectOne((req) => req.url === baseUrl);

    expect(request.request.params.get('page_size')).toBe('100');

    expect(request.request.params.has('organization_type')).toBe(false);

    request.flush({
      data: [],
      pagination: {
        page: 1,
        page_size: 100,
        total_items: 0,
        total_pages: 0,
      },
    });

    expect(result).toHaveBeenCalledOnce();
  });
});
