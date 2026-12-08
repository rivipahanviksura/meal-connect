import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { AdminDashboardComponent } from './admin-dashboard.component';

describe('AdminDashboardComponent', () => {
  let fixture: ComponentFixture<AdminDashboardComponent>;
  let component: AdminDashboardComponent;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AdminDashboardComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(AdminDashboardComponent);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
  });

  it('loads pending applications and filters by search', () => {
    fixture.detectChanges();
    httpMock.expectOne((r) => r.url === '/api/v1/admin/organization-applications').flush({
      data: [
        { application_id: 1, organization_id: 10, organization_name: 'Sunrise Bakery', organization_type: 'bakery', registration_number: 'R1', submitted_at: '2026-12-01', verification_status: 'pending' },
        { application_id: 2, organization_id: 20, organization_name: 'Hope NGO', organization_type: 'ngo', registration_number: 'R2', submitted_at: '2026-12-01', verification_status: 'pending' },
      ],
      pagination: { page: 1, page_size: 20, total_items: 2, total_pages: 1 },
    });

    component.search.set('Sunrise');
    expect(component.filteredApps().length).toBe(1);
    httpMock.verify();
  });

  it('validates review note length and submits decision', () => {
    fixture.detectChanges();
    httpMock.expectOne((r) => r.url === '/api/v1/admin/organization-applications').flush({
      data: [],
      pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
    });

    component.detail.set({
      application_id: 1, organization_id: 10, name: 'Sunrise Bakery', organization_type: 'bakery',
      registration_number: 'R1', contact_email: 'a@b.com', address_line: '1 Main', city: 'Colombo',
      verification_status: 'pending', documents: [], reviews: [], status_history: [],
    });

    component.note.set('short');
    component.prepareDecision();
    expect(component.error()).toContain('10 and 2000');

    component.note.set('Verified all registration documents accurately.');
    component.prepareDecision();
    expect(component.confirming()).toBe(true);

    component.submitDecision();
    const post = httpMock.expectOne('/api/v1/admin/organization-applications/1/decision');
    expect(post.request.body).toEqual({ decision: 'approved', review_note: 'Verified all registration documents accurately.' });
    post.flush({ data: {} });

    httpMock.expectOne((r) => r.url === '/api/v1/admin/organization-applications').flush({ data: [], pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 } });
    httpMock.expectOne('/api/v1/admin/organization-applications/1').flush({ data: component.detail() });
    httpMock.verify();
  });
});
