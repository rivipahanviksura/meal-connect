import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, ActivatedRoute, convertToParamMap } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { DonationDetailComponent } from './donation-detail';
import { routes } from '../../../app.routes';
import { NavigationSessionService } from '../../../core/services/navigation-session';
import { navigationAccessGuard } from '../../../core/guards/navigation-access.guard';

const sampleApiDonation = {
  donation_id: 42,
  organization_id: 9,
  title: 'Fresh Bakery Assortment',
  category: 'Bakery',
  description: 'Assorted sourdough loaves and pastries.',
  total_quantity: 50,
  allocated_quantity: 15,
  remaining_quantity: 35,
  quantity_unit: 'loaves',
  allergen_info: 'Gluten, Dairy',
  storage_instructions: 'Keep in cool dry place',
  prepared_at: '2026-12-01T08:00:00Z',
  available_from: '2026-12-01T09:00:00Z',
  pickup_deadline: '2026-12-01T18:00:00Z',
  pickup_address: '123 Main Street',
  pickup_city: 'Colombo',
  status: 'available',
  created_at: '2026-12-01T07:30:00Z',
  updated_at: '2026-12-01T09:00:00Z',
};

describe('DonationDetailComponent', () => {
  let fixture: ComponentFixture<DonationDetailComponent>;
  let component: DonationDetailComponent;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem('access_token', 'test-jwt-token');

    await TestBed.configureTestingModule({
      imports: [DonationDetailComponent],
      providers: [
        provideRouter(routes),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({ id: '42' }),
            },
          },
        },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(DonationDetailComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('should unwrap { data } response, attach Bearer token, and render donation details', () => {
    fixture.detectChanges();

    const req = httpMock.expectOne('/api/v1/donations/42');
    expect(req.request.method).toBe('GET');
    expect(req.request.headers.get('Authorization')).toBe('Bearer test-jwt-token');

    req.flush({ data: sampleApiDonation });
    fixture.detectChanges();

    const compiled: HTMLElement = fixture.nativeElement;
    expect(component.donation()?.donation_id).toBe(42);
    expect(component.donation()?.remaining_quantity).toBe(35);
    expect(compiled.textContent).toContain('Fresh Bakery Assortment');
    expect(compiled.textContent).toContain('35 loaves');
    expect(compiled.textContent).toContain('Gluten, Dairy');
    expect(compiled.textContent).not.toContain('Claim Donation for Pickup');
  });

  it('should render fallback message when allergen_info is null or empty', () => {
    fixture.detectChanges();

    const req = httpMock.expectOne('/api/v1/donations/42');
    req.flush({
      data: {
        ...sampleApiDonation,
        allergen_info: null,
        storage_instructions: null,
      },
    });
    fixture.detectChanges();

    const compiled: HTMLElement = fixture.nativeElement;
    expect(compiled.textContent).toContain('Allergen information not provided');
    expect(compiled.textContent).toContain('No storage instructions provided');
  });

  it('should show unavailable notice when status is expired', () => {
    fixture.detectChanges();

    const req = httpMock.expectOne('/api/v1/donations/42');
    req.flush({
      data: {
        ...sampleApiDonation,
        status: 'expired',
        remaining_quantity: 0,
      },
    });
    fixture.detectChanges();

    const compiled: HTMLElement = fixture.nativeElement;
    expect(component.isUnavailableOrExpired()).toBe(true);
    expect(compiled.textContent).toContain('expired');
  });

  it('should surface DEC-02 error details on 404/403 responses', () => {
    fixture.detectChanges();

    const req = httpMock.expectOne('/api/v1/donations/42');
    req.flush(
      {
        error: {
          code: 'DONATION_NOT_FOUND',
          message: 'Donation was not found.',
          fields: [],
        },
      },
      { status: 404, statusText: 'Not Found' }
    );
    fixture.detectChanges();

    const compiled: HTMLElement = fixture.nativeElement;
    expect(component.error()?.status).toBe(404);
    expect(compiled.textContent).toContain('Donation was not found.');
  });

  it('should redirect anonymous users to /login via navigationAccessGuard', () => {
    const sessionService = TestBed.inject(NavigationSessionService);
    sessionService.setAnonymous();

    const guardFn = navigationAccessGuard(['ngo_staff']);
    const result = TestBed.runInInjectionContext(() =>
      guardFn({} as never, {} as never)
    );

    expect(String(result)).toContain('/login');
  });
});
