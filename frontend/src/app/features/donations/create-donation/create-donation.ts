import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';

import {
  apiErrorMessage,
  httpStatus,
  parseApiError,
  type ApiFieldError,
} from '../../../core/models/api-error';
import { NavigationSessionService } from '../../../core/services/navigation-session';
import { ActionPermissionsService } from '../../../core/services/action-permissions';
import {
  DonationsApi,
  type CreateDonationRequest,
  type DonationRecord,
} from '../services/donations-api';

/**
 * Suggested food categories. The backend stores `category` as free text
 * (max 100 characters); these values keep listings consistent so NGOs
 * can filter by category. "Other" lets the restaurant describe the food.
 */
export const FOOD_CATEGORIES = [
  { value: 'prepared_meal', label: 'Prepared meals (rice, curry, packets)' },
  { value: 'baked_goods', label: 'Bakery items (bread, buns, pastries)' },
  { value: 'produce', label: 'Fruits and vegetables' },
  { value: 'dry_goods', label: 'Dry goods and packaged food' },
  { value: 'dairy', label: 'Dairy and chilled items' },
  { value: 'frozen', label: 'Frozen food' },
  { value: 'beverages', label: 'Beverages' },
  { value: 'other', label: 'Other (describe below)' },
] as const;

export const QUANTITY_UNIT_SUGGESTIONS = [
  'portions',
  'kg',
  'g',
  'packs',
  'trays',
  'loaves',
  'litres',
  'ml',
  'boxes',
  'bags',
  'cans',
  'bottles',
] as const;

/** Backend column limits (see `DonationCreate` / `donations` table). */
export const FIELD_LIMITS = {
  title: 180,
  category: 100,
  description: 2000,
  quantityUnit: 30,
  allergenInfo: 1000,
  storageInstructions: 1000,
  pickupAddress: 255,
  pickupCity: 120,
} as const;

/** NUMERIC(12, 2) in PostgreSQL. */
const MAX_QUANTITY = 9_999_999_999.99;

interface DonationFormValue {
  title: string;
  category: string;
  customCategory: string;
  description: string;
  totalQuantity: number | null;
  quantityUnit: string;
  allergenInfo: string;
  storageInstructions: string;
  preparedAt: string;
  availableFrom: string;
  pickupDeadline: string;
  pickupAddress: string;
  pickupCity: string;
}

type DonationFormControls = {
  [K in keyof DonationFormValue]: FormControl<DonationFormValue[K]>;
};

export type DonationFormControlName = keyof DonationFormValue;

const CONTROL_NAMES: readonly DonationFormControlName[] = [
  'title',
  'category',
  'customCategory',
  'description',
  'totalQuantity',
  'quantityUnit',
  'allergenInfo',
  'storageInstructions',
  'preparedAt',
  'availableFrom',
  'pickupDeadline',
  'pickupAddress',
  'pickupCity',
];

const LABELS: Record<DonationFormControlName, string> = {
  title: 'Listing title',
  category: 'Food category',
  customCategory: 'Food category description',
  description: 'Description',
  totalQuantity: 'Total quantity',
  quantityUnit: 'Quantity unit',
  allergenInfo: 'Allergen information',
  storageInstructions: 'Storage instructions',
  preparedAt: 'Prepared time',
  availableFrom: 'Available from',
  pickupDeadline: 'Pickup deadline',
  pickupAddress: 'Pickup address',
  pickupCity: 'Pickup city',
};

/** Maps DEC-02 `error.fields[].field` names to form controls. */
const SERVER_FIELD_MAP: Record<string, DonationFormControlName> = {
  title: 'title',
  category: 'category',
  description: 'description',
  total_quantity: 'totalQuantity',
  quantity_unit: 'quantityUnit',
  allergen_info: 'allergenInfo',
  storage_instructions: 'storageInstructions',
  prepared_at: 'preparedAt',
  available_from: 'availableFrom',
  pickup_deadline: 'pickupDeadline',
  pickup_address: 'pickupAddress',
  pickup_city: 'pickupCity',
};

/** Fails when the value is empty or only whitespace. */
const notBlank: ValidatorFn = (control: AbstractControl) =>
  String(control.value ?? '').trim() ? null : { required: true };

/**
 * Positive number with at most two decimal places (backend NUMERIC(12, 2)).
 *
 * Angular's number-input value accessor stores a number (or null), while
 * tests/programmatic callers may still provide a string. Normalize both
 * shapes instead of assuming the control value is always a string.
 */
function quantityValidator(control: AbstractControl): ValidationErrors | null {
  const value: unknown = control.value;
  const raw = String(value ?? '').trim();

  if (!raw) {
    return { required: true };
  }

  if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
    return { invalidQuantity: true };
  }

  const quantity = Number(raw);

  if (!Number.isFinite(quantity) || quantity <= 0) {
    return { invalidQuantity: true };
  }

  return quantity > MAX_QUANTITY ? { quantityTooLarge: true } : null;
}

function dateTimeValidator(control: AbstractControl): ValidationErrors | null {
  return toTime(control.value) === null && String(control.value ?? '').trim()
    ? { invalidDateTime: true }
    : null;
}

/**
 * Meal Connect business time is Asia/Colombo (UTC+05:30, no DST).
 * `datetime-local` values are wall-clock times, so parse their calendar
 * fields explicitly instead of letting `Date` apply the browser timezone
 * or silently roll impossible dates (for example February 30) forward.
 */
const DATE_TIME_LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/;
const COLOMBO_UTC_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

function toTime(value: unknown): number | null {
  const raw = String(value ?? '').trim();
  const match = DATE_TIME_LOCAL.exec(raw);

  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] ?? '0');
  const millisecond = Number((match[7] ?? '').padEnd(3, '0') || '0');

  if (month < 1 || month > 12 || hour > 23 || minute > 59 || second > 59) {
    return null;
  }

  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

  if (day < 1 || day > daysInMonth[month - 1]) {
    return null;
  }

  const localAsUtc = new Date(0);
  localAsUtc.setUTCFullYear(year, month - 1, day);
  localAsUtc.setUTCHours(hour, minute, second, millisecond);

  return localAsUtc.getTime() - COLOMBO_UTC_OFFSET_MS;
}

/** `pickup_deadline` must be strictly after `available_from`. */
const deadlineAfterAvailable: ValidatorFn = (group: AbstractControl) => {
  const available = toTime(group.get('availableFrom')?.value);
  const deadline = toTime(group.get('pickupDeadline')?.value);

  if (available === null || deadline === null) {
    return null;
  }

  return deadline > available ? null : { deadlineNotAfterAvailable: true };
};

/** `prepared_at` may not be later than `pickup_deadline`. */
const preparedNotAfterDeadline: ValidatorFn = (group: AbstractControl) => {
  const prepared = toTime(group.get('preparedAt')?.value);
  const deadline = toTime(group.get('pickupDeadline')?.value);

  if (prepared === null || deadline === null) {
    return null;
  }

  return prepared <= deadline ? null : { preparedAfterDeadline: true };
};

/** "Other" category needs a short description. */
const customCategoryRequired: ValidatorFn = (group: AbstractControl) => {
  const category = group.get('category')?.value;
  const custom = String(group.get('customCategory')?.value ?? '').trim();

  return category === 'other' && !custom ? { customCategoryRequired: true } : null;
};

const requiredText = (maxLength: number): FormControl<string> =>
  new FormControl('', {
    nonNullable: true,
    validators: [notBlank, Validators.maxLength(maxLength)],
  });

const optionalText = (maxLength: number): FormControl<string> =>
  new FormControl('', {
    nonNullable: true,
    validators: [Validators.maxLength(maxLength)],
  });

const dateTime = (required: boolean): FormControl<string> =>
  new FormControl('', {
    nonNullable: true,
    validators: required ? [notBlank, dateTimeValidator] : [dateTimeValidator],
  });

/**
 * Converts a Colombo `datetime-local` value into a timezone-aware UTC
 * ISO 8601 string. The equivalent instant is unchanged; only the offset
 * representation differs from the MEAL-110 example.
 */
function toIsoDateTime(localValue: string): string {
  const time = toTime(localValue);

  if (time === null) {
    throw new RangeError('Invalid datetime-local value.');
  }

  return new Date(time).toISOString();
}

/** Converts the number input's runtime value without calling string methods on it. */
function toQuantity(value: unknown): number {
  return typeof value === 'number' ? value : Number(String(value ?? '').trim());
}

function toKebab(name: DonationFormControlName): string {
  return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

@Component({
  selector: 'app-create-donation',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './create-donation.html',
  styleUrl: './create-donation.scss',
})
export class CreateDonation {
  protected readonly categories = FOOD_CATEGORIES;
  protected readonly quantityUnitSuggestions = QUANTITY_UNIT_SUGGESTIONS;
  protected readonly limits = FIELD_LIMITS;

  private readonly navigationSession = inject(NavigationSessionService);
  private readonly actionPermissions = inject(ActionPermissionsService);
  private readonly donationsApi = inject(DonationsApi);
  private readonly destroyRef = inject(DestroyRef);

  /** Shared MEAL-82/MEAL-227 session and permission state. */
  protected readonly accessToken = this.navigationSession.accessToken;
  protected readonly canCreateDonation = this.actionPermissions.canCreateDonation;

  readonly form = new FormGroup<DonationFormControls>(
    {
      title: requiredText(FIELD_LIMITS.title),
      category: new FormControl('', {
        nonNullable: true,
        validators: [notBlank],
      }),
      customCategory: new FormControl('', {
        nonNullable: true,
        validators: [Validators.maxLength(FIELD_LIMITS.category)],
      }),
      description: optionalText(FIELD_LIMITS.description),
      totalQuantity: new FormControl<number | null>(null, {
        validators: [quantityValidator],
      }),
      quantityUnit: requiredText(FIELD_LIMITS.quantityUnit),
      allergenInfo: optionalText(FIELD_LIMITS.allergenInfo),
      storageInstructions: optionalText(FIELD_LIMITS.storageInstructions),
      preparedAt: dateTime(false),
      availableFrom: dateTime(true),
      pickupDeadline: dateTime(true),
      pickupAddress: requiredText(FIELD_LIMITS.pickupAddress),
      pickupCity: requiredText(FIELD_LIMITS.pickupCity),
    },
    {
      validators: [deadlineAfterAvailable, preparedNotAfterDeadline, customCategoryRequired],
    },
  );

  /** The save action currently in flight (`draft`, `available`) or null. */
  protected readonly isSaving = signal<'draft' | 'available' | null>(null);

  protected readonly submitError = signal<string | null>(null);

  /** Controls that need attention after the most recent save attempt. */
  protected readonly invalidFields = signal<DonationFormControlName[]>([]);

  /** True when "Save and publish" was blocked by a passed pickup deadline. */
  private readonly publishDeadlinePassed = signal(false);

  protected readonly savedDonation = signal<DonationRecord | null>(null);

  protected readonly savedStatusLabel = computed(() =>
    this.savedDonation()?.status === 'available' ? 'Published' : 'Draft',
  );

  private readonly serverErrors = new Map<DonationFormControlName, string>();

  constructor() {
    for (const name of CONTROL_NAMES) {
      const control: AbstractControl = this.form.controls[name];

      control.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
        this.serverErrors.delete(name);

        if (name === 'category') {
          this.serverErrors.delete('customCategory');
        }

        if (name === 'pickupDeadline') {
          this.publishDeadlinePassed.set(false);
        }

        this.refreshInvalidFields();
      });
    }
  }

  protected isInvalid(name: DonationFormControlName): boolean {
    return this.errorFor(name) !== null;
  }

  protected describedBy(name: DonationFormControlName): string | null {
    const base = `donation-${toKebab(name)}`;
    const ids = [`${base}-hint`];

    if (this.errorFor(name)) {
      ids.push(`${base}-error`);
    }

    return ids.join(' ');
  }

  protected labelFor(name: DonationFormControlName): string {
    return LABELS[name];
  }

  protected fieldId(name: DonationFormControlName): string {
    return `donation-${toKebab(name)}`;
  }

  /**
   * Returns the guidance message for a control, or null when the control
   * has no problem to show. Server (DEC-02) messages take precedence.
   */
  protected errorFor(name: DonationFormControlName): string | null {
    const serverMessage = this.serverErrors.get(name);

    if (serverMessage) {
      return serverMessage;
    }

    const control = this.form.controls[name];
    const touched = control.touched;

    switch (name) {
      case 'pickupDeadline':
        if (
          this.form.hasError('deadlineNotAfterAvailable') &&
          (touched || this.form.controls.availableFrom.touched)
        ) {
          return 'Pickup deadline must be later than the available from time.';
        }

        if (this.publishDeadlinePassed()) {
          return 'Pickup deadline must be in the future to publish. Save as a draft or choose a later deadline.';
        }
        break;
      case 'preparedAt':
        if (
          this.form.hasError('preparedAfterDeadline') &&
          (touched || this.form.controls.pickupDeadline.touched)
        ) {
          return 'Prepared time cannot be later than the pickup deadline.';
        }
        break;
      case 'customCategory':
        if (
          this.form.hasError('customCategoryRequired') &&
          (touched || this.form.controls.category.touched)
        ) {
          return 'Describe the food category.';
        }
        break;
      default:
        break;
    }

    if (!touched || control.valid) {
      return null;
    }

    if (control.hasError('required')) {
      return `${LABELS[name]} is required.`;
    }

    if (control.hasError('invalidQuantity')) {
      return 'Enter a quantity greater than 0 with up to two decimal places.';
    }

    if (control.hasError('quantityTooLarge')) {
      return 'The quantity is too large (maximum 9,999,999,999.99).';
    }

    if (control.hasError('invalidDateTime')) {
      return 'Enter a valid date and time.';
    }

    if (control.hasError('maxlength')) {
      const limit = control.getError('maxlength')?.requiredLength as number | undefined;

      return limit ? `Use ${limit} characters or fewer.` : 'The value is too long.';
    }

    return `Check the ${LABELS[name].toLowerCase()}.`;
  }

  protected save(status: 'draft' | 'available'): void {
    if (this.isSaving() || this.savedDonation()) {
      return;
    }

    this.submitError.set(null);
    this.publishDeadlinePassed.set(false);
    this.serverErrors.clear();
    this.form.markAllAsTouched();

    const sessionExpired = this.navigationSession.expireSessionIfNeeded();
    const token = this.accessToken();

    if (!token) {
      this.invalidFields.set([]);
      this.submitError.set(
        sessionExpired
          ? 'Your session has expired. Sign in again to save this listing.'
          : 'Sign in with an approved restaurant account to save this listing.',
      );
      return;
    }

    if (!this.canCreateDonation()) {
      this.invalidFields.set([]);
      this.submitError.set('Your account is not approved to create donation listings.');
      return;
    }

    const invalid = CONTROL_NAMES.filter((name) => this.errorFor(name) !== null);

    this.invalidFields.set(invalid);

    if (invalid.length > 0) {
      return;
    }

    if (status === 'available' && !this.hasFutureDeadline()) {
      this.publishDeadlinePassed.set(true);
      this.invalidFields.set(['pickupDeadline']);
      return;
    }

    this.isSaving.set(status);

    this.donationsApi
      .createDonation(this.buildRequest(status), token)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isSaving.set(null)),
      )
      .subscribe({
        next: ({ data }) => this.onSaved(data),
        error: (response: unknown) => this.handleError(response),
      });
  }

  protected createAnother(): void {
    this.form.reset();
    this.serverErrors.clear();
    this.invalidFields.set([]);
    this.submitError.set(null);
    this.savedDonation.set(null);
  }

  /** Builds the `POST /api/v1/donations` body from the form values. */
  protected buildRequest(status: 'draft' | 'available'): CreateDonationRequest {
    const value = this.form.getRawValue();

    const trimmed = (input: string) => input.trim();
    const optional = (input: string) => trimmed(input) || null;

    return {
      status,
      title: trimmed(value.title),
      category: value.category === 'other' ? trimmed(value.customCategory) : value.category,
      description: optional(value.description),
      total_quantity: toQuantity(value.totalQuantity),
      quantity_unit: trimmed(value.quantityUnit),
      allergen_info: optional(value.allergenInfo),
      storage_instructions: optional(value.storageInstructions),
      prepared_at: value.preparedAt ? toIsoDateTime(value.preparedAt) : null,
      available_from: toIsoDateTime(value.availableFrom),
      pickup_deadline: toIsoDateTime(value.pickupDeadline),
      pickup_address: trimmed(value.pickupAddress),
      pickup_city: trimmed(value.pickupCity),
    };
  }

  /** Recompute the summary after each correction without waiting for resubmit. */
  private refreshInvalidFields(): void {
    if (this.invalidFields().length === 0) {
      return;
    }

    this.invalidFields.set(CONTROL_NAMES.filter((name) => this.errorFor(name) !== null));
  }

  private hasFutureDeadline(): boolean {
    const deadline = toTime(this.form.controls.pickupDeadline.value);

    return deadline !== null && deadline > Date.now();
  }

  private onSaved(donation: DonationRecord): void {
    this.savedDonation.set(donation);
    this.invalidFields.set([]);
    this.submitError.set(null);
  }

  private handleError(response: unknown): void {
    const status = httpStatus(response);
    const body = response instanceof HttpErrorResponse ? response.error : response;

    if (status === 401) {
      // Keep logout/expiry behaviour identical to the shared MEAL-82 session.
      this.navigationSession.clear();
      this.submitError.set('Your session has expired. Sign in again to save this listing.');
      return;
    }

    const parsed = parseApiError(body);

    if (parsed && parsed.error.fields.length > 0) {
      this.applyServerErrors(parsed.error.fields);
    }

    const fallback =
      status === 403
        ? 'Your organization is not approved to create donations yet.'
        : 'We could not save the listing. Please try again.';

    this.submitError.set(apiErrorMessage(body, fallback));
  }

  private applyServerErrors(fields: ApiFieldError[]): void {
    const invalid = new Set(this.invalidFields());

    for (const fieldError of fields) {
      let name = SERVER_FIELD_MAP[fieldError.field];

      if (!name) {
        continue;
      }

      // The backend sees the merged free-text category, so an error for
      // `category` belongs on the custom-category input while "Other" is
      // selected.
      if (name === 'category' && this.form.controls.category.value === 'other') {
        name = 'customCategory';
      }

      this.serverErrors.set(name, fieldError.message);
      this.form.controls[name].markAsTouched();
      invalid.add(name);
    }

    this.invalidFields.set([...invalid]);
  }
}
