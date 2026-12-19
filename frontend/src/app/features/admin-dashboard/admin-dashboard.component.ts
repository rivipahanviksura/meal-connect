import { Component, computed, DestroyRef, effect, inject, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter, Observable, Subscription } from 'rxjs';
import { NavigationSessionService } from '../../core/services/navigation-session';
import { ActionPermissionsService } from '../../core/services/action-permissions';
import {
  AdminApplicationDetail,
  AdminApplicationDocument,
  AdminApplicationQueueItem,
  AdminDecisionType,
  validDecisionNote,
  AdminDocumentDecision,
  AdminAccountStatus,
  AdminUserRole,
  AdminDonationStatus,
  AdminRequestStatus,
  AdminDonationRecord,
  AdminHistoryEntity,
  AdminHistoryRecord,
  AdminModerationStatus,
  AdminOrganizationRecord,
  AdminOrgType,
  AdminOverviewData,
  AdminPagination,
  AdminRequestRecord,
  AdminTabKey,
  AdminUserRecord,
  AdminVerificationStatus,
} from './models/admin-dashboard.models';
import { AdminDashboardService } from './services/admin-dashboard.service';

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [FormsModule, DatePipe],
  templateUrl: './admin-dashboard.component.html',
  styleUrl: './admin-dashboard.component.scss',
})
export class AdminDashboardComponent implements OnInit {
  private readonly service = inject(AdminDashboardService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly router = inject(Router, { optional: true });

  private queueRequest?: Subscription;
  private detailRequest?: Subscription;
  private downloadRequest?: Subscription;
  private readonly session = inject(NavigationSessionService);
  private readonly permissions = inject(ActionPermissionsService);
  private readonly sessionToken = this.session.accessToken();
  private readonly sessionUserId = this.session.account()?.userId;
  private readonly sessionRequests = new Subscription();
  readonly sessionInvalidated = signal(false);
  readonly sessionAvailable = computed(
    () =>
      !this.sessionInvalidated() &&
      this.session.isAdmin() &&
      this.permissions.canReviewApplications() &&
      !!this.sessionToken &&
      this.session.accessToken() === this.sessionToken &&
      this.session.account()?.userId === this.sessionUserId,
  );

  constructor() {
    effect(() => {
      if (!this.sessionAvailable()) {
        this.invalidateDashboard();
      }
    });
    this.destroyRef.onDestroy(() => this.sessionRequests.unsubscribe());
  }

  private ensureSession(): boolean {
    if (this.session.expireSessionIfNeeded() || !this.sessionAvailable()) {
      this.invalidateDashboard();
      return false;
    }
    return true;
  }

  // Bind all HTTP subscriptions to the session as well as the component.
  // Check identity again on delivery, even before the effect has executed.
  private sessionBound<T>(source: Observable<T>): Observable<T> {
    return new Observable<T>((subscriber) => {
      if (!this.ensureSession()) {
        subscriber.complete();
        return;
      }
      const request = new Subscription();
      this.sessionRequests.add(request);
      request.add(
        source
          .pipe(
            takeUntilDestroyed(this.destroyRef),
            filter(() => this.ensureSession()),
          )
          .subscribe({
            next: (value) => subscriber.next(value),
            error: (err) => {
              if (this.ensureSession()) subscriber.error(err);
              else subscriber.complete();
            },
            complete: () => subscriber.complete(),
          }),
      );
      return request;
    });
  }

  private invalidateDashboard(): void {
    if (this.sessionInvalidated()) return;
    this.sessionInvalidated.set(true);
    this.sessionRequests.unsubscribe();
    this.queueRequest?.unsubscribe();
    this.detailRequest?.unsubscribe();
    this.overview.set(null);
    this.userRecords.set([]);
    this.organizationRecords.set([]);
    this.donationRecords.set([]);
    this.requestRecords.set([]);
    this.apps.set([]);
    this.detail.set(null);
    this.usersPagination.set(null);
    this.organizationsPagination.set(null);
    this.donationsPagination.set(null);
    this.requestsPagination.set(null);
    this.queuePagination.set(null);
    this.loading.set(false);
    this.overviewLoading.set(false);
    this.usersLoading.set(false);
    this.organizationsLoading.set(false);
    this.donationsLoading.set(false);
    this.requestsLoading.set(false);
    this.detailLoading.set(false);
    this.error.set(null);
    this.feedback.set(null);
    this.overviewError.set(null);
    this.usersError.set(null);
    this.organizationsError.set(null);
    this.donationsError.set(null);
    this.requestsError.set(null);
    this.queueError.set(null);
    this.detailError.set(null);
    this.selectedAccount.set(null);
    this.moderationStatus.set('suspended');
    this.moderationReason.set('');
    this.moderationSubmitting.set(false);
    this.moderationError.set(null);
    this.resetDocumentReview();
    this.decision.set('approved');
    this.note.set('');
    this.confirming.set(false);
    this.decisionSubmitting.set(false);
    this.decisionError.set(null);
    this.search.set('');
    this.statusFilter.set('pending');
    this.typeFilter.set('');
    this.historyRecords.set([]);
    this.historyPagination.set(null);
    this.historyError.set(null);
    this.historyLoading.set(false);
    this.historyFilter.set('');
    this.accountSearch.set('');
    this.accountRoleFilter.set('');
    this.accountStatusFilter.set('');
    this.organizationSearch.set('');
    this.organizationTypeFilter.set('');
    this.organizationStatusFilter.set('');
    this.organizationDraftFilter.set('');
    this.donationSearch.set('');
    this.donationStatusFilter.set('');
    this.requestSearch.set('');
    this.requestStatusFilter.set('');
    this.activeTab.set('organizations');
  }

  readonly tabs: AdminTabKey[] = ['organizations', 'accounts', 'donations', 'requests', 'history'];
  readonly historyRecords = signal<AdminHistoryRecord[]>([]);
  readonly historyPagination = signal<AdminPagination | null>(null);
  readonly historyLoading = signal(false);
  readonly historyError = signal<string | null>(null);
  readonly historyFilter = signal<AdminHistoryEntity | ''>('');

  readonly activeTab = signal<AdminTabKey>('organizations');
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly feedback = signal<string | null>(null);

  // Dashboard overview

  readonly overview = signal<AdminOverviewData | null>(null);
  readonly overviewLoading = signal(false);
  readonly overviewError = signal<string | null>(null);

  // Backend record state

  readonly userRecords = signal<AdminUserRecord[]>([]);
  readonly organizationRecords = signal<AdminOrganizationRecord[]>([]);
  readonly donationRecords = signal<AdminDonationRecord[]>([]);
  readonly requestRecords = signal<AdminRequestRecord[]>([]);

  // Server-side record search and filters. Values are sent to the authorized
  // admin APIs so filtering works across every page, not just the visible rows.
  readonly accountSearch = signal('');
  readonly accountRoleFilter = signal<AdminUserRole | ''>('');
  readonly accountStatusFilter = signal<AdminAccountStatus | ''>('');

  readonly organizationSearch = signal('');
  readonly organizationTypeFilter = signal<AdminOrgType | ''>('');
  readonly organizationStatusFilter = signal<AdminVerificationStatus | ''>('');
  readonly organizationDraftFilter = signal<'' | 'draft' | 'submitted'>('');

  readonly donationSearch = signal('');
  readonly donationStatusFilter = signal<AdminDonationStatus | ''>('');

  readonly requestSearch = signal('');
  readonly requestStatusFilter = signal<AdminRequestStatus | ''>('');

  // Record loading state

  readonly usersLoading = signal(false);
  readonly organizationsLoading = signal(false);
  readonly donationsLoading = signal(false);
  readonly requestsLoading = signal(false);

  // Record error state

  readonly usersError = signal<string | null>(null);
  readonly organizationsError = signal<string | null>(null);
  readonly donationsError = signal<string | null>(null);
  readonly requestsError = signal<string | null>(null);

  // Backend pagination state

  readonly usersPagination = signal<AdminPagination | null>(null);
  readonly organizationsPagination = signal<AdminPagination | null>(null);
  readonly donationsPagination = signal<AdminPagination | null>(null);
  readonly requestsPagination = signal<AdminPagination | null>(null);

  // Account moderation state

  readonly selectedAccount = signal<AdminUserRecord | null>(null);

  readonly moderationStatus = signal<AdminModerationStatus>('suspended');

  readonly moderationReason = signal('');
  readonly moderationSubmitting = signal(false);
  readonly moderationError = signal<string | null>(null);
  // Individual document review state

  readonly selectedDocument = signal<AdminApplicationDocument | null>(null);

  readonly documentDecision = signal<AdminDocumentDecision>('approved');

  readonly documentReviewNote = signal('');

  readonly documentReviewConfirming = signal(false);

  readonly documentReviewSubmitting = signal(false);

  readonly documentReviewError = signal<string | null>(null);

  readonly apps = signal<AdminApplicationQueueItem[]>([]);
  readonly queuePagination = signal<AdminPagination | null>(null);

  readonly queueError = signal<string | null>(null);
  readonly detail = signal<AdminApplicationDetail | null>(null);
  readonly detailLoading = signal(false);
  readonly detailError = signal<string | null>(null);

  readonly search = signal('');
  readonly statusFilter = signal<AdminVerificationStatus>('pending');
  readonly typeFilter = signal<AdminOrgType | ''>('');

  readonly decision = signal<AdminDecisionType>('approved');
  readonly decisionNoteValid = computed(() => validDecisionNote(this.decision(), this.note()));
  readonly note = signal('');
  readonly confirming = signal(false);
  readonly decisionSubmitting = signal(false);

  readonly decisionError = signal<string | null>(null);
  readonly filteredApps = computed(() => {
    const q = this.search().trim().toLowerCase();
    return q
      ? this.apps().filter(
          (a) =>
            a.organization_name.toLowerCase().includes(q) || String(a.application_id).includes(q),
        )
      : this.apps();
  });
  readonly approvalBlockers = computed(() => this.getApprovalBlockers());

  readonly canApproveApplication = computed(
    () =>
      this.sessionAvailable() &&
      this.permissions.canApproveApplication() &&
      this.approvalBlockers().length === 0,
  );

  readonly canDecideApplication = computed(() => {
    const application = this.detail();

    return (
      this.sessionAvailable() &&
      (this.decision() === 'approved'
        ? this.permissions.canApproveApplication()
        : this.permissions.canRejectApplication()) &&
      application !== null &&
      application.verification_status === 'pending' &&
      !!application.submitted_at &&
      application.submissions.length > 0
    );
  });

  ngOnInit(): void {
    this.route?.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      if (!this.ensureSession()) return;
      const tab = this.tabs.find((item) => item === params.get('tab'));
      this.activeTab.set(tab ?? 'organizations');

      if (tab === 'history') {
        this.loadHistory();
      }
    });
    this.loadQueue();
    this.loadOverview();
    this.loadUsers();
    this.loadOrganizations();
    this.loadDonations();
    this.loadRequests();
  }

  selectTab(tab: AdminTabKey): void {
    if (!this.ensureSession() || !this.tabs.includes(tab)) return;
    if (!this.router || !this.route) {
      this.activeTab.set(tab);

      if (tab === 'history') {
        this.loadHistory();
      }

      return;
    }
    void this.router.navigate(['/admin/dashboard'], { queryParams: { tab } }).catch(() => {
      if (this.ensureSession())
        this.error.set('Unable to change dashboard section. Please try again.');
    });
  }

  loadHistory(page = 1): void {
    if (!this.ensureSession() || this.historyLoading()) {
      return;
    }

    this.historyLoading.set(true);
    this.historyError.set(null);
    this.historyRecords.set([]);
    this.historyPagination.set(null);

    this.sessionBound(
      this.service.getHistory({
        page,
        page_size: 20,
        entity_type: this.historyFilter() || undefined,
      }),
    ).subscribe({
      next: (response) => {
        this.historyRecords.set(response.data);
        this.historyPagination.set(response.pagination);
        this.historyLoading.set(false);
      },

      error: (err: Error) => {
        this.historyError.set(err.message);
        this.historyLoading.set(false);
      },
    });
  }

  loadOverview(): void {
    if (!this.ensureSession()) return;
    if (this.overviewLoading()) {
      return;
    }

    this.overviewLoading.set(true);
    this.overviewError.set(null);

    this.sessionBound(this.service.getOverview()).subscribe({
      next: (data) => {
        this.overview.set(data);
        this.overviewLoading.set(false);
      },
      error: (err: Error) => {
        this.overviewError.set(err.message);
        this.overviewLoading.set(false);
      },
    });
  }

  loadUsers(page = 1): void {
    if (!this.ensureSession()) return;
    if (this.usersLoading() || this.selectedAccount() !== null || this.moderationSubmitting()) {
      return;
    }

    this.usersLoading.set(true);
    this.usersError.set(null);

    this.sessionBound(
      this.service.getUsers({
        page,
        page_size: 20,
        search: this.accountSearch().trim() || undefined,
        role: this.accountRoleFilter() || undefined,
        account_status: this.accountStatusFilter() || undefined,
      }),
    ).subscribe({
      next: (response) => {
        this.userRecords.set(response.data);
        this.usersPagination.set(response.pagination);
        this.usersLoading.set(false);
      },
      error: (err: Error) => {
        this.usersError.set(err.message);
        this.usersLoading.set(false);
      },
    });
  }

  applyAccountFilters(): void {
    this.loadUsers(1);
  }

  clearAccountFilters(): void {
    this.accountSearch.set('');
    this.accountRoleFilter.set('');
    this.accountStatusFilter.set('');
    this.loadUsers(1);
  }

  setAccountRoleFilter(value: string): void {
    this.accountRoleFilter.set(value as AdminUserRole | '');
  }

  setAccountStatusFilter(value: string): void {
    this.accountStatusFilter.set(value as AdminAccountStatus | '');
  }

  openModeration(account: AdminUserRecord): void {
    if (!this.ensureSession()) return;
    if (account.role === 'admin' || this.moderationSubmitting()) {
      return;
    }

    this.feedback.set(null);
    this.moderationError.set(null);
    this.moderationReason.set('');

    this.selectedAccount.set(account);

    this.moderationStatus.set(account.account_status === 'active' ? 'suspended' : 'active');
  }

  cancelModeration(): void {
    if (this.moderationSubmitting()) {
      return;
    }

    this.selectedAccount.set(null);
    this.moderationReason.set('');
    this.moderationError.set(null);
  }

  submitModeration(): void {
    if (!this.ensureSession()) return;
    const account = this.selectedAccount();
    const status = this.moderationStatus();
    const reason = this.moderationReason().trim();

    if (!account || this.moderationSubmitting()) {
      return;
    }

    this.feedback.set(null);
    this.moderationError.set(null);

    if (account.role === 'admin') {
      this.moderationError.set('Administrator accounts cannot be moderated.');
      return;
    }

    const expectedStatus = account.account_status === 'active' ? 'suspended' : 'active';

    if (status !== expectedStatus) {
      this.moderationError.set('Invalid account status transition.');
      return;
    }

    if (reason.length < 10 || reason.length > 2000) {
      this.moderationError.set('Moderation reason must be between 10 and 2000 characters.');
      return;
    }

    this.moderationSubmitting.set(true);

    this.sessionBound(
      this.service.updateAccountStatus(account.user_id, {
        account_status: status,
        reason,
      }),
    ).subscribe({
      next: (updatedAccount) => {
        this.userRecords.update((records) =>
          records.map((record) =>
            record.user_id === updatedAccount.user_id ? updatedAccount : record,
          ),
        );

        this.moderationSubmitting.set(false);
        this.selectedAccount.set(null);
        this.moderationReason.set('');

        this.feedback.set(
          `Account #${updatedAccount.user_id} updated to ${updatedAccount.account_status}.`,
        );

        this.loadOverview();
      },

      error: (err: Error) => {
        this.moderationError.set(err.message);
        this.moderationSubmitting.set(false);
      },
    });
  }

  loadOrganizations(page = 1): void {
    if (!this.ensureSession()) return;
    if (this.organizationsLoading()) {
      return;
    }

    this.organizationsLoading.set(true);
    this.organizationsError.set(null);

    this.sessionBound(
      this.service.getOrganizations({
        page,
        page_size: 20,
        search: this.organizationSearch().trim() || undefined,
        organization_type: this.organizationTypeFilter() || undefined,
        verification_status: this.organizationStatusFilter() || undefined,
        is_draft:
          this.organizationDraftFilter() === 'draft'
            ? true
            : this.organizationDraftFilter() === 'submitted'
              ? false
              : undefined,
      }),
    ).subscribe({
      next: (response) => {
        this.organizationRecords.set(response.data);
        this.organizationsPagination.set(response.pagination);
        this.organizationsLoading.set(false);
      },
      error: (err: Error) => {
        this.organizationsError.set(err.message);
        this.organizationsLoading.set(false);
      },
    });
  }

  applyOrganizationFilters(): void {
    this.loadOrganizations(1);
  }

  clearOrganizationFilters(): void {
    this.organizationSearch.set('');
    this.organizationTypeFilter.set('');
    this.organizationStatusFilter.set('');
    this.organizationDraftFilter.set('');
    this.loadOrganizations(1);
  }

  setOrganizationTypeFilter(value: string): void {
    this.organizationTypeFilter.set(value as AdminOrgType | '');
  }

  setOrganizationStatusFilter(value: string): void {
    this.organizationStatusFilter.set(value as AdminVerificationStatus | '');
  }

  setOrganizationDraftFilter(value: string): void {
    this.organizationDraftFilter.set(value as '' | 'draft' | 'submitted');
  }

  loadDonations(page = 1): void {
    if (!this.ensureSession()) return;
    if (this.donationsLoading()) {
      return;
    }

    this.donationsLoading.set(true);
    this.donationsError.set(null);

    this.sessionBound(
      this.service.getDonationRecords({
        page,
        page_size: 20,
        search: this.donationSearch().trim() || undefined,
        status: this.donationStatusFilter() || undefined,
      }),
    ).subscribe({
      next: (response) => {
        this.donationRecords.set(response.data);
        this.donationsPagination.set(response.pagination);
        this.donationsLoading.set(false);
      },
      error: (err: Error) => {
        this.donationsError.set(err.message);
        this.donationsLoading.set(false);
      },
    });
  }

  applyDonationFilters(): void {
    this.loadDonations(1);
  }

  clearDonationFilters(): void {
    this.donationSearch.set('');
    this.donationStatusFilter.set('');
    this.loadDonations(1);
  }

  setDonationStatusFilter(value: string): void {
    this.donationStatusFilter.set(value as AdminDonationStatus | '');
  }

  loadRequests(page = 1): void {
    if (!this.ensureSession()) return;
    if (this.requestsLoading()) {
      return;
    }

    this.requestsLoading.set(true);
    this.requestsError.set(null);

    this.sessionBound(
      this.service.getRequestRecords({
        page,
        page_size: 20,
        search: this.requestSearch().trim() || undefined,
        status: this.requestStatusFilter() || undefined,
      }),
    ).subscribe({
      next: (response) => {
        this.requestRecords.set(response.data);
        this.requestsPagination.set(response.pagination);
        this.requestsLoading.set(false);
      },
      error: (err: Error) => {
        this.requestsError.set(err.message);
        this.requestsLoading.set(false);
      },
    });
  }

  applyRequestFilters(): void {
    this.loadRequests(1);
  }

  clearRequestFilters(): void {
    this.requestSearch.set('');
    this.requestStatusFilter.set('');
    this.loadRequests(1);
  }

  setRequestStatusFilter(value: string): void {
    this.requestStatusFilter.set(value as AdminRequestStatus | '');
  }

  getApprovalBlockers(): string[] {
    const application = this.detail();

    if (!application) {
      return ['No application selected.'];
    }

    if (application.verification_status !== 'pending' || !application.submitted_at) {
      return ['Only submitted applications awaiting verification can be approved.'];
    }

    const blockers: string[] = [];

    // Validate required organization information.

    const requiredFields = [
      {
        label: 'Organization name',
        value: application.name,
      },
      {
        label: 'Registration number',
        value: application.registration_number,
      },
      {
        label: 'Contact email',
        value: application.contact_email,
      },
      {
        label: 'Address',
        value: application.address_line,
      },
      {
        label: 'City',
        value: application.city,
      },
      {
        label: 'Representative name',
        value: application.representative_name,
      },
    ];

    for (const field of requiredFields) {
      if (typeof field.value !== 'string' || !field.value.trim()) {
        blockers.push(`${field.label} is required.`);
      }
    }

    // Validate additional NGO information.

    if (application.organization_type === 'ngo') {
      if (!application.registration_authority?.trim()) {
        blockers.push('Registration authority is required.');
      }

      if (!application.operational_details?.['operational_capability']) {
        blockers.push('Operational capability is required.');
      }
    }

    // Validate the latest submitted application.

    const latestSubmission = application.submissions.reduce<
      (typeof application.submissions)[number] | null
    >(
      (latest, submission) =>
        !latest || submission.submission_id > latest.submission_id ? submission : latest,
      null,
    );

    if (!latestSubmission) {
      blockers.push('Application submission evidence is missing.');

      return blockers;
    }

    const snapshot = latestSubmission.snapshot;

    if (!snapshot || snapshot['organization_type'] !== application.organization_type) {
      blockers.push('Submitted organization type does not match.');

      return blockers;
    }

    const documentIds = snapshot['document_ids'];

    if (!documentIds || typeof documentIds !== 'object' || Array.isArray(documentIds)) {
      blockers.push('Submitted document references are missing.');

      return blockers;
    }

    const references = documentIds as Record<string, unknown>;

    // Determine mandatory document requirements.

    const requiredDocuments = [
      {
        type: 'registration_certificate',
        label: 'Registration Certificate',
      },
    ];

    if (
      application.organization_type === 'restaurant' ||
      application.organization_type === 'bakery'
    ) {
      requiredDocuments.push(
        {
          type: 'food_premises_certificate',
          label: 'Food Premises Certificate',
        },
        {
          type: 'trade_licence',
          label: 'Trade Licence',
        },
      );
    } else if (application.organization_type !== 'ngo') {
      blockers.push('Unsupported organization type.');
    }

    // Validate required submitted documents.

    for (const required of requiredDocuments) {
      const documentId = references[required.type];

      if (typeof documentId !== 'number' || !Number.isSafeInteger(documentId) || documentId <= 0) {
        blockers.push(`${required.label} is missing.`);

        continue;
      }

      const document = application.documents.find(
        (item) => item.document_id === documentId && item.document_type === required.type,
      );

      if (!document || document.file_size_bytes <= 0) {
        blockers.push(`${required.label} contains invalid evidence.`);

        continue;
      }

      if (document.review_status !== 'approved') {
        blockers.push(`${required.label} must be reviewed and approved.`);
      }
    }

    return blockers;
  }

  canReviewDocument(document: AdminApplicationDocument): boolean {
    if (
      !this.sessionAvailable() ||
      !this.permissions.canReviewDocuments()
    ) {
      return false;
    }

    const application = this.detail();

    if (
      !application ||
      application.verification_status !== 'pending' ||
      !application.submitted_at ||
      document.review_status !== 'pending'
    ) {
      return false;
    }

    const latestSubmission = application.submissions.reduce<
      (typeof application.submissions)[number] | null
    >(
      (latest, submission) =>
        !latest || submission.submission_id > latest.submission_id ? submission : latest,
      null,
    );

    if (!latestSubmission) {
      return false;
    }

    const snapshot = latestSubmission.snapshot;

    if (snapshot['organization_type'] !== application.organization_type) {
      return false;
    }

    const documentIds = snapshot['document_ids'];

    if (!documentIds || typeof documentIds !== 'object' || Array.isArray(documentIds)) {
      return false;
    }

    const references = documentIds as Record<string, unknown>;

    return (
      references[document.document_type] === document.document_id &&
      application.documents.some(
        (current) =>
          current.document_id === document.document_id && current.review_status === 'pending',
      )
    );
  }

  openDocumentReview(document: AdminApplicationDocument, decision: AdminDocumentDecision): void {
    if (!this.ensureSession()) return;
    if (
      this.documentReviewSubmitting() ||
      this.selectedDocument() !== null ||
      this.confirming() ||
      this.decisionSubmitting() ||
      !this.canReviewDocument(document)
    ) {
      return;
    }

    this.feedback.set(null);
    this.error.set(null);

    this.selectedDocument.set(document);
    this.documentDecision.set(decision);
    this.documentReviewNote.set('');
    this.documentReviewError.set(null);
    this.documentReviewConfirming.set(false);
  }

  cancelDocumentReview(): void {
    if (this.documentReviewSubmitting()) {
      return;
    }

    this.resetDocumentReview();
  }

  private resetDocumentReview(): void {
    this.selectedDocument.set(null);
    this.documentDecision.set('approved');
    this.documentReviewNote.set('');
    this.documentReviewError.set(null);
    this.documentReviewConfirming.set(false);
    this.documentReviewSubmitting.set(false);
  }

  prepareDocumentReview(): void {
    if (!this.ensureSession()) return;
    const document = this.selectedDocument();
    const note = this.documentReviewNote().trim();

    this.documentReviewError.set(null);
    this.documentReviewConfirming.set(false);

    if (!document || this.documentReviewSubmitting()) {
      return;
    }

    if (!this.canReviewDocument(document)) {
      this.documentReviewError.set('This document is no longer eligible for review.');
      return;
    }

    if (note.length < 10 || note.length > 2000) {
      this.documentReviewError.set('Review note must be between 10 and 2000 characters.');
      return;
    }

    this.documentReviewConfirming.set(true);
  }

  submitDocumentReview(): void {
    if (!this.ensureSession()) return;
    const application = this.detail();
    const document = this.selectedDocument();
    const decision = this.documentDecision();
    const note = this.documentReviewNote().trim();

    if (
      !application ||
      !document ||
      !this.documentReviewConfirming() ||
      this.documentReviewSubmitting()
    ) {
      return;
    }

    this.documentReviewError.set(null);

    if (!this.canReviewDocument(document)) {
      this.documentReviewError.set('This document is no longer eligible for review.');
      this.documentReviewConfirming.set(false);
      return;
    }

    if (note.length < 10 || note.length > 2000) {
      this.documentReviewError.set('Review note must be between 10 and 2000 characters.');
      this.documentReviewConfirming.set(false);
      return;
    }

    this.documentReviewSubmitting.set(true);

    this.sessionBound(
      this.service.reviewDocument(application.application_id, document.document_id, {
        decision,
        review_note: note,
      }),
    ).subscribe({
      next: (result) => {
        this.detail.update((current) => {
          if (!current || current.application_id !== result.application_id) {
            return current;
          }

          return {
            ...current,
            documents: current.documents.map((item) =>
              item.document_id === result.document_id
                ? {
                    ...item,
                    review_status: result.review_status,
                  }
                : item,
            ),
          };
        });

        this.resetDocumentReview();

        this.feedback.set(`Document #${result.document_id} ${result.review_status} successfully.`);
      },

      error: (err: Error) => {
        this.documentReviewError.set(err.message);
        this.documentReviewSubmitting.set(false);
        this.documentReviewConfirming.set(false);
      },
    });
  }

  loadQueue(page = 1): void {
    if (!this.ensureSession()) return;
    if (!Number.isSafeInteger(page) || page < 1) {
      return;
    }

    // Cancel any previous queue request.
    this.queueRequest?.unsubscribe();

    this.loading.set(true);
    this.queueError.set(null);

    const status = this.statusFilter();
    const organizationType = this.typeFilter();

    this.queueRequest = this.sessionBound(
      this.service.getApplications(status, organizationType, page, 20),
    ).subscribe({
      next: (response) => {
        // Recover if a decision removed the last item
        // from the current page.
        if (response.data.length === 0 && page > 1) {
          this.loadQueue(Math.max(1, Math.min(page - 1, response.pagination.total_pages)));

          return;
        }

        this.apps.set(response.data);
        this.queuePagination.set(response.pagination);

        this.loading.set(false);
      },

      error: (err: Error) => {
        this.apps.set([]);
        this.queuePagination.set(null);

        this.queueError.set(err.message);
        this.loading.set(false);
      },
    });
  }

  changeQueueStatus(status: AdminVerificationStatus): void {
    if (!this.ensureSession()) return;
    if (this.decisionSubmitting() || this.documentReviewSubmitting()) {
      return;
    }

    this.statusFilter.set(status);
    this.search.set('');
    this.queuePagination.set(null);

    this.loadQueue(1);
  }

  changeQueueOrganizationType(organizationType: AdminOrgType | ''): void {
    if (!this.ensureSession()) return;
    if (this.decisionSubmitting() || this.documentReviewSubmitting()) {
      return;
    }

    this.typeFilter.set(organizationType);
    this.search.set('');
    this.queuePagination.set(null);

    this.loadQueue(1);
  }

  openDetail(id: number): void {
    if (
      !this.ensureSession() ||
      this.documentReviewSubmitting() ||
      this.decisionSubmitting() ||
      !Number.isSafeInteger(id) ||
      id <= 0
    )
      return;
    this.closeDetail();
    this.error.set(null);
    this.detailLoading.set(true);
    this.detailRequest = this.sessionBound(this.service.getApplicationDetail(id)).subscribe({
      next: (data) => {
        this.detail.set(data);
        this.detailLoading.set(false);
      },
      error: (err: Error) => {
        this.detail.set(null);
        this.detailError.set(err.message);
        this.detailLoading.set(false);
      },
    });
  }

  closeDetail(): void {
    if (this.decisionSubmitting() || this.documentReviewSubmitting()) return;
    this.detailRequest?.unsubscribe();
    this.detailRequest = undefined;
    this.downloadRequest?.unsubscribe();
    this.downloadRequest = undefined;
    this.resetDocumentReview();
    this.detail.set(null);
    this.detailLoading.set(false);
    this.detailError.set(null);
    this.confirming.set(false);
    this.decisionError.set(null);
    this.decision.set('approved');
    this.note.set('');
  }

  prepareDecision(): void {
    if (!this.ensureSession()) return;
    if (
      this.decisionSubmitting() ||
      this.documentReviewSubmitting() ||
      this.selectedDocument() !== null
    ) {
      return;
    }

    this.error.set(null);
    this.decisionError.set(null);
    this.confirming.set(false);

    if (!this.canDecideApplication()) {
      this.decisionError.set('This application is not awaiting review.');

      return;
    }

    if (this.decision() === 'approved' && !this.canApproveApplication()) {
      this.decisionError.set(
        'Complete all approval requirements before approving this application.',
      );

      return;
    }

    if (!this.decisionNoteValid()) {
      this.decisionError.set('Review note must be between 10 and 2000 characters.');

      return;
    }

    this.confirming.set(true);
  }

  submitDecision(): void {
    if (!this.ensureSession()) return;
    const application = this.detail();
    const decision = this.decision();
    const reviewNote = this.note().trim();

    if (
      !application ||
      !this.confirming() ||
      this.decisionSubmitting() ||
      this.documentReviewSubmitting() ||
      this.selectedDocument() !== null
    ) {
      return;
    }

    this.decisionError.set(null);
    this.feedback.set(null);

    if (!this.canDecideApplication()) {
      this.decisionError.set('This application is not awaiting review.');

      this.confirming.set(false);
      return;
    }

    if (decision === 'approved' && !this.canApproveApplication()) {
      this.decisionError.set('Application approval requirements are incomplete.');

      this.confirming.set(false);
      return;
    }

    if (!this.decisionNoteValid()) {
      this.decisionError.set('Review note must be between 10 and 2000 characters.');

      this.confirming.set(false);
      return;
    }

    this.decisionSubmitting.set(true);

    this.sessionBound(
      this.service.submitDecision(application.application_id, {
        decision,
        ...(reviewNote ? { review_note: reviewNote } : {}),
      }),
    ).subscribe({
      next: (result) => {
        this.decisionSubmitting.set(false);
        this.confirming.set(false);
        this.note.set('');

        // Prevent another decision using stale detail data.
        this.detail.set(null);

        const message =
          result.action === 'approve'
            ? 'approved'
            : result.action === 'request_corrections'
              ? 'returned for corrections'
              : 'rejected';

        this.feedback.set(`Application #${result.application_id} ${message} successfully.`);

        this.loadQueue(this.queuePagination()?.page ?? 1);
        this.openDetail(application.application_id);
        this.loadOverview();

        this.loadOrganizations(this.organizationsPagination()?.page ?? 1);
      },

      error: (err: Error) => {
        this.decisionError.set(err.message);
        this.decisionSubmitting.set(false);
        this.confirming.set(false);
      },
    });
  }

  download(appId: number, docId: number, filename: string): void {
    if (
      !this.ensureSession() ||
      !this.permissions.canReviewDocuments()
    ) {
      return;
    }
    if (
      this.detail()?.application_id !== appId ||
      !this.detail()?.documents.some((doc) => doc.document_id === docId)
    )
      return;
    this.downloadRequest?.unsubscribe();
    this.downloadRequest = this.sessionBound(this.service.downloadDocument(appId, docId)).subscribe(
      {
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = filename;
          a.click();
          URL.revokeObjectURL(url);
        },
        error: (err: Error) => this.error.set(err.message),
      },
    );
  }
}
