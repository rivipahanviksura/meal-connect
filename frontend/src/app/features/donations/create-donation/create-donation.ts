import { FoodSafety } from '../../../shared/food-safety/food-safety';

import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';

import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';

import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';

import {
  takeUntilDestroyed,
  toSignal,
} from '@angular/core/rxjs-interop';
import { finalize, interval, map } from 'rxjs';

import { NavigationSessionService } from '../../../core/services/navigation-session';
import { DonationApi } from '../services/donation-api';
import { ActionPermissionsService } from '../../../core/services/action-permissions';

import type {
  Donation,
  DonationPayload,
} from '../models/donation';


// ======================================================
// Constants
// ======================================================

const COLOMBO_OFFSET_MINUTES = 330;

const FOOD_CATEGORIES = [
  'prepared_meals',
  'bakery',
  'fruits_vegetables',
  'dairy',
  'packaged_food',
  'other',
] as const;

const QUANTITY_UNITS = [
  'portions',
  'kg',
  'g',
  'packets',
  'boxes',
  'items',
  'litres',
] as const;


// ======================================================
// Custom validators
// ======================================================

const nonWhitespace: ValidatorFn = control => {
  const value = control.value;

  return typeof value === 'string' &&
    value.length > 0 &&
    !value.trim()
    ? { whitespace: true }
    : null;
};


function allowedValues(
  values: readonly string[],
): ValidatorFn {
  return control => {
    if (!control.value) {
      return null;
    }

    return values.includes(control.value)
      ? null
      : { invalidOption: true };
  };
}


// ======================================================
// Date and time conversion
// ======================================================

function toColomboIso(value: string): string | null {
  if (!value) {
    return null;
  }

  const match = value.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/,
  );

  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] ?? 0);

  const millisecond = Number(
    (match[7] ?? '0').padEnd(3, '0'),
  );

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return null;
  }

  const wallClock = new Date(0);

  wallClock.setUTCFullYear(year, month - 1, day);

  wallClock.setUTCHours(
    hour,
    minute,
    second,
    millisecond,
  );

  if (
    wallClock.getUTCFullYear() !== year ||
    wallClock.getUTCMonth() !== month - 1 ||
    wallClock.getUTCDate() !== day
  ) {
    return null;
  }

  const timestamp =
    wallClock.getTime() -
    COLOMBO_OFFSET_MINUTES * 60 * 1000;

  return new Date(timestamp).toISOString();
}


const validDateTime: ValidatorFn = control => {
  if (!control.value) {
    return null;
  }

  return typeof control.value === 'string' &&
    toColomboIso(control.value)
    ? null
    : { invalidDateTime: true };
};


const donationDateValidator: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null => {
  const availableFrom = toColomboIso(
    control.get('available_from')?.value ?? '',
  );

  const pickupDeadline = toColomboIso(
    control.get('pickup_deadline')?.value ?? '',
  );

  const preparedAt = toColomboIso(
    control.get('prepared_at')?.value ?? '',
  );

  if (!availableFrom || !pickupDeadline) {
    return null;
  }

  const availableTime = Date.parse(availableFrom);
  const deadlineTime = Date.parse(pickupDeadline);

  const errors: ValidationErrors = {};

  if (deadlineTime <= availableTime) {
    errors['deadlineBeforeAvailability'] = true;
  }

  if (
    preparedAt &&
    Date.parse(preparedAt) > deadlineTime
  ) {
    errors['preparedAfterDeadline'] = true;
  }

  return Object.keys(errors).length
    ? errors
    : null;
};


// ======================================================
// Session type
// ======================================================

type SessionSnapshot = {
  token: string;
  userId: number;
  organizationId: number | null | undefined;
};


// ======================================================
// Component
// ======================================================

@Component({
  selector: 'app-create-donation',
  imports: [ FoodSafety,ReactiveFormsModule, RouterLink],
  templateUrl: './create-donation.html',
  styleUrl: './create-donation.scss',
})
export class CreateDonation {

  // ====================================================
  // Dependencies
  // ====================================================

  private readonly api = inject(DonationApi);
  private readonly permissions = inject(ActionPermissionsService);

  readonly canCreateDonation = computed(
    () =>
      !!this.session.accessToken() &&
      this.permissions.canCreateDonation(),
  );

  private readonly session = inject(
    NavigationSessionService,
  );

  private readonly destroyRef = inject(DestroyRef);


  // ====================================================
  // Dropdown options
  // ====================================================

  readonly categories = [
    {
      value: 'prepared_meals',
      label: 'Prepared meals',
    },
    {
      value: 'bakery',
      label: 'Bakery',
    },
    {
      value: 'fruits_vegetables',
      label: 'Fruits and vegetables',
    },
    {
      value: 'dairy',
      label: 'Dairy',
    },
    {
      value: 'packaged_food',
      label: 'Packaged food',
    },
    {
      value: 'other',
      label: 'Other',
    },
  ];


  readonly units = [
    {
      value: 'portions',
      label: 'Portions',
    },
    {
      value: 'kg',
      label: 'Kilograms (kg)',
    },
    {
      value: 'g',
      label: 'Grams (g)',
    },
    {
      value: 'packets',
      label: 'Packets',
    },
    {
      value: 'boxes',
      label: 'Boxes',
    },
    {
      value: 'items',
      label: 'Items',
    },
    {
      value: 'litres',
      label: 'Litres',
    },
  ];


  // ====================================================
  // Reactive form
  // ====================================================

  readonly form = new FormGroup(
    {
      title: new FormControl('', {
        nonNullable: true,
        validators: [
          Validators.required,
          nonWhitespace,
          Validators.maxLength(180),
        ],
      }),

      category: new FormControl('', {
        nonNullable: true,
        validators: [
          Validators.required,
          allowedValues(FOOD_CATEGORIES),
        ],
      }),

      description: new FormControl('', {
        nonNullable: true,
      }),

      total_quantity: new FormControl<number | null>(
        null,
        {
          validators: [
            Validators.required,
            Validators.min(0.01),
            Validators.max(9999999999.99),
            Validators.pattern(
              /^\d{1,10}(\.\d{1,2})?$/,
            ),
          ],
        },
      ),

      quantity_unit: new FormControl('', {
        nonNullable: true,
        validators: [
          Validators.required,
          allowedValues(QUANTITY_UNITS),
        ],
      }),

      available_from: new FormControl('', {
        nonNullable: true,
        validators: [
          Validators.required,
          validDateTime,
        ],
      }),

      pickup_deadline: new FormControl('', {
        nonNullable: true,
        validators: [
          Validators.required,
          validDateTime,
        ],
      }),

      pickup_address: new FormControl('', {
        nonNullable: true,
        validators: [
          Validators.required,
          nonWhitespace,
          Validators.maxLength(255),
        ],
      }),

      pickup_city: new FormControl('', {
        nonNullable: true,
        validators: [
          Validators.required,
          nonWhitespace,
          Validators.maxLength(120),
        ],
      }),

      prepared_at: new FormControl('', {
        nonNullable: true,
        validators: [validDateTime],
      }),

      storage_instructions: new FormControl('', {
        nonNullable: true,
      }),

      allergen_info: new FormControl('', {
        nonNullable: true,
      }),
    },

    {
      validators: [donationDateValidator],
    },
  );


  // ====================================================
  // Component state
  // ====================================================

  readonly saving = signal(false);

  readonly publishing = signal(false);

  readonly errorMessage = signal<string | null>(null);

  readonly successMessage = signal<string | null>(null);

  private readonly fieldErrors = signal<
    Record<string, string>
  >({});

  readonly serverFieldErrors = computed(() =>
    Object.values(this.fieldErrors()),
  );

  readonly donation = signal<Donation | null>(null);

  private requestVersion = 0;

  private activeSession: SessionSnapshot | null = null;


  // ====================================================
  // Computed state
  // ====================================================

  readonly isDraftSaved = computed(
    () => this.donation()?.status === 'draft',
  );

  readonly isPublished = computed(
    () => this.donation()?.status === 'available',
  );

  readonly canPublish = computed(
    () =>
      this.isDraftSaved() &&
      this.donation()?.donation_id !== undefined &&
      !this.saving() &&
      !this.publishing() &&
      !!this.session.accessToken() &&
      this.permissions.canPublishDonation() &&
      this.session.isAuthenticated(),
  );


  private readonly currentTime = toSignal(
    interval(1000).pipe(
      map(() => Date.now()),
    ),
    { initialValue: Date.now() },
  );

  readonly publishedAvailabilityMessage = computed(() => {
    const donation = this.donation();

    if (!donation || donation.status !== 'available') {
      return '';
    }

    const now = this.currentTime();
    const deadline = Date.parse(donation.pickup_deadline);

    if (now >= deadline) {
      return (
        'Your donation has expired and is no longer ' +
        'available for new requests.'
      );
    }

    const startsAt = Date.parse(
      donation.available_from,
    );

    if (startsAt > now) {
      return (
        'Your donation is published and will be ' +
        'discoverable by NGOs from ' +
        this.formatColomboTime(donation.available_from) +
        '.'
      );
    }

    return 'Your donation is published and available to NGOs now.';
  });


  // ====================================================
  // Constructor
  // ====================================================

  constructor() {
    this.activeSession = this.getSessionSnapshot();

    // Reset private form state when the session changes.
    effect(() => {
      const current = this.getSessionSnapshot();

      untracked(() => {
        if (
          !this.sameSession(
            this.activeSession,
            current,
          )
        ) {
          this.activeSession = current;

          this.resetForSessionChange();
        }
      });
    });


    // Clear server errors when their fields are edited.
    // FIX: Use a common AbstractControl type to avoid
    // incompatible Observable union method signatures.

    const controls = this.form.controls;

    for (const name of Object.keys(controls)) {

      const control: AbstractControl<
        string | number | null
      > = controls[name as keyof typeof controls];

      control.valueChanges
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(() => {
          this.clearFieldError(name);
        });
    }
  }


  // ====================================================
  // Save donation as draft
  // ====================================================

  saveDraft(): void {
    if (
      this.session.expireSessionIfNeeded() ||
      !this.canCreateDonation()
    ) {
      return;
    }

    if (
      this.saving() ||
      this.publishing() ||
      this.donation()
    ) {
      return;
    }

    this.clearFeedback();

    this.clearServerErrors();

    this.form.markAllAsTouched();

    if (this.form.invalid) {
      this.errorMessage.set(
        'Please correct the highlighted fields.',
      );

      return;
    }

    const session = this.getValidSession();

    if (!session) {
      return;
    }

    const value = this.form.getRawValue();

    const availableFrom = toColomboIso(
      value.available_from,
    );

    const pickupDeadline = toColomboIso(
      value.pickup_deadline,
    );

    const preparedAt = value.prepared_at
      ? toColomboIso(value.prepared_at)
      : null;

    if (
      !availableFrom ||
      !pickupDeadline ||
      (value.prepared_at && !preparedAt)
    ) {
      this.errorMessage.set(
        'Enter valid date and time values.',
      );

      return;
    }


    // Prevent saving expired pickup deadlines.

    if (Date.parse(pickupDeadline) <= Date.now()) {
      this.setFieldError(
        'pickup_deadline',
        'Pickup deadline must be in the future.',
      );

      this.errorMessage.set(
        'Choose a future pickup deadline.',
      );

      return;
    }


    // Create the API request payload.

    const payload: DonationPayload = {
      status: 'draft',

      title: value.title.trim(),

      category: value.category,

      description: value.description.trim() || null,

      total_quantity: Number(value.total_quantity),

      quantity_unit: value.quantity_unit,

      allergen_info:
        value.allergen_info.trim() || null,

      storage_instructions:
        value.storage_instructions.trim() || null,

      prepared_at: preparedAt,

      available_from: availableFrom,

      pickup_deadline: pickupDeadline,

      pickup_address: value.pickup_address.trim(),

      pickup_city: value.pickup_city.trim(),
    };


    const version = ++this.requestVersion;

    this.saving.set(true);

    this.form.disable({ emitEvent: false });


    this.api
      .createDraft(payload, session.token)

      .pipe(
        takeUntilDestroyed(this.destroyRef),

        finalize(() => {
          if (
            this.acceptResponse(session, version)
          ) {
            this.saving.set(false);
          }
        }),
      )

      .subscribe({

        next: response => {
          if (
            !this.acceptResponse(session, version)
          ) {
            return;
          }

          if (response.data.status !== 'draft') {
            this.form.enable({ emitEvent: false });

            this.errorMessage.set(
              'The server did not confirm that the donation was saved as a draft.',
            );

            return;
          }

          this.donation.set(response.data);


          // Synchronize the form with saved server data.

          this.form.patchValue(
            {
              title: response.data.title,

              category: response.data.category,

              description:
                response.data.description ?? '',

              total_quantity: Number(
                response.data.total_quantity,
              ),

              quantity_unit:
                response.data.quantity_unit,

              allergen_info:
                response.data.allergen_info ?? '',

              storage_instructions:
                response.data.storage_instructions ?? '',

              pickup_address:
                response.data.pickup_address,

              pickup_city:
                response.data.pickup_city,

              available_from:
                this.toColomboInput(
                  response.data.available_from,
                ),

              pickup_deadline:
                this.toColomboInput(
                  response.data.pickup_deadline,
                ),

              prepared_at: response.data.prepared_at
                ? this.toColomboInput(
                    response.data.prepared_at,
                  )
                : '',
            },

            {
              emitEvent: false,
            },
          );


          this.successMessage.set(
            'Donation saved as a draft. Review the details, then publish when ready.',
          );
        },


        error: error => {
          if (
            !this.acceptResponse(session, version)
          ) {
            return;
          }

          this.form.enable({ emitEvent: false });

          this.applyServerFieldErrors(error);

          this.errorMessage.set(
            this.getErrorMessage(
              error,
              'We could not save this donation.',
            ),
          );
        },
      });
  }


  // ====================================================
  // Publish donation
  // ====================================================

  publish(): void {
    if (
      this.session.expireSessionIfNeeded() ||
      !this.session.accessToken()
    ) {
      this.errorMessage.set(
        'Your session has expired. Please sign in again.',
      );
      return;
    }

    if (!this.permissions.canPublishDonation()) {
      this.errorMessage.set(
        'You do not have permission to publish donations.',
      );
      return;
    }

    const donation = this.donation();

    if (
      !donation ||
      donation.status !== 'draft' ||
      this.publishing() ||
      this.saving()
    ) {
      return;
    }

    this.clearFeedback();

    this.clearServerErrors();

    const session = this.getValidSession();

    if (!session) {
      return;
    }


    // Check donation organization ownership.

    if (
      donation.organization_id !==
      session.organizationId
    ) {
      this.resetForSessionChange();

      this.errorMessage.set(
        'This donation does not belong to your organization.',
      );

      return;
    }


    // Prevent publication of expired donations.

    if (
      Date.parse(donation.pickup_deadline) <=
      Date.now()
    ) {
      this.errorMessage.set(
        'This donation has expired and cannot be published.',
      );

      return;
    }

    const version = ++this.requestVersion;

    this.publishing.set(true);


    this.api
      .publish(donation.donation_id, session.token)

      .pipe(
        takeUntilDestroyed(this.destroyRef),

        finalize(() => {
          if (
            this.acceptResponse(session, version)
          ) {
            this.publishing.set(false);
          }
        }),
      )

      .subscribe({

        next: response => {
          if (
            !this.acceptResponse(session, version)
          ) {
            return;
          }

          if (response.data.status !== 'available') {
            this.errorMessage.set(
              'The server did not confirm that the donation was published.',
            );

            return;
          }

          this.donation.set(response.data);
        },


        error: error => {
          if (
            !this.acceptResponse(session, version)
          ) {
            return;
          }

          this.applyServerFieldErrors(error);

          this.errorMessage.set(
            this.getErrorMessage(
              error,
              'We could not publish this donation.',
            ),
          );
        },
      });
  }


  // ====================================================
  // Field validation messages
  // ====================================================

  fieldError(
    name: keyof typeof this.form.controls,
  ): string | null {

    const serverError = this.fieldErrors()[name];

    if (serverError) {
      return serverError;
    }

    const control = this.form.controls[name];

    if (!control.touched) {
      return null;
    }


    // Required field messages.

    if (control.hasError('required')) {
      const requiredMessages: Record<string, string> = {
        title: 'Enter a donation title.',

        category: 'Select a food category.',

        total_quantity: 'Enter an available quantity.',

        quantity_unit: 'Select a quantity unit.',

        available_from: 'Choose an availability time.',

        pickup_deadline: 'Enter a pickup deadline.',

        pickup_address: 'Enter a pickup address.',

        pickup_city: 'Enter a pickup city.',
      };

      return (
        requiredMessages[name] ??
        'This field is required.'
      );
    }


    if (control.hasError('whitespace')) {
      return 'This field cannot contain only spaces.';
    }


    if (control.hasError('maxlength')) {
      const limit =
        control.errors?.['maxlength']?.requiredLength;

      return `Enter ${limit} characters or fewer.`;
    }


    if (control.hasError('invalidOption')) {
      return 'Select a valid option.';
    }


    if (control.hasError('invalidDateTime')) {
      return 'Enter a valid date and time.';
    }


    if (control.hasError('min')) {
      return 'Quantity must be at least 0.01.';
    }


    if (
      control.hasError('max') ||
      control.hasError('pattern')
    ) {
      return (
        'Use up to 10 integer digits ' +
        'and 2 decimal places.'
      );
    }


    if (
      name === 'pickup_deadline' &&
      this.form.hasError(
        'deadlineBeforeAvailability',
      )
    ) {
      return 'Pickup deadline must be after availability starts.';
    }


    if (
      name === 'prepared_at' &&
      this.form.hasError(
        'preparedAfterDeadline',
      )
    ) {
      return 'Prepared time cannot be after the pickup deadline.';
    }

    return null;
  }


  // ====================================================
  // Accessibility helper
  // ====================================================

  describedBy(
    name: keyof typeof this.form.controls,
  ): string {

    return this.fieldError(name)
      ? `${name}-help ${name}-error`
      : `${name}-help`;
  }


  // ====================================================
  // Session management
  // ====================================================

  private getSessionSnapshot(): SessionSnapshot | null {
    const token = this.session.accessToken();

    const account = this.session.account();

    if (
      !token ||
      !account ||
      !this.session.isAuthenticated() ||
      !this.permissions.canManageDonations()
    ) {
      return null;
    }

    return {
      token,

      userId: account.userId,

      organizationId: account.organizationId,
    };
  }


  private getValidSession(): SessionSnapshot | null {
    this.session.expireSessionIfNeeded();

    const current = this.getSessionSnapshot();

    if (!current) {
      this.errorMessage.set(
        'Your session has expired. Please sign in again.',
      );

      return null;
    }

    if (
      !this.sameSession(
        this.activeSession,
        current,
      )
    ) {
      this.activeSession = current;

      this.resetForSessionChange();

      this.errorMessage.set(
        'Your account has changed. Enter the donation details again.',
      );

      return null;
    }

    return current;
  }


  private sameSession(
    first: SessionSnapshot | null,
    second: SessionSnapshot | null,
  ): boolean {

    if (!first || !second) {
      return first === second;
    }

    return (
      first.token === second.token &&
      first.userId === second.userId &&
      first.organizationId === second.organizationId
    );
  }


  private acceptResponse(
    session: SessionSnapshot,
    version: number,
  ): boolean {

    if (version !== this.requestVersion) {
      return false;
    }

    this.session.expireSessionIfNeeded();

    const current = this.getSessionSnapshot();

    if (!this.sameSession(session, current)) {
      this.activeSession = current;

      this.resetForSessionChange();

      return false;
    }

    return true;
  }


  private resetForSessionChange(): void {
    this.requestVersion++;

    this.saving.set(false);

    this.publishing.set(false);

    this.donation.set(null);

    this.form.enable({
      emitEvent: false,
    });

    this.form.reset(undefined, {
      emitEvent: false,
    });

    this.clearFeedback();

    this.clearServerErrors();
  }


  // ====================================================
  // Feedback and error state
  // ====================================================

  private clearFeedback(): void {
    this.errorMessage.set(null);

    this.successMessage.set(null);
  }


  private clearServerErrors(): void {
    this.fieldErrors.set({});
  }


  private clearFieldError(name: string): void {
    this.fieldErrors.update(errors => {
      if (!(name in errors)) {
        return errors;
      }

      const next = { ...errors };

      delete next[name];

      return next;
    });
  }


  private setFieldError(
    name: string,
    message: string,
  ): void {

    this.fieldErrors.update(errors => ({
      ...errors,
      [name]: message,
    }));
  }


  // ====================================================
  // Backend validation error handling
  // ====================================================

  private applyServerFieldErrors(
    error: unknown,
  ): void {

    if (!(error instanceof HttpErrorResponse)) {
      return;
    }

    const fields = error.error?.error?.fields;

    if (!Array.isArray(fields)) {
      return;
    }

    for (const item of fields) {
      if (
        !item ||
        typeof item.field !== 'string' ||
        typeof item.message !== 'string'
      ) {
        continue;
      }

      const name = item.field.split('.').at(-1);

      if (
        !name ||
        !Object.prototype.hasOwnProperty.call(
          this.form.controls,
          name,
        )
      ) {
        continue;
      }

      const control =
        this.form.controls[
          name as keyof typeof this.form.controls
        ];

      control.markAsTouched();

      this.setFieldError(
        name,
        item.message,
      );
    }
  }


  // ====================================================
  // Colombo timezone formatting
  // ====================================================

  private formatColomboTime(value: string): string {
    return new Intl.DateTimeFormat('en-LK', {
      timeZone: 'Asia/Colombo',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(value));
  }


  private toColomboInput(value: string): string {
    const timestamp = Date.parse(value);

    if (!Number.isFinite(timestamp)) {
      return '';
    }

    return new Date(
      timestamp + COLOMBO_OFFSET_MINUTES * 60 * 1000,
    )
      .toISOString()
      .slice(0, 16);
  }


  // ====================================================
  // HTTP error messages
  // ====================================================

  private getErrorMessage(
    error: unknown,
    fallback: string,
  ): string {

    if (error instanceof HttpErrorResponse) {

      const message = error.error?.error?.message;

      if (
        typeof message === 'string' &&
        message.trim()
      ) {
        return message.trim();
      }

      switch (error.status) {

        case 401:
          return 'Your session has expired. Please sign in again.';

        case 403:
          return 'Your account does not have permission to perform this action.';

        case 404:
          return 'The donation could not be found or is not owned by your organization.';

        case 409:
          return 'This donation has expired or can no longer be published.';

        case 422:
          return 'Some donation details are invalid. Review the highlighted fields.';

        case 0:
          return 'Unable to connect to the server. Check your connection and try again.';
      }
    }

    return fallback;
  }
}
