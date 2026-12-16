import { provideRouter } from '@angular/router';

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';

import { NavigationSessionService } from '../../../core/services/navigation-session';
import { DonationApi } from '../services/donation-api';
import type { Donation } from '../models/donation';
import { CreateDonation } from './create-donation';

describe('CreateDonation', () => {
  let fixture: ComponentFixture<CreateDonation>;
  let component: CreateDonation;
  let session: NavigationSessionService;

  let api: {
    createDraft: ReturnType<typeof vi.fn>;
    publish: ReturnType<typeof vi.fn>;
  };

  const draftDonation: Donation = {
    donation_id: 42,
    organization_id: 20,
    title: 'Vegetable rice packets',
    category: 'prepared_meals',
    description: null,
    total_quantity: 25,
    allocated_quantity: 0,
    quantity_unit: 'portions',
    allergen_info: null,
    storage_instructions: null,
    prepared_at: null,
    available_from: '2027-01-02T04:30:00.000Z',
    pickup_deadline: '2027-01-03T04:30:00.000Z',
    pickup_address: 'Main Street',
    pickup_city: 'Colombo',
    status: 'draft',
  };

  const publishedDonation: Donation = {
    ...draftDonation,
    status: 'available',
  };

  function establishSession(
    userId = 1,
    organizationId = 20,
    token = 'test-access-token',
  ): void {
    session.establishSession(
      {
        userId,
        role: 'business_staff',
        isActive: true,
        organizationId,
        organizationType: 'restaurant',
        canAccessOrganizationFeatures: true,
        membershipStatus: 'active',
        membershipActive: true,
        verificationStatus: 'approved',
        applicationStatus: 'verified',
      },
      token,
      1800,
    );
  }

  function setValidForm(): void {
    component.form.setValue({
      title: 'Vegetable rice packets',
      category: 'prepared_meals',
      description: '',
      total_quantity: 25,
      quantity_unit: 'portions',
      available_from: '2027-01-02T10:00',
      pickup_deadline: '2027-01-03T10:00',
      pickup_address: 'Main Street',
      pickup_city: 'Colombo',
      prepared_at: '',
      storage_instructions: '',
      allergen_info: '',
    });
  }

  beforeEach(async () => {
    vi.useFakeTimers();

    vi.setSystemTime(
      new Date('2027-01-01T00:00:00.000Z'),
    );

    api = {
      createDraft: vi.fn(),
      publish: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [CreateDonation],
      providers: [
        provideRouter([]),
        {
          provide: DonationApi,
          useValue: api,
        },
      ],
    }).compileComponents();

    session = TestBed.inject(
      NavigationSessionService,
    );

    establishSession();

    fixture = TestBed.createComponent(
      CreateDonation,
    );

    component = fixture.componentInstance;

    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    session.clear();
    vi.useRealTimers();
  });

  it.each(['restaurant', 'bakery'] as const)(
    'allows verified %s to create donations',
    (organizationType) => {
      session.setAuthenticatedAccount({
        ...session.account()!,
        organizationType,
      });

      fixture.detectChanges();
      setValidForm();

      api.createDraft.mockReturnValue(
        of({ data: draftDonation }),
      );

      expect(component.canCreateDonation()).toBe(true);

      component.saveDraft();

      expect(api.createDraft).toHaveBeenCalledTimes(1);
    },
  );

  it.each(['restaurant', 'bakery'] as const)(
    'denies unverified %s donation creation',
    (organizationType) => {
      setValidForm();

      session.setAuthenticatedAccount({
        ...session.account()!,
        organizationType,
        verificationStatus: 'pending',
        applicationStatus: 'pending_verification',
        canAccessOrganizationFeatures: false,
      });

      expect(component.canCreateDonation()).toBe(false);

      component.saveDraft();

      expect(api.createDraft).not.toHaveBeenCalled();

      fixture.detectChanges();

      const button = fixture.nativeElement.querySelector(
        'button[type="submit"]',
      ) as HTMLButtonElement | null;

      expect(button).not.toBeNull();
      expect(button?.disabled).toBe(true);
    },
  );

  it('denies NGO donation creation', () => {
    setValidForm();

    session.setAuthenticatedAccount({
      ...session.account()!,
      role: 'ngo_staff',
      organizationType: 'ngo',
    });

    component.saveDraft();

    expect(component.canCreateDonation()).toBe(false);
    expect(api.createDraft).not.toHaveBeenCalled();
  });

  it('denies admin donation creation', () => {
    setValidForm();

    session.setAuthenticatedAccount({
      userId: 1,
      role: 'admin',
      isActive: true,
      accountStatus: 'active',
    });

    component.saveDraft();

    expect(component.canCreateDonation()).toBe(false);
    expect(api.createDraft).not.toHaveBeenCalled();
  });

  it('blocks publication after permission revocation', () => {
    component.donation.set(draftDonation);

    expect(component.canPublish()).toBe(true);

    session.setAuthenticatedAccount({
      ...session.account()!,
      verificationStatus: 'rejected',
      applicationStatus: 'rejected',
      canAccessOrganizationFeatures: false,
    });

    expect(component.canPublish()).toBe(false);

    component.publish();

    expect(api.publish).not.toHaveBeenCalled();
  });

  it('reacts to account context changes', () => {
    const original = session.account()!;

    expect(component.canCreateDonation()).toBe(true);

    session.setAuthenticatedAccount({
      ...original,
      membershipActive: false,
    });

    expect(component.canCreateDonation()).toBe(false);

    session.setAuthenticatedAccount(original);

    expect(component.canCreateDonation()).toBe(true);

    session.clear();

    expect(component.canCreateDonation()).toBe(false);
  });

  it('should create the component', () => {
    expect(component).toBeTruthy();
  });

  it('contains all required donation controls', () => {
    expect(Object.keys(component.form.controls)).toEqual([
      'title',
      'category',
      'description',
      'total_quantity',
      'quantity_unit',
      'available_from',
      'pickup_deadline',
      'pickup_address',
      'pickup_city',
      'prepared_at',
      'storage_instructions',
      'allergen_info',
    ]);
  });

  it('does not submit an empty form', () => {
    component.saveDraft();

    expect(component.form.invalid).toBe(true);

    expect(api.createDraft).not.toHaveBeenCalled();
  });

  it('marks required fields accessibly', () => {
    const requiredFields = [
      'title',
      'category',
      'total_quantity',
      'quantity_unit',
      'available_from',
      'pickup_deadline',
      'pickup_address',
      'pickup_city',
    ];

    for (const field of requiredFields) {
      const input = fixture.nativeElement.querySelector(
        `#${field}`,
      );

      expect(input).not.toBeNull();

      expect(
        input.hasAttribute('required'),
      ).toBe(true);

      expect(
        input.getAttribute('aria-describedby'),
      ).toContain(`${field}-help`);

      expect(
        fixture.nativeElement.querySelector(
          `#${field}-help`,
        ),
      ).not.toBeNull();
    }
  });

  it('associates optional fields with their guidance', () => {
    const optionalFields = [
      'description',
      'prepared_at',
      'storage_instructions',
      'allergen_info',
    ];

    for (const field of optionalFields) {
      const input = fixture.nativeElement.querySelector(
        `#${field}`,
      );

      expect(input).not.toBeNull();

      expect(
        input.hasAttribute('required'),
      ).toBe(false);

      expect(
        input.getAttribute('aria-describedby'),
      ).toContain(`${field}-help`);
    }
  });

  it('associates validation errors with inputs', () => {
    component.saveDraft();
    fixture.detectChanges();

    const title = fixture.nativeElement.querySelector(
      '#title',
    );

    expect(
      title.getAttribute('aria-invalid'),
    ).toBe('true');

    expect(
      title.getAttribute('aria-describedby'),
    ).toContain('title-error');

    expect(
      fixture.nativeElement.querySelector(
        '#title-error',
      ).textContent,
    ).toContain('Enter a donation title');
  });

  it('does not duplicate required and whitespace errors', () => {
    const title = component.form.controls.title;

    title.setValue('');

    expect(title.hasError('required')).toBe(true);

    expect(title.hasError('whitespace')).toBe(false);
  });

  it('rejects whitespace-only required values', () => {
    setValidForm();

    component.form.controls.title.setValue('   ');
    component.form.controls.pickup_address.setValue('   ');
    component.form.controls.pickup_city.setValue('   ');

    component.saveDraft();

    expect(component.form.invalid).toBe(true);

    expect(
      component.form.controls.title.hasError(
        'whitespace',
      ),
    ).toBe(true);

    expect(
      component.form.controls.pickup_address.hasError(
        'whitespace',
      ),
    ).toBe(true);

    expect(
      component.form.controls.pickup_city.hasError(
        'whitespace',
      ),
    ).toBe(true);

    expect(api.createDraft).not.toHaveBeenCalled();
  });

  it('rejects unknown food categories', () => {
    setValidForm();

    component.form.controls.category.setValue(
      'invalid_category',
    );

    component.saveDraft();

    expect(
      component.form.controls.category.hasError(
        'invalidOption',
      ),
    ).toBe(true);

    expect(api.createDraft).not.toHaveBeenCalled();
  });

  it('rejects unknown quantity units', () => {
    setValidForm();

    component.form.controls.quantity_unit.setValue(
      'invalid_unit',
    );

    component.saveDraft();

    expect(
      component.form.controls.quantity_unit.hasError(
        'invalidOption',
      ),
    ).toBe(true);

    expect(api.createDraft).not.toHaveBeenCalled();
  });

  it.each([0, -1, 0.001, 1.234, 10000000000])(
    'rejects invalid quantity %s',
    quantity => {
      setValidForm();

      component.form.controls.total_quantity.setValue(
        quantity,
      );

      component.saveDraft();

      expect(component.form.invalid).toBe(true);

      expect(api.createDraft).not.toHaveBeenCalled();
    },
  );

  it.each([0.01, 1, 25, 10.25, 9999999999.99])(
    'accepts valid quantity %s',
    quantity => {
      setValidForm();

      component.form.controls.total_quantity.setValue(
        quantity,
      );

      expect(
        component.form.controls.total_quantity.valid,
      ).toBe(true);
    },
  );

  it('rejects pickup deadlines before availability', () => {
    setValidForm();

    component.form.controls.pickup_deadline.setValue(
      '2027-01-02T09:00',
    );

    component.saveDraft();

    expect(
      component.form.hasError(
        'deadlineBeforeAvailability',
      ),
    ).toBe(true);

    expect(api.createDraft).not.toHaveBeenCalled();
  });

  it('rejects pickup deadlines equal to availability', () => {
    setValidForm();

    component.form.controls.pickup_deadline.setValue(
      '2027-01-02T10:00',
    );

    component.saveDraft();

    expect(
      component.form.hasError(
        'deadlineBeforeAvailability',
      ),
    ).toBe(true);

    expect(api.createDraft).not.toHaveBeenCalled();
  });

  it('rejects expired pickup deadlines', () => {
    setValidForm();

    component.form.controls.available_from.setValue(
      '2026-12-30T10:00',
    );

    component.form.controls.pickup_deadline.setValue(
      '2026-12-31T10:00',
    );

    component.saveDraft();

    expect(api.createDraft).not.toHaveBeenCalled();

    expect(
      component.fieldError('pickup_deadline'),
    ).toContain('future');
  });

  it('rejects prepared times after the pickup deadline', () => {
    setValidForm();

    component.form.controls.prepared_at.setValue(
      '2027-01-04T10:00',
    );

    component.saveDraft();

    expect(
      component.form.hasError(
        'preparedAfterDeadline',
      ),
    ).toBe(true);

    expect(api.createDraft).not.toHaveBeenCalled();
  });

  it('rejects invalid calendar dates', () => {
    setValidForm();

    component.form.controls.available_from.setValue(
      '2027-02-30T10:00',
    );

    component.saveDraft();

    expect(
      component.form.controls.available_from.hasError(
        'invalidDateTime',
      ),
    ).toBe(true);

    expect(api.createDraft).not.toHaveBeenCalled();
  });

  it('converts Colombo time to UTC correctly', () => {
    setValidForm();

    component.form.controls.prepared_at.setValue(
      '2027-01-02T09:15',
    );

    api.createDraft.mockReturnValue(
      of({ data: draftDonation }),
    );

    component.saveDraft();

    const [payload] = api.createDraft.mock.calls[0];

    expect(payload.available_from).toBe(
      '2027-01-02T04:30:00.000Z',
    );

    expect(payload.pickup_deadline).toBe(
      '2027-01-03T04:30:00.000Z',
    );

    expect(payload.prepared_at).toBe(
      '2027-01-02T03:45:00.000Z',
    );
  });

  it('saves a valid donation using the existing API contract', () => {
    setValidForm();

    api.createDraft.mockReturnValue(
      of({ data: draftDonation }),
    );

    component.saveDraft();

    expect(api.createDraft).toHaveBeenCalledWith(
      {
        status: 'draft',
        title: 'Vegetable rice packets',
        category: 'prepared_meals',
        description: null,
        total_quantity: 25,
        quantity_unit: 'portions',
        allergen_info: null,
        storage_instructions: null,
        prepared_at: null,
        available_from: '2027-01-02T04:30:00.000Z',
        pickup_deadline: '2027-01-03T04:30:00.000Z',
        pickup_address: 'Main Street',
        pickup_city: 'Colombo',
      },
      'test-access-token',
    );

    expect(component.isDraftSaved()).toBe(true);
    expect(component.form.disabled).toBe(true);
    expect(component.saving()).toBe(false);
  });

  it('includes optional food details in the payload', () => {
    setValidForm();

    component.form.patchValue({
      description: ' Fresh rice packets ',
      allergen_info: ' Contains wheat ',
      storage_instructions: ' Keep refrigerated ',
    });

    api.createDraft.mockReturnValue(
      of({ data: draftDonation }),
    );

    component.saveDraft();

    const [payload] = api.createDraft.mock.calls[0];

    expect(payload.description).toBe(
      'Fresh rice packets',
    );

    expect(payload.allergen_info).toBe(
      'Contains wheat',
    );

    expect(payload.storage_instructions).toBe(
      'Keep refrigerated',
    );
  });

  it('handles decimal quantity strings from the backend', () => {
    setValidForm();

    api.createDraft.mockReturnValue(
      of({
        data: {
          ...draftDonation,
          total_quantity: '25.50',
        },
      }),
    );

    component.saveDraft();

    expect(
      component.form.controls.total_quantity.value,
    ).toBe(25.5);
  });

  it('displays the saved server values', () => {
    setValidForm();

    api.createDraft.mockReturnValue(
      of({
        data: {
          ...draftDonation,
          title: 'Updated server title',
        },
      }),
    );

    component.saveDraft();

    expect(
      component.form.controls.title.value,
    ).toBe('Updated server title');

    expect(component.form.disabled).toBe(true);
  });

  it('prevents duplicate draft requests', () => {
    setValidForm();

    const response = new Subject<{
      data: Donation;
    }>();

    api.createDraft.mockReturnValue(response);

    component.saveDraft();
    component.saveDraft();

    expect(api.createDraft).toHaveBeenCalledTimes(1);

    expect(component.saving()).toBe(true);
    expect(component.form.disabled).toBe(true);

    response.next({ data: draftDonation });
    response.complete();

    expect(component.saving()).toBe(false);
  });

  it('unlocks the form after a failed draft request', () => {
    setValidForm();

    api.createDraft.mockReturnValue(
      throwError(() => new Error('Server error')),
    );

    component.saveDraft();

    expect(component.donation()).toBeNull();
    expect(component.form.enabled).toBe(true);
    expect(component.saving()).toBe(false);

    expect(component.errorMessage()).toContain(
      'could not save',
    );
  });

  it('clears server field errors when corrected', () => {
    setValidForm();

    api.createDraft.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 422,
            error: {
              error: {
                message: 'Invalid donation.',
                fields: [
                  {
                    field: 'total_quantity',
                    message: 'Quantity exceeds stock.',
                    code: 'value_error',
                  },
                ],
              },
            },
          }),
      ),
    );

    component.saveDraft();

    expect(
      component.fieldError('total_quantity'),
    ).toBe('Quantity exceeds stock.');

    expect(component.serverFieldErrors()).toEqual([
      'Quantity exceeds stock.',
    ]);

    component.form.controls.total_quantity.setValue(
      20,
    );

    expect(
      component.fieldError('total_quantity'),
    ).toBeNull();

    expect(component.serverFieldErrors()).toEqual([]);

    component.form.controls.total_quantity.setValue(
      25,
    );

    expect(
      component.fieldError('total_quantity'),
    ).toBeNull();
  });

  it('clears old server errors on a successful retry', () => {
    setValidForm();

    api.createDraft
      .mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 422,
              error: {
                error: {
                  fields: [
                    {
                      field: 'total_quantity',
                      message: 'Invalid quantity.',
                    },
                  ],
                },
              },
            }),
        ),
      )
      .mockReturnValueOnce(
        of({ data: draftDonation }),
      );

    component.saveDraft();

    component.form.controls.total_quantity.setValue(
      25,
    );

    component.saveDraft();

    expect(component.serverFieldErrors()).toEqual([]);

    expect(component.errorMessage()).toBeNull();

    expect(component.isDraftSaved()).toBe(true);
  });

  it('clears private state when the session changes during saving', () => {
    setValidForm();

    const response = new Subject<{
      data: Donation;
    }>();

    api.createDraft.mockReturnValue(response);

    component.saveDraft();

    establishSession(2, 21, 'other-token');

    response.next({ data: draftDonation });
    response.complete();

    expect(component.donation()).toBeNull();

    expect(component.saving()).toBe(false);

    expect(component.form.enabled).toBe(true);

    expect(
      component.form.controls.title.value,
    ).toBe('');

    expect(component.successMessage()).toBeNull();
  });

  it('clears private state when the session changes during publishing', () => {
    component.donation.set(draftDonation);

    const response = new Subject<{
      data: Donation;
    }>();

    api.publish.mockReturnValue(response);

    component.publish();

    establishSession(2, 21, 'other-token');

    response.next({ data: publishedDonation });
    response.complete();

    expect(component.donation()).toBeNull();

    expect(component.publishing()).toBe(false);

    expect(component.form.enabled).toBe(true);

    expect(component.successMessage()).toBeNull();
  });

  it('publishes a saved draft successfully', () => {
    component.donation.set(draftDonation);

    api.publish.mockReturnValue(
      of({ data: publishedDonation }),
    );

    component.publish();

    expect(api.publish).toHaveBeenCalledWith(
      42,
      'test-access-token',
    );

    expect(component.isPublished()).toBe(true);

    expect(component.publishing()).toBe(false);
  });

  it('shows the correct message for future availability', () => {
    component.donation.set(draftDonation);

    api.publish.mockReturnValue(
      of({ data: publishedDonation }),
    );

    component.publish();

    fixture.detectChanges();

    expect(
      component.publishedAvailabilityMessage(),
    ).toContain('will be discoverable by NGOs from');

    const notice = fixture.nativeElement.querySelector(
      '.published-notice',
    );

    expect(notice.textContent).not.toContain(
      'available to NGOs now',
    );
  });

  it('automatically updates the availability message when the start time is reached', () => {
    const futureDonation: Donation = {
      ...publishedDonation,
      available_from: new Date(
        Date.now() + 5000,
      ).toISOString(),
    };

    component.donation.set(draftDonation);

    api.publish.mockReturnValue(
      of({ data: futureDonation }),
    );

    component.publish();

    fixture.detectChanges();

    expect(
      component.publishedAvailabilityMessage(),
    ).toContain('will be discoverable by NGOs from');

    const notice = fixture.nativeElement.querySelector(
      '.published-notice',
    );

    expect(notice.textContent).toContain(
      'will be discoverable by NGOs from',
    );

    vi.advanceTimersByTime(4000);

    fixture.detectChanges();

    expect(
      component.publishedAvailabilityMessage(),
    ).toContain('will be discoverable by NGOs from');

    vi.advanceTimersByTime(1000);

    fixture.detectChanges();

    expect(
      component.publishedAvailabilityMessage(),
    ).toContain('available to NGOs now');

    expect(
      fixture.nativeElement.querySelector(
        '.published-notice',
      ).textContent,
    ).toContain('available to NGOs now');
  });

  it('automatically updates the message when the pickup deadline is reached', () => {
    const expiringDonation: Donation = {
      ...publishedDonation,
      available_from: new Date(
        Date.now() - 1000,
      ).toISOString(),
      pickup_deadline: new Date(
        Date.now() + 5000,
      ).toISOString(),
    };

    component.donation.set(draftDonation);

    api.publish.mockReturnValue(
      of({ data: expiringDonation }),
    );

    component.publish();
    fixture.detectChanges();

    expect(
      component.publishedAvailabilityMessage(),
    ).toContain('available to NGOs now');

    vi.advanceTimersByTime(4000);
    fixture.detectChanges();

    expect(
      component.publishedAvailabilityMessage(),
    ).toContain('available to NGOs now');

    vi.advanceTimersByTime(1000);
    fixture.detectChanges();

    expect(
      component.publishedAvailabilityMessage(),
    ).toContain('has expired');

    const notice = fixture.nativeElement.querySelector(
      '.published-notice',
    );

    expect(notice.textContent).toContain('has expired');

    expect(notice.textContent).not.toContain(
      'available to NGOs now',
    );
  });

  it('shows an expired message when the pickup deadline has already passed', () => {
    component.donation.set({
      ...publishedDonation,
      available_from: new Date(
        Date.now() - 10000,
      ).toISOString(),
      pickup_deadline: new Date(
        Date.now() - 1000,
      ).toISOString(),
    });

    fixture.detectChanges();

    expect(
      component.publishedAvailabilityMessage(),
    ).toContain('has expired');

    expect(
      component.publishedAvailabilityMessage(),
    ).not.toContain('available to NGOs now');
  });

  it('keeps the expired message after the pickup deadline', () => {
    component.donation.set({
      ...publishedDonation,
      available_from: new Date(
        Date.now() - 1000,
      ).toISOString(),
      pickup_deadline: new Date(
        Date.now() + 2000,
      ).toISOString(),
    });

    vi.advanceTimersByTime(2000);
    fixture.detectChanges();

    expect(
      component.publishedAvailabilityMessage(),
    ).toContain('has expired');

    vi.advanceTimersByTime(10000);
    fixture.detectChanges();

    expect(
      component.publishedAvailabilityMessage(),
    ).toContain('has expired');
  });

  it('shows immediate availability when the start time has passed', () => {
    const availableDonation: Donation = {
      ...publishedDonation,
      available_from: '2026-12-31T04:30:00.000Z',
    };

    component.donation.set(draftDonation);

    api.publish.mockReturnValue(
      of({ data: availableDonation }),
    );

    component.publish();

    expect(
      component.publishedAvailabilityMessage(),
    ).toContain('available to NGOs now');
  });

  it('keeps the draft after a failed publication', () => {
    component.donation.set(draftDonation);

    api.publish.mockReturnValue(
      throwError(() => new Error('Server error')),
    );

    component.publish();

    expect(component.isDraftSaved()).toBe(true);

    expect(component.isPublished()).toBe(false);

    expect(component.publishing()).toBe(false);
  });

  it('does not publish without authentication', () => {
    component.donation.set(draftDonation);

    session.clear();

    component.publish();

    expect(api.publish).not.toHaveBeenCalled();

    expect(component.errorMessage()).toContain(
      'session has expired',
    );
  });

  it('does not publish a donation belonging to another organization', () => {
    component.donation.set({
      ...draftDonation,
      organization_id: 99,
    });

    component.publish();

    expect(api.publish).not.toHaveBeenCalled();

    expect(component.errorMessage()).toContain(
      'does not belong to your organization',
    );
  });

  it('does not publish an expired donation', () => {
    component.donation.set({
      ...draftDonation,
      pickup_deadline: '2026-01-01T00:00:00.000Z',
    });

    component.publish();

    expect(api.publish).not.toHaveBeenCalled();

    expect(component.errorMessage()).toContain(
      'expired',
    );
  });


  // MEAL-136: Manage donation navigation

  function getManageDonationLink(): HTMLAnchorElement | null {
    fixture.detectChanges();

    return fixture.nativeElement.querySelector(
      'a.manage-donation-link',
    );
  }

  it('hides the manage donation link before saving', () => {
    expect(getManageDonationLink()).toBeNull();
  });

  it('shows the manage donation link after saving a draft', () => {
    setValidForm();

    api.createDraft.mockReturnValue(
      of({ data: draftDonation }),
    );

    component.saveDraft();

    const link = getManageDonationLink();

    expect(link).not.toBeNull();

    expect(link?.textContent).toContain(
      'Manage donation',
    );
  });

  it('shows the manage donation link after publishing', () => {
    component.donation.set(draftDonation);

    api.publish.mockReturnValue(
      of({ data: publishedDonation }),
    );

    component.publish();

    expect(getManageDonationLink()).not.toBeNull();
  });

  it('hides the manage donation link while saving', () => {
    setValidForm();

    const response = new Subject<{
      data: Donation;
    }>();

    api.createDraft.mockReturnValue(response);

    component.saveDraft();

    expect(component.saving()).toBe(true);

    expect(getManageDonationLink()).toBeNull();

    response.next({ data: draftDonation });
    response.complete();

    expect(getManageDonationLink()).not.toBeNull();
  });

  it('hides the manage donation link while publishing', () => {
    component.donation.set(draftDonation);

    const response = new Subject<{
      data: Donation;
    }>();

    api.publish.mockReturnValue(response);

    expect(getManageDonationLink()).not.toBeNull();

    component.publish();

    expect(component.publishing()).toBe(true);

    expect(getManageDonationLink()).toBeNull();

    response.next({ data: publishedDonation });
    response.complete();

    expect(getManageDonationLink()).not.toBeNull();
  });

  it('hides the manage donation link when the session changes', () => {
    component.donation.set(draftDonation);

    expect(getManageDonationLink()).not.toBeNull();

    establishSession(2, 21, 'other-token');

    fixture.detectChanges();

    expect(component.donation()).toBeNull();

    expect(getManageDonationLink()).toBeNull();
  });

  it('links to the correct donation detail URL', () => {
    component.donation.set(draftDonation);

    const link = getManageDonationLink();

    expect(link).not.toBeNull();

    expect(link?.getAttribute('href')).toBe(
      '/restaurant/donations/42',
    );
  });

});
