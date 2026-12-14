import { FoodSafety } from '../../../shared/food-safety/food-safety';
import {
  Component,
  ChangeDetectionStrategy,
  DestroyRef,
  inject,
  signal,
  computed,
  OnInit,
} from '@angular/core';

import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';

import {
  DonationOwnerListing,
} from '../models/donation-owner-actions.model';

import {
  DonationOwnerApiService,
  DonationOwnerDetailResponse,
} from '../services/donation-owner-api.service';

import {
  DonationOwnerActionsComponent,
} from '../components/donation-owner-actions/donation-owner-actions.component';

import {
  NavigationSessionService,
} from '../../../core/services/navigation-session';

import {
  ActionPermissionsService,
} from '../../../core/services/action-permissions';

@Component({
  selector: 'app-donation-detail',
  standalone: true,
  imports: [
    DatePipe,
    FormsModule,
    DonationOwnerActionsComponent,
    FoodSafety,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './donation-detail.component.html',
  styleUrl: './donation-detail.component.scss',
})
export class DonationDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(DonationOwnerApiService);
  private readonly session = inject(NavigationSessionService);
  private readonly permissions = inject(ActionPermissionsService);
  private readonly destroyRef = inject(DestroyRef);

  readonly detail =
    signal<DonationOwnerDetailResponse | null>(null);

  readonly donationId = signal(0);

  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly editing = signal(false);

  readonly errorMessage = signal('');
  readonly successMessage = signal('');

  readonly editTitle = signal('');

  private loadVersion = 0;

  readonly donation = computed(
    () => this.detail()?.data ?? null,
  );

  readonly availability = computed(
    () => this.detail()?.owner_actions ?? {
      can_edit: false,
      can_cancel: false,
    },
  );

  readonly canEdit = computed(() => {
    const donation = this.donation();
    const account = this.session.account();

    return (
      donation !== null &&
      account !== null &&
      account.organizationId === donation.organization_id &&
      this.permissions.canEditDonation() &&
      this.availability().can_edit === true &&
      (
        donation.status === 'draft' ||
        donation.status === 'available'
      )
    );
  });

  ngOnInit(): void {
    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(params => {
        this.donationId.set(
          Number(params.get('id')),
        );

        this.detail.set(null);
        this.editing.set(false);
        this.successMessage.set('');

        this.loadDonation();
      });
  }

  loadDonation(): void {
    const donationId = this.donationId();
    const version = ++this.loadVersion;

    this.errorMessage.set('');

    if (
      !Number.isSafeInteger(donationId) ||
      donationId <= 0
    ) {
      this.loading.set(false);
      this.detail.set(null);
      this.errorMessage.set('Invalid donation ID.');
      return;
    }

    const token = this.session.accessToken();

    this.loading.set(true);

    this.api.getDonationDetails(donationId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (version === this.loadVersion) {
            this.loading.set(false);
          }
        }),
      )
      .subscribe({
        next: response => {
          if (
            version !== this.loadVersion ||
            this.session.accessToken() !== token
          ) {
            return;
          }

          this.detail.set(response);

          if (!this.canEdit()) {
            this.editing.set(false);
          }
        },

        error: error => {
          if (
            version !== this.loadVersion ||
            this.session.accessToken() !== token
          ) {
            return;
          }

          this.detail.set(null);
          this.editing.set(false);

          if (error.status === 404) {
            this.errorMessage.set(
              'Donation not found.',
            );
          } else if (
            error.status === 401 ||
            error.status === 403
          ) {
            this.errorMessage.set(
              'You are not authorized to view this donation.',
            );
          } else {
            this.errorMessage.set(
              'Unable to load donation details.',
            );
          }
        },
      });
  }

  startEditing(donationId: number): void {
    const donation = this.donation();

    if (
      !donation ||
      donation.donation_id !== donationId ||
      !this.canEdit() ||
      this.saving()
    ) {
      return;
    }

    this.editTitle.set(donation.title);
    this.errorMessage.set('');
    this.successMessage.set('');
    this.editing.set(true);
  }

  stopEditing(): void {
    if (this.saving()) {
      return;
    }

    this.editing.set(false);
    this.editTitle.set('');
  }

  saveDonation(): void {
    const donation = this.donation();
    const title = this.editTitle().trim();

    if (
      !donation ||
      !this.canEdit() ||
      !this.editing() ||
      this.saving()
    ) {
      return;
    }

    if (!title || title.length > 180) {
      this.errorMessage.set(
        'Enter a valid title of up to 180 characters.',
      );
      return;
    }

    if (
      donation.status === 'available' &&
      !(Date.parse(donation.pickup_deadline) > Date.now())
    ) {
      this.editing.set(false);
      this.loadDonation();
      return;
    }

    if (title === donation.title) {
      this.editing.set(false);
      return;
    }

    const donationId = donation.donation_id;
    const token = this.session.accessToken();

    this.saving.set(true);
    this.errorMessage.set('');

    this.api.updateDonation(donationId, { title })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: () => {
          if (
            this.donationId() !== donationId ||
            this.session.accessToken() !== token
          ) {
            return;
          }

          this.editing.set(false);

          this.successMessage.set(
            'Donation updated successfully.',
          );

          this.loadDonation();
        },

        error: () => {
          if (
            this.donationId() !== donationId ||
            this.session.accessToken() !== token
          ) {
            return;
          }

          this.errorMessage.set(
            'Unable to update this donation. Please refresh and try again.',
          );
        },
      });
  }

  onDonationCancelled(
    donation: DonationOwnerListing,
  ): void {
    if (
      donation.donation_id !== this.donationId()
    ) {
      return;
    }

    this.editing.set(false);

    this.detail.set({
      data: donation,
      owner_actions: {
        can_edit: false,
        can_cancel: false,
      },
    });

    this.successMessage.set(
      'Donation cancelled successfully.',
    );
  }
}
