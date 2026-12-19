import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NavigationSessionService } from '../../core/services/navigation-session';
import { AdminDashboardComponent } from './admin-dashboard.component';
import type {
  AdminApplicationDetail,
  AdminApplicationDocument,
  AdminApplicationQueueItem,
  AdminApplicationQueueResponse,
  AdminDonationRecord,
  AdminOrganizationRecord,
  AdminRequestRecord,
  AdminUserRecord,
} from './models/admin-dashboard.models';

describe('AdminDashboardComponent', () => {
  let fixture: ComponentFixture<AdminDashboardComponent>;
  let component: AdminDashboardComponent;
  let httpMock: HttpTestingController;
  let session: NavigationSessionService;
  const activeAccount: AdminUserRecord = {
    user_id: 5,
    first_name: 'Test',
    last_name: 'User',
    email: 'user@example.com',
    role: 'business_staff',
    account_status: 'active',
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-12T10:00:00Z',
  };

  const suspendedAccount: AdminUserRecord = {
    ...activeAccount,
    account_status: 'suspended',
  };

  const disabledAccount: AdminUserRecord = {
    ...activeAccount,
    account_status: 'disabled',
  };

  const administratorAccount: AdminUserRecord = {
    ...activeAccount,
    user_id: 1,
    role: 'admin',
  };

  const donationRecord: AdminDonationRecord = {
    donation_id: 10,
    organization_id: 5,
    organization_name: 'Test Restaurant',
    title: 'Prepared Rice Meals',
    category: 'Cooked Food',
    total_quantity: '50',
    allocated_quantity: '20',
    remaining_quantity: '30',
    quantity_unit: 'packs',
    pickup_city: 'Colombo',
    available_from: '2026-12-12T08:00:00Z',
    pickup_deadline: '2026-12-12T15:00:00Z',
    status: 'partially_allocated',
    created_at: '2026-12-12T07:00:00Z',
    updated_at: '2026-12-12T09:00:00Z',
  };

  const requestRecord: AdminRequestRecord = {
    request_id: 15,
    donation_id: 10,
    donation_title: 'Prepared Rice Meals',
    ngo_organization_id: 8,
    ngo_organization_name: 'Test NGO',
    requested_quantity: '20',
    quantity_unit: 'packs',
    status: 'pending',
    created_at: '2026-12-12T09:00:00Z',
    updated_at: '2026-12-12T09:00:00Z',
  };

  const approvedOrganization: AdminOrganizationRecord = {
    organization_id: 10,
    name: 'Test Restaurant',
    organization_type: 'restaurant',
    registration_number: 'REG-001',
    city: 'Colombo',
    verification_status: 'approved',
    is_draft: false,
    submitted_at: '2026-12-01T08:00:00Z',
    created_at: '2026-12-01T07:00:00Z',
    updated_at: '2026-12-12T10:00:00Z',
  };

  const draftOrganization: AdminOrganizationRecord = {
    ...approvedOrganization,
    organization_id: 11,
    name: 'Draft Bakery',
    organization_type: 'bakery',
    registration_number: null,
    verification_status: 'pending',
    is_draft: true,
    submitted_at: null,
  };

  const pendingDocument: AdminApplicationDocument = {
    document_id: 25,
    document_type: 'registration_certificate',
    original_filename: 'registration_certificate.pdf',
    content_type: 'application/pdf',
    file_size_bytes: 2048,
    review_status: 'pending',
    uploaded_at: '2026-12-12T08:00:00Z',
  };

  const approvedDocument: AdminApplicationDocument = {
    ...pendingDocument,
    review_status: 'approved',
  };

  const pendingApplication: AdminApplicationDetail = {
    application_id: 10,
    organization_id: 10,
    name: 'Test Restaurant',
    organization_type: 'restaurant',
    registration_number: 'REG-001',
    contact_email: 'restaurant@example.com',
    contact_phone: null,
    address_line: 'Main Street',
    city: 'Colombo',
    district: null,
    registration_authority: null,
    registration_date: null,
    registration_expiry_date: null,
    representative_name: 'Test Owner',
    representative_designation: 'Owner',
    pickup_location: null,
    operational_details: null,
    submitted_at: '2026-12-12T09:00:00Z',
    verification_status: 'pending',
    documents: [pendingDocument],
    submissions: [
      {
        submission_id: 1,
        submitted_at: '2026-12-12T09:00:00Z',
        snapshot: {
          organization_type: 'restaurant',
          document_ids: {
            registration_certificate: 25,
          },
        },
      },
    ],
    reviews: [],
    status_history: [],
  };

  const approvedFoodPremisesDocument: AdminApplicationDocument = {
    ...approvedDocument,
    document_id: 26,
    document_type: 'food_premises_certificate',
    original_filename: 'food_premises_certificate.pdf',
  };

  const approvedTradeLicenceDocument: AdminApplicationDocument = {
    ...approvedDocument,
    document_id: 27,
    document_type: 'trade_licence',
    original_filename: 'trade_licence.pdf',
  };

  const eligibleRestaurantApplication: AdminApplicationDetail = {
    ...pendingApplication,
    documents: [approvedDocument, approvedFoodPremisesDocument, approvedTradeLicenceDocument],
    submissions: [
      {
        submission_id: 1,
        submitted_at: '2026-12-12T09:00:00Z',
        snapshot: {
          organization_type: 'restaurant',
          document_ids: {
            registration_certificate: 25,
            food_premises_certificate: 26,
            trade_licence: 27,
          },
        },
      },
    ],
  };

  const eligibleBakeryApplication: AdminApplicationDetail = {
    ...eligibleRestaurantApplication,
    organization_type: 'bakery',
    submissions: [
      {
        ...eligibleRestaurantApplication.submissions[0],
        snapshot: {
          ...eligibleRestaurantApplication.submissions[0].snapshot,
          organization_type: 'bakery',
        },
      },
    ],
  };

  const eligibleNgoApplication: AdminApplicationDetail = {
    ...pendingApplication,
    organization_type: 'ngo',
    registration_authority: 'Test Registration Authority',
    operational_details: {
      operational_capability: 'Food distribution and storage',
    },
    documents: [approvedDocument],
    submissions: [
      {
        submission_id: 1,
        submitted_at: '2026-12-12T09:00:00Z',
        snapshot: {
          organization_type: 'ngo',
          document_ids: {
            registration_certificate: 25,
          },
        },
      },
    ],
  };

  const organizationDecisionUrl = '/api/v1/admin/organization-applications/10/decision';

  const documentReviewUrl = '/api/v1/admin/organization-applications/10/documents/25/review';

  const queueUrl = '/api/v1/admin/organization-applications';

  const queueApplication: AdminApplicationQueueItem = {
    application_id: 10,
    organization_id: 10,
    organization_name: 'Test Restaurant',
    organization_type: 'restaurant',
    registration_number: 'REG-001',
    submitted_at: '2026-12-12T09:00:00Z',
    verification_status: 'pending',
  };

  function createQueueResponse(
    page = 1,
    totalItems = 45,
    rows: AdminApplicationQueueItem[] = [queueApplication],
  ): AdminApplicationQueueResponse {
    return {
      data: rows,
      pagination: {
        page,
        page_size: 20,
        total_items: totalItems,
        total_pages: Math.ceil(totalItems / 20),
      },
    };
  }

  function flushOverview(): void {
    const request = httpMock.expectOne('/api/v1/admin/overview');

    expect(request.request.method).toBe('GET');

    expect(request.request.headers.get('Authorization')).toBe('Bearer test-admin-token');

    request.flush({
      data: {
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
      },
    });
  }

  function flushUsers(): void {
    const request = httpMock.expectOne((req) => req.url === '/api/v1/admin/users');

    expect(request.request.method).toBe('GET');

    expect(request.request.headers.get('Authorization')).toBe('Bearer test-admin-token');

    request.flush({
      data: [],
      pagination: {
        page: 1,
        page_size: 20,
        total_items: 0,
        total_pages: 0,
      },
    });
  }

  function flushDonations(): void {
    const request = httpMock.expectOne((req) => req.url === '/api/v1/admin/donations');

    expect(request.request.method).toBe('GET');

    expect(request.request.headers.get('Authorization')).toBe('Bearer test-admin-token');

    request.flush({
      data: [],
      pagination: {
        page: 1,
        page_size: 20,
        total_items: 0,
        total_pages: 0,
      },
    });
  }

  function flushRequests(): void {
    const request = httpMock.expectOne((req) => req.url === '/api/v1/admin/requests');

    expect(request.request.method).toBe('GET');

    expect(request.request.headers.get('Authorization')).toBe('Bearer test-admin-token');

    request.flush({
      data: [],
      pagination: {
        page: 1,
        page_size: 20,
        total_items: 0,
        total_pages: 0,
      },
    });
  }

  function flushOrganizations(): void {
    const request = httpMock.expectOne((req) => req.url === '/api/v1/admin/organizations');

    expect(request.request.method).toBe('GET');

    expect(request.request.headers.get('Authorization')).toBe('Bearer test-admin-token');

    request.flush({
      data: [],
      pagination: {
        page: 1,
        page_size: 20,
        total_items: 0,
        total_pages: 0,
      },
    });
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AdminDashboardComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    session = TestBed.inject(NavigationSessionService);

    session.establishSession(
      {
        userId: 1,
        role: 'admin',
        isActive: true,
        accountStatus: 'active',
      },
      'test-admin-token',
      60,
    );

    fixture = TestBed.createComponent(AdminDashboardComponent);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    session.clear();
    httpMock.verify();
  });


  it('loads administrative history on demand', () => {
    component.loadHistory();

    const request = httpMock.expectOne(
      (req) => req.url === '/api/v1/admin/history',
    );

    expect(request.request.method).toBe('GET');

    expect(
      request.request.headers.get('Authorization'),
    ).toBe('Bearer test-admin-token');

    request.flush({
      data: [
        {
          status_history_id: 1,
          entity_type: 'user_account',
          entity_id: 5,
          old_status: 'active',
          new_status: 'suspended',
          changed_by_user_id: 1,
          changed_by_name: 'Test Admin',
          change_reason: 'Policy review',
          changed_at: '2026-12-12T09:00:00Z',
        },
      ],
      pagination: {
        page: 1,
        page_size: 20,
        total_items: 1,
        total_pages: 1,
      },
    });

    expect(component.historyRecords().length).toBe(1);

    expect(
      component.historyRecords()[0].change_reason,
    ).toBe('Policy review');

    expect(
      component.historyPagination()?.total_items,
    ).toBe(1);

    expect(component.historyLoading()).toBe(false);

    session.clear();

    component.loadHistory();

    httpMock.expectNone(
      (req) => req.url === '/api/v1/admin/history',
    );

    expect(component.historyRecords()).toEqual([]);
    expect(component.historyPagination()).toBeNull();
  });


  it('loads filtered and paginated administrative history', () => {
    component.historyFilter.set('organization_document');

    component.loadHistory(2);

    const request = httpMock.expectOne(
      (req) => req.url === '/api/v1/admin/history',
    );

    expect(
      request.request.params.get('entity_type'),
    ).toBe('organization_document');

    expect(
      request.request.params.get('page'),
    ).toBe('2');

    expect(
      request.request.params.get('page_size'),
    ).toBe('20');

    request.flush({
      data: [],
      pagination: {
        page: 2,
        page_size: 20,
        total_items: 0,
        total_pages: 0,
      },
    });

    expect(component.historyLoading()).toBe(false);
  });


  it('handles administrative history API errors', () => {
    component.loadHistory();

    const request = httpMock.expectOne(
      (req) => req.url === '/api/v1/admin/history',
    );

    request.flush(
      {},
      {
        status: 500,
        statusText: 'Internal Server Error',
      },
    );

    expect(component.historyLoading()).toBe(false);
    expect(component.historyError()).toBeTruthy();
    expect(component.historyRecords()).toEqual([]);
  });

  it('allows authorized admin overview actions', () => {
    expect(component.sessionAvailable()).toBe(true);

    component.loadOverview();

    flushOverview();
  });

  it.each(['business_staff', 'ngo_staff'] as const)(
    'blocks unauthorized admin actions for %s',
    (role) => {
      session.setAuthenticatedAccount({
        userId: 1,
        role,
        isActive: true,
        accountStatus: 'active',
      });

      expect(component.sessionAvailable()).toBe(false);

      component.loadOverview();
      component.loadUsers();
      component.loadQueue();
      component.openDetail(1);
      component.prepareDecision();
      component.submitDecision();
      component.download(1, 1, 'document.pdf');
      component.submitModeration();
      component.submitDocumentReview();

      httpMock.expectNone(
        (request) => request.url.startsWith('/api/v1/admin/'),
      );

      fixture.detectChanges();

      expect(
        fixture.nativeElement.querySelector('.admin-dashboard button'),
      ).toBeNull();
    },
  );

  it('blocks suspended administrator actions', () => {
    session.setAuthenticatedAccount({
      userId: 1,
      role: 'admin',
      isActive: false,
      accountStatus: 'suspended',
    });

    expect(component.sessionAvailable()).toBe(false);

    component.submitDecision();
    component.submitDocumentReview();
    component.submitModeration();

    httpMock.expectNone(
      (request) => request.url.startsWith('/api/v1/admin/'),
    );
  });

  it('loads pending applications and filters by search', () => {
    fixture.detectChanges();
    flushOverview();
    flushUsers();
    flushOrganizations();
    flushDonations();
    flushRequests();
    httpMock
      .expectOne((r) => r.url === '/api/v1/admin/organization-applications')
      .flush({
        data: [
          {
            application_id: 1,
            organization_id: 10,
            organization_name: 'Sunrise Bakery',
            organization_type: 'bakery',
            registration_number: 'R1',
            submitted_at: '2026-12-01',
            verification_status: 'pending',
          },
          {
            application_id: 2,
            organization_id: 20,
            organization_name: 'Hope NGO',
            organization_type: 'ngo',
            registration_number: 'R2',
            submitted_at: '2026-12-01',
            verification_status: 'pending',
          },
        ],
        pagination: { page: 1, page_size: 20, total_items: 2, total_pages: 1 },
      });

    component.search.set('Sunrise');
    expect(component.filteredApps().length).toBe(1);
    httpMock.verify();
  });

  it('submits eligible approvals without a blank review note', () => {
    component.detail.set(eligibleBakeryApplication);
    component.decision.set('approved');
    component.note.set('  ');
    component.prepareDecision();
    expect(component.confirming()).toBe(true);
    component.submitDecision();
    const request = httpMock.expectOne(organizationDecisionUrl);
    expect(request.request.body).toEqual({ decision: 'approved' });
    request.flush({}, { status: 409, statusText: 'Conflict' });
  });

  it('requires a note for rejection and correction requests', () => {
    component.detail.set(pendingApplication);
    for (const decision of ['rejected', 'request_corrections'] as const) {
      component.decision.set(decision);
      component.note.set('  ');
      component.prepareDecision();
      expect(component.confirming()).toBe(false);
      expect(component.decisionError()).toContain('10 and 2000');
    }
    httpMock.expectNone(organizationDecisionUrl);
  });

  it('validates review note length and submits decision', () => {
    component.detail.set(eligibleBakeryApplication);
    component.decision.set('approved');

    component.note.set('Short');
    component.prepareDecision();

    expect(component.decisionError()).toContain('10 and 2000 characters');

    expect(component.confirming()).toBe(false);

    component.note.set('All required registration documents have been verified.');

    component.prepareDecision();

    expect(component.confirming()).toBe(true);

    component.submitDecision();

    const request = httpMock.expectOne(organizationDecisionUrl);

    expect(request.request.method).toBe('POST');

    expect(request.request.headers.get('Authorization')).toBe('Bearer test-admin-token');

    expect(request.request.body).toEqual({
      decision: 'approved',
      review_note: 'All required registration documents have been verified.',
    });

    expect(component.decisionSubmitting()).toBe(true);

    request.flush({
      data: {
        application_id: 10,
        organization_id: 10,
        action: 'approve',
        status: 'verified',
        reviewed_by_user_id: 1,
        reviewed_at: '2026-12-12T10:00:00Z',
        reason: 'All required registration documents have been verified.',
      },
    });

    expect(component.decisionSubmitting()).toBe(false);
    expect(component.confirming()).toBe(false);
    expect(component.note()).toBe('');

    expect(component.feedback()).toContain('Application #10 approved successfully.');

    const queueRequest = httpMock.expectOne(
      (req) => req.url === '/api/v1/admin/organization-applications',
    );

    queueRequest.flush({
      data: [],
      pagination: {
        page: 1,
        page_size: 20,
        total_items: 0,
        total_pages: 0,
      },
    });

    const detailRequest = httpMock.expectOne('/api/v1/admin/organization-applications/10');

    detailRequest.flush({
      data: {
        ...eligibleBakeryApplication,
        verification_status: 'approved',
      },
    });

    flushOverview();
    flushOrganizations();

    expect(component.detail()?.verification_status).toBe('approved');

    expect(component.canDecideApplication()).toBe(false);
  });

  // ==========================================
  // MEAL-144 Account Moderation UI
  // ==========================================

  it('should prepare suspension for an active account', () => {
    component.openModeration(activeAccount);

    expect(component.selectedAccount()).toEqual(activeAccount);

    expect(component.moderationStatus()).toBe('suspended');

    expect(component.moderationReason()).toBe('');
    expect(component.moderationError()).toBeNull();
  });

  it('should prepare reactivation for a suspended account', () => {
    component.openModeration(suspendedAccount);

    expect(component.selectedAccount()).toEqual(suspendedAccount);

    expect(component.moderationStatus()).toBe('active');
  });

  it('should prepare activation for a disabled account', () => {
    component.openModeration(disabledAccount);

    expect(component.selectedAccount()).toEqual(disabledAccount);

    expect(component.moderationStatus()).toBe('active');
  });

  it('should prevent administrator account moderation', () => {
    component.openModeration(administratorAccount);

    expect(component.selectedAccount()).toBeNull();

    httpMock.expectNone((req) => req.method === 'PATCH');
  });

  it('should clear moderation state when cancelled', () => {
    component.openModeration(activeAccount);

    component.moderationReason.set('Account moderation test reason.');

    component.moderationError.set('Previous error');

    component.cancelModeration();

    expect(component.selectedAccount()).toBeNull();
    expect(component.moderationReason()).toBe('');
    expect(component.moderationError()).toBeNull();
  });

  it('should reject a short moderation reason', () => {
    component.openModeration(activeAccount);
    component.moderationReason.set('Short');

    component.submitModeration();

    expect(component.moderationError()).toContain('10 and 2000 characters');

    expect(component.moderationSubmitting()).toBe(false);

    httpMock.expectNone((req) => req.method === 'PATCH');
  });

  it('should reject a moderation reason exceeding 2000 characters', () => {
    component.openModeration(activeAccount);

    component.moderationReason.set('A'.repeat(2001));

    component.submitModeration();

    expect(component.moderationError()).toContain('10 and 2000 characters');

    httpMock.expectNone((req) => req.method === 'PATCH');
  });

  it('should reject an invalid account status transition', () => {
    component.openModeration(activeAccount);

    component.moderationStatus.set('active');

    component.moderationReason.set('Account moderation test reason.');

    component.submitModeration();

    expect(component.moderationError()).toBe('Invalid account status transition.');

    httpMock.expectNone((req) => req.method === 'PATCH');
  });

  it('should update account state only after backend success', () => {
    component.userRecords.set([activeAccount]);

    component.openModeration(activeAccount);

    component.moderationReason.set('Account violated platform policies.');

    component.submitModeration();

    expect(component.moderationSubmitting()).toBe(true);

    // Status must remain unchanged before backend response.
    expect(component.userRecords()[0].account_status).toBe('active');

    expect(component.feedback()).toBeNull();

    const request = httpMock.expectOne('/api/v1/admin/accounts/5/status');

    expect(request.request.method).toBe('PATCH');

    expect(request.request.body).toEqual({
      account_status: 'suspended',
      reason: 'Account violated platform policies.',
    });

    request.flush({
      data: suspendedAccount,
    });

    expect(component.userRecords()[0].account_status).toBe('suspended');

    expect(component.selectedAccount()).toBeNull();

    expect(component.moderationSubmitting()).toBe(false);

    expect(component.feedback()).toContain('Account #5 updated to suspended');

    flushOverview();
  });

  it('should preserve account state when backend moderation fails', () => {
    component.userRecords.set([activeAccount]);

    component.openModeration(activeAccount);

    component.moderationReason.set('Account moderation test reason.');

    component.submitModeration();

    const request = httpMock.expectOne('/api/v1/admin/accounts/5/status');

    request.flush(
      {
        detail: 'INVALID_STATE_TRANSITION',
      },
      {
        status: 409,
        statusText: 'Conflict',
      },
    );

    expect(component.userRecords()[0].account_status).toBe('active');

    expect(component.moderationError()).toBe('This account status transition is not allowed.');

    expect(component.moderationSubmitting()).toBe(false);

    expect(component.selectedAccount()).toEqual(activeAccount);

    expect(component.feedback()).toBeNull();

    httpMock.expectNone('/api/v1/admin/overview');
  });

  it('should prevent duplicate moderation submissions', () => {
    component.userRecords.set([activeAccount]);

    component.openModeration(activeAccount);

    component.moderationReason.set('Account moderation test reason.');

    component.submitModeration();
    component.submitModeration();

    const requests = httpMock.match(
      (req) => req.method === 'PATCH' && req.url === '/api/v1/admin/accounts/5/status',
    );

    expect(requests.length).toBe(1);

    requests[0].flush({
      data: suspendedAccount,
    });

    flushOverview();

    expect(component.moderationSubmitting()).toBe(false);
  });

  it('should prevent cancellation during moderation submission', () => {
    component.userRecords.set([activeAccount]);

    component.openModeration(activeAccount);

    component.moderationReason.set('Account moderation test reason.');

    component.submitModeration();

    component.cancelModeration();

    expect(component.selectedAccount()).toEqual(activeAccount);

    expect(component.moderationSubmitting()).toBe(true);

    const request = httpMock.expectOne('/api/v1/admin/accounts/5/status');

    request.flush({
      data: suspendedAccount,
    });

    flushOverview();

    expect(component.selectedAccount()).toBeNull();

    expect(component.moderationSubmitting()).toBe(false);
  });

  // ==========================================
  // MEAL-143 Donation Records UI
  // ==========================================

  it('should load donation records from the backend', () => {
    component.loadDonations();

    expect(component.donationsLoading()).toBe(true);
    expect(component.donationsError()).toBeNull();

    const request = httpMock.expectOne((req) => req.url === '/api/v1/admin/donations');

    expect(request.request.method).toBe('GET');

    expect(request.request.headers.get('Authorization')).toBe('Bearer test-admin-token');

    expect(request.request.params.get('page')).toBe('1');
    expect(request.request.params.get('page_size')).toBe('20');

    const pagination = {
      page: 1,
      page_size: 20,
      total_items: 1,
      total_pages: 1,
    };

    request.flush({
      data: [donationRecord],
      pagination,
    });

    expect(component.donationRecords()).toEqual([donationRecord]);

    expect(component.donationsPagination()).toEqual(pagination);

    expect(component.donationsLoading()).toBe(false);
  });


  it('displays expired donations as unavailable', () => {
    fixture.detectChanges();

    flushOverview();
    flushUsers();
    flushOrganizations();
    flushRequests();

    httpMock
      .expectOne((req) => req.url === '/api/v1/admin/donations')
      .flush({
        data: [
          { ...donationRecord, status: 'expired' },
          {
            ...donationRecord,
            donation_id: 11,
            status: 'available',
          },
        ],
        pagination: {
          page: 1,
          page_size: 20,
          total_items: 2,
          total_pages: 1,
        },
      });

    httpMock
      .expectOne(
        (req) => req.url === '/api/v1/admin/organization-applications'
      )
      .flush(createQueueResponse());

    component.activeTab.set('donations');
    fixture.detectChanges();

    const badges = fixture.nativeElement.querySelectorAll(
      '.records-section .record-status'
    );

    expect(badges.length).toBe(2);

    expect(badges[0].textContent.trim()).toBe(
      'Unavailable (Expired)'
    );

    expect(
      badges[0].classList.contains('status-disabled')
    ).toBe(true);

    expect(badges[1].textContent.trim()).toBe('available');

    expect(
      badges[1].classList.contains('status-active')
    ).toBe(true);
  });

  it('should load the requested donation page', () => {
    component.loadDonations(2);

    const request = httpMock.expectOne((req) => req.url === '/api/v1/admin/donations');

    expect(request.request.params.get('page')).toBe('2');

    request.flush({
      data: [donationRecord],
      pagination: {
        page: 2,
        page_size: 20,
        total_items: 21,
        total_pages: 2,
      },
    });

    expect(component.donationsPagination()?.page).toBe(2);

    expect(component.donationsLoading()).toBe(false);
  });

  it('should handle empty donation records', () => {
    component.donationRecords.set([donationRecord]);

    component.loadDonations();

    const request = httpMock.expectOne((req) => req.url === '/api/v1/admin/donations');

    request.flush({
      data: [],
      pagination: {
        page: 1,
        page_size: 20,
        total_items: 0,
        total_pages: 0,
      },
    });

    expect(component.donationRecords()).toEqual([]);
    expect(component.donationsLoading()).toBe(false);
    expect(component.donationsError()).toBeNull();

    expect(component.donationsPagination()?.total_items).toBe(0);
  });

  it('should handle donation API errors', () => {
    component.loadDonations();

    const request = httpMock.expectOne((req) => req.url === '/api/v1/admin/donations');

    request.flush(
      {
        error: {
          message: 'Unable to load donation records.',
        },
      },
      {
        status: 500,
        statusText: 'Internal Server Error',
      },
    );

    expect(component.donationsError()).toBe('Unable to load donation records.');

    expect(component.donationsLoading()).toBe(false);
  });

  it('should prevent duplicate donation loading requests', () => {
    component.loadDonations();
    component.loadDonations();

    const requests = httpMock.match((req) => req.url === '/api/v1/admin/donations');

    expect(requests.length).toBe(1);

    requests[0].flush({
      data: [donationRecord],
      pagination: {
        page: 1,
        page_size: 20,
        total_items: 1,
        total_pages: 1,
      },
    });

    expect(component.donationsLoading()).toBe(false);
  });

  // ==========================================
  // MEAL-143 Donation Request Records UI
  // ==========================================

  it('should load donation request records from the backend', () => {
    component.loadRequests();

    expect(component.requestsLoading()).toBe(true);
    expect(component.requestsError()).toBeNull();

    const request = httpMock.expectOne((req) => req.url === '/api/v1/admin/requests');

    expect(request.request.method).toBe('GET');

    expect(request.request.headers.get('Authorization')).toBe('Bearer test-admin-token');

    expect(request.request.params.get('page')).toBe('1');
    expect(request.request.params.get('page_size')).toBe('20');

    const pagination = {
      page: 1,
      page_size: 20,
      total_items: 1,
      total_pages: 1,
    };

    request.flush({
      data: [requestRecord],
      pagination,
    });

    expect(component.requestRecords()).toEqual([requestRecord]);

    expect(component.requestsPagination()).toEqual(pagination);

    expect(component.requestsLoading()).toBe(false);
  });

  it('should load the requested donation request page', () => {
    component.loadRequests(2);

    const request = httpMock.expectOne((req) => req.url === '/api/v1/admin/requests');

    expect(request.request.params.get('page')).toBe('2');

    request.flush({
      data: [requestRecord],
      pagination: {
        page: 2,
        page_size: 20,
        total_items: 21,
        total_pages: 2,
      },
    });

    expect(component.requestsPagination()?.page).toBe(2);

    expect(component.requestsLoading()).toBe(false);
  });

  it('should handle empty donation request records', () => {
    component.requestRecords.set([requestRecord]);

    component.loadRequests();

    const request = httpMock.expectOne((req) => req.url === '/api/v1/admin/requests');

    request.flush({
      data: [],
      pagination: {
        page: 1,
        page_size: 20,
        total_items: 0,
        total_pages: 0,
      },
    });

    expect(component.requestRecords()).toEqual([]);
    expect(component.requestsLoading()).toBe(false);
    expect(component.requestsError()).toBeNull();

    expect(component.requestsPagination()?.total_items).toBe(0);
  });

  it('should handle donation request API errors', () => {
    component.loadRequests();

    const request = httpMock.expectOne((req) => req.url === '/api/v1/admin/requests');

    request.flush(
      {
        error: {
          message: 'Unable to load donation requests.',
        },
      },
      {
        status: 500,
        statusText: 'Internal Server Error',
      },
    );

    expect(component.requestsError()).toBe('Unable to load donation requests.');

    expect(component.requestsLoading()).toBe(false);
  });

  it('should prevent duplicate donation request loading', () => {
    component.loadRequests();
    component.loadRequests();

    const requests = httpMock.match((req) => req.url === '/api/v1/admin/requests');

    expect(requests.length).toBe(1);

    requests[0].flush({
      data: [requestRecord],
      pagination: {
        page: 1,
        page_size: 20,
        total_items: 1,
        total_pages: 1,
      },
    });

    expect(component.requestsLoading()).toBe(false);
  });

  // ==========================================
  // MEAL-143 Organization Records UI
  // ==========================================

  it('should load organization records from the backend', () => {
    component.loadOrganizations();

    expect(component.organizationsLoading()).toBe(true);
    expect(component.organizationsError()).toBeNull();

    const request = httpMock.expectOne((req) => req.url === '/api/v1/admin/organizations');

    expect(request.request.method).toBe('GET');

    expect(request.request.headers.get('Authorization')).toBe('Bearer test-admin-token');

    expect(request.request.params.get('page')).toBe('1');
    expect(request.request.params.get('page_size')).toBe('20');

    const pagination = {
      page: 1,
      page_size: 20,
      total_items: 2,
      total_pages: 1,
    };

    request.flush({
      data: [approvedOrganization, draftOrganization],
      pagination,
    });

    expect(component.organizationRecords()).toEqual([approvedOrganization, draftOrganization]);

    expect(component.organizationsPagination()).toEqual(pagination);

    expect(component.organizationsLoading()).toBe(false);
  });

  it('should load the requested organization page', () => {
    component.loadOrganizations(2);

    const request = httpMock.expectOne((req) => req.url === '/api/v1/admin/organizations');

    expect(request.request.params.get('page')).toBe('2');

    request.flush({
      data: [approvedOrganization],
      pagination: {
        page: 2,
        page_size: 20,
        total_items: 21,
        total_pages: 2,
      },
    });

    expect(component.organizationsPagination()?.page).toBe(2);

    expect(component.organizationsLoading()).toBe(false);
  });

  it('should handle empty organization records', () => {
    component.organizationRecords.set([approvedOrganization]);

    component.loadOrganizations();

    const request = httpMock.expectOne((req) => req.url === '/api/v1/admin/organizations');

    request.flush({
      data: [],
      pagination: {
        page: 1,
        page_size: 20,
        total_items: 0,
        total_pages: 0,
      },
    });

    expect(component.organizationRecords()).toEqual([]);
    expect(component.organizationsLoading()).toBe(false);
    expect(component.organizationsError()).toBeNull();

    expect(component.organizationsPagination()?.total_items).toBe(0);
  });

  it('should preserve draft organization information', () => {
    component.loadOrganizations();

    const request = httpMock.expectOne((req) => req.url === '/api/v1/admin/organizations');

    request.flush({
      data: [draftOrganization],
      pagination: {
        page: 1,
        page_size: 20,
        total_items: 1,
        total_pages: 1,
      },
    });

    const organization = component.organizationRecords()[0];

    expect(organization.is_draft).toBe(true);
    expect(organization.registration_number).toBeNull();
    expect(organization.submitted_at).toBeNull();
    expect(organization.verification_status).toBe('pending');

    expect(component.organizationsLoading()).toBe(false);
  });

  it('should handle organization API errors', () => {
    component.loadOrganizations();

    const request = httpMock.expectOne((req) => req.url === '/api/v1/admin/organizations');

    request.flush(
      {
        error: {
          message: 'Unable to load organization records.',
        },
      },
      {
        status: 500,
        statusText: 'Internal Server Error',
      },
    );

    expect(component.organizationsError()).toBe('Unable to load organization records.');

    expect(component.organizationsLoading()).toBe(false);
  });

  it('should prevent duplicate organization loading requests', () => {
    component.loadOrganizations();
    component.loadOrganizations();

    const requests = httpMock.match((req) => req.url === '/api/v1/admin/organizations');

    expect(requests.length).toBe(1);

    requests[0].flush({
      data: [approvedOrganization],
      pagination: {
        page: 1,
        page_size: 20,
        total_items: 1,
        total_pages: 1,
      },
    });

    expect(component.organizationsLoading()).toBe(false);
  });

  it('should allow organization records to be retried after an API error', () => {
    component.loadOrganizations();

    const failedRequest = httpMock.expectOne((req) => req.url === '/api/v1/admin/organizations');

    failedRequest.flush(
      {
        error: {
          message: 'Temporary server error.',
        },
      },
      {
        status: 500,
        statusText: 'Internal Server Error',
      },
    );

    expect(component.organizationsError()).toBe('Temporary server error.');

    expect(component.organizationsLoading()).toBe(false);

    component.loadOrganizations();

    expect(component.organizationsLoading()).toBe(true);
    expect(component.organizationsError()).toBeNull();

    const retryRequest = httpMock.expectOne((req) => req.url === '/api/v1/admin/organizations');

    retryRequest.flush({
      data: [approvedOrganization],
      pagination: {
        page: 1,
        page_size: 20,
        total_items: 1,
        total_pages: 1,
      },
    });

    expect(component.organizationRecords()).toEqual([approvedOrganization]);

    expect(component.organizationsError()).toBeNull();
    expect(component.organizationsLoading()).toBe(false);
  });

  // ==========================================
  // MEAL-89 Document Review Eligibility
  // ==========================================

  it('should allow pending documents in the latest submission to be reviewed', () => {
    component.detail.set(pendingApplication);

    expect(component.canReviewDocument(pendingDocument)).toBe(true);
  });

  it('should prevent document review without a selected application', () => {
    component.detail.set(null);

    expect(component.canReviewDocument(pendingDocument)).toBe(false);
  });

  it('should prevent document review for non-pending applications', () => {
    for (const status of ['approved', 'rejected', 'suspended'] as const) {
      component.detail.set({
        ...pendingApplication,
        verification_status: status,
      });

      expect(component.canReviewDocument(pendingDocument)).toBe(false);
    }
  });

  it('should prevent document review for unsubmitted applications', () => {
    component.detail.set({
      ...pendingApplication,
      submitted_at: null,
    });

    expect(component.canReviewDocument(pendingDocument)).toBe(false);
  });

  it('should prevent previously reviewed documents from being reviewed again', () => {
    component.detail.set({
      ...pendingApplication,
      documents: [approvedDocument],
    });

    expect(component.canReviewDocument(approvedDocument)).toBe(false);

    component.openDocumentReview(approvedDocument, 'rejected');

    expect(component.selectedDocument()).toBeNull();
  });

  it('should prevent document review without a submission snapshot', () => {
    component.detail.set({
      ...pendingApplication,
      submissions: [],
    });

    expect(component.canReviewDocument(pendingDocument)).toBe(false);
  });

  it('should prevent documents from older submissions being reviewed', () => {
    component.detail.set({
      ...pendingApplication,
      submissions: [
        ...pendingApplication.submissions,
        {
          submission_id: 2,
          submitted_at: '2026-12-12T10:00:00Z',
          snapshot: {
            organization_type: 'restaurant',
            document_ids: {
              registration_certificate: 30,
            },
          },
        },
      ],
    });

    expect(component.canReviewDocument(pendingDocument)).toBe(false);
  });

  it('should prevent review when submitted organization type does not match', () => {
    component.detail.set({
      ...pendingApplication,
      submissions: [
        {
          submission_id: 1,
          submitted_at: '2026-12-12T09:00:00Z',
          snapshot: {
            organization_type: 'ngo',
            document_ids: {
              registration_certificate: 25,
            },
          },
        },
      ],
    });

    expect(component.canReviewDocument(pendingDocument)).toBe(false);
  });

  // ==========================================
  // Document Review State and Validation
  // ==========================================

  it('should open a document approval form', () => {
    component.detail.set(pendingApplication);

    component.openDocumentReview(pendingDocument, 'approved');

    expect(component.selectedDocument()).toEqual(pendingDocument);

    expect(component.documentDecision()).toBe('approved');

    expect(component.documentReviewNote()).toBe('');
    expect(component.documentReviewError()).toBeNull();

    expect(component.documentReviewConfirming()).toBe(false);
  });

  it('should open a document rejection form', () => {
    component.detail.set(pendingApplication);

    component.openDocumentReview(pendingDocument, 'rejected');

    expect(component.selectedDocument()).toEqual(pendingDocument);

    expect(component.documentDecision()).toBe('rejected');
  });

  it('should reset document review state when cancelled', () => {
    component.detail.set(pendingApplication);

    component.openDocumentReview(pendingDocument, 'approved');

    component.documentReviewNote.set('Registration certificate has been verified.');

    component.documentReviewError.set('Previous error');
    component.documentReviewConfirming.set(true);

    component.cancelDocumentReview();

    expect(component.selectedDocument()).toBeNull();
    expect(component.documentReviewNote()).toBe('');
    expect(component.documentReviewError()).toBeNull();

    expect(component.documentReviewConfirming()).toBe(false);

    expect(component.documentReviewSubmitting()).toBe(false);
  });

  it('should reject short document review notes', () => {
    component.detail.set(pendingApplication);

    component.openDocumentReview(pendingDocument, 'approved');

    component.documentReviewNote.set('Short');

    component.prepareDocumentReview();

    expect(component.documentReviewError()).toContain('10 and 2000 characters');

    expect(component.documentReviewConfirming()).toBe(false);

    httpMock.expectNone(documentReviewUrl);
  });

  it('should reject document review notes exceeding 2000 characters', () => {
    component.detail.set(pendingApplication);

    component.openDocumentReview(pendingDocument, 'approved');

    component.documentReviewNote.set('A'.repeat(2001));

    component.prepareDocumentReview();

    expect(component.documentReviewError()).toContain('10 and 2000 characters');

    expect(component.documentReviewConfirming()).toBe(false);

    httpMock.expectNone(documentReviewUrl);
  });

  it('should prepare confirmation for a valid document review note', () => {
    component.detail.set(pendingApplication);

    component.openDocumentReview(pendingDocument, 'approved');

    component.documentReviewNote.set('Registration certificate has been verified.');

    component.prepareDocumentReview();

    expect(component.documentReviewConfirming()).toBe(true);

    expect(component.documentReviewError()).toBeNull();

    httpMock.expectNone(documentReviewUrl);
  });

  it('should prevent document review submission without confirmation', () => {
    component.detail.set(pendingApplication);

    component.openDocumentReview(pendingDocument, 'approved');

    component.documentReviewNote.set('Registration certificate has been verified.');

    component.submitDocumentReview();

    expect(component.documentReviewSubmitting()).toBe(false);

    httpMock.expectNone(documentReviewUrl);
  });

  // ==========================================
  // Document Review Backend Integration
  // ==========================================

  it('should update document approval status only after backend success', () => {
    component.detail.set(pendingApplication);

    component.openDocumentReview(pendingDocument, 'approved');

    component.documentReviewNote.set('Registration certificate has been verified.');

    component.prepareDocumentReview();
    component.submitDocumentReview();

    expect(component.documentReviewSubmitting()).toBe(true);

    expect(component.detail()?.documents[0].review_status).toBe('pending');

    const request = httpMock.expectOne(documentReviewUrl);

    expect(request.request.method).toBe('POST');

    expect(request.request.headers.get('Authorization')).toBe('Bearer test-admin-token');

    expect(request.request.body).toEqual({
      decision: 'approved',
      review_note: 'Registration certificate has been verified.',
    });

    request.flush({
      data: {
        application_id: 10,
        document_id: 25,
        review_status: 'approved',
        reviewed_by_user_id: 1,
        reviewed_at: '2026-12-12T10:00:00Z',
        review_note: 'Registration certificate has been verified.',
      },
    });

    expect(component.detail()?.documents[0].review_status).toBe('approved');

    expect(component.documentReviewSubmitting()).toBe(false);

    expect(component.selectedDocument()).toBeNull();

    expect(component.feedback()).toContain('Document #25 approved successfully.');
  });

  it('should update document rejection status after backend success', () => {
    component.detail.set(pendingApplication);

    component.openDocumentReview(pendingDocument, 'rejected');

    component.documentReviewNote.set('The registration certificate is invalid.');

    component.prepareDocumentReview();
    component.submitDocumentReview();

    const request = httpMock.expectOne(documentReviewUrl);

    expect(request.request.body).toEqual({
      decision: 'rejected',
      review_note: 'The registration certificate is invalid.',
    });

    request.flush({
      data: {
        application_id: 10,
        document_id: 25,
        review_status: 'rejected',
        reviewed_by_user_id: 1,
        reviewed_at: '2026-12-12T10:00:00Z',
        review_note: 'The registration certificate is invalid.',
      },
    });

    expect(component.detail()?.documents[0].review_status).toBe('rejected');

    expect(component.selectedDocument()).toBeNull();

    expect(component.feedback()).toContain('Document #25 rejected successfully.');
  });

  it('should preserve document status when backend review fails', () => {
    component.detail.set(pendingApplication);

    component.openDocumentReview(pendingDocument, 'approved');

    component.documentReviewNote.set('Registration certificate has been verified.');

    component.prepareDocumentReview();
    component.submitDocumentReview();

    const request = httpMock.expectOne(documentReviewUrl);

    request.flush(
      {
        error: {
          code: 'DOCUMENT_ALREADY_REVIEWED',
          message: 'Document has already been reviewed.',
        },
      },
      {
        status: 409,
        statusText: 'Conflict',
      },
    );

    expect(component.detail()?.documents[0].review_status).toBe('pending');

    expect(component.documentReviewError()).toBe('Document has already been reviewed.');

    expect(component.documentReviewSubmitting()).toBe(false);

    expect(component.documentReviewConfirming()).toBe(false);

    expect(component.selectedDocument()).toEqual(pendingDocument);

    expect(component.feedback()).toBeNull();
  });

  it('should prevent duplicate document review submissions', () => {
    component.detail.set(pendingApplication);

    component.openDocumentReview(pendingDocument, 'approved');

    component.documentReviewNote.set('Registration certificate has been verified.');

    component.prepareDocumentReview();

    component.submitDocumentReview();
    component.submitDocumentReview();

    const requests = httpMock.match(documentReviewUrl);

    expect(requests.length).toBe(1);

    requests[0].flush({
      data: {
        application_id: 10,
        document_id: 25,
        review_status: 'approved',
        reviewed_by_user_id: 1,
        reviewed_at: '2026-12-12T10:00:00Z',
        review_note: 'Registration certificate has been verified.',
      },
    });

    expect(component.documentReviewSubmitting()).toBe(false);
  });

  it('should prevent cancellation while a document review is being submitted', () => {
    component.detail.set(pendingApplication);

    component.openDocumentReview(pendingDocument, 'approved');

    component.documentReviewNote.set('Registration certificate has been verified.');

    component.prepareDocumentReview();
    component.submitDocumentReview();

    component.cancelDocumentReview();

    expect(component.selectedDocument()).toEqual(pendingDocument);

    expect(component.documentReviewSubmitting()).toBe(true);

    const request = httpMock.expectOne(documentReviewUrl);

    request.flush({
      data: {
        application_id: 10,
        document_id: 25,
        review_status: 'approved',
        reviewed_by_user_id: 1,
        reviewed_at: '2026-12-12T10:00:00Z',
        review_note: 'Registration certificate has been verified.',
      },
    });

    expect(component.selectedDocument()).toBeNull();

    expect(component.documentReviewSubmitting()).toBe(false);
  });

  // ==========================================
  // Simultaneous Decision Protection
  // ==========================================

  it('should prevent organization decision confirmation during document review', () => {
    component.detail.set(pendingApplication);

    component.openDocumentReview(pendingDocument, 'approved');

    component.note.set('Organization registration has been verified.');

    component.prepareDecision();

    expect(component.confirming()).toBe(false);

    httpMock.expectNone((req) => req.url.endsWith('/decision'));
  });

  it('should prevent organization decision submission during document review', () => {
    component.detail.set(pendingApplication);

    component.openDocumentReview(pendingDocument, 'approved');

    component.submitDecision();

    httpMock.expectNone((req) => req.url.endsWith('/decision'));
  });

  it('should prevent opening a document review during organization decision confirmation', () => {
    component.detail.set(pendingApplication);

    component.confirming.set(true);

    component.openDocumentReview(pendingDocument, 'approved');

    expect(component.selectedDocument()).toBeNull();

    httpMock.expectNone(documentReviewUrl);
  });

  // ==========================================
  // Organization Approval Eligibility
  // ==========================================

  it('should allow restaurant approval when all required evidence is approved', () => {
    component.detail.set(eligibleRestaurantApplication);

    expect(component.canApproveApplication()).toBe(true);

    expect(component.approvalBlockers()).toEqual([]);
  });

  it('should allow bakery approval when all required evidence is approved', () => {
    component.detail.set(eligibleBakeryApplication);

    expect(component.canApproveApplication()).toBe(true);

    expect(component.approvalBlockers()).toEqual([]);
  });

  it('should allow NGO approval with approved registration evidence and required information', () => {
    component.detail.set(eligibleNgoApplication);

    expect(component.canApproveApplication()).toBe(true);

    expect(component.approvalBlockers()).toEqual([]);
  });

  it('should prevent approval when no application is selected', () => {
    component.detail.set(null);

    expect(component.canApproveApplication()).toBe(false);

    expect(component.canDecideApplication()).toBe(false);
  });

  it('should prevent approval of non-pending applications', () => {
    for (const status of ['approved', 'rejected', 'suspended'] as const) {
      component.detail.set({
        ...eligibleRestaurantApplication,
        verification_status: status,
      });

      expect(component.canApproveApplication()).toBe(false);

      expect(component.canDecideApplication()).toBe(false);
    }
  });

  it('should prevent approval of unsubmitted applications', () => {
    component.detail.set({
      ...eligibleRestaurantApplication,
      submitted_at: null,
    });

    expect(component.canApproveApplication()).toBe(false);

    expect(component.canDecideApplication()).toBe(false);
  });

  it('should prevent approval when required organization details are missing', () => {
    component.detail.set({
      ...eligibleRestaurantApplication,
      registration_number: null,
      representative_name: null,
    });

    expect(component.canApproveApplication()).toBe(false);

    expect(component.approvalBlockers()).toContain('Registration number is required.');

    expect(component.approvalBlockers()).toContain('Representative name is required.');
  });

  it('should prevent NGO approval when additional required information is missing', () => {
    component.detail.set({
      ...eligibleNgoApplication,
      registration_authority: null,
      operational_details: null,
    });

    expect(component.canApproveApplication()).toBe(false);

    expect(component.approvalBlockers()).toContain('Registration authority is required.');

    expect(component.approvalBlockers()).toContain('Operational capability is required.');
  });

  it('should prevent approval when a mandatory document reference is missing', () => {
    component.detail.set({
      ...eligibleRestaurantApplication,
      submissions: [
        {
          ...eligibleRestaurantApplication.submissions[0],
          snapshot: {
            organization_type: 'restaurant',
            document_ids: {
              registration_certificate: 25,
              food_premises_certificate: 26,
            },
          },
        },
      ],
    });

    expect(component.canApproveApplication()).toBe(false);

    expect(component.approvalBlockers()).toContain('Trade Licence is missing.');
  });

  it('should prevent approval when a required document is pending or rejected', () => {
    for (const status of ['pending', 'rejected']) {
      component.detail.set({
        ...eligibleRestaurantApplication,
        documents: [
          approvedDocument,
          approvedFoodPremisesDocument,
          {
            ...approvedTradeLicenceDocument,
            review_status: status,
          },
        ],
      });

      expect(component.canApproveApplication()).toBe(false);

      expect(component.approvalBlockers()).toContain(
        'Trade Licence must be reviewed and approved.',
      );
    }
  });

  it('should prevent approval using documents from an older submission', () => {
    component.detail.set({
      ...eligibleRestaurantApplication,
      submissions: [
        ...eligibleRestaurantApplication.submissions,
        {
          submission_id: 2,
          submitted_at: '2026-12-12T11:00:00Z',
          snapshot: {
            organization_type: 'restaurant',
            document_ids: {
              registration_certificate: 30,
              food_premises_certificate: 26,
              trade_licence: 27,
            },
          },
        },
      ],
    });

    expect(component.canApproveApplication()).toBe(false);

    expect(component.approvalBlockers()).toContain(
      'Registration Certificate contains invalid evidence.',
    );
  });

  it('should prevent approval when mandatory document evidence has zero file size', () => {
    component.detail.set({
      ...eligibleRestaurantApplication,
      documents: [
        {
          ...approvedDocument,
          file_size_bytes: 0,
        },
        approvedFoodPremisesDocument,
        approvedTradeLicenceDocument,
      ],
    });

    expect(component.canApproveApplication()).toBe(false);

    expect(component.approvalBlockers()).toContain(
      'Registration Certificate contains invalid evidence.',
    );
  });

  // ==========================================
  // Organization Decision Validation
  // ==========================================

  it('should prevent approval confirmation when requirements are incomplete', () => {
    component.detail.set(pendingApplication);

    component.decision.set('approved');

    component.note.set('Organization documents have been reviewed.');

    component.prepareDecision();

    expect(component.confirming()).toBe(false);

    expect(component.decisionError()).toContain('Complete all approval requirements');

    httpMock.expectNone(organizationDecisionUrl);
  });

  it('should allow rejection confirmation despite incomplete approval requirements', () => {
    component.detail.set(pendingApplication);

    component.decision.set('rejected');

    component.note.set('Required verification documents are missing.');

    component.prepareDecision();

    expect(component.confirming()).toBe(true);
    expect(component.decisionError()).toBeNull();
  });

  it('should allow correction confirmation despite incomplete approval requirements', () => {
    component.detail.set(pendingApplication);

    component.decision.set('request_corrections');

    component.note.set('Please upload the required missing documents.');

    component.prepareDecision();

    expect(component.confirming()).toBe(true);
    expect(component.decisionError()).toBeNull();
  });

  it('should reject organization review notes exceeding 2000 characters', () => {
    component.detail.set(eligibleRestaurantApplication);

    component.decision.set('approved');
    component.note.set('A'.repeat(2001));

    component.prepareDecision();

    expect(component.confirming()).toBe(false);

    expect(component.decisionError()).toContain('10 and 2000 characters');

    httpMock.expectNone(organizationDecisionUrl);
  });

  it('should prevent organization decisions without confirmation', () => {
    component.detail.set(eligibleRestaurantApplication);

    component.decision.set('approved');

    component.note.set('All mandatory documents have been verified.');

    component.submitDecision();

    expect(component.decisionSubmitting()).toBe(false);

    httpMock.expectNone(organizationDecisionUrl);
  });

  it('should revalidate approval eligibility before submission', () => {
    component.detail.set(eligibleRestaurantApplication);

    component.decision.set('approved');

    component.note.set('All mandatory documents have been verified.');

    component.prepareDecision();

    expect(component.confirming()).toBe(true);

    component.detail.set({
      ...eligibleRestaurantApplication,
      documents: [pendingDocument],
    });

    component.submitDecision();

    expect(component.confirming()).toBe(false);

    expect(component.decisionError()).toContain(
      'Application approval requirements are incomplete.',
    );

    httpMock.expectNone(organizationDecisionUrl);
  });

  it('should prevent decisions for applications that are no longer pending', () => {
    component.detail.set({
      ...eligibleRestaurantApplication,
      verification_status: 'approved',
    });

    component.decision.set('rejected');

    component.note.set('Organization verification decision test.');

    component.prepareDecision();

    expect(component.confirming()).toBe(false);

    expect(component.decisionError()).toBe('This application is not awaiting review.');

    httpMock.expectNone(organizationDecisionUrl);
  });

  // ==========================================
  // Organization Decision Backend Safety
  // ==========================================

  function startOrganizationDecision(): void {
    component.detail.set(eligibleRestaurantApplication);

    component.decision.set('approved');

    component.note.set('All mandatory documents have been verified.');

    component.prepareDecision();
    component.submitDecision();
  }

  function flushDecisionConflict(): void {
    const request = httpMock.expectOne(organizationDecisionUrl);

    request.flush(
      {
        error: {
          code: 'DOCUMENT_NOT_APPROVED',
          message: 'Registration evidence must be reviewed and approved.',
        },
      },
      {
        status: 422,
        statusText: 'Unprocessable Entity',
      },
    );
  }

  it('should preserve application state until backend approval succeeds', () => {
    startOrganizationDecision();

    expect(component.decisionSubmitting()).toBe(true);

    expect(component.detail()?.verification_status).toBe('pending');

    expect(component.feedback()).toBeNull();

    flushDecisionConflict();
  });

  it('should handle backend approval failure without changing application state', () => {
    startOrganizationDecision();

    flushDecisionConflict();

    expect(component.detail()?.verification_status).toBe('pending');

    expect(component.decisionSubmitting()).toBe(false);

    expect(component.confirming()).toBe(false);

    expect(component.decisionError()).toBe('Registration evidence must be reviewed and approved.');

    expect(component.feedback()).toBeNull();

    httpMock.expectNone('/api/v1/admin/overview');
    httpMock.expectNone((req) => req.url === '/api/v1/admin/organizations');
  });

  it('should prevent duplicate organization decision submissions', () => {
    startOrganizationDecision();

    component.submitDecision();

    const requests = httpMock.match(organizationDecisionUrl);

    expect(requests.length).toBe(1);

    requests[0].flush(
      {
        error: {
          message: 'Application is not awaiting review.',
        },
      },
      {
        status: 409,
        statusText: 'Conflict',
      },
    );

    expect(component.decisionSubmitting()).toBe(false);
  });

  it('should prevent opening another application during decision submission', () => {
    startOrganizationDecision();

    component.openDetail(99);

    httpMock.expectNone('/api/v1/admin/organization-applications/99');

    expect(component.detail()?.application_id).toBe(10);

    flushDecisionConflict();
  });

  it('should prevent document review during organization decision submission', () => {
    startOrganizationDecision();

    // Use an otherwise eligible pending document to
    // independently verify the submission guard.
    component.detail.set(pendingApplication);
    component.confirming.set(false);

    expect(component.canReviewDocument(pendingDocument)).toBe(true);

    component.openDocumentReview(pendingDocument, 'approved');

    expect(component.selectedDocument()).toBeNull();

    httpMock.expectNone(documentReviewUrl);

    flushDecisionConflict();
  });

  // ==========================================
  // MEAL-88 Verification Queue Pagination
  // ==========================================

  it('should load the first application queue page', () => {
    component.loadQueue();

    expect(component.loading()).toBe(true);
    expect(component.queueError()).toBeNull();

    const request = httpMock.expectOne((req) => req.url === queueUrl);

    expect(request.request.method).toBe('GET');

    expect(request.request.headers.get('Authorization')).toBe('Bearer test-admin-token');

    expect(request.request.params.get('page')).toBe('1');

    expect(request.request.params.get('page_size')).toBe('20');

    expect(request.request.params.get('status')).toBe('pending');

    const response = createQueueResponse();

    request.flush(response);

    expect(component.apps()).toEqual(response.data);

    expect(component.queuePagination()).toEqual(response.pagination);

    expect(component.loading()).toBe(false);
  });

  it('should load the requested application queue page', () => {
    component.loadQueue(2);

    const request = httpMock.expectOne((req) => req.url === queueUrl);

    expect(request.request.params.get('page')).toBe('2');

    request.flush(createQueueResponse(2));

    expect(component.queuePagination()?.page).toBe(2);

    expect(component.queuePagination()?.total_pages).toBe(3);

    expect(component.loading()).toBe(false);
  });

  it('should reject invalid queue page numbers', () => {
    const invalidPages = [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1];

    for (const page of invalidPages) {
      component.loadQueue(page);
    }

    httpMock.expectNone((req) => req.url === queueUrl);

    expect(component.loading()).toBe(false);
  });

  it('should handle an empty first queue page', () => {
    component.loadQueue();

    const request = httpMock.expectOne((req) => req.url === queueUrl);

    request.flush(createQueueResponse(1, 0, []));

    expect(component.apps()).toEqual([]);

    expect(component.queuePagination()?.total_items).toBe(0);

    expect(component.queuePagination()?.total_pages).toBe(0);

    expect(component.queueError()).toBeNull();
    expect(component.loading()).toBe(false);
  });

  it('should recover when the current queue page becomes empty', () => {
    component.loadQueue(3);

    const emptyPageRequest = httpMock.expectOne((req) => req.url === queueUrl);

    expect(emptyPageRequest.request.params.get('page')).toBe('3');

    emptyPageRequest.flush(createQueueResponse(3, 40, []));

    const recoveryRequest = httpMock.expectOne((req) => req.url === queueUrl);

    expect(recoveryRequest.request.params.get('page')).toBe('2');

    recoveryRequest.flush(createQueueResponse(2, 40));

    expect(component.queuePagination()?.page).toBe(2);

    expect(component.apps()).toEqual([queueApplication]);

    expect(component.loading()).toBe(false);
  });

  // ==========================================
  // Queue Filters and Stale Request Protection
  // ==========================================

  it('should reset pagination and search when verification status changes', () => {
    component.queuePagination.set({
      page: 3,
      page_size: 20,
      total_items: 45,
      total_pages: 3,
    });

    component.search.set('Restaurant');

    component.changeQueueStatus('approved');

    expect(component.statusFilter()).toBe('approved');

    expect(component.search()).toBe('');

    const request = httpMock.expectOne((req) => req.url === queueUrl);

    expect(request.request.params.get('page')).toBe('1');

    expect(request.request.params.get('status')).toBe('approved');

    request.flush(createQueueResponse(1, 0, []));

    expect(component.queuePagination()?.page).toBe(1);
  });

  it('should reset pagination when organization type changes', () => {
    component.search.set('Previous search');

    component.changeQueueOrganizationType('ngo');

    expect(component.typeFilter()).toBe('ngo');
    expect(component.search()).toBe('');

    const request = httpMock.expectOne((req) => req.url === queueUrl);

    expect(request.request.params.get('page')).toBe('1');

    expect(request.request.params.get('organization_type')).toBe('ngo');

    request.flush(createQueueResponse(1, 0, []));

    expect(component.loading()).toBe(false);
  });

  it('should cancel stale queue requests when filters change', () => {
    component.loadQueue();

    const previousRequest = httpMock.expectOne((req) => req.url === queueUrl);

    component.changeQueueStatus('approved');

    expect(previousRequest.cancelled).toBe(true);

    const latestRequest = httpMock.expectOne((req) => req.url === queueUrl);

    expect(latestRequest.request.params.get('status')).toBe('approved');

    const approvedApplication: AdminApplicationQueueItem = {
      ...queueApplication,
      verification_status: 'approved',
    };

    latestRequest.flush(createQueueResponse(1, 1, [approvedApplication]));

    expect(component.apps()).toEqual([approvedApplication]);

    expect(component.loading()).toBe(false);
  });

  it('should prevent filter changes during organization decision submission', () => {
    component.decisionSubmitting.set(true);

    component.changeQueueStatus('approved');
    component.changeQueueOrganizationType('ngo');

    expect(component.statusFilter()).toBe('pending');
    expect(component.typeFilter()).toBe('');

    httpMock.expectNone((req) => req.url === queueUrl);
  });

  it('should prevent filter changes during document review submission', () => {
    component.documentReviewSubmitting.set(true);

    component.changeQueueStatus('rejected');
    component.changeQueueOrganizationType('bakery');

    expect(component.statusFilter()).toBe('pending');
    expect(component.typeFilter()).toBe('');

    httpMock.expectNone((req) => req.url === queueUrl);
  });

  // ==========================================
  // Queue Filters and Stale Request Protection
  // ==========================================

  it('should reset pagination and search when verification status changes', () => {
    component.queuePagination.set({
      page: 3,
      page_size: 20,
      total_items: 45,
      total_pages: 3,
    });

    component.search.set('Restaurant');

    component.changeQueueStatus('approved');

    expect(component.statusFilter()).toBe('approved');

    expect(component.search()).toBe('');

    const request = httpMock.expectOne((req) => req.url === queueUrl);

    expect(request.request.params.get('page')).toBe('1');

    expect(request.request.params.get('status')).toBe('approved');

    request.flush(createQueueResponse(1, 0, []));

    expect(component.queuePagination()?.page).toBe(1);
  });

  it('should reset pagination when organization type changes', () => {
    component.search.set('Previous search');

    component.changeQueueOrganizationType('ngo');

    expect(component.typeFilter()).toBe('ngo');
    expect(component.search()).toBe('');

    const request = httpMock.expectOne((req) => req.url === queueUrl);

    expect(request.request.params.get('page')).toBe('1');

    expect(request.request.params.get('organization_type')).toBe('ngo');

    request.flush(createQueueResponse(1, 0, []));

    expect(component.loading()).toBe(false);
  });

  it('should cancel stale queue requests when filters change', () => {
    component.loadQueue();

    const previousRequest = httpMock.expectOne((req) => req.url === queueUrl);

    component.changeQueueStatus('approved');

    expect(previousRequest.cancelled).toBe(true);

    const latestRequest = httpMock.expectOne((req) => req.url === queueUrl);

    expect(latestRequest.request.params.get('status')).toBe('approved');

    const approvedApplication: AdminApplicationQueueItem = {
      ...queueApplication,
      verification_status: 'approved',
    };

    latestRequest.flush(createQueueResponse(1, 1, [approvedApplication]));

    expect(component.apps()).toEqual([approvedApplication]);

    expect(component.loading()).toBe(false);
  });

  it('should prevent filter changes during organization decision submission', () => {
    component.decisionSubmitting.set(true);

    component.changeQueueStatus('approved');
    component.changeQueueOrganizationType('ngo');

    expect(component.statusFilter()).toBe('pending');
    expect(component.typeFilter()).toBe('');

    httpMock.expectNone((req) => req.url === queueUrl);
  });

  it('should prevent filter changes during document review submission', () => {
    component.documentReviewSubmitting.set(true);

    component.changeQueueStatus('rejected');
    component.changeQueueOrganizationType('bakery');

    expect(component.statusFilter()).toBe('pending');
    expect(component.typeFilter()).toBe('');

    httpMock.expectNone((req) => req.url === queueUrl);
  });

  // ==========================================
  // Verification Queue Error Handling
  // ==========================================

  it('should clear stale queue records when loading fails', () => {
    component.apps.set([queueApplication]);

    component.queuePagination.set({
      page: 1,
      page_size: 20,
      total_items: 1,
      total_pages: 1,
    });

    component.loadQueue();

    const request = httpMock.expectOne((req) => req.url === queueUrl);

    request.flush(
      {
        error: {
          message: 'Unable to load application queue.',
        },
      },
      {
        status: 500,
        statusText: 'Internal Server Error',
      },
    );

    expect(component.apps()).toEqual([]);

    expect(component.queuePagination()).toBeNull();

    expect(component.queueError()).toBe('Unable to load application queue.');

    expect(component.loading()).toBe(false);
  });

  it('should allow queue loading to be retried after failure', () => {
    component.loadQueue();

    const failedRequest = httpMock.expectOne((req) => req.url === queueUrl);

    failedRequest.flush(
      {
        error: {
          message: 'Temporary server error.',
        },
      },
      {
        status: 500,
        statusText: 'Internal Server Error',
      },
    );

    expect(component.queueError()).toBe('Temporary server error.');

    component.loadQueue();

    expect(component.queueError()).toBeNull();
    expect(component.loading()).toBe(true);

    const retryRequest = httpMock.expectOne((req) => req.url === queueUrl);

    retryRequest.flush(createQueueResponse());

    expect(component.apps()).toEqual([queueApplication]);

    expect(component.queueError()).toBeNull();
    expect(component.loading()).toBe(false);
  });

  it('should cancel pending queue requests when the component is destroyed', () => {
    component.loadQueue();

    const request = httpMock.expectOne((req) => req.url === queueUrl);

    fixture.destroy();

    expect(request.cancelled).toBe(true);
  });

  // ==========================================
  // Application Detail Request Safety
  // ==========================================

  it('should cancel stale application detail requests', () => {
    component.openDetail(10);

    const previousRequest = httpMock.expectOne('/api/v1/admin/organization-applications/10');

    component.openDetail(20);

    expect(previousRequest.cancelled).toBe(true);

    const latestRequest = httpMock.expectOne('/api/v1/admin/organization-applications/20');

    latestRequest.flush({
      data: {
        ...pendingApplication,
        application_id: 20,
        organization_id: 20,
      },
    });

    expect(component.detail()?.application_id).toBe(20);
    expect(component.detailLoading()).toBe(false);
  });

  it('should cancel a pending detail request when details are closed', () => {
    component.openDetail(10);

    expect(component.detailLoading()).toBe(true);

    const request = httpMock.expectOne('/api/v1/admin/organization-applications/10');

    component.closeDetail();

    expect(request.cancelled).toBe(true);
    expect(component.detail()).toBeNull();
    expect(component.detailLoading()).toBe(false);
    expect(component.detailError()).toBeNull();
  });

  it('should clear selected application and review state when details are closed', () => {
    component.detail.set(pendingApplication);

    component.openDocumentReview(pendingDocument, 'approved');

    component.documentReviewNote.set('Document review test note.');

    component.note.set('Organization decision test note.');

    component.closeDetail();

    expect(component.detail()).toBeNull();
    expect(component.selectedDocument()).toBeNull();
    expect(component.documentReviewNote()).toBe('');
    expect(component.note()).toBe('');
    expect(component.confirming()).toBe(false);
  });

  it('should handle application detail loading errors', () => {
    component.openDetail(10);

    const request = httpMock.expectOne('/api/v1/admin/organization-applications/10');

    request.flush(
      {
        error: {
          message: 'Unable to load application details.',
        },
      },
      {
        status: 500,
        statusText: 'Internal Server Error',
      },
    );

    expect(component.detail()).toBeNull();

    expect(component.detailError()).toBe('Unable to load application details.');

    expect(component.detailLoading()).toBe(false);
  });

  it('should reject invalid application detail IDs', () => {
    for (const id of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      component.openDetail(id);
    }

    httpMock.expectNone((req) => req.url.startsWith('/api/v1/admin/organization-applications/'));

    expect(component.detailLoading()).toBe(false);
  });

  // ==========================================
  // MEAL-28 Server-side record discovery
  // ==========================================

  it('searches and filters accounts across server-side pages', () => {
    component.accountSearch.set('  user@example.com  ');
    component.setAccountRoleFilter('business_staff');
    component.setAccountStatusFilter('suspended');

    component.applyAccountFilters();

    const request = httpMock.expectOne((req) => req.url === '/api/v1/admin/users');
    expect(request.request.params.get('page')).toBe('1');
    expect(request.request.params.get('search')).toBe('user@example.com');
    expect(request.request.params.get('role')).toBe('business_staff');
    expect(request.request.params.get('account_status')).toBe('suspended');

    request.flush({
      data: [],
      pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
    });
  });

  it('searches and filters organization records on the server', () => {
    component.organizationSearch.set('  Sunrise  ');
    component.setOrganizationTypeFilter('restaurant');
    component.setOrganizationStatusFilter('approved');
    component.setOrganizationDraftFilter('submitted');

    component.applyOrganizationFilters();

    const request = httpMock.expectOne((req) => req.url === '/api/v1/admin/organizations');
    expect(request.request.params.get('page')).toBe('1');
    expect(request.request.params.get('search')).toBe('Sunrise');
    expect(request.request.params.get('organization_type')).toBe('restaurant');
    expect(request.request.params.get('verification_status')).toBe('approved');
    expect(request.request.params.get('is_draft')).toBe('false');

    request.flush({
      data: [],
      pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
    });
  });

  it('searches and filters donation records on the server', () => {
    component.donationSearch.set('  rice  ');
    component.setDonationStatusFilter('available');

    component.applyDonationFilters();

    const request = httpMock.expectOne((req) => req.url === '/api/v1/admin/donations');
    expect(request.request.params.get('page')).toBe('1');
    expect(request.request.params.get('search')).toBe('rice');
    expect(request.request.params.get('status')).toBe('available');

    request.flush({
      data: [],
      pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
    });
  });

  it('searches and filters donation requests on the server', () => {
    component.requestSearch.set('  Hope NGO  ');
    component.setRequestStatusFilter('pending');

    component.applyRequestFilters();

    const request = httpMock.expectOne((req) => req.url === '/api/v1/admin/requests');
    expect(request.request.params.get('page')).toBe('1');
    expect(request.request.params.get('search')).toBe('Hope NGO');
    expect(request.request.params.get('status')).toBe('pending');

    request.flush({
      data: [],
      pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
    });
  });

  it('clears account filters and reloads the first page', () => {
    component.accountSearch.set('old search');
    component.setAccountRoleFilter('ngo_staff');
    component.setAccountStatusFilter('disabled');

    component.clearAccountFilters();

    expect(component.accountSearch()).toBe('');
    expect(component.accountRoleFilter()).toBe('');
    expect(component.accountStatusFilter()).toBe('');

    const request = httpMock.expectOne((req) => req.url === '/api/v1/admin/users');
    expect(request.request.params.get('page')).toBe('1');
    expect(request.request.params.has('search')).toBe(false);
    expect(request.request.params.has('role')).toBe(false);
    expect(request.request.params.has('account_status')).toBe(false);

    request.flush({
      data: [],
      pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
    });
  });

  // ==========================================
  // HTTP Subscription Lifecycle Safety
  // ==========================================

  it('should cancel pending dashboard API requests when destroyed', () => {
    component.loadOverview();
    component.loadUsers();
    component.loadOrganizations();
    component.loadDonations();
    component.loadRequests();

    const requests = httpMock.match((req) => req.url.startsWith('/api/v1/admin/'));

    expect(requests.length).toBe(5);

    fixture.destroy();

    for (const request of requests) {
      expect(request.cancelled).toBe(true);
    }
  });

  it('should cancel pending application detail requests when destroyed', () => {
    component.openDetail(10);

    const request = httpMock.expectOne('/api/v1/admin/organization-applications/10');

    fixture.destroy();

    expect(request.cancelled).toBe(true);
  });

  it('should cancel pending document downloads when details are closed', () => {
    component.detail.set(pendingApplication);

    component.download(10, 25, 'registration_certificate.pdf');

    const request = httpMock.expectOne('/api/v1/admin/organization-applications/10/documents/25');

    expect(request.request.method).toBe('GET');
    expect(request.request.responseType).toBe('blob');

    component.closeDetail();

    expect(request.cancelled).toBe(true);
    expect(component.detail()).toBeNull();
  });

  // ==========================================
  // Administrator Session Security
  // ==========================================

  it('should recognize an active administrator session', () => {
    expect(component.sessionAvailable()).toBe(true);
    expect(component.sessionInvalidated()).toBe(false);
  });

  it('should block dashboard API requests after logout', () => {
    session.clear();

    component.loadOverview();
    component.loadUsers();
    component.loadOrganizations();
    component.loadDonations();
    component.loadRequests();
    component.loadQueue();

    httpMock.expectNone((req) => req.url.startsWith('/api/v1/admin/'));

    expect(component.sessionAvailable()).toBe(false);
    expect(component.sessionInvalidated()).toBe(true);
  });

  it('should clear sensitive dashboard data after logout', () => {
    component.userRecords.set([activeAccount]);

    component.organizationRecords.set([approvedOrganization]);

    component.donationRecords.set([donationRecord]);
    component.requestRecords.set([requestRecord]);
    component.apps.set([queueApplication]);
    component.detail.set(pendingApplication);

    component.selectedAccount.set(activeAccount);
    component.selectedDocument.set(pendingDocument);

    component.moderationReason.set('Sensitive moderation reason.');

    component.documentReviewNote.set('Sensitive document review note.');

    component.note.set('Sensitive organization decision note.');

    session.clear();

    // Trigger the synchronous session guard.
    component.loadOverview();

    expect(component.sessionInvalidated()).toBe(true);
    expect(component.userRecords()).toEqual([]);
    expect(component.organizationRecords()).toEqual([]);
    expect(component.donationRecords()).toEqual([]);
    expect(component.requestRecords()).toEqual([]);
    expect(component.apps()).toEqual([]);
    expect(component.detail()).toBeNull();
    expect(component.overview()).toBeNull();

    expect(component.selectedAccount()).toBeNull();
    expect(component.selectedDocument()).toBeNull();
    expect(component.moderationReason()).toBe('');
    expect(component.documentReviewNote()).toBe('');
    expect(component.note()).toBe('');
  });

  it('should cancel pending dashboard requests after logout', () => {
    component.loadOverview();
    component.loadUsers();
    component.openDetail(10);

    const requests = httpMock.match((req) => req.url.startsWith('/api/v1/admin/'));

    expect(requests.length).toBe(3);

    session.clear();

    // Trigger session invalidation before another request.
    component.loadDonations();

    for (const request of requests) {
      expect(request.cancelled).toBe(true);
    }

    expect(component.overviewLoading()).toBe(false);
    expect(component.usersLoading()).toBe(false);
    expect(component.detailLoading()).toBe(false);

    httpMock.expectNone((req) => req.url === '/api/v1/admin/donations');
  });

  it('should ignore API responses received after logout', () => {
    component.loadUsers();

    const request = httpMock.expectOne((req) => req.url === '/api/v1/admin/users');

    session.clear();

    // Deliver a response before the session effect runs.
    request.flush({
      data: [activeAccount],
      pagination: {
        page: 1,
        page_size: 20,
        total_items: 1,
        total_pages: 1,
      },
    });

    expect(component.userRecords()).toEqual([]);
    expect(component.sessionAvailable()).toBe(false);
    expect(component.sessionInvalidated()).toBe(true);
  });

  it('should invalidate the dashboard when the administrator token changes', () => {
    session.establishSession(
      {
        userId: 1,
        role: 'admin',
        isActive: true,
        accountStatus: 'active',
      },
      'replacement-admin-token',
      60,
    );

    component.loadOverview();

    expect(component.sessionAvailable()).toBe(false);
    expect(component.sessionInvalidated()).toBe(true);

    httpMock.expectNone('/api/v1/admin/overview');
  });

  it('should invalidate the dashboard when the administrator identity changes', () => {
    const currentToken = session.accessToken()!;

    session.establishSession(
      {
        userId: 99,
        role: 'admin',
        isActive: true,
        accountStatus: 'active',
      },
      currentToken,
      60,
    );

    component.loadUsers();

    expect(component.sessionAvailable()).toBe(false);
    expect(component.sessionInvalidated()).toBe(true);

    httpMock.expectNone((req) => req.url === '/api/v1/admin/users');
  });

  it('should not reuse an invalidated dashboard after a new login', () => {
    session.clear();

    component.loadOverview();

    expect(component.sessionInvalidated()).toBe(true);

    session.establishSession(
      {
        userId: 1,
        role: 'admin',
        isActive: true,
        accountStatus: 'active',
      },
      'test-admin-token',
      60,
    );

    component.loadOverview();

    expect(component.sessionAvailable()).toBe(false);

    httpMock.expectNone('/api/v1/admin/overview');
  });

  it('should block dashboard requests when the session expires', () => {
    const expireSpy = vi.spyOn(session, 'expireSessionIfNeeded').mockImplementation(() => {
      session.clear();
      return true;
    });

    try {
      component.loadOverview();

      expect(component.sessionAvailable()).toBe(false);
      expect(component.sessionInvalidated()).toBe(true);
      expect(component.overview()).toBeNull();

      httpMock.expectNone('/api/v1/admin/overview');
    } finally {
      expireSpy.mockRestore();
    }
  });
});
