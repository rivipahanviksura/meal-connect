import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { CreateDonation } from './create-donation';
import { NavigationSessionService } from '../../../core/services/navigation-session';
import type { NavigationAccount } from '../../../core/models/navigation-account';
import type { DonationData, DonationDetailData } from '../models/donation';

describe('CreateDonation – MEAL-92', () => {
  let fixture: ComponentFixture<CreateDonation>;
  let component: CreateDonation;
  let http: HttpTestingController;
  let session: NavigationSessionService;

  const approvedBusiness: NavigationAccount = {
    userId: 1,
    role: 'business_staff',
    isActive: true,
    accountStatus: 'active',
    organizationId: 4,
    organizationType: 'restaurant',
    membershipStatus: 'active',
    membershipRole: 'owner',
    membershipActive: true,
    verificationStatus: 'approved',
    applicationStatus: 'verified',
    canAccessOrganizationFeatures: true,
  };

  function donation(overrides: Partial<DonationData> = {}): DonationData {
    return {
      donation_id: 6,
      organization_id: 4,
      created_by_user_id: 1,
      title: 'Rice packets',
      category: 'prepared_meal',
      description: 'Prepared today',
      total_quantity: '50.00',
      allocated_quantity: '0.00',
      quantity_unit: 'portions',
      allergen_info: 'Contains soy',
      storage_instructions: 'Keep cool',
      prepared_at: '2026-11-15T06:30:00Z',
      available_from: '2026-11-15T08:00:00Z',
      pickup_deadline: '2026-11-15T11:00:00Z',
      pickup_address: 'Example address',
      pickup_city: 'Colombo',
      status: 'draft',
      created_at: '2026-11-15T02:00:00Z',
      updated_at: '2026-11-15T02:00:00Z',
      ...overrides,
    };
  }

  function detail(overrides: Partial<DonationDetailData> = {}): DonationDetailData {
    const { created_by_user_id: _createdByUserId, ...rest } = donation();

    return {
      ...rest,
      remaining_quantity: '50.00',
      ...overrides,
    };
  }

  function fillValidForm(): void {
    component.form.setValue({
      title: 'Rice packets',
      category: 'prepared_meal',
      description: 'Prepared today',
      totalQuantity: '50.00',
      quantityUnit: 'portions',
      preparedAt: '2026-11-15T06:30',
      availableFrom: '2026-11-15T08:00',
      pickupDeadline: '2099-11-15T11:00',
      pickupAddress: 'Example address',
      pickupCity: 'Colombo',
      storageInstructions: 'Keep cool',
      allergenInfo: 'Contains soy',
    });
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CreateDonation],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(CreateDonation);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    session = TestBed.inject(NavigationSessionService);
    session.establishSession(approvedBusiness, 'test-token', 1800);
    fixture.detectChanges();
  });

  afterEach(() => {
    session.clear();
    http.verify();
  });

  it('renders controls for every required donation field', () => {
    const element = fixture.nativeElement as HTMLElement;

    const expectedIds = [
      'donation-title',
      'donation-category',
      'donation-description',
      'donation-quantity',
      'donation-unit',
      'donation-prepared-at',
      'donation-available-from',
      'donation-pickup-deadline',
      'donation-pickup-address',
      'donation-pickup-city',
      'donation-storage',
      'donation-allergens',
    ];

    for (const id of expectedIds) {
      const control = element.querySelector(`#${id}`);
      const label = element.querySelector(`label[for="${id}"]`);

      expect(control, `missing control #${id}`).not.toBeNull();
      expect(label, `missing label for #${id}`).not.toBeNull();
    }

    expect(element.textContent).toContain('Asia/Colombo');
    expect(element.textContent).toContain('UTC+05:30');
  });

  it('marks required fields and sends no request until they are valid', () => {
    const element = fixture.nativeElement as HTMLElement;

    component.saveDraft();
    fixture.detectChanges();

    expect(component.form.invalid).toBe(true);
    expect(component.form.controls.title.touched).toBe(true);
    expect(component.form.controls.availableFrom.touched).toBe(true);
    expect(component.form.controls.pickupDeadline.touched).toBe(true);
    expect(component.isSubmitting()).toBe(false);

    http.expectNone({
      method: 'POST',
      url: '/api/v1/donations',
    });

    expect(element.querySelector('#title-error')?.textContent).toContain('Enter a donation title.');
    expect(element.querySelector('#donation-title')?.getAttribute('aria-invalid')).toBe('true');
    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'Please correct the highlighted fields',
    );
  });

  it('rejects zero quantity and a deadline before availability start', () => {
    fillValidForm();
    component.form.patchValue({
      totalQuantity: '0',
      availableFrom: '2099-11-15T12:00',
      pickupDeadline: '2099-11-15T11:00',
    });

    component.saveDraft();
    fixture.detectChanges();

    expect(component.form.controls.totalQuantity.hasError('quantity')).toBe(true);
    expect(component.form.hasError('deadlineOrder')).toBe(true);
    expect(component.fieldError('totalQuantity')).toContain('greater than 0');
    expect(component.fieldError('pickupDeadline')).toBe(
      'Pickup deadline must be after the availability start.',
    );

    http.expectNone({
      method: 'POST',
      url: '/api/v1/donations',
    });
  });

  it('rejects preparation after the pickup deadline', () => {
    fillValidForm();
    component.form.patchValue({
      preparedAt: '2099-11-15T12:00',
      pickupDeadline: '2099-11-15T11:00',
    });

    component.saveDraft();
    fixture.detectChanges();

    expect(component.form.hasError('preparedAfterDeadline')).toBe(true);
    expect(component.fieldError('preparedAt')).toBe(
      'Preparation time cannot be after the pickup deadline.',
    );

    http.expectNone({
      method: 'POST',
      url: '/api/v1/donations',
    });
  });

  it('saves a draft with the MEAL-62 payload and Colombo offsets', async () => {
    fillValidForm();

    component.saveDraft();

    const request = http.expectOne({
      method: 'POST',
      url: '/api/v1/donations',
    });

    expect(request.request.headers.get('Authorization')).toBe('Bearer test-token');

    expect(request.request.body).toEqual({
      status: 'draft',
      title: 'Rice packets',
      category: 'prepared_meal',
      description: 'Prepared today',
      total_quantity: '50.00',
      quantity_unit: 'portions',
      allergen_info: 'Contains soy',
      storage_instructions: 'Keep cool',
      prepared_at: '2026-11-15T06:30:00+05:30',
      available_from: '2026-11-15T08:00:00+05:30',
      pickup_deadline: '2099-11-15T11:00:00+05:30',
      pickup_address: 'Example address',
      pickup_city: 'Colombo',
    });

    request.flush({ data: donation() }, { status: 201, statusText: 'Created' });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.isSubmitting()).toBe(false);
    expect(component.savedDonation()?.donation_id).toBe(6);
    expect(component.published()).toBe(false);
    expect(component.form.enabled).toBe(true);
    expect(component.successMessage()).toContain('Draft saved successfully');
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[role="status"]')?.textContent,
    ).toContain('hidden from NGOs');
  });

  it('sends optional blank fields as null', () => {
    fillValidForm();
    component.form.patchValue({
      description: '   ',
      preparedAt: '',
      storageInstructions: '',
      allergenInfo: '',
    });

    component.saveDraft();

    const request = http.expectOne({
      method: 'POST',
      url: '/api/v1/donations',
    });

    expect(request.request.body).toEqual(
      expect.objectContaining({
        description: null,
        prepared_at: null,
        storage_instructions: null,
        allergen_info: null,
      }),
    );

    request.flush(
      { data: donation({ description: null, prepared_at: null }) },
      { status: 201, statusText: 'Created' },
    );
  });

  it('saves a draft then publishes it through the MEAL-226 endpoint', async () => {
    fillValidForm();

    component.publish();

    const createRequest = http.expectOne({
      method: 'POST',
      url: '/api/v1/donations',
    });

    expect(createRequest.request.body.status).toBe('draft');

    createRequest.flush({ data: donation() }, { status: 201, statusText: 'Created' });

    const publishRequest = await vi.waitFor(() =>
      http.expectOne({
        method: 'POST',
        url: '/api/v1/donations/6/publish',
      }),
    );

    expect(publishRequest.request.body).toEqual({});
    expect(publishRequest.request.headers.get('Authorization')).toBe('Bearer test-token');

    publishRequest.flush({
      data: donation({
        status: 'available',
        updated_at: '2026-11-15T02:10:00Z',
      }),
    });

    const detailRequest = await vi.waitFor(() =>
      http.expectOne({
        method: 'GET',
        url: '/api/v1/donations/6',
      }),
    );

    expect(detailRequest.request.headers.get('Authorization')).toBe('Bearer test-token');

    detailRequest.flush({
      data: detail({
        status: 'available',
        updated_at: '2026-11-15T02:10:00Z',
      }),
    });

    await vi.waitFor(() => expect(component.isSubmitting()).toBe(false));
    fixture.detectChanges();

    expect(component.published()).toBe(true);
    expect(component.savedDonation()?.status).toBe('available');
    expect(component.form.disabled).toBe(true);
    expect(component.isSubmitting()).toBe(false);
    expect(component.successMessage()).toContain('published successfully');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('available');
  });

  it('reuses a saved draft and does not create a duplicate on publish', async () => {
    fillValidForm();

    component.saveDraft();
    http
      .expectOne({
        method: 'POST',
        url: '/api/v1/donations',
      })
      .flush({ data: donation() }, { status: 201, statusText: 'Created' });
    await fixture.whenStable();
    fixture.detectChanges();

    component.form.controls.title.setValue('Updated rice packets');
    // User edits mark the reactive form dirty; mirror that interaction.
    component.form.controls.title.markAsDirty();
    component.publish();

    const updateRequest = http.expectOne({
      method: 'PATCH',
      url: '/api/v1/donations/6',
    });

    expect(updateRequest.request.body.title).toBe('Updated rice packets');
    expect(updateRequest.request.body).not.toHaveProperty('status');

    updateRequest.flush({
      data: donation({ title: 'Updated rice packets' }),
    });

    const publishRequest = await vi.waitFor(() =>
      http.expectOne({
        method: 'POST',
        url: '/api/v1/donations/6/publish',
      }),
    );

    publishRequest.flush({
      data: donation({
        title: 'Updated rice packets',
        status: 'available',
      }),
    });

    const detailRequest = await vi.waitFor(() =>
      http.expectOne({
        method: 'GET',
        url: '/api/v1/donations/6',
      }),
    );

    detailRequest.flush({
      data: detail({
        title: 'Updated rice packets',
        status: 'available',
      }),
    });

    await fixture.whenStable();

    expect(component.published()).toBe(true);
    expect(component.savedDonation()?.title).toBe('Updated rice packets');
  });

  it('refreshes the published donation from the detail endpoint', async () => {
    fillValidForm();

    component.publish();
    http
      .expectOne({
        method: 'POST',
        url: '/api/v1/donations',
      })
      .flush({ data: donation() }, { status: 201, statusText: 'Created' });

    const publishRequest = await vi.waitFor(() =>
      http.expectOne({
        method: 'POST',
        url: '/api/v1/donations/6/publish',
      }),
    );

    publishRequest.flush({ data: donation({ status: 'available' }) });

    const detailRequest = await vi.waitFor(() =>
      http.expectOne({
        method: 'GET',
        url: '/api/v1/donations/6',
      }),
    );

    detailRequest.flush({
      data: detail({
        status: 'available',
        updated_at: '2026-11-15T03:00:00Z',
        remaining_quantity: '50.00',
      }),
    });

    await vi.waitFor(() => expect(component.isSubmitting()).toBe(false));
    fixture.detectChanges();

    expect(component.savedDonation()?.status).toBe('available');
    expect(component.savedDonation()?.updated_at).toBe('2026-11-15T03:00:00Z');
    expect(component.isSubmitting()).toBe(false);
  });

  it('keeps the publish result when the detail refresh fails', async () => {
    fillValidForm();

    component.publish();
    http
      .expectOne({
        method: 'POST',
        url: '/api/v1/donations',
      })
      .flush({ data: donation() }, { status: 201, statusText: 'Created' });

    const publishRequest = await vi.waitFor(() =>
      http.expectOne({
        method: 'POST',
        url: '/api/v1/donations/6/publish',
      }),
    );

    publishRequest.flush({ data: donation({ status: 'available' }) });

    const detailRequest = await vi.waitFor(() =>
      http.expectOne({
        method: 'GET',
        url: '/api/v1/donations/6',
      }),
    );

    detailRequest.flush(
      {
        error: {
          code: 'NOT_FOUND',
          message: 'Donation not found.',
          fields: [],
        },
      },
      { status: 404, statusText: 'Not Found' },
    );

    await vi.waitFor(() => expect(component.isSubmitting()).toBe(false));
    fixture.detectChanges();

    expect(component.published()).toBe(true);
    expect(component.savedDonation()?.status).toBe('available');
    expect(component.errorMessage()).toBeNull();
    expect(component.successMessage()).toContain('published successfully');
    expect(component.isSubmitting()).toBe(false);
  });

  it('disables publishing when the saved donation is no longer a draft', () => {
    fillValidForm();
    component.savedDonation.set(donation({ status: 'available' }));
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const publishButton = element.querySelector<HTMLButtonElement>(
      '.create-donation__actions .primary-action',
    );

    expect(component.canPublishSavedDraft()).toBe(false);
    expect(publishButton?.disabled).toBe(true);

    component.publish();

    http.expectNone({
      method: 'POST',
      url: '/api/v1/donations',
    });
    http.expectNone({
      method: 'POST',
      url: '/api/v1/donations/6/publish',
    });
  });

  it('shows backend field validation errors on the matching controls', async () => {
    fillValidForm();

    component.saveDraft();

    http
      .expectOne({
        method: 'POST',
        url: '/api/v1/donations',
      })
      .flush(
        {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Please correct the invalid request fields.',
            fields: [
              {
                field: 'pickup_deadline',
                message: 'Pickup deadline must be after available from.',
                code: 'value_error',
              },
              {
                field: 'allergen_info',
                message: 'Check the allergen information.',
                code: 'value_error',
              },
            ],
          },
        },
        { status: 422, statusText: 'Unprocessable Entity' },
      );

    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.isSubmitting()).toBe(false);
    expect(component.form.controls.pickupDeadline.getError('server')).toBe(
      'Pickup deadline must be after available from.',
    );
    expect(component.form.controls.allergenInfo.getError('server')).toBe(
      'Check the allergen information.',
    );
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('#pickupDeadline-error')?.textContent,
    ).toContain('Pickup deadline must be after available from.');
    expect(
      (fixture.nativeElement as HTMLElement)
        .querySelector('#donation-pickup-deadline')
        ?.getAttribute('aria-invalid'),
    ).toBe('true');
    expect(
      (fixture.nativeElement as HTMLElement)
        .querySelector('#donation-allergens')
        ?.getAttribute('aria-describedby'),
    ).toBe('allergen-hint allergenInfo-error');
    expect(component.errorMessage()).toBe('Please correct the invalid request fields.');
  });

  it('shows publish errors and allows retrying the saved draft', async () => {
    fillValidForm();

    component.publish();
    http
      .expectOne({
        method: 'POST',
        url: '/api/v1/donations',
      })
      .flush({ data: donation() }, { status: 201, statusText: 'Created' });

    const publishRequest = await vi.waitFor(() =>
      http.expectOne({
        method: 'POST',
        url: '/api/v1/donations/6/publish',
      }),
    );

    publishRequest.flush(
      {
        error: {
          code: 'DONATION_EXPIRED',
          message: 'An expired donation cannot be published.',
          fields: [],
        },
      },
      { status: 409, statusText: 'Conflict' },
    );

    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.published()).toBe(false);
    expect(component.savedDonation()?.status).toBe('draft');
    expect(component.form.enabled).toBe(true);
    expect(component.isSubmitting()).toBe(false);
    expect(component.errorMessage()).toContain('Draft #6 is saved, but publishing failed.');
    expect(component.errorMessage()).toContain('An expired donation cannot be published.');
  });

  it('does not attempt to publish a listing whose deadline already passed', () => {
    fillValidForm();
    component.form.patchValue({
      preparedAt: '2020-01-01T06:30',
      availableFrom: '2020-01-01T08:00',
      pickupDeadline: '2020-01-01T11:00',
    });

    component.publish();

    http.expectNone({
      method: 'POST',
      url: '/api/v1/donations',
    });
    http.expectNone({
      method: 'POST',
      url: '/api/v1/donations/6/publish',
    });

    expect(component.isSubmitting()).toBe(false);
    expect(component.errorMessage()).toContain('The pickup deadline has passed.');
    expect(component.errorMessage()).toContain('You can still save this listing as a draft.');
  });

  it('prevents repeated submissions while a request is in progress', () => {
    fillValidForm();

    component.saveDraft();
    component.saveDraft();
    component.publish();

    const requests = http.match({
      method: 'POST',
      url: '/api/v1/donations',
    });

    expect(requests.length).toBe(1);
    expect(component.isSubmitting()).toBe(true);
    expect(component.activeAction()).toBe('draft');

    requests[0].flush({ data: donation() }, { status: 201, statusText: 'Created' });
  });

  it('clears backend errors when the user edits the field', async () => {
    fillValidForm();

    component.saveDraft();
    http
      .expectOne({
        method: 'POST',
        url: '/api/v1/donations',
      })
      .flush(
        {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Please correct the invalid request fields.',
            fields: [
              {
                field: 'title',
                message: 'Use a different title.',
                code: 'value_error',
              },
            ],
          },
        },
        { status: 422, statusText: 'Unprocessable Entity' },
      );

    await fixture.whenStable();

    expect(component.form.controls.title.hasError('server')).toBe(true);

    component.form.controls.title.setValue('A different title');

    expect(component.form.controls.title.hasError('server')).toBe(false);
  });
});
