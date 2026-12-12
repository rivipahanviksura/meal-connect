import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, ActivatedRoute, convertToParamMap } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { BehaviorSubject } from 'rxjs';
import { DonationDetailComponent } from './donation-detail';
import { routes } from '../../../app.routes';
import { NavigationSessionService } from '../../../core/services/navigation-session';
import { navigationAccessGuard } from '../../../core/guards/navigation-access.guard';
import type { NavigationAccount } from '../../../core/models/navigation-account';

const sampleAccount: NavigationAccount = {
  userId: 101,
  role: 'ngo_staff',
  isActive: true,
  accountStatus: 'active',
  organizationId: 7,
  organizationType: 'ngo',
  membershipStatus: 'active',
  membershipRole: 'coordinator',
  membershipActive: true,
  verificationStatus: 'approved',
  applicationStatus: 'verified',
  canAccessOrganizationFeatures: true,
};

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
  prepared_at: '2026-12-04T08:00:00Z',
  available_from: '2026-12-04T09:00:00Z',
  pickup_deadline: '2099-12-04T18:00:00Z',
  pickup_address: '123 Main Street',
  pickup_city: 'Colombo',
  status: 'available',
  created_at: '2026-12-04T07:30:00Z',
  updated_at: '2026-12-04T09:00:00Z',
};

describe('DonationDetailComponent', () => {
  let fixture: ComponentFixture<DonationDetailComponent>;
  let component: DonationDetailComponent;
  let httpMock: HttpTestingController;
  let sessionService: NavigationSessionService;
  let paramMap$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  beforeEach(async () => {
    paramMap$ = new BehaviorSubject(convertToParamMap({ id: '42' }));

    await TestBed.configureTestingModule({
      imports: [DonationDetailComponent],
      providers: [
        provideRouter(routes),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: paramMap$.asObservable(),
            snapshot: {
              get paramMap() {
                return paramMap$.value;
              },
            },
          },
        },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    sessionService = TestBed.inject(NavigationSessionService);
    sessionService.establishSession(sampleAccount, 'test-jwt-token', 3600);

    fixture = TestBed.createComponent(DonationDetailComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    httpMock.verify();
    sessionService.clear();
  });

  it('should unwrap { data } response, attach Bearer token from NavigationSessionService, and render donation details', () => {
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

  it('should parse decimal string quantities accurately', () => {
    fixture.detectChanges();

    const req = httpMock.expectOne('/api/v1/donations/42');
    req.flush({
      data: {
        ...sampleApiDonation,
        total_quantity: '25.5',
        allocated_quantity: '10.25',
        remaining_quantity: '15.25',
      },
    });
    fixture.detectChanges();

    expect(component.donation()?.total_quantity).toBe(25.5);
    expect(component.donation()?.allocated_quantity).toBe(10.25);
    expect(component.donation()?.remaining_quantity).toBe(15.25);
  });

  it('should render fallback message when allergen_info or storage_instructions is null', () => {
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

  it.each(['expired', 'fully_allocated', 'collected', 'cancelled'])(
    'should show unavailable notice when status is %s',
    (statusValue) => {
      fixture.detectChanges();

      const req = httpMock.expectOne('/api/v1/donations/42');
      req.flush({
        data: {
          ...sampleApiDonation,
          status: statusValue,
          remaining_quantity: statusValue === 'collected' ? 0 : 10,
        },
      });
      fixture.detectChanges();

      const compiled: HTMLElement = fixture.nativeElement;
      expect(component.isUnavailableOrExpired()).toBe(true);
      expect(compiled.textContent).toContain(statusValue);
    }
  );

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

  it('should clear session and surface 401 error on unauthorized response', () => {
    fixture.detectChanges();

    const req = httpMock.expectOne('/api/v1/donations/42');
    req.flush(
      {
        error: {
          code: 'AUTH_REQUIRED',
          message: 'Session expired.',
          fields: [],
        },
      },
      { status: 401, statusText: 'Unauthorized' }
    );
    fixture.detectChanges();

    expect(component.error()?.status).toBe(401);
    expect(sessionService.accessToken()).toBeNull();
    expect(sessionService.session().status).toBe('anonymous');
  });

  it('should clear stale donation data when route id changes and cancel outdated request', () => {
    fixture.detectChanges();
    const firstReq = httpMock.expectOne('/api/v1/donations/42');
    firstReq.flush({ data: sampleApiDonation });
    fixture.detectChanges();
    expect(component.donation()?.donation_id).toBe(42);

    paramMap$.next(convertToParamMap({ id: '99' }));
    fixture.detectChanges();

    expect(component.donation()).toBeNull();
    expect(component.loading()).toBe(true);

    const secondReq = httpMock.expectOne('/api/v1/donations/99');
    secondReq.flush({
      data: {
        ...sampleApiDonation,
        donation_id: 99,
        title: 'Second Donation',
      },
    });
    fixture.detectChanges();

    expect(component.donation()?.donation_id).toBe(99);
    expect(component.donation()?.title).toBe('Second Donation');
  });

  it('should redirect anonymous users to /login via navigationAccessGuard', () => {
    sessionService.setAnonymous();

    const guardFn = navigationAccessGuard(['ngo_staff']);
    const result = TestBed.runInInjectionContext(() =>
      guardFn({} as never, {} as never)
    );

    expect(String(result)).toContain('/login');
  });

  it('should render pickup_deadline, available_from, and prepared_at in Sri Lanka time (Asia/Colombo)', () => {
    fixture.detectChanges();

    const req = httpMock.expectOne('/api/v1/donations/42');
    req.flush({
      data: {
        ...sampleApiDonation,
        prepared_at: '2026-12-04T08:00:00Z',
        available_from: '2026-12-04T09:00:00Z',
        pickup_deadline: '2099-12-04T18:00:00Z',
      },
    });
    fixture.detectChanges();

    const compiled: HTMLElement = fixture.nativeElement;
    const normalizedText = (compiled.textContent ?? '').replace(/\s+/g, ' ');

    expect(normalizedText).toContain('11:30:00 PM');
    expect(normalizedText).not.toContain('6:00:00 PM');
    expect(normalizedText).toContain('2:30:00 PM');
    expect(normalizedText).toContain('1:30:00 PM');
  });

  it('should resolve Back to Listings route and label for NGO, Restaurant, and fallback roles', () => {
    sessionService.establishSession(sampleAccount, 'ngo-token', 3600);
    fixture.detectChanges();
    const req1 = httpMock.expectOne('/api/v1/donations/42');
    req1.flush({ data: sampleApiDonation });
    expect(component.listingsRoute()).toEqual(['/ngo/donations']);
    expect(component.listingsLabel()).toBe('Back to Listings');

    sessionService.establishSession(
      { ...sampleAccount, role: 'business_staff', organizationType: 'restaurant' },
      'biz-token',
      3600
    );
    expect(component.listingsRoute()).toEqual(['/restaurant/donations']);
    expect(component.listingsLabel()).toBe('Back to Listings');

    sessionService.setAnonymous();
    expect(component.listingsRoute()).toEqual(['/']);
    expect(component.listingsLabel()).toBe('Back to Home (Fallback)');
  });
});
