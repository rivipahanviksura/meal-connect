import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { CreateDonation } from './create-donation';
import { NavigationSessionService } from '../../../core/services/navigation-session';
import type { NavigationAccount } from '../../../core/models/navigation-account';

const restaurant: NavigationAccount = {
  userId: 1,
  role: 'business_staff',
  isActive: true,
  accountStatus: 'active',
  organizationId: 10,
  organizationType: 'restaurant',
  membershipStatus: 'active',
  membershipRole: 'owner',
  membershipActive: true,
  verificationStatus: 'approved',
  applicationStatus: 'verified',
  canAccessOrganizationFeatures: true,
};

const REQUIRED_CONTROL_IDS = [
  'donation-title',
  'donation-category',
  'donation-total-quantity',
  'donation-quantity-unit',
  'donation-available-from',
  'donation-pickup-deadline',
  'donation-pickup-address',
  'donation-pickup-city',
] as const;

const OPTIONAL_CONTROL_IDS = [
  'donation-description',
  'donation-allergen-info',
  'donation-storage-instructions',
  'donation-prepared-at',
] as const;

const CREATE_ENDPOINT = { method: 'POST', url: '/api/v1/donations' };

const COLOMBO_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

/** Colombo `datetime-local` value for now + hours, with seconds removed. */
function localInput(hoursAhead: number): string {
  const date = new Date(Date.now() + hoursAhead * 3_600_000 + COLOMBO_OFFSET_MS);

  date.setUTCSeconds(0, 0);

  const pad = (value: number) => String(value).padStart(2, '0');

  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(
    date.getUTCDate(),
  )}T${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}

/** Expected UTC instant for a Colombo wall-clock `datetime-local` value. */
const iso = (value: string) => new Date(`${value}:00+05:30`).toISOString();

function validValues() {
  return {
    title: '  Vegetable rice packets  ',
    category: 'prepared_meal',
    customCategory: '',
    description: '  Cooked for the lunch service  ',
    totalQuantity: 50,
    quantityUnit: ' portions ',
    allergenInfo: '',
    storageInstructions: '',
    preparedAt: '',
    availableFrom: localInput(1),
    pickupDeadline: localInput(5),
    pickupAddress: ' 12 Main Street ',
    pickupCity: 'Colombo',
  };
}

function savedDonation(status: 'draft' | 'available') {
  return {
    donation_id: 101,
    organization_id: 7,
    title: 'Vegetable rice packets',
    category: 'prepared_meal',
    description: 'Cooked for the lunch service',
    total_quantity: 50,
    allocated_quantity: 0,
    quantity_unit: 'portions',
    allergen_info: null,
    storage_instructions: null,
    prepared_at: null,
    available_from: new Date().toISOString(),
    pickup_deadline: new Date().toISOString(),
    pickup_address: '12 Main Street',
    pickup_city: 'Colombo',
    status,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

describe('CreateDonation – surplus food listing controls', () => {
  let fixture: ComponentFixture<CreateDonation>;
  let http: HttpTestingController;
  let session: NavigationSessionService;
  let page: HTMLElement;

  function button(label: string): HTMLButtonElement {
    const match = [...page.querySelectorAll('button')].find((candidate) =>
      candidate.textContent?.includes(label),
    );

    if (!match) {
      throw new Error(`Button "${label}" was not rendered.`);
    }

    return match as HTMLButtonElement;
  }

  function fill(values: ReturnType<typeof validValues>): void {
    fixture.componentInstance.form.patchValue(values);
    fixture.detectChanges();
  }

  function text(selector: string): string | null {
    return page.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CreateDonation],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    session = TestBed.inject(NavigationSessionService);
    session.establishSession(restaurant, 'test-access-token', 3_600);

    fixture = TestBed.createComponent(CreateDonation);
    await fixture.whenStable();
    fixture.detectChanges();

    http = TestBed.inject(HttpTestingController);
    page = fixture.nativeElement as HTMLElement;
  });

  afterEach(() => {
    http.verify();
    session.clear();
  });

  it('renders every listing control with a label, required marker and guidance', () => {
    expect(page.querySelectorAll('fieldset.form-section')).toHaveLength(2);

    for (const id of [...REQUIRED_CONTROL_IDS, ...OPTIONAL_CONTROL_IDS]) {
      const control = page.querySelector<HTMLElement>(`#${id}`);

      expect(control, id).not.toBeNull();
      expect(page.querySelector(`label[for="${id}"]`), `${id} label`).not.toBeNull();
      expect(page.querySelector(`#${id}-hint`), `${id} hint`).not.toBeNull();
      expect(control!.getAttribute('aria-describedby')).toContain(`${id}-hint`);
    }

    for (const id of REQUIRED_CONTROL_IDS) {
      expect(page.querySelector(`#${id}`)!.getAttribute('aria-required')).toBe('true');
      expect(page.querySelector(`label[for="${id}"]`)!.textContent).toContain('*');
    }

    for (const id of OPTIONAL_CONTROL_IDS) {
      expect(page.querySelector(`label[for="${id}"]`)!.textContent).not.toContain('*');
    }

    expect(text('.required-note')).toContain('Required fields');
    expect(page.querySelector('#donation-allergen-info-hint')?.textContent).toContain(
      'if the food has no known allergens',
    );
    expect(page.querySelector('#donation-storage-instructions-hint')?.textContent).toContain(
      'temperature or time limits',
    );
    expect(page.querySelector('#donation-pickup-deadline-hint')?.textContent).toContain(
      'Must be later than',
    );
  });

  it('lists the required fields that are missing when saving an empty form', () => {
    button('Save as draft').click();
    fixture.detectChanges();

    expect(text('#validation-summary')).toContain('Please correct 8 fields');
    expect(page.querySelectorAll('#validation-summary li')).toHaveLength(8);

    for (const id of REQUIRED_CONTROL_IDS) {
      expect(text(`#${id}-error`), id).toMatch(/is required\.$/);
      expect(page.querySelector(`#${id}`)!.getAttribute('aria-invalid')).toBe('true');
    }

    expect(text('#donation-pickup-deadline-error')).toBe('Pickup deadline is required.');
    http.expectNone(CREATE_ENDPOINT);
  });

  it('saves a draft with the trimmed backend payload', () => {
    fill(validValues());

    button('Save as draft').click();
    fixture.detectChanges();

    const request = http.expectOne(CREATE_ENDPOINT);

    expect(request.request.headers.get('Authorization')).toBe('Bearer test-access-token');
    expect(request.request.body).toEqual({
      status: 'draft',
      title: 'Vegetable rice packets',
      category: 'prepared_meal',
      description: 'Cooked for the lunch service',
      total_quantity: 50,
      quantity_unit: 'portions',
      allergen_info: null,
      storage_instructions: null,
      prepared_at: null,
      available_from: iso(validValues().availableFrom),
      pickup_deadline: iso(validValues().pickupDeadline),
      pickup_address: '12 Main Street',
      pickup_city: 'Colombo',
    });

    request.flush({ data: savedDonation('draft') });
    fixture.detectChanges();

    expect(text('[role="status"]')).toContain('Listing saved as Draft.');
    expect(text('[role="status"]')).toContain('#101');
    expect(text('[role="status"]')).toContain('Publish it from My Donations');
    expect(page.querySelector('form')).toBeNull();
  });

  it('publishes immediately when requested and sends optional details', () => {
    fill({
      ...validValues(),
      allergenInfo: 'Contains soy',
      storageInstructions: 'Keep chilled',
      preparedAt: localInput(-2),
    });

    button('Save and publish').click();
    fixture.detectChanges();

    const request = http.expectOne(CREATE_ENDPOINT);
    const values = validValues();

    expect(request.request.body.status).toBe('available');
    expect(request.request.body.allergen_info).toBe('Contains soy');
    expect(request.request.body.storage_instructions).toBe('Keep chilled');
    expect(request.request.body.prepared_at).toBe(iso(localInput(-2)));
    expect(request.request.body.available_from).toBe(iso(values.availableFrom));

    request.flush({ data: savedDonation('available') });
    fixture.detectChanges();

    expect(text('[role="status"]')).toContain('Listing saved as Published.');
    expect(text('[role="status"]')).toContain('Browse Donations');
  });

  it('sends a custom category description when "Other" is selected', () => {
    fill({ ...validValues(), category: 'other', customCategory: '' });

    button('Save as draft').click();
    fixture.detectChanges();

    expect(text('#donation-custom-category-error')).toBe('Describe the food category.');
    http.expectNone(CREATE_ENDPOINT);

    fill({ ...validValues(), category: 'other', customCategory: ' Cooked seafood ' });

    button('Save as draft').click();
    fixture.detectChanges();

    const request = http.expectOne(CREATE_ENDPOINT);

    expect(request.request.body.category).toBe('Cooked seafood');
    request.flush({ data: savedDonation('draft') });
  });

  it('requires the pickup deadline to be after the available time', () => {
    fill({ ...validValues(), availableFrom: localInput(5), pickupDeadline: localInput(2) });

    button('Save as draft').click();
    fixture.detectChanges();

    expect(text('#donation-pickup-deadline-error')).toBe(
      'Pickup deadline must be later than the available from time.',
    );
    expect(text('#validation-summary')).toContain('Please correct 1 field');
    http.expectNone(CREATE_ENDPOINT);
  });

  it('rejects a prepared time that is later than the pickup deadline', () => {
    fill({ ...validValues(), preparedAt: localInput(6) });

    button('Save as draft').click();
    fixture.detectChanges();

    expect(text('#donation-prepared-at-error')).toBe(
      'Prepared time cannot be later than the pickup deadline.',
    );
    http.expectNone(CREATE_ENDPOINT);
  });

  it.each([0, -5, 1.234])('rejects the numeric quantity %s', (quantity) => {
    fill({ ...validValues(), totalQuantity: quantity });

    button('Save as draft').click();
    fixture.detectChanges();

    expect(text('#donation-total-quantity-error')).toBe(
      'Enter a quantity greater than 0 with up to two decimal places.',
    );
    http.expectNone(CREATE_ENDPOINT);
  });

  it('rejects a non-numeric runtime quantity value', () => {
    fill(validValues());
    fixture.componentInstance.form.controls.totalQuantity.setValue('abc' as unknown as number);
    fixture.detectChanges();

    button('Save as draft').click();
    fixture.detectChanges();

    expect(text('#donation-total-quantity-error')).toBe(
      'Enter a quantity greater than 0 with up to two decimal places.',
    );
    http.expectNone(CREATE_ENDPOINT);
  });

  it('accepts a quantity from an actual number-input DOM event', () => {
    fill(validValues());

    const input = page.querySelector<HTMLInputElement>('#donation-total-quantity')!;
    input.value = '12.50';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();

    // Angular's number value accessor stores a number, not a string.
    expect(fixture.componentInstance.form.controls.totalQuantity.value).toBe(12.5);

    button('Save as draft').click();
    fixture.detectChanges();

    const request = http.expectOne(CREATE_ENDPOINT);

    expect(request.request.body.total_quantity).toBe(12.5);
    request.flush({ data: savedDonation('draft') });
  });

  it('refuses to publish a listing whose pickup deadline is not in the future', () => {
    fill({
      ...validValues(),
      availableFrom: localInput(-4),
      pickupDeadline: localInput(-1),
    });

    button('Save and publish').click();
    fixture.detectChanges();

    expect(text('#donation-pickup-deadline-error')).toContain('must be in the future to publish');
    http.expectNone(CREATE_ENDPOINT);
  });

  it('shows DEC-02 field errors from the API on the matching control', () => {
    fill(validValues());

    button('Save as draft').click();
    fixture.detectChanges();

    http.expectOne(CREATE_ENDPOINT).flush(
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
          ],
        },
      },
      { status: 422, statusText: 'Unprocessable Entity' },
    );
    fixture.detectChanges();

    expect(text('.mc-feedback--error .mc-feedback__title')).toBe('The listing was not saved');
    expect(text('.mc-feedback--error .mc-feedback__message')).toBe(
      'Please correct the invalid request fields.',
    );
    expect(text('#donation-pickup-deadline-error')).toBe(
      'Pickup deadline must be after available from.',
    );
    expect(page.querySelector('#donation-pickup-deadline')!.getAttribute('aria-invalid')).toBe(
      'true',
    );
  });

  it('asks the user to sign in again after a 401 response', () => {
    fill(validValues());

    button('Save as draft').click();
    fixture.detectChanges();

    http
      .expectOne(CREATE_ENDPOINT)
      .flush(
        { error: { code: 'AUTH_REQUIRED', message: 'Not authenticated.', fields: [] } },
        { status: 401, statusText: 'Unauthorized' },
      );
    fixture.detectChanges();

    expect(text('[role="alert"].mc-feedback')).toContain('session has expired');
    expect(session.accessToken()).toBeNull();
    expect(button('Save as draft').disabled).toBe(true);
  });

  it('asks the user to sign in when no access token is available', () => {
    session.clear();
    fixture.detectChanges();

    expect(text('.mc-feedback--warning')).toContain('Sign in required');
    expect(button('Save as draft').disabled).toBe(true);
    expect(button('Save and publish').disabled).toBe(true);

    button('Save as draft').click();
    http.expectNone(CREATE_ENDPOINT);
  });

  it('clears the form when creating another listing', () => {
    fill(validValues());

    button('Save as draft').click();
    fixture.detectChanges();
    http.expectOne(CREATE_ENDPOINT).flush({ data: savedDonation('draft') });
    fixture.detectChanges();

    button('Create another listing').click();
    fixture.detectChanges();

    expect(page.querySelector('form')).not.toBeNull();
    expect(fixture.componentInstance.form.getRawValue().title).toBe('');
    expect(page.querySelector('#validation-summary')).toBeNull();
  });

  it('refreshes the validation summary as fields are corrected', () => {
    button('Save as draft').click();
    fixture.detectChanges();

    expect(page.querySelectorAll('#validation-summary li')).toHaveLength(8);

    fill(validValues());

    expect(page.querySelector('#validation-summary')).toBeNull();
  });

  it.each(['2026-02-30T10:00', '2026-13-01T10:00', '2026-01-01T25:00'])(
    'rejects the impossible datetime-local value %s',
    (value) => {
      fill({ ...validValues(), availableFrom: value });

      button('Save as draft').click();
      fixture.detectChanges();

      expect(text('#donation-available-from-error')).toBe('Enter a valid date and time.');
      http.expectNone(CREATE_ENDPOINT);
    },
  );

  it('serializes Colombo wall-clock values as the equivalent UTC instant', () => {
    fill({
      ...validValues(),
      availableFrom: '2026-12-02T18:00',
      pickupDeadline: '2026-12-02T20:00',
    });

    button('Save as draft').click();
    fixture.detectChanges();

    const request = http.expectOne(CREATE_ENDPOINT);

    expect(request.request.body.available_from).toBe('2026-12-02T12:30:00.000Z');
    expect(request.request.body.pickup_deadline).toBe('2026-12-02T14:30:00.000Z');
    request.flush({ data: savedDonation('draft') });
  });

  it('maps a backend category error to the custom-category control', () => {
    fill({
      ...validValues(),
      category: 'other',
      customCategory: 'Cooked seafood',
    });

    button('Save as draft').click();
    fixture.detectChanges();

    http.expectOne(CREATE_ENDPOINT).flush(
      {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Please correct the invalid request fields.',
          fields: [
            {
              field: 'category',
              message: 'This food category is not allowed.',
              code: 'value_error',
            },
          ],
        },
      },
      { status: 422, statusText: 'Unprocessable Entity' },
    );
    fixture.detectChanges();

    expect(text('#donation-custom-category-error')).toBe('This food category is not allowed.');
  });

  it('disables saving when the shared permissions deny donation creation', () => {
    session.establishSession(
      { ...restaurant, canAccessOrganizationFeatures: false },
      'restricted-token',
      60,
    );
    fixture.detectChanges();

    expect(text('.mc-feedback--warning')).toContain('Donation access unavailable');
    expect(button('Save as draft').disabled).toBe(true);
    expect(button('Save and publish').disabled).toBe(true);
  });

  it('keeps the shared session when the backend returns 403', () => {
    fill(validValues());

    button('Save as draft').click();
    fixture.detectChanges();

    http.expectOne(CREATE_ENDPOINT).flush(
      {
        error: {
          code: 'FORBIDDEN',
          message: 'Your organization is not approved to create donations yet.',
          fields: [],
        },
      },
      { status: 403, statusText: 'Forbidden' },
    );
    fixture.detectChanges();

    expect(text('.mc-feedback--error .mc-feedback__message')).toBe(
      'Your organization is not approved to create donations yet.',
    );
    expect(session.accessToken()).toBe('test-access-token');
  });
});
