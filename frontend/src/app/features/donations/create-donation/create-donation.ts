
import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';

import { NavigationSessionService } from '../../../core/services/navigation-session';
import { DonationApi } from '../services/donation-api';
import type { Donation, DonationPayload } from '../models/donation';

const COLOMBO_OFFSET_MINUTES = 330;

const nonWhitespace: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null =>
  typeof control.value === 'string' && !control.value.trim()
    ? { whitespace: true }
    : null;

const donationDateValidator: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null => {
  const form = control as FormGroup;

  const availableFrom = form.get('available_from')?.value;
  const pickupDeadline = form.get('pickup_deadline')?.value;
  const preparedAt = form.get('prepared_at')?.value;

  if (!availableFrom || !pickupDeadline) {
    return null;
  }

  // datetime-local values use the same Colombo wall-clock timezone.
  if (pickupDeadline <= availableFrom) {
    return { deadlineBeforeAvailability: true };
  }

  if (preparedAt && preparedAt > pickupDeadline) {
    return { preparedAfterDeadline: true };
  }

  return null;
};

@Component({
  selector: 'app-create-donation',
  imports: [ReactiveFormsModule],
  templateUrl: './create-donation.html',
  styleUrl: './create-donation.scss',
})
export class CreateDonation {
  private readonly api = inject(DonationApi);
  private readonly session = inject(NavigationSessionService);
  private readonly destroyRef = inject(DestroyRef);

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
          nonWhitespace,
          Validators.maxLength(100),
        ],
      }),

      description: new FormControl('', {
        nonNullable: true,
      }),

      total_quantity: new FormControl<number | null>(null, {
        validators: [
          Validators.required,
          Validators.min(0.01),
          Validators.max(9999999999.99),
          Validators.pattern(/^\d{1,10}(\.\d{1,2})?$/),
        ],
      }),

      quantity_unit: new FormControl('', {
        nonNullable: true,
        validators: [
          Validators.required,
          nonWhitespace,
          Validators.maxLength(30),
        ],
      }),

      available_from: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required],
      }),

      pickup_deadline: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required],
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

  readonly saving = signal(false);
  readonly publishing = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly serverFieldErrors = signal<string[]>([]);
  readonly successMessage = signal<string | null>(null);
  readonly donation = signal<Donation | null>(null);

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
      !this.publishing() &&
      !this.saving(),
  );

  saveDraft(): void {
    if (
      this.saving() ||
      this.publishing() ||
      this.donation()
    ) {
      return;
    }

    this.errorMessage.set(null);
    this.successMessage.set(null);

    this.form.markAllAsTouched();

    if (this.form.hasError('deadlineBeforeAvailability')) {
      this.errorMessage.set(
        'Pickup deadline must be after availability starts.',
      );
      return;
    }

    if (this.form.hasError('preparedAfterDeadline')) {
      this.errorMessage.set(
        'Prepared time cannot be after the pickup deadline.',
      );
      return;
    }

    if (this.form.invalid) {
      return;
    }

    const token = this.session.accessToken();
    const account = this.session.account();

    if (!token || !account || !this.session.isAuthenticated()) {
      this.errorMessage.set(
        'Your session has expired. Please sign in again.',
      );
      return;
    }

    const value = this.form.getRawValue();

    const availableFrom = this.toIso(value.available_from);
    const pickupDeadline = this.toIso(value.pickup_deadline);
    const preparedAt = value.prepared_at
      ? this.toIso(value.prepared_at)
      : null;

    if (
      !availableFrom ||
      !pickupDeadline ||
      (value.prepared_at && !preparedAt)
    ) {
      this.errorMessage.set('Enter valid date and time values.');
      return;
    }

    const payload: DonationPayload = {
      status: 'draft',
      title: value.title.trim(),
      category: value.category.trim(),
      description: value.description.trim() || null,
      total_quantity: Number(value.total_quantity),
      quantity_unit: value.quantity_unit.trim(),
      allergen_info: value.allergen_info.trim() || null,
      storage_instructions:
        value.storage_instructions.trim() || null,
      prepared_at: preparedAt,
      available_from: availableFrom,
      pickup_deadline: pickupDeadline,
      pickup_address: value.pickup_address.trim(),
      pickup_city: value.pickup_city.trim(),
    };

    this.saving.set(true);
    // Prevent edits while the request is in flight so the displayed form
    // cannot diverge from the payload being persisted.
    this.form.disable();

    this.api
      .createDraft(payload, token)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (this.isCurrentSession(token, account.userId, account.organizationId)) this.saving.set(false);
        }),
      )
      .subscribe({
        next: response => {
          if (!this.isCurrentSession(token, account.userId, account.organizationId)) return;
          this.donation.set(response.data);
          this.form.disable();

          this.successMessage.set(
            'Donation saved as a draft. Review the details below, then publish when ready.',
          );
        },

        error: error => {
          if (!this.isCurrentSession(token, account.userId, account.organizationId)) return;
          this.form.enable();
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

  publish(): void {
    const donation = this.donation();

    if (
      !donation ||
      donation.status !== 'draft' ||
      this.publishing() ||
      this.saving()
    ) {
      return;
    }

    const token = this.session.accessToken();
    const account = this.session.account();

    if (!token || !account || !this.session.isAuthenticated()) {
      this.errorMessage.set(
        'Your session has expired. Please sign in again.',
      );
      this.successMessage.set(null);
      return;
    }

    if (
      new Date(donation.pickup_deadline).getTime() <= Date.now()
    ) {
      this.errorMessage.set(
        'This donation has expired and cannot be published.',
      );
      this.successMessage.set(null);
      return;
    }

    this.errorMessage.set(null);
    this.successMessage.set(null);
    this.publishing.set(true);

    this.api
      .publish(donation.donation_id, token)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (this.isCurrentSession(token, account.userId, account.organizationId)) this.publishing.set(false);
        }),
      )
      .subscribe({
        next: response => {
          if (!this.isCurrentSession(token, account.userId, account.organizationId)) return;
          this.donation.set(response.data);

          if (response.data.status === 'available') {
            const startsAt = new Date(response.data.available_from).getTime();
            this.successMessage.set(startsAt > Date.now()
              ? `Your donation is published and will be discoverable by NGOs from ${new Date(startsAt).toLocaleString()}.`
              : 'Your donation is published and available to NGOs now.');
          } else {
            this.errorMessage.set(
              'The server did not confirm that the donation was published.',
            );
          }
        },

        error: error => {
          if (!this.isCurrentSession(token, account.userId, account.organizationId)) return;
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

  private isCurrentSession(token: string, userId: number, organizationId: number | null | undefined): boolean {
    const current = this.session.account();
    return this.session.accessToken() === token && this.session.isAuthenticated() &&
      current?.userId === userId && current.organizationId === organizationId &&
      !this.session.expireSessionIfNeeded();
  }

  private applyServerFieldErrors(error: unknown): void {
    if (!(error instanceof HttpErrorResponse)) return;
    const fields = error.error?.error?.fields;
    if (!Array.isArray(fields)) return;
    const messages: string[] = [];
    for (const item of fields) {
      if (!item || typeof item.field !== 'string' || typeof item.message !== 'string') continue;
      const name = item.field.split('.').at(-1) as keyof typeof this.form.controls;
      const control = this.form.controls[name];
      if (!control) continue;
      const submittedValue = control.value;
      control.addValidators(() => control.value === submittedValue
        ? { server: item.message }
        : null);
      control.updateValueAndValidity();
      control.markAsTouched();
      messages.push(item.message);
    }
    this.serverFieldErrors.set(messages);
  }

  /**
   * Convert a datetime-local value interpreted as Asia/Colombo
   * into a UTC ISO string, independently of the browser timezone.
   */
  private toIso(value: string): string | null {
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

    const wallClockAsUtc = new Date(
      Date.UTC(
        year,
        month - 1,
        day,
        hour,
        minute,
        second,
        millisecond,
      ),
    );

    // Reject invalid calendar dates, such as February 30.
    if (
      wallClockAsUtc.getUTCFullYear() !== year ||
      wallClockAsUtc.getUTCMonth() !== month - 1 ||
      wallClockAsUtc.getUTCDate() !== day
    ) {
      return null;
    }

    const utcTimestamp =
      wallClockAsUtc.getTime() -
      COLOMBO_OFFSET_MINUTES * 60 * 1000;

    return new Date(utcTimestamp).toISOString();
  }

  private getErrorMessage(
    error: unknown,
    fallback: string,
  ): string {
    if (error instanceof HttpErrorResponse) {
      const message = error.error?.error?.message;

      if (typeof message === 'string' && message.trim()) {
        return message.trim();
      }

      switch (error.status) {
        case 401:
          return 'Your session has expired. Please sign in again.';

        case 403:
          return 'Your account must have an approved organization to publish donations.';

        case 404:
          return 'The donation could not be found or is not owned by your organization.';

        case 409:
          return 'This donation has expired or can no longer be published.';

        case 422:
          return 'Some donation details are invalid. Review the highlighted fields.';
      }
    }

    return fallback;
  }
}
