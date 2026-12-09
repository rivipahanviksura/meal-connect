
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';

import { NavigationSessionService } from '../../../core/services/navigation-session';
import { DonationApi } from '../services/donation-api';
import type { Donation, DonationPayload } from '../models/donation';
import { CreateDonation } from './create-donation';

describe('CreateDonation', () => {
  let api: {
    createDraft: ReturnType<typeof vi.fn>;
    publish: ReturnType<typeof vi.fn>;
  };

  let session: NavigationSessionService;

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
    available_from: '2026-12-03T04:30:00.000Z',
    pickup_deadline: '2026-12-04T04:30:00.000Z',
    pickup_address: 'Main Street',
    pickup_city: 'Colombo',
    status: 'draft',
  };

  const publishedDonation: Donation = {
    ...draftDonation,
    status: 'available',
  };

  function setValidForm(component: CreateDonation): void {
    component.form.setValue({
      title: 'Vegetable rice packets',
      category: 'prepared_meals',
      description: '',
      total_quantity: 25,
      quantity_unit: 'portions',
      available_from: '2026-12-03T10:00',
      pickup_deadline: '2026-12-04T10:00',
      pickup_address: 'Main Street',
      pickup_city: 'Colombo',
      prepared_at: '',
      storage_instructions: '',
      allergen_info: '',
    });
  }

  beforeEach(async () => {
    api = {
      createDraft: vi.fn(),
      publish: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [CreateDonation],
      providers: [
        {
          provide: DonationApi,
          useValue: api,
        },
      ],
    }).compileComponents();

    session = TestBed.inject(NavigationSessionService);

    session.establishSession(
      {
        userId: 1,
        role: 'business_staff',
        isActive: true,
        organizationId: 20,
        membershipStatus: 'active',
        membershipActive: true,
        verificationStatus: 'approved',
        applicationStatus: 'verified',
      },
      'test-access-token',
      1800,
    );
  });

  afterEach(() => {
    session.clear();
    vi.useRealTimers();
  });

  it('should create', () => {
    const fixture = TestBed.createComponent(CreateDonation);

    expect(fixture.componentInstance).toBeTruthy();
  });

  it('prevents saving when required fields contain only whitespace', () => {
    const fixture = TestBed.createComponent(CreateDonation);
    const component = fixture.componentInstance;

    setValidForm(component);

    component.form.controls.title.setValue('   ');
    component.form.controls.pickup_address.setValue('   ');
    component.form.controls.pickup_city.setValue('   ');

    component.saveDraft();

    expect(component.form.invalid).toBe(true);

    expect(
      component.form.controls.title.hasError('whitespace'),
    ).toBe(true);

    expect(
      component.form.controls.pickup_address.hasError('whitespace'),
    ).toBe(true);

    expect(
      component.form.controls.pickup_city.hasError('whitespace'),
    ).toBe(true);

    expect(api.createDraft).not.toHaveBeenCalled();
  });

  it('prevents saving when pickup deadline is before availability', () => {
    const fixture = TestBed.createComponent(CreateDonation);
    const component = fixture.componentInstance;

    setValidForm(component);

    component.form.controls.pickup_deadline.setValue(
      '2026-12-03T09:00',
    );

    component.saveDraft();

    expect(
      component.form.hasError('deadlineBeforeAvailability'),
    ).toBe(true);

    expect(api.createDraft).not.toHaveBeenCalled();

    expect(component.errorMessage()).toBe(
      'Pickup deadline must be after availability starts.',
    );
  });

  it('prevents saving when pickup deadline equals availability', () => {
    const fixture = TestBed.createComponent(CreateDonation);
    const component = fixture.componentInstance;

    setValidForm(component);

    component.form.controls.pickup_deadline.setValue(
      '2026-12-03T10:00',
    );

    component.saveDraft();

    expect(
      component.form.hasError('deadlineBeforeAvailability'),
    ).toBe(true);

    expect(api.createDraft).not.toHaveBeenCalled();
  });

  it('prevents saving when prepared time is after pickup deadline', () => {
    const fixture = TestBed.createComponent(CreateDonation);
    const component = fixture.componentInstance;

    setValidForm(component);

    component.form.controls.prepared_at.setValue(
      '2026-12-05T10:00',
    );

    component.saveDraft();

    expect(
      component.form.hasError('preparedAfterDeadline'),
    ).toBe(true);

    expect(api.createDraft).not.toHaveBeenCalled();

    expect(component.errorMessage()).toBe(
      'Prepared time cannot be after the pickup deadline.',
    );
  });

  it('converts Colombo date/time values into fixed UTC timestamps', () => {
    const fixture = TestBed.createComponent(CreateDonation);
    const component = fixture.componentInstance;

    setValidForm(component);

    component.form.controls.prepared_at.setValue(
      '2026-12-03T09:15',
    );

    api.createDraft.mockReturnValue(
      of({
        data: draftDonation,
      }),
    );

    component.saveDraft();

    expect(api.createDraft).toHaveBeenCalledTimes(1);

    const [payload] = api.createDraft.mock.calls[0] as [
      DonationPayload,
      string,
    ];

    // 10:00 Colombo = 04:30 UTC
    expect(payload.available_from).toBe(
      '2026-12-03T04:30:00.000Z',
    );

    // 10:00 Colombo = 04:30 UTC
    expect(payload.pickup_deadline).toBe(
      '2026-12-04T04:30:00.000Z',
    );

    // 09:15 Colombo = 03:45 UTC
    expect(payload.prepared_at).toBe(
      '2026-12-03T03:45:00.000Z',
    );
  });

  it('saves a valid donation as a draft and disables the form', () => {
    const fixture = TestBed.createComponent(CreateDonation);
    const component = fixture.componentInstance;

    setValidForm(component);

    api.createDraft.mockReturnValue(
      of({
        data: draftDonation,
      }),
    );

    component.saveDraft();

    expect(api.createDraft).toHaveBeenCalledTimes(1);

    const [payload, token] = api.createDraft.mock.calls[0] as [
      DonationPayload,
      string,
    ];

    expect(token).toBe('test-access-token');

    expect(payload).toEqual({
      status: 'draft',
      title: 'Vegetable rice packets',
      category: 'prepared_meals',
      description: null,
      total_quantity: 25,
      quantity_unit: 'portions',
      allergen_info: null,
      storage_instructions: null,
      prepared_at: null,
      available_from: '2026-12-03T04:30:00.000Z',
      pickup_deadline: '2026-12-04T04:30:00.000Z',
      pickup_address: 'Main Street',
      pickup_city: 'Colombo',
    });

    expect(component.donation()).toEqual(draftDonation);
    expect(component.isDraftSaved()).toBe(true);

    expect(component.form.disabled).toBe(true);
    expect(component.form.controls.title.disabled).toBe(true);

    expect(component.successMessage()).toContain(
      'saved as a draft',
    );

    expect(component.saving()).toBe(false);
  });

  it('keeps the form locked until a delayed draft save returns the saved values', () => {
    const fixture = TestBed.createComponent(CreateDonation);
    const component = fixture.componentInstance;
    const response = new Subject<{ data: Donation }>();

    setValidForm(component);
    api.createDraft.mockReturnValue(response);

    component.saveDraft();
    fixture.detectChanges();

    const titleInput = fixture.nativeElement.querySelector(
      '#title',
    ) as HTMLInputElement;
    expect(component.saving()).toBe(true);
    expect(titleInput.disabled).toBe(true);

    response.next({ data: draftDonation });
    response.complete();
    fixture.detectChanges();

    expect(component.form.disabled).toBe(true);
    expect(titleInput.disabled).toBe(true);
    expect(titleInput.value).toBe(draftDonation.title);
    expect(component.donation()?.title).toBe(titleInput.value);
  });

  it('handles draft save API failure', () => {
    const fixture = TestBed.createComponent(CreateDonation);
    const component = fixture.componentInstance;

    setValidForm(component);

    api.createDraft.mockReturnValue(
      throwError(() => new Error('Server error')),
    );

    component.saveDraft();

    expect(api.createDraft).toHaveBeenCalledTimes(1);
    expect(component.donation()).toBe(null);
    expect(component.isDraftSaved()).toBe(false);
    expect(component.saving()).toBe(false);

    // The form should remain editable after a failed save.
    expect(component.form.enabled).toBe(true);
  });

  it('publishes a saved draft successfully and updates the status', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-03T00:00:00.000Z'));

    const fixture = TestBed.createComponent(CreateDonation);
    const component = fixture.componentInstance;

    component.donation.set(draftDonation);

    api.publish.mockReturnValue(
      of({
        data: publishedDonation,
      }),
    );

    component.publish();

    expect(api.publish).toHaveBeenCalledWith(
      42,
      'test-access-token',
    );

    expect(component.donation()?.status).toBe('available');
    expect(component.isPublished()).toBe(true);

    expect(component.successMessage()).toContain('will be discoverable by NGOs from');

    expect(component.publishing()).toBe(false);
  });

  it('ignores draft responses after the authenticated account switches', () => {
    const fixture = TestBed.createComponent(CreateDonation);
    const component = fixture.componentInstance;
    const response = new Subject<{ data: Donation }>();
    setValidForm(component);
    api.createDraft.mockReturnValue(response);

    component.saveDraft();
    session.establishSession({
      userId: 2, role: 'business_staff', isActive: true,
      organizationId: 21, membershipStatus: 'active', membershipActive: true,
      verificationStatus: 'approved', applicationStatus: 'verified',
    }, 'other-token', 1800);
    response.next({ data: draftDonation });
    response.complete();

    expect(component.donation()).toBeNull();
    expect(component.successMessage()).toBeNull();
    expect(component.saving()).toBe(true);
  });

  it('ignores publish responses after the authenticated account switches', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-03T00:00:00.000Z'));
    const fixture = TestBed.createComponent(CreateDonation);
    const component = fixture.componentInstance;
    const response = new Subject<{ data: Donation }>();
    component.donation.set(draftDonation);
    api.publish.mockReturnValue(response);

    component.publish();
    session.establishSession({
      userId: 2, role: 'business_staff', isActive: true,
      organizationId: 21, membershipStatus: 'active', membershipActive: true,
      verificationStatus: 'approved', applicationStatus: 'verified',
    }, 'other-token', 1800);
    response.next({ data: publishedDonation });
    response.complete();

    expect(component.donation()).toEqual(draftDonation);
    expect(component.successMessage()).toBeNull();
    expect(component.publishing()).toBe(true);
  });

  it('maps backend validation fields to controls and displays the messages', () => {
    const fixture = TestBed.createComponent(CreateDonation);
    const component = fixture.componentInstance;
    setValidForm(component);
    api.createDraft.mockReturnValue(throwError(() => new HttpErrorResponse({
      status: 422,
      error: { error: { message: 'Invalid donation.', fields: [
        { field: 'total_quantity', message: 'Quantity exceeds available stock.', code: 'value_error' },
      ] } },
    })));

    component.saveDraft();
    fixture.detectChanges();
    expect(component.errorMessage()).toBe('Invalid donation.');
    expect(component.serverFieldErrors()).toEqual(['Quantity exceeds available stock.']);
    expect(component.form.controls.total_quantity.errors?.['server']).toBe('Quantity exceeds available stock.');
    expect(component.serverFieldErrors()).toEqual(['Quantity exceeds available stock.']);
  });

  it('handles publish API failure without changing the draft status', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-03T00:00:00.000Z'));

    const fixture = TestBed.createComponent(CreateDonation);
    const component = fixture.componentInstance;

    component.donation.set(draftDonation);

    api.publish.mockReturnValue(
      throwError(() => new Error('Server error')),
    );

    component.publish();

    expect(api.publish).toHaveBeenCalledWith(
      42,
      'test-access-token',
    );

    expect(component.donation()?.status).toBe('draft');
    expect(component.isDraftSaved()).toBe(true);
    expect(component.isPublished()).toBe(false);
    expect(component.publishing()).toBe(false);
  });

  it('shows a session expired error and does not publish', () => {
    const fixture = TestBed.createComponent(CreateDonation);
    const component = fixture.componentInstance;

    component.donation.set(draftDonation);

    session.clear();

    component.publish();

    expect(api.publish).not.toHaveBeenCalled();

    expect(component.errorMessage()).toBe(
      'Your session has expired. Please sign in again.',
    );

    expect(component.successMessage()).toBe(null);
    expect(component.publishing()).toBe(false);
    expect(component.donation()).toEqual(draftDonation);
  });

  it('does not publish an expired donation', () => {
    const fixture = TestBed.createComponent(CreateDonation);
    const component = fixture.componentInstance;

    component.donation.set({
      ...draftDonation,
      pickup_deadline: '2020-01-01T00:00:00Z',
    });

    component.publish();

    expect(api.publish).not.toHaveBeenCalled();

    expect(component.errorMessage()).toBe(
      'This donation has expired and cannot be published.',
    );
  });
});
