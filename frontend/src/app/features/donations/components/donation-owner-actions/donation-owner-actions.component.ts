import {
  Component,
  ChangeDetectionStrategy,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import {
  takeUntilDestroyed,
} from '@angular/core/rxjs-interop';

import { finalize } from 'rxjs';

import {
  NavigationSessionService,
} from '../../../../core/services/navigation-session';

import {
  ActionPermissionsService,
} from '../../../../core/services/action-permissions';

import {
  DonationOwnerListing,
  DonationOwnerActionAvailability,
} from '../../models/donation-owner-actions.model';

import {
  DonationOwnerApiService,
} from '../../services/donation-owner-api.service';

import {
  CancelDonationDialogComponent,
} from '../cancel-donation-dialog/cancel-donation-dialog.component';

@Component({
  selector: 'app-donation-owner-actions',
  standalone: true,
  imports: [CancelDonationDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './donation-owner-actions.component.html',
  styleUrl: './donation-owner-actions.component.scss',
})
export class DonationOwnerActionsComponent {
  private readonly session = inject(
    NavigationSessionService,
  );

  private readonly permissions = inject(
    ActionPermissionsService,
  );

  private readonly api = inject(
    DonationOwnerApiService,
  );

  private readonly destroyRef = inject(DestroyRef);

  readonly donation =
    input.required<DonationOwnerListing>();

  readonly availability =
    input.required<DonationOwnerActionAvailability>();

  readonly editRequested = output<number>();

  readonly publishRequested = output<number>();

  readonly donationCancelled =
    output<DonationOwnerListing>();

  readonly refreshRequested = output<void>();

  private readonly deadlineExpired = signal(false);

  private readonly deadlineMonitor = effect((onCleanup) => {
    const donation = this.donation();

    if (donation.status !== 'available' && donation.status !== 'draft') {
      this.deadlineExpired.set(false);
      return;
    }

    const deadline = Date.parse(donation.pickup_deadline);

    if (!Number.isFinite(deadline)) {
      this.deadlineExpired.set(true);
      return;
    }

    let timer: ReturnType<typeof setTimeout> | undefined;

    const checkDeadline = (): void => {
      const remaining = deadline - Date.now();

      this.deadlineExpired.set(remaining <= 0);

      if (remaining > 0) {
        timer = setTimeout(
          checkDeadline,
          Math.min(remaining, 2_147_483_647),
        );
      }
    };

    checkDeadline();

    onCleanup(() => {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    });
  });

  readonly isSubmitting = signal(false);
  readonly cancelledDonationId = signal<number | null>(null);

  readonly errorMessage = signal('');
  readonly successMessage = signal('');

  private confirmationDonationId: number | null = null;

  private readonly dialog = viewChild.required(
    CancelDonationDialogComponent,
  );

  readonly isOwner = computed(() => {
    const account = this.session.account();

    return (
      account !== null &&
      account.organizationId ===
        this.donation().organization_id &&
      this.permissions.canManageDonations()
    );
  });

  readonly isManageable = computed(() => {
    const donation = this.donation();

    return (
      this.cancelledDonationId() !== donation.donation_id &&
      (
        donation.status === 'draft' ||
        (
          donation.status === 'available' &&
          !this.deadlineExpired()
        )
      )
    );
  });

  readonly canEdit = computed(() =>
    this.isOwner() &&
    this.isManageable() &&
    this.permissions.canEditDonation() &&
    this.availability().can_edit === true
  );

  readonly canCancel = computed(() =>
    this.isOwner() &&
    this.isManageable() &&
    this.permissions.canCancelDonation() &&
    this.availability().can_cancel === true &&
    Number(this.donation().allocated_quantity) === 0
  );

  readonly canPublish = computed(() =>
    this.donation().status === 'draft' &&
    this.isOwner() &&
    this.isManageable() &&
    this.permissions.canPublishDonation() &&
    !this.deadlineExpired() &&
    Date.parse(this.donation().pickup_deadline) > Date.now()
  );

  requestPublish(): void {
    if (
      !this.canPublish() ||
      this.isSubmitting() ||
      this.confirmationDonationId !== null ||
      !(Date.parse(this.donation().pickup_deadline) > Date.now())
    ) {
      return;
    }

    this.publishRequested.emit(this.donation().donation_id);
  }

  requestEdit(): void {
    if (!this.canEdit() || this.isSubmitting()) {
      return;
    }

    if (!this.deadlineAllowsAction()) {
      return;
    }

    this.editRequested.emit(
      this.donation().donation_id,
    );
  }

  openCancellation(): void {
    if (!this.canCancel() || this.isSubmitting()) {
      return;
    }

    if (!this.deadlineAllowsAction()) {
      return;
    }

    this.errorMessage.set('');
    this.successMessage.set('');

    this.confirmationDonationId =
      this.donation().donation_id;

    this.dialog().open();
  }

  dismissCancellation(): void {
    this.confirmationDonationId = null;
  }

  confirmCancellation(): void {
    const confirmedId = this.confirmationDonationId;

    this.confirmationDonationId = null;

    if (
      confirmedId === null ||
      confirmedId !== this.donation().donation_id ||
      !this.canCancel() ||
      this.isSubmitting()
    ) {
      return;
    }

    if (!this.deadlineAllowsAction()) {
      return;
    }

    this.isSubmitting.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');

    const donationId = this.donation().donation_id;
    const token = this.session.accessToken();

    this.api.cancelDonation(donationId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isSubmitting.set(false)),
      )
      .subscribe({
        next: (response) => {
          if (
            this.session.accessToken() !== token ||
            this.donation().donation_id !== donationId
          ) {
            return;
          }

          this.cancelledDonationId.set(donationId);

          this.successMessage.set(
            'Donation cancelled successfully.',
          );

          this.donationCancelled.emit(response.data);
        },

        error: (error: unknown) => {
          if (
            this.session.accessToken() !== token ||
            this.donation().donation_id !== donationId
          ) {
            return;
          }

          const status = (
            error as { status?: number } | null
          )?.status;

          if (status === 401 || status === 403) {
            this.errorMessage.set(
              'You are not authorized to cancel this donation.',
            );
          } else if (status === 409) {
            this.errorMessage.set(
              'This donation can no longer be cancelled. Please review its current status.',
            );
          } else {
            this.errorMessage.set(
              'Unable to cancel the donation. Please refresh and try again.',
            );
          }

          this.refreshRequested.emit();
        },
      });
  }

  private deadlineAllowsAction(): boolean {
    const donation = this.donation();

    if (donation.status === 'draft') {
      return true;
    }

    const deadline = Date.parse(
      donation.pickup_deadline,
    );

    if (
      !Number.isFinite(deadline) ||
      deadline <= Date.now()
    ) {
      this.errorMessage.set(
        'The pickup deadline has passed.',
      );

      this.refreshRequested.emit();

      return false;
    }

    return true;
  }
}
