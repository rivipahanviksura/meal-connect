import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AdminApplicationDetail,
  AdminApplicationQueueItem,
  AdminDecisionType,
  AdminOrgType,
  AdminSimpleRecord,
  AdminTabKey,
  AdminVerificationStatus,
} from './models/admin-dashboard.models';
import { AdminDashboardService } from './services/admin-dashboard.service';

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [FormsModule],
  template: `
    <section class="admin-dashboard">
      <header class="header">
        <h1>Administrator Management Dashboard</h1>
        <nav role="tablist">
          @for (tab of tabs; track tab) {
            <button type="button" [attr.aria-selected]="activeTab() === tab" (click)="activeTab.set(tab)">
              {{ tab }}
            </button>
          }
        </nav>
      </header>

      @if (feedback()) { <p class="status-ok" role="status">{{ feedback() }}</p> }
      @if (error()) { <p class="status-err" role="alert">{{ error() }}</p> }

      @if (activeTab() === 'organizations') {
        <div class="filters">
          <input type="search" placeholder="Search organization..." [ngModel]="search()" (ngModelChange)="search.set($event)" />
          <select [ngModel]="statusFilter()" (ngModelChange)="statusFilter.set($event); loadQueue()">
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="suspended">Suspended</option>
          </select>
          <select [ngModel]="typeFilter()" (ngModelChange)="typeFilter.set($event); loadQueue()">
            <option value="">All Types</option>
            <option value="restaurant">Restaurant</option>
            <option value="bakery">Bakery</option>
            <option value="ngo">NGO</option>
          </select>
        </div>

        @if (loading()) {
          <p>Loading applications...</p>
        } @else if (filteredApps().length === 0) {
          <p>No applications found.</p>
        } @else {
          <table>
            <thead>
              <tr><th>ID</th><th>Name</th><th>Type</th><th>Status</th><th>Action</th></tr>
            </thead>
            <tbody>
              @for (app of filteredApps(); track app.application_id) {
                <tr>
                  <td>{{ app.application_id }}</td>
                  <td>{{ app.organization_name }}</td>
                  <td>{{ app.organization_type }}</td>
                  <td>{{ app.verification_status }}</td>
                  <td><button type="button" (click)="openDetail(app.application_id)">Review</button></td>
                </tr>
              }
            </tbody>
          </table>
        }

        @if (detail(); as d) {
          <aside class="drawer">
            <h2>{{ d.name }} (#{{ d.application_id }})</h2>
            <p>{{ d.contact_email }} | {{ d.address_line }}, {{ d.city }}</p>

            <h3>Documents</h3>
            @for (doc of d.documents; track doc.document_id) {
              <div>
                {{ doc.original_filename }} ({{ doc.review_status }})
                <button type="button" (click)="download(d.application_id, doc.document_id, doc.original_filename)">Download</button>
              </div>
            }

            <h3>Decision</h3>
            <select [ngModel]="decision()" (ngModelChange)="decision.set($event)">
              <option value="approved">Approve</option>
              <option value="request_corrections">Request Corrections</option>
              <option value="rejected">Reject</option>
            </select>
            <textarea rows="3" placeholder="Review note (10-2000 chars)" [ngModel]="note()" (ngModelChange)="note.set($event)"></textarea>

            @if (!confirming()) {
              <button type="button" (click)="prepareDecision()">Review & Confirm</button>
            } @else {
              <div>
                <span>Confirm {{ decision() }}?</span>
                <button type="button" (click)="submitDecision()">Confirm</button>
                <button type="button" (click)="confirming.set(false)">Cancel</button>
              </div>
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
        @for (item of accounts(); track item.id) {
          <div class="row">
            <span>{{ item.title }} - {{ item.subtitle }} [{{ item.status }}]</span>
            <button type="button" (click)="toggleStatus(accounts, item.id, item.status === 'active' ? 'suspended' : 'active')">
              {{ item.status === 'active' ? 'Suspend' : 'Activate' }}
            </button>
          </div>
        }
      }

      @if (activeTab() === 'donations') {
        @for (item of donations(); track item.id) {
          <div class="row">
            <span>{{ item.title }} - {{ item.subtitle }} [{{ item.status }}]</span>
            <button type="button" (click)="toggleStatus(donations, item.id, 'flagged')">Flag</button>
          </div>
        }
      }

      @if (activeTab() === 'requests') {
        @for (item of requests(); track item.id) {
          <div class="row">
            <span>{{ item.title }} - {{ item.subtitle }} [{{ item.status }}]</span>
            <button type="button" (click)="toggleStatus(requests, item.id, 'approved')">Approve</button>
            <button type="button" (click)="toggleStatus(requests, item.id, 'rejected')">Reject</button>
          </div>
        }
      }
    </section>
  `,
  styles: [`
    .admin-dashboard { padding: 1rem; display: flex; flex-direction: column; gap: 1rem; }
    .header, .filters, .row { display: flex; gap: 0.75rem; align-items: center; flex-wrap: wrap; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border-bottom: 1px solid #ddd; padding: 0.5rem; text-align: left; }
    .drawer { border: 1px solid #ccc; padding: 1rem; border-radius: 6px; display: flex; flex-direction: column; gap: 0.5rem; }
    .status-ok { color: #166534; }
    .status-err { color: #b91c1c; }
  `],
})
export class AdminDashboardComponent implements OnInit {
  private readonly service = inject(AdminDashboardService);

  readonly tabs: AdminTabKey[] = ['organizations', 'accounts', 'donations', 'requests'];
  readonly activeTab = signal<AdminTabKey>('organizations');
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly feedback = signal<string | null>(null);

  readonly apps = signal<AdminApplicationQueueItem[]>([]);
  readonly detail = signal<AdminApplicationDetail | null>(null);
  readonly accounts = signal<AdminSimpleRecord[]>([]);
  readonly donations = signal<AdminSimpleRecord[]>([]);
  readonly requests = signal<AdminSimpleRecord[]>([]);

  readonly search = signal('');
  readonly statusFilter = signal<AdminVerificationStatus>('pending');
  readonly typeFilter = signal<AdminOrgType | ''>('');

  readonly decision = signal<AdminDecisionType>('approved');
  readonly note = signal('');
  readonly confirming = signal(false);

  readonly filteredApps = computed(() => {
    const q = this.search().trim().toLowerCase();
    return q
      ? this.apps().filter((a) => a.organization_name.toLowerCase().includes(q) || String(a.application_id).includes(q))
      : this.apps();
  });

  ngOnInit(): void {
    this.loadQueue();
    this.service.getAccounts().subscribe((v) => this.accounts.set(v));
    this.service.getDonations().subscribe((v) => this.donations.set(v));
    this.service.getRequests().subscribe((v) => this.requests.set(v));
  }

  loadQueue(): void {
    this.loading.set(true);
    this.error.set(null);
    this.service.getApplications(this.statusFilter(), this.typeFilter()).subscribe({
      next: (rows) => { this.apps.set(rows); this.loading.set(false); },
      error: (err: Error) => { this.error.set(err.message); this.loading.set(false); },
    });
  }

  openDetail(id: number): void {
    this.confirming.set(false);
    this.note.set('');
    this.service.getApplicationDetail(id).subscribe({
      next: (d) => this.detail.set(d),
      error: (err: Error) => this.error.set(err.message),
    });
  }

  prepareDecision(): void {
    const len = this.note().trim().length;
    if (len < 10 || len > 2000) {
      this.error.set('Review note must be between 10 and 2000 characters.');
      return;
    }
    this.error.set(null);
    this.confirming.set(true);
  }

  submitDecision(): void {
    const current = this.detail();
    if (!current) return;

    this.service.submitDecision(current.application_id, { decision: this.decision(), review_note: this.note() }).subscribe({
      next: () => {
        this.confirming.set(false);
        this.note.set('');
        this.feedback.set(`Application #${current.application_id} updated.`);
        this.loadQueue();
        this.openDetail(current.application_id);
      },
      error: (err: Error) => this.error.set(err.message),
    });
  }

  download(appId: number, docId: number, filename: string): void {
    this.service.downloadDocument(appId, docId).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
      },
      error: (err: Error) => this.error.set(err.message),
    });
  }

  toggleStatus(target: typeof this.accounts, id: string, nextStatus: string): void {
    target.update((list) => list.map((item) => (item.id === id ? { ...item, status: nextStatus } : item)));
    this.feedback.set(`Record ${id} updated to ${nextStatus}.`);
  }
}
