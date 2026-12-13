import { Component, computed, DestroyRef, effect, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter, Observable, Subscription } from 'rxjs';
import { NavigationSessionService } from '../../core/services/navigation-session';
import {
  AdminApplicationDetail,
  AdminApplicationDocument,
  AdminApplicationQueueItem,
  AdminDecisionType,
  AdminDocumentDecision,
  AdminDonationRecord,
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
  imports: [FormsModule],
  template: `
    <section class="admin-dashboard">
      @if (!sessionAvailable()) {
        <p role="alert">Your administrator session is no longer active. Please sign in again.</p>
      } @else {
        <header class="header">
          <h1>Administrator Management Dashboard</h1>
          <nav role="tablist">
            @for (tab of tabs; track tab) {
              <button
                type="button"
                [attr.aria-selected]="activeTab() === tab"
                (click)="activeTab.set(tab)"
              >
                {{ tab }}
              </button>
            }
          </nav>
        </header>

        <section class="overview-section" aria-label="Dashboard overview">
          <div class="overview-header">
            <h2>Dashboard Overview</h2>

            <button type="button" (click)="loadOverview()" [disabled]="overviewLoading()">
              Refresh
            </button>
          </div>

          @if (overviewLoading()) {
            <p role="status">Loading dashboard statistics...</p>
          } @else if (overviewError(); as message) {
            <p class="status-err" role="alert">
              {{ message }}
            </p>
          } @else if (overview(); as stats) {
            <div class="overview-grid">
              <article class="overview-card">
                <h3>Total Users</h3>
                <strong>{{ stats.users.total }}</strong>
                <span>Active: {{ stats.users.active }}</span>
                <span>Suspended: {{ stats.users.suspended }}</span>
                <span>Disabled: {{ stats.users.disabled }}</span>
              </article>

              <article class="overview-card">
                <h3>Organizations</h3>
                <strong>{{ stats.organizations.total }}</strong>
                <span>Approved: {{ stats.organizations.approved }}</span>
                <span>Pending: {{ stats.organizations.pending }}</span>
                <span>Rejected: {{ stats.organizations.rejected }}</span>
                <span>Suspended: {{ stats.organizations.suspended }}</span>
                <span>Draft: {{ stats.organizations.draft }}</span>
              </article>

              <article class="overview-card">
                <h3>Total Donations</h3>
                <strong>{{ stats.donations.total }}</strong>
                <span>Available: {{ stats.donations.available }}</span>
                <span>Collected: {{ stats.donations.collected }}</span>
                <span>Expired: {{ stats.donations.expired }}</span>
                <span>Cancelled: {{ stats.donations.cancelled }}</span>
              </article>

              <article class="overview-card">
                <h3>Donation Requests</h3>
                <strong>{{ stats.requests.total }}</strong>
                <span>Pending: {{ stats.requests.pending }}</span>
                <span>Approved: {{ stats.requests.approved }}</span>
                <span>Rejected: {{ stats.requests.rejected }}</span>
                <span>Fulfilled: {{ stats.requests.fulfilled }}</span>
              </article>
            </div>
          }
        </section>

        @if (feedback()) {
          <p class="status-ok" role="status">{{ feedback() }}</p>
        }
        @if (error()) {
          <p class="status-err" role="alert">{{ error() }}</p>
        }

        @if (activeTab() === 'organizations') {
          <section class="records-section">
            <div class="records-header">
              <h2>Organization Records</h2>

              <button
                type="button"
                (click)="loadOrganizations(organizationsPagination()?.page ?? 1)"
                [disabled]="organizationsLoading()"
              >
                Refresh
              </button>
            </div>

            @if (organizationsLoading()) {
              <p role="status">Loading organization records...</p>
            } @else if (organizationsError(); as message) {
              <p class="status-err" role="alert">
                {{ message }}
              </p>
            } @else if (organizationRecords().length === 0) {
              <p>No organization records found.</p>
            } @else {
              <div class="table-container">
                <table>
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Organization Name</th>
                      <th>Type</th>
                      <th>Registration Number</th>
                      <th>City</th>
                      <th>Verification Status</th>
                      <th>Submitted At</th>
                    </tr>
                  </thead>

                  <tbody>
                    @for (
                      organization of organizationRecords();
                      track organization.organization_id
                    ) {
                      <tr>
                        <td>{{ organization.organization_id }}</td>

                        <td>{{ organization.name }}</td>

                        <td>{{ organization.organization_type }}</td>

                        <td>
                          {{ organization.registration_number ?? 'Not provided' }}
                        </td>

                        <td>{{ organization.city }}</td>

                        <td>
                          <span
                            class="record-status"
                            [class.status-active]="
                              !organization.is_draft &&
                              organization.verification_status === 'approved'
                            "
                            [class.status-suspended]="
                              !organization.is_draft &&
                              organization.verification_status === 'pending'
                            "
                            [class.status-disabled]="
                              organization.is_draft ||
                              organization.verification_status === 'rejected' ||
                              organization.verification_status === 'suspended'
                            "
                          >
                            {{ organization.is_draft ? 'draft' : organization.verification_status }}
                          </span>
                        </td>

                        <td>
                          {{ organization.submitted_at ?? 'Not submitted' }}
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }

            @if (organizationsPagination(); as pagination) {
              @if (pagination.total_pages > 0) {
                <div class="pagination">
                  <button
                    type="button"
                    (click)="loadOrganizations(pagination.page - 1)"
                    [disabled]="pagination.page <= 1 || organizationsLoading()"
                  >
                    Previous
                  </button>

                  <span>
                    Page {{ pagination.page }} of {{ pagination.total_pages }} —
                    {{ pagination.total_items }} organizations
                  </span>

                  <button
                    type="button"
                    (click)="loadOrganizations(pagination.page + 1)"
                    [disabled]="pagination.page >= pagination.total_pages || organizationsLoading()"
                  >
                    Next
                  </button>
                </div>
              }
            }
          </section>

          <hr class="section-divider" />

          <h2>Organization Verification Queue</h2>

          <div class="filters">
            <input
              type="search"
              aria-label="Search applications on current page"
              placeholder="Search current page..."
              [ngModel]="search()"
              (ngModelChange)="search.set($event)"
            />

            <select
              aria-label="Verification status"
              [ngModel]="statusFilter()"
              (ngModelChange)="changeQueueStatus($event)"
              [disabled]="decisionSubmitting() || documentReviewSubmitting()"
            >
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="suspended">Suspended</option>
            </select>

            <select
              aria-label="Organization type"
              [ngModel]="typeFilter()"
              (ngModelChange)="changeQueueOrganizationType($event)"
              [disabled]="decisionSubmitting() || documentReviewSubmitting()"
            >
              <option value="">All Types</option>
              <option value="restaurant">Restaurant</option>
              <option value="bakery">Bakery</option>
              <option value="ngo">NGO</option>
            </select>

            <button
              type="button"
              (click)="loadQueue(queuePagination()?.page ?? 1)"
              [disabled]="loading() || decisionSubmitting() || documentReviewSubmitting()"
            >
              Refresh
            </button>
          </div>

          <small class="queue-search-hint">
            Search applies to applications on the current page.
          </small>

          @if (loading()) {
            <p role="status">Loading applications...</p>
          } @else if (queueError(); as message) {
            <p class="status-err" role="alert">
              {{ message }}
            </p>

            <button type="button" (click)="loadQueue(1)">Retry</button>
          } @else if (filteredApps().length === 0) {
            <p>No matching applications found.</p>
          } @else {
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Name</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                @for (app of filteredApps(); track app.application_id) {
                  <tr>
                    <td>{{ app.application_id }}</td>
                    <td>{{ app.organization_name }}</td>
                    <td>{{ app.organization_type }}</td>
                    <td>{{ app.verification_status }}</td>
                    <td>
                      <button type="button" (click)="openDetail(app.application_id)">Review</button>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          }

          @if (!loading() && !queueError()) {
            @if (queuePagination(); as pagination) {
              @if (pagination.total_pages > 0) {
                <div class="pagination" aria-label="Verification queue pagination">
                  <button
                    type="button"
                    (click)="loadQueue(pagination.page - 1)"
                    [disabled]="
                      pagination.page <= 1 || decisionSubmitting() || documentReviewSubmitting()
                    "
                  >
                    Previous
                  </button>

                  <span>
                    Page {{ pagination.page }} of {{ pagination.total_pages }} —
                    {{ pagination.total_items }} applications
                  </span>

                  <button
                    type="button"
                    (click)="loadQueue(pagination.page + 1)"
                    [disabled]="
                      pagination.page >= pagination.total_pages ||
                      decisionSubmitting() ||
                      documentReviewSubmitting()
                    "
                  >
                    Next
                  </button>
                </div>
              }
            }
          }

          @if (detailLoading()) {
            <p role="status">Loading application details...</p>
            <button type="button" (click)="closeDetail()">Cancel</button>
          }
          @if (detailError(); as message) {
            <p class="status-err" role="alert">{{ message }}</p>
            <button type="button" (click)="closeDetail()">Dismiss</button>
          }
          @if (detail(); as d) {
            <aside class="drawer">
              <button
                type="button"
                class="close-detail-button"
                (click)="closeDetail()"
                [disabled]="decisionSubmitting() || documentReviewSubmitting()"
              >
                Close Details
              </button>
              <h2>{{ d.name }} (#{{ d.application_id }})</h2>
              <p>{{ d.contact_email }} | {{ d.address_line }}, {{ d.city }}</p>

              <h3>Documents</h3>

              @if (d.documents.length === 0) {
                <p>No verification documents available.</p>
              }

              @for (doc of d.documents; track doc.document_id) {
                <article class="document-card">
                  <div class="document-header">
                    <div>
                      <strong>{{ doc.original_filename }}</strong>

                      <p class="document-type">
                        {{ doc.document_type }}
                      </p>
                    </div>

                    <span
                      class="record-status"
                      [class.status-active]="doc.review_status === 'approved'"
                      [class.status-suspended]="doc.review_status === 'pending'"
                      [class.status-disabled]="doc.review_status === 'rejected'"
                    >
                      {{ doc.review_status }}
                    </span>
                  </div>

                  <div class="document-metadata">
                    <span>Type: {{ doc.content_type }}</span>
                    <span>Size: {{ doc.file_size_bytes }} bytes</span>
                    <span>Uploaded: {{ doc.uploaded_at }}</span>
                  </div>

                  <div class="document-actions">
                    <button
                      type="button"
                      (click)="download(d.application_id, doc.document_id, doc.original_filename)"
                    >
                      Download
                    </button>

                    @if (canReviewDocument(doc)) {
                      <button
                        type="button"
                        class="approve-document"
                        [disabled]="
                          documentReviewSubmitting() || selectedDocument() !== null || confirming()
                        "
                        (click)="openDocumentReview(doc, 'approved')"
                      >
                        Approve Document
                      </button>

                      <button
                        type="button"
                        class="reject-document"
                        [disabled]="
                          documentReviewSubmitting() || selectedDocument() !== null || confirming()
                        "
                        (click)="openDocumentReview(doc, 'rejected')"
                      >
                        Reject Document
                      </button>
                    }
                  </div>
                </article>
              }

              @if (selectedDocument(); as document) {
                <section class="document-review-panel" aria-label="Document review">
                  <h3>Review Verification Document</h3>

                  <p>
                    Document:
                    <strong>{{ document.original_filename }}</strong>
                  </p>

                  <p>
                    Decision:
                    <strong>{{ documentDecision() }}</strong>
                  </p>

                  <label for="document-review-note"> Review note (10–2000 characters) </label>

                  <textarea
                    id="document-review-note"
                    rows="4"
                    maxlength="2000"
                    placeholder="Explain your document review decision"
                    [ngModel]="documentReviewNote()"
                    (ngModelChange)="
                      documentReviewNote.set($event);
                      documentReviewConfirming.set(false);
                      documentReviewError.set(null)
                    "
                    [disabled]="documentReviewSubmitting()"
                  >
                  </textarea>

                  <small>
                    {{ documentReviewNote().trim().length }}
                    / 2000 characters
                  </small>

                  @if (documentReviewError(); as message) {
                    <p class="status-err" role="alert">
                      {{ message }}
                    </p>
                  }

                  <div class="document-actions">
                    @if (!documentReviewConfirming()) {
                      <button
                        type="button"
                        (click)="prepareDocumentReview()"
                        [disabled]="
                          documentReviewSubmitting() ||
                          documentReviewNote().trim().length < 10 ||
                          documentReviewNote().trim().length > 2000
                        "
                      >
                        Review & Confirm
                      </button>
                    } @else {
                      <p>Confirm document {{ documentDecision() }}?</p>

                      <button
                        type="button"
                        (click)="submitDocumentReview()"
                        [disabled]="documentReviewSubmitting()"
                      >
                        {{ documentReviewSubmitting() ? 'Submitting...' : 'Confirm Decision' }}
                      </button>
                    }

                    <button
                      type="button"
                      (click)="cancelDocumentReview()"
                      [disabled]="documentReviewSubmitting()"
                    >
                      Cancel
                    </button>
                  </div>
                </section>
              }

              <h3>Organization Decision</h3>

              @if (!canDecideApplication()) {
                <p>
                  This application is not awaiting verification. Decision actions are unavailable.
                </p>
              } @else {
                <section class="approval-checklist">
                  <h4>Approval Requirements</h4>

                  @if (canApproveApplication()) {
                    <p class="approval-ready">All visible approval requirements are satisfied.</p>
                  } @else {
                    <p class="approval-blocked">Approval is currently unavailable.</p>

                    <ul>
                      @for (blocker of approvalBlockers(); track $index) {
                        <li>{{ blocker }}</li>
                      }
                    </ul>
                  }
                </section>

                <label for="organization-decision"> Select decision </label>

                <select
                  id="organization-decision"
                  [ngModel]="decision()"
                  (ngModelChange)="
                    decision.set($event); confirming.set(false); decisionError.set(null)
                  "
                  [disabled]="
                    decisionSubmitting() ||
                    documentReviewSubmitting() ||
                    selectedDocument() !== null
                  "
                >
                  <option value="approved" [disabled]="!canApproveApplication()">Approve</option>

                  <option value="request_corrections">Request Corrections</option>

                  <option value="rejected">Reject</option>
                </select>

                <label for="organization-review-note"> Review note (10–2000 characters) </label>

                <textarea
                  id="organization-review-note"
                  rows="4"
                  maxlength="2000"
                  placeholder="Explain your organization verification decision"
                  [ngModel]="note()"
                  (ngModelChange)="note.set($event); confirming.set(false); decisionError.set(null)"
                  [disabled]="
                    decisionSubmitting() ||
                    documentReviewSubmitting() ||
                    selectedDocument() !== null
                  "
                >
                </textarea>

                <small> {{ note().trim().length }} / 2000 characters </small>

                @if (decisionError(); as message) {
                  <p class="status-err" role="alert">
                    {{ message }}
                  </p>
                }

                @if (!confirming()) {
                  <button
                    type="button"
                    (click)="prepareDecision()"
                    [disabled]="
                      decisionSubmitting() ||
                      documentReviewSubmitting() ||
                      selectedDocument() !== null ||
                      note().trim().length < 10 ||
                      note().trim().length > 2000 ||
                      (decision() === 'approved' && !canApproveApplication())
                    "
                  >
                    Review & Confirm
                  </button>
                } @else {
                  <div class="decision-confirmation">
                    <p>
                      Confirm organization decision:
                      <strong>{{ decision() }}</strong
                      >?
                    </p>

                    <button
                      type="button"
                      (click)="submitDecision()"
                      [disabled]="
                        decisionSubmitting() ||
                        documentReviewSubmitting() ||
                        selectedDocument() !== null ||
                        (decision() === 'approved' && !canApproveApplication())
                      "
                    >
                      {{ decisionSubmitting() ? 'Submitting...' : 'Confirm' }}
                    </button>

                    <button
                      type="button"
                      (click)="confirming.set(false)"
                      [disabled]="decisionSubmitting()"
                    >
                      Cancel
                    </button>
                  </div>
                }
              }

              <h3>Audit Trail</h3>
              <ul>
                @for (r of d.reviews; track r.verification_id) {
                  <li>{{ r.decision }} - {{ r.review_note }} ({{ r.reviewed_at }})</li>
                }
                @for (s of d.status_history; track s.status_history_id) {
                  <li>{{ s.old_status ?? 'none' }} -> {{ s.new_status }} ({{ s.changed_at }})</li>
                }
              </ul>
            </aside>
          }
        }

        @if (activeTab() === 'accounts') {
          <section class="records-section">
            <div class="records-header">
              <h2>User Accounts</h2>

              <button
                type="button"
                (click)="loadUsers(usersPagination()?.page ?? 1)"
                [disabled]="usersLoading() || moderationSubmitting() || selectedAccount() !== null"
              >
                Refresh
              </button>
            </div>

            @if (usersLoading()) {
              <p role="status">Loading user accounts...</p>
            } @else if (usersError(); as message) {
              <p class="status-err" role="alert">
                {{ message }}
              </p>
            } @else if (userRecords().length === 0) {
              <p>No user accounts found.</p>
            } @else {
              <div class="table-container">
                <table>
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Role</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>

                  <tbody>
                    @for (account of userRecords(); track account.user_id) {
                      <tr>
                        <td>{{ account.user_id }}</td>

                        <td>
                          {{ account.first_name }}
                          {{ account.last_name }}
                        </td>

                        <td>{{ account.email }}</td>
                        <td>{{ account.role }}</td>

                        <td>
                          <span
                            class="account-status"
                            [class.status-active]="account.account_status === 'active'"
                            [class.status-suspended]="account.account_status === 'suspended'"
                            [class.status-disabled]="account.account_status === 'disabled'"
                          >
                            {{ account.account_status }}
                          </span>
                        </td>

                        <td>
                          @if (account.role === 'admin') {
                            <span>Protected account</span>
                          } @else {
                            <button
                              type="button"
                              [disabled]="moderationSubmitting() || selectedAccount() !== null"
                              (click)="openModeration(account)"
                            >
                              {{
                                account.account_status === 'active'
                                  ? 'Suspend'
                                  : account.account_status === 'suspended'
                                    ? 'Reactivate'
                                    : 'Activate'
                              }}
                            </button>
                          }
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>

              @if (usersPagination(); as pagination) {
                <div class="pagination">
                  <button
                    type="button"
                    (click)="loadUsers(pagination.page - 1)"
                    [disabled]="
                      pagination.page <= 1 || usersLoading() || selectedAccount() !== null
                    "
                  >
                    Previous
                  </button>

                  <span>
                    Page {{ pagination.page }} of {{ pagination.total_pages }} —
                    {{ pagination.total_items }} accounts
                  </span>

                  <button
                    type="button"
                    (click)="loadUsers(pagination.page + 1)"
                    [disabled]="
                      pagination.page >= pagination.total_pages ||
                      usersLoading() ||
                      selectedAccount() !== null
                    "
                  >
                    Next
                  </button>
                </div>
              }
            }

            @if (selectedAccount(); as account) {
              <section class="moderation-panel" aria-label="Account moderation">
                <h3>Confirm Account Moderation</h3>

                <p>
                  Account:
                  {{ account.first_name }}
                  {{ account.last_name }}
                  (#{{ account.user_id }})
                </p>

                <p>
                  Current status:
                  <strong>{{ account.account_status }}</strong>
                </p>

                <p>
                  New status:
                  <strong>{{ moderationStatus() }}</strong>
                </p>

                <label for="moderation-reason"> Moderation reason (10–2000 characters) </label>

                <textarea
                  id="moderation-reason"
                  rows="4"
                  maxlength="2000"
                  [ngModel]="moderationReason()"
                  (ngModelChange)="moderationReason.set($event); moderationError.set(null)"
                  [disabled]="moderationSubmitting()"
                  placeholder="Explain the reason for this action"
                >
                </textarea>

                <small>
                  {{ moderationReason().trim().length }}
                  / 2000 characters
                </small>

                @if (moderationError(); as message) {
                  <p class="status-err" role="alert">
                    {{ message }}
                  </p>
                }

                <div class="moderation-actions">
                  <button
                    type="button"
                    (click)="submitModeration()"
                    [disabled]="
                      moderationSubmitting() ||
                      moderationReason().trim().length < 10 ||
                      moderationReason().trim().length > 2000
                    "
                  >
                    {{ moderationSubmitting() ? 'Submitting...' : 'Confirm Update' }}
                  </button>

                  <button
                    type="button"
                    (click)="cancelModeration()"
                    [disabled]="moderationSubmitting()"
                  >
                    Cancel
                  </button>
                </div>
              </section>
            }
          </section>
        }

        @if (activeTab() === 'donations') {
          <section class="records-section">
            <div class="records-header">
              <h2>Donation Records</h2>

              <button
                type="button"
                (click)="loadDonations(donationsPagination()?.page ?? 1)"
                [disabled]="donationsLoading()"
              >
                Refresh
              </button>
            </div>

            @if (donationsLoading()) {
              <p role="status">Loading donation records...</p>
            } @else if (donationsError(); as message) {
              <p class="status-err" role="alert">
                {{ message }}
              </p>
            } @else if (donationRecords().length === 0) {
              <p>No donation records found.</p>
            } @else {
              <div class="table-container">
                <table>
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Donation</th>
                      <th>Organization</th>
                      <th>Category</th>
                      <th>Total Quantity</th>
                      <th>Allocated</th>
                      <th>Remaining</th>
                      <th>Pickup City</th>
                      <th>Pickup Deadline</th>
                      <th>Status</th>
                    </tr>
                  </thead>

                  <tbody>
                    @for (donation of donationRecords(); track donation.donation_id) {
                      <tr>
                        <td>{{ donation.donation_id }}</td>
                        <td>{{ donation.title }}</td>
                        <td>{{ donation.organization_name }}</td>
                        <td>{{ donation.category }}</td>

                        <td>
                          {{ donation.total_quantity }}
                          {{ donation.quantity_unit }}
                        </td>

                        <td>
                          {{ donation.allocated_quantity }}
                          {{ donation.quantity_unit }}
                        </td>

                        <td>
                          {{ donation.remaining_quantity }}
                          {{ donation.quantity_unit }}
                        </td>

                        <td>{{ donation.pickup_city }}</td>
                        <td>{{ donation.pickup_deadline }}</td>

                        <td>
                          <span
                            class="record-status"
                            [class.status-active]="donation.status === 'available'"
                            [class.status-suspended]="donation.status === 'partially_allocated'"
                            [class.status-disabled]="
                              donation.status === 'expired' || donation.status === 'cancelled'
                            "
                          >
                            {{ donation.status }}
                          </span>
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>

              @if (donationsPagination(); as pagination) {
                <div class="pagination">
                  <button
                    type="button"
                    (click)="loadDonations(pagination.page - 1)"
                    [disabled]="pagination.page <= 1 || donationsLoading()"
                  >
                    Previous
                  </button>

                  <span>
                    Page {{ pagination.page }} of {{ pagination.total_pages }} —
                    {{ pagination.total_items }} donations
                  </span>

                  <button
                    type="button"
                    (click)="loadDonations(pagination.page + 1)"
                    [disabled]="pagination.page >= pagination.total_pages || donationsLoading()"
                  >
                    Next
                  </button>
                </div>
              }
            }
          </section>
        }

        @if (activeTab() === 'requests') {
          <section class="records-section">
            <div class="records-header">
              <h2>Donation Request Records</h2>

              <button
                type="button"
                (click)="loadRequests(requestsPagination()?.page ?? 1)"
                [disabled]="requestsLoading()"
              >
                Refresh
              </button>
            </div>

            @if (requestsLoading()) {
              <p role="status">Loading donation requests...</p>
            } @else if (requestsError(); as message) {
              <p class="status-err" role="alert">
                {{ message }}
              </p>
            } @else if (requestRecords().length === 0) {
              <p>No donation requests found.</p>
            } @else {
              <div class="table-container">
                <table>
                  <thead>
                    <tr>
                      <th>Request ID</th>
                      <th>Donation ID</th>
                      <th>Donation</th>
                      <th>NGO Organization</th>
                      <th>Requested Quantity</th>
                      <th>Status</th>
                      <th>Created At</th>
                      <th>Updated At</th>
                    </tr>
                  </thead>

                  <tbody>
                    @for (request of requestRecords(); track request.request_id) {
                      <tr>
                        <td>{{ request.request_id }}</td>
                        <td>{{ request.donation_id }}</td>
                        <td>{{ request.donation_title }}</td>
                        <td>{{ request.ngo_organization_name }}</td>

                        <td>
                          {{ request.requested_quantity }}
                          {{ request.quantity_unit }}
                        </td>

                        <td>
                          <span
                            class="record-status"
                            [class.status-active]="
                              request.status === 'approved' || request.status === 'fulfilled'
                            "
                            [class.status-suspended]="request.status === 'pending'"
                            [class.status-disabled]="
                              request.status === 'cancelled' || request.status === 'rejected'
                            "
                          >
                            {{ request.status }}
                          </span>
                        </td>

                        <td>{{ request.created_at }}</td>
                        <td>{{ request.updated_at }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>

              @if (requestsPagination(); as pagination) {
                <div class="pagination">
                  <button
                    type="button"
                    (click)="loadRequests(pagination.page - 1)"
                    [disabled]="pagination.page <= 1 || requestsLoading()"
                  >
                    Previous
                  </button>

                  <span>
                    Page {{ pagination.page }} of {{ pagination.total_pages }} —
                    {{ pagination.total_items }} requests
                  </span>

                  <button
                    type="button"
                    (click)="loadRequests(pagination.page + 1)"
                    [disabled]="pagination.page >= pagination.total_pages || requestsLoading()"
                  >
                    Next
                  </button>
                </div>
              }
            }
          </section>
        }
      }
    </section>
  `,

  styles: [
    `
      .admin-dashboard,
      .overview-section,
      .records-section {
        display: flex;
        flex-direction: column;
        gap: 1rem;
      }

      .admin-dashboard {
        padding: 1rem;
      }

      .header,
      .filters,
      .row,
      .overview-header,
      .records-header,
      .document-header,
      .document-actions {
        display: flex;
        gap: 0.75rem;
        align-items: center;
        flex-wrap: wrap;
      }

      .overview-header,
      .records-header,
      .document-header {
        justify-content: space-between;
      }

      table {
        width: 100%;
        border-collapse: collapse;
      }

      th,
      td {
        border-bottom: 1px solid #ddd;
        padding: 0.5rem;
        text-align: left;
      }

      .drawer {
        border: 1px solid #ccc;
        padding: 1rem;
        border-radius: 6px;
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
      }

      .status-ok {
        color: #166534;
      }

      .status-err {
        color: #b91c1c;
      }

      .overview-section {
        padding: 1rem 0;
      }

      .overview-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
        gap: 1rem;
      }

      .overview-card {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
        padding: 1.25rem;
        background: #fff;
        border: 1px solid #e2e8f0;
        border-radius: 10px;
      }

      .overview-card h3 {
        margin: 0;
        font-size: 0.95rem;
        font-weight: 600;
        color: #475569;
      }

      .overview-card strong {
        font-size: 2rem;
        color: #166534;
      }

      .overview-card span,
      .document-type {
        font-size: 0.85rem;
        color: #64748b;
      }

      .table-container {
        width: 100%;
        overflow-x: auto;
      }

      .account-status,
      .record-status {
        display: inline-block;
        padding: 0.25rem 0.65rem;
        border-radius: 6px;
        font-size: 0.85rem;
        font-weight: 600;
        text-transform: capitalize;
      }

      .record-status {
        white-space: nowrap;
      }

      .status-active {
        background: #dcfce7;
        color: #166534;
      }

      .status-suspended {
        background: #fef3c7;
        color: #92400e;
      }

      .status-disabled {
        background: #e2e8f0;
        color: #475569;
      }

      .pagination {
        display: flex;
        align-items: center;
        justify-content: center;
        flex-wrap: wrap;
        gap: 1rem;
        padding: 0.75rem;
      }

      .moderation-panel,
      .document-review-panel,
      .document-card {
        display: flex;
        flex-direction: column;
        gap: 0.75rem;
      }

      .moderation-panel,
      .document-review-panel {
        padding: 1.25rem;
        border: 1px solid #cbd5e1;
        border-radius: 10px;
        background: #f8fafc;
      }

      .moderation-panel h3,
      .moderation-panel p,
      .document-review-panel h3,
      .document-review-panel p {
        margin: 0;
      }

      .moderation-panel textarea,
      .document-review-panel textarea {
        padding: 0.75rem;
        border: 1px solid #cbd5e1;
        border-radius: 6px;
        resize: vertical;
      }

      .moderation-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.75rem;
      }

      .admin-dashboard button:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }

      .section-divider {
        width: 100%;
        border: 0;
        border-top: 1px solid #e2e8f0;
        margin: 1.5rem 0;
      }

      .document-card {
        padding: 1rem;
        border: 1px solid #e2e8f0;
        border-radius: 8px;
        background: #fff;
      }

      .document-type {
        margin: 0.25rem 0 0;
      }

      .document-metadata {
        display: flex;
        flex-wrap: wrap;
        gap: 0.75rem;
      }

      .document-metadata,
      .queue-search-hint {
        font-size: 0.8rem;
        color: #64748b;
      }

      .approve-document {
        background: #166534;
        color: #fff;
        border: 1px solid #166534;
      }

      .reject-document {
        background: #fff;
        color: #b91c1c;
        border: 1px solid #b91c1c;
      }

      .approval-checklist,
      .decision-confirmation {
        padding: 1rem;
        border-radius: 8px;
        background: #f8fafc;
      }

      .approval-checklist {
        border: 1px solid #e2e8f0;
      }

      .approval-checklist h4 {
        margin: 0 0 0.75rem;
      }

      .approval-checklist ul {
        padding-left: 1.25rem;
        color: #92400e;
        line-height: 1.6;
      }

      .approval-ready,
      .approval-blocked {
        font-weight: 600;
      }

      .approval-ready {
        color: #166534;
      }

      .approval-blocked {
        color: #b91c1c;
      }

      .decision-confirmation {
        border: 1px solid #cbd5e1;
      }

      .decision-confirmation button {
        margin-right: 0.5rem;
      }

      .close-detail-button {
        align-self: flex-end;
        padding: 0.5rem 0.85rem;
        border: 1px solid #cbd5e1;
        border-radius: 6px;
        background: #fff;
        color: #475569;
      }

      .queue-search-hint {
        display: block;
        margin-bottom: 0.75rem;
      }
    `,
  ],
})
export class AdminDashboardComponent implements OnInit {
  private readonly service = inject(AdminDashboardService);
  private readonly destroyRef = inject(DestroyRef);

  private queueRequest?: Subscription;
  private detailRequest?: Subscription;
  private downloadRequest?: Subscription;
  private readonly session = inject(NavigationSessionService);
  private readonly sessionToken = this.session.accessToken();
  private readonly sessionUserId = this.session.account()?.userId;
  private readonly sessionRequests = new Subscription();
  readonly sessionInvalidated = signal(false);
  readonly sessionAvailable = computed(
    () =>
      !this.sessionInvalidated() &&
      this.session.isAdmin() &&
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
    this.activeTab.set('organizations');
  }

  readonly tabs: AdminTabKey[] = ['organizations', 'accounts', 'donations', 'requests'];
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

  readonly canApproveApplication = computed(() => this.approvalBlockers().length === 0);

  readonly canDecideApplication = computed(() => {
    const application = this.detail();

    return (
      application !== null &&
      application.verification_status === 'pending' &&
      !!application.submitted_at &&
      application.submissions.length > 0
    );
  });

  ngOnInit(): void {
    this.loadQueue();
    this.loadOverview();
    this.loadUsers();
    this.loadOrganizations();
    this.loadDonations();
    this.loadRequests();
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

    const note = this.note().trim();

    if (note.length < 10 || note.length > 2000) {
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

    if (reviewNote.length < 10 || reviewNote.length > 2000) {
      this.decisionError.set('Review note must be between 10 and 2000 characters.');

      this.confirming.set(false);
      return;
    }

    this.decisionSubmitting.set(true);

    this.sessionBound(
      this.service.submitDecision(application.application_id, {
        decision,
        review_note: reviewNote,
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
    if (!this.ensureSession()) return;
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
