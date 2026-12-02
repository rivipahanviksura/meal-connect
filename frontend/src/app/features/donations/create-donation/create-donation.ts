import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';

import {
  colomboLocalToEpoch,
  colomboLocalToIso,
  isDeadlineReached,
} from '../../../core/utils/colombo-datetime';
import { NavigationSessionService } from '../../../core/services/navigation-session';
import {
  DonationApi,
  donationApiErrorMessage,
  parseDonationApiError,
} from '../services/donation-api';
import type { CreateDonationRequest, DonationData, DonationDetailData } from '../models/donation';

type DonationFormControls = {
  title: FormControl<string>;
  category: FormControl<string>;
  description: FormControl<string>;
  totalQuantity: FormControl<string>;
  quantityUnit: FormControl<string>;
  preparedAt: FormControl<string>;
  availableFrom: FormControl<string>;
  pickupDeadline: FormControl<string>;
  pickupAddress: FormControl<string>;
  pickupCity: FormControl<string>;
  storageInstructions: FormControl<string>;
  allergenInfo: FormControl<string>;
};

type DonationFormControlName = keyof DonationFormControls;
type SubmitAction = 'draft' | 'publish';

const requiredText = (maxLength: number) =>
  new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/\S/), Validators.maxLength(maxLength)],
  });

const optionalText = () => new FormControl('', { nonNullable: true });

function positiveQuantity(control: AbstractControl<string>): ValidationErrors | null {
  const value = control.value.trim();

  if (!value) {
    return null;
  }

  const validFormat = /^\d{1,10}(?:\.\d{1,2})?$/.test(value);

  if (!validFormat || Number(value) <= 0) {
    return { quantity: true };
  }

  return null;
}

function colomboDateTime(control: AbstractControl<string>): ValidationErrors | null {
  const value = control.value.trim();

  if (!value) {
    return null;
  }

  return colomboLocalToIso(value) === null ? { colomboDateTime: true } : null;
}

/**
 * Cross-field checks mirror the backend DonationCreate validation without
 * replacing server-side enforcement.
 */
function donationWindowValidator(control: AbstractControl): ValidationErrors | null {
  const availableFrom = control.get('availableFrom')?.value as string;
  const pickupDeadline = control.get('pickupDeadline')?.value as string;
  const preparedAt = control.get('preparedAt')?.value as string;

  const errors: ValidationErrors = {};

  const availableFromEpoch = availableFrom ? colomboLocalToEpoch(availableFrom) : null;
  const pickupDeadlineEpoch = pickupDeadline ? colomboLocalToEpoch(pickupDeadline) : null;

  if (
    availableFromEpoch !== null &&
    pickupDeadlineEpoch !== null &&
    pickupDeadlineEpoch <= availableFromEpoch
  ) {
    errors['deadlineOrder'] = true;
  }

  if (preparedAt) {
    const preparedAtEpoch = colomboLocalToEpoch(preparedAt);

    if (
      preparedAtEpoch !== null &&
      pickupDeadlineEpoch !== null &&
      preparedAtEpoch > pickupDeadlineEpoch
    ) {
      errors['preparedAfterDeadline'] = true;
    }
  }

  return Object.keys(errors).length > 0 ? errors : null;
}

const fieldErrorMessages: Record<DonationFormControlName, { required: string; invalid: string }> = {
  title: {
    required: 'Enter a donation title.',
    invalid: 'Use a title of up to 180 characters.',
  },
  category: {
    required: 'Enter the food category.',
    invalid: 'Use a food category of up to 100 characters.',
  },
  description: {
    required: '',
    invalid: 'Check the description.',
  },
  totalQuantity: {
    required: 'Enter the total quantity.',
    invalid:
      'Enter a quantity greater than 0 with up to 10 whole-number digits and 2 decimal places.',
  },
  quantityUnit: {
    required: 'Select a quantity unit.',
    invalid: 'Select a valid quantity unit.',
  },
  preparedAt: {
    required: '',
    invalid: 'Enter a valid preparation date and time.',
  },
  availableFrom: {
    required: 'Select when the food becomes available.',
    invalid: 'Enter a valid availability date and time.',
  },
  pickupDeadline: {
    required: 'Select the pickup deadline.',
    invalid: 'Enter a valid pickup deadline.',
  },
  pickupAddress: {
    required: 'Enter the pickup address.',
    invalid: 'Use a pickup address of up to 255 characters.',
  },
  pickupCity: {
    required: 'Enter the pickup city.',
    invalid: 'Use a pickup city of up to 120 characters.',
  },
  storageInstructions: {
    required: '',
    invalid: 'Check the storage instructions.',
  },
  allergenInfo: {
    required: '',
    invalid: 'Check the allergen details.',
  },
};

const backendFieldMap: Record<string, DonationFormControlName> = {
  title: 'title',
  category: 'category',
  description: 'description',
  total_quantity: 'totalQuantity',
  quantity_unit: 'quantityUnit',
  prepared_at: 'preparedAt',
  available_from: 'availableFrom',
  pickup_deadline: 'pickupDeadline',
  pickup_address: 'pickupAddress',
  pickup_city: 'pickupCity',
  storage_instructions: 'storageInstructions',
  allergen_info: 'allergenInfo',
};

@Component({
  selector: 'app-create-donation',
  imports: [ReactiveFormsModule],
  templateUrl: './create-donation.html',
  styleUrl: './create-donation.scss',
})
export class CreateDonation {
  private readonly donationApi = inject(DonationApi);
  private readonly navigationSession = inject(NavigationSessionService);
  private readonly destroyRef = inject(DestroyRef);

  readonly form = new FormGroup<DonationFormControls>(
    {
      title: requiredText(180),
      category: requiredText(100),
      description: optionalText(),
      totalQuantity: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, positiveQuantity],
      }),
      quantityUnit: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required],
      }),
      preparedAt: new FormControl('', {
        nonNullable: true,
        validators: [colomboDateTime],
      }),
      availableFrom: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, colomboDateTime],
      }),
      pickupDeadline: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, colomboDateTime],
      }),
      pickupAddress: requiredText(255),
      pickupCity: requiredText(120),
      storageInstructions: optionalText(),
      allergenInfo: optionalText(),
    },
    { validators: donationWindowValidator },
  );

  readonly activeAction = signal<SubmitAction | null>(null);
  readonly isSubmitting = computed(() => this.activeAction() !== null);

  readonly submitted = signal(false);
  readonly savedDonation = signal<DonationData | DonationDetailData | null>(null);
  readonly published = signal(false);
  readonly successMessage = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);
  readonly validationMessages = signal<string[]>([]);

  readonly isPublished = computed(() => this.published());

  /**
   * Publish eligibility for the saved listing. With no saved donation yet,
   * publishing saves the draft first (MEAL-226 workflow). A listing that has
   * already left the draft state is never publishable again.
   */
  readonly canPublishSavedDraft = computed(() => {
    const donation = this.savedDonation();

    return donation === null || donation.status === 'draft';
  });

  constructor() {
    for (const control of Object.values(this.form.controls)) {
      control.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
        this.clearServerError(control);
      });
    }
  }

  showFieldError(name: DonationFormControlName): boolean {
    const control = this.form.controls[name];
    const interacted = control.touched || this.submitted();

    if (name === 'pickupDeadline' && this.form.hasError('deadlineOrder')) {
      return interacted;
    }

    if (name === 'preparedAt' && this.form.hasError('preparedAfterDeadline')) {
      return interacted;
    }

    return control.invalid && interacted;
  }

  isFieldInvalid(name: DonationFormControlName): boolean {
    return this.showFieldError(name);
  }

  fieldError(name: DonationFormControlName): string {
    const control = this.form.controls[name];
    const serverError = control.getError('server');

    if (typeof serverError === 'string' && serverError.trim()) {
      return serverError;
    }

    if (name === 'pickupDeadline' && this.form.hasError('deadlineOrder')) {
      return 'Pickup deadline must be after the availability start.';
    }

    if (name === 'preparedAt' && this.form.hasError('preparedAfterDeadline')) {
      return 'Preparation time cannot be after the pickup deadline.';
    }

    if (control.hasError('required') || control.hasError('pattern')) {
      return fieldErrorMessages[name].required;
    }

    return fieldErrorMessages[name].invalid;
  }

  describedBy(name: DonationFormControlName, hintId: string): string {
    return this.showFieldError(name) ? `${hintId} ${name}-error` : hintId;
  }

  saveDraft(): void {
    if (!this.beginSubmission('draft')) {
      return;
    }

    const accessToken = this.getAccessToken();

    if (!accessToken) {
      this.finishSubmission();
      this.showSessionExpired();
      return;
    }

    void this.persistDraftAndFinish(accessToken);
  }

  publish(): void {
    if (!this.beginSubmission('publish')) {
      return;
    }

    const accessToken = this.getAccessToken();

    if (!accessToken) {
      this.finishSubmission();
      this.showSessionExpired();
      return;
    }

    void this.publishAndFinish(accessToken);
  }

  createAnother(): void {
    this.form.enable();
    this.form.reset();
    this.form.markAsPristine();
    this.form.markAsUntouched();

    this.submitted.set(false);
    this.savedDonation.set(null);
    this.published.set(false);
    this.successMessage.set(null);
    this.errorMessage.set(null);
    this.validationMessages.set([]);
    this.activeAction.set(null);
  }

  private beginSubmission(action: SubmitAction): boolean {
    if (this.isSubmitting() || this.isPublished()) {
      return false;
    }

    this.submitted.set(true);
    this.form.markAllAsTouched();
    this.successMessage.set(null);
    this.errorMessage.set(null);
    this.validationMessages.set([]);

    if (this.form.invalid) {
      this.errorMessage.set('Please correct the highlighted fields before continuing.');
      this.validationMessages.set(this.collectValidationMessages());
      return false;
    }

    if (action === 'publish') {
      const pickupDeadline = colomboLocalToIso(this.form.controls.pickupDeadline.value);

      if (pickupDeadline !== null && isDeadlineReached(pickupDeadline)) {
        this.errorMessage.set(
          'The pickup deadline has passed. Update the pickup deadline before publishing. You can still save this listing as a draft.',
        );
        return false;
      }
    }

    this.activeAction.set(action);
    return true;
  }

  private async persistDraftAndFinish(accessToken: string): Promise<void> {
    try {
      const donation = await this.persistDraft(accessToken);

      this.savedDonation.set(donation);
      this.form.markAsPristine();
      this.successMessage.set(
        `Draft saved successfully (donation #${donation.donation_id}). It will remain hidden from NGOs until you publish it.`,
      );
    } catch (error) {
      this.showApiError(error, 'The donation draft could not be saved.');
    } finally {
      this.finishSubmission();
    }
  }

  private async publishAndFinish(accessToken: string): Promise<void> {
    let savingDraft = true;

    try {
      let donation = this.savedDonation();

      if (donation === null || this.form.dirty) {
        donation = await this.persistDraft(accessToken);
        this.savedDonation.set(donation);
        this.form.markAsPristine();
      }

      if (donation.status !== 'draft') {
        this.published.set(true);
        this.form.disable();
        this.successMessage.set(
          `Donation #${donation.donation_id} is already ${donation.status.replaceAll('_', ' ')}.`,
        );
        return;
      }

      savingDraft = false;

      const publishedDonation = await firstValueFrom(
        this.donationApi.publishDonation(donation.donation_id, accessToken),
      );

      this.savedDonation.set(publishedDonation.data);
      this.published.set(true);
      this.form.markAsPristine();
      this.form.disable();
      this.successMessage.set(
        `Donation #${publishedDonation.data.donation_id} was published successfully. Its status is now available to verified NGOs.`,
      );

      await this.refreshPublishedDonation(publishedDonation.data.donation_id, accessToken);
    } catch (error) {
      this.showApiError(
        error,
        savingDraft
          ? 'The donation draft could not be saved.'
          : 'The donation could not be published.',
      );

      const draft = this.savedDonation();

      if (!savingDraft && draft?.status === 'draft') {
        this.errorMessage.set(
          `Draft #${draft.donation_id} is saved, but publishing failed. ${this.errorMessage()} You can retry publishing without creating a duplicate draft.`,
        );
      }
    } finally {
      this.finishSubmission();
    }
  }

  private persistDraft(accessToken: string): Promise<DonationData> {
    const request = this.createRequest();
    const saved = this.savedDonation();

    if (saved?.status === 'draft') {
      // DonationUpdate does not accept lifecycle status; only create does.
      const { status: _status, ...updateRequest } = request;

      return firstValueFrom(
        this.donationApi.updateDonation(saved.donation_id, updateRequest, accessToken),
      ).then(({ data }) => data);
    }

    return firstValueFrom(
      this.donationApi.createDonation({ ...request, status: 'draft' }, accessToken),
    ).then(({ data }) => data);
  }

  /**
   * Re-read the donation after publishing so the status card reflects the
   * authoritative server state. A failed refresh must not turn a successful
   * publish into an error, so the publish response stays on screen.
   */
  private async refreshPublishedDonation(donationId: number, accessToken: string): Promise<void> {
    try {
      const detail = await firstValueFrom(this.donationApi.getDonation(donationId, accessToken));

      // The form may have been reset for a new donation while the refresh ran.
      if (this.savedDonation()?.donation_id !== donationId) {
        return;
      }

      this.savedDonation.set(detail.data);
    } catch {
      // Keep the data returned by the publish endpoint.
    }
  }

  private createRequest(): CreateDonationRequest {
    const value = this.form.getRawValue();

    return {
      status: 'draft',
      title: value.title.trim(),
      category: value.category.trim(),
      description: this.optionalValue(value.description),
      total_quantity: value.totalQuantity.trim(),
      quantity_unit: value.quantityUnit.trim(),
      allergen_info: this.optionalValue(value.allergenInfo),
      storage_instructions: this.optionalValue(value.storageInstructions),
      prepared_at: value.preparedAt ? colomboLocalToIso(value.preparedAt) : null,
      available_from: colomboLocalToIso(value.availableFrom) ?? '',
      pickup_deadline: colomboLocalToIso(value.pickupDeadline) ?? '',
      pickup_address: value.pickupAddress.trim(),
      pickup_city: value.pickupCity.trim(),
    };
  }

  private optionalValue(value: string): string | null {
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }

  private getAccessToken(): string | null {
    if (this.navigationSession.expireSessionIfNeeded()) {
      return null;
    }

    return this.navigationSession.accessToken();
  }

  private showSessionExpired(): void {
    this.errorMessage.set(
      'Your session has expired. Please log in again, then recreate the donation draft.',
    );
  }

  private finishSubmission(): void {
    this.activeAction.set(null);
  }

  private showApiError(error: unknown, fallback: string): void {
    this.errorMessage.set(donationApiErrorMessage(error, fallback));

    const fieldErrors = parseDonationApiError(error)?.error.fields ?? [];
    const unmappedMessages: string[] = [];

    for (const fieldError of fieldErrors) {
      const controlName = backendFieldMap[fieldError.field];

      if (!controlName) {
        if (fieldError.message.trim()) {
          unmappedMessages.push(fieldError.message.trim());
        }
        continue;
      }

      const control = this.form.controls[controlName];
      control.setErrors({
        ...(control.errors ?? {}),
        server: fieldError.message,
      });
      control.markAsTouched();
    }

    this.validationMessages.set(unmappedMessages);
  }

  private clearServerError(control: AbstractControl): void {
    if (!control.hasError('server')) {
      return;
    }

    const { server: _server, ...remainingErrors } = control.errors ?? {};

    control.setErrors(Object.keys(remainingErrors).length > 0 ? remainingErrors : null);
  }

  private collectValidationMessages(): string[] {
    const messages: string[] = [];

    for (const name of Object.keys(this.form.controls) as DonationFormControlName[]) {
      if (this.showFieldError(name)) {
        const message = this.fieldError(name);

        if (message && !messages.includes(message)) {
          messages.push(message);
        }
      }
    }

    return messages;
  }
}
