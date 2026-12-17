import { FoodSafety } from '../../../shared/food-safety/food-safety';
import { DonationApi } from '../services/donation-api';
import {
  Component,
  ChangeDetectionStrategy,
  DestroyRef,
  inject,
  signal,
  computed,
  effect,
  OnInit,
} from '@angular/core';

import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { validDonationDetail, donationDetailError } from '../models/donation-detail-validation';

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
    RouterLink,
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
  private readonly publishApi = inject(DonationApi);
  private readonly session = inject(NavigationSessionService);
  private readonly permissions = inject(ActionPermissionsService);
  private readonly destroyRef = inject(DestroyRef);

  readonly detail =
    signal<DonationOwnerDetailResponse | null>(null);

  readonly donationId = signal(0);

  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly publishing = signal(false);
  readonly canReturnToMyDonations =
    this.permissions.canManageDonations;
  readonly editing = signal(false);

  readonly errorMessage = signal('');
  readonly successMessage = signal('');

  readonly editTitle = signal('');

  private loadVersion = 0;
  private readonly initialToken = this.session.accessToken();

  readonly isOwner = computed(() => {
    const item = this.donation();
    const account = this.session.account();
    return !!item &&
      !!account &&
      !!this.initialToken &&
      this.session.accessToken() === this.initialToken &&
      account.role === 'business_staff' &&
      account.organizationId === item.organization_id &&
      this.permissions.canManageDonations();
  });

  constructor() {
    effect(() => {
      if (this.session.accessToken() !== this.initialToken || !this.permissions.canViewDonationDetails()) {
        this.detail.set(null);
        this.editing.set(false);
        this.successMessage.set('');
      }
    });
  }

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
      this.isOwner() &&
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

    this.detail.set(null);
    if (!token || token !== this.initialToken || this.session.expireSessionIfNeeded() || !this.permissions.canViewDonationDetails()) {
      this.loading.set(false);
      this.errorMessage.set('You are not authorized to view this donation.');
      return;
    }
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
            this.session.accessToken() !== token ||
            !this.permissions.canViewDonationDetails()
          ) {
            return;
          }

          if (!validDonationDetail(response, donationId)) {
            this.errorMessage.set('Invalid donation response. Please try again.');
            this.editing.set(false);
            return;
          }
          const account = this.session.account();
          if (account?.role === 'business_staff' && account.organizationId !== response.data.organization_id) {
            this.errorMessage.set('You are not authorized to view this donation.');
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
            this.session.accessToken() !== token ||
            !this.permissions.canViewDonationDetails()
          ) {
            return;
          }

          this.detail.set(null);
          this.editing.set(false);

          this.errorMessage.set(donationDetailError(error));
          if (error?.status === 401) this.session.clear();
        },
      });
  }

  publishDonation(donationId: number): void {
    const donation = this.donation();
    const token = this.session.accessToken();
    const account = this.session.account();

    if (
      !donation ||
      donation.donation_id !== donationId ||
      donation.status !== 'draft' ||
      !this.isOwner() ||
      !this.permissions.canPublishDonation() ||
      this.loading() ||
      this.saving() ||
      this.editing() ||
      !token ||
      token !== this.initialToken ||
      !account ||
      this.session.expireSessionIfNeeded() ||
      !(Date.parse(donation.pickup_deadline) > Date.now())
    ) {
      return;
    }

    const organizationId = donation.organization_id;

    const isCurrent = () =>
      this.donationId() === donationId &&
      this.session.accessToken() === token &&
      this.session.account()?.userId === account.userId &&
      this.session.account()?.organizationId === organizationId &&
      this.permissions.canPublishDonation();

    this.saving.set(true);
    this.publishing.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');

    this.publishApi.publish(donationId, token)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.publishing.set(false);
        }),
      )
      .subscribe({
        next: response => {
          if (!isCurrent()) return;

          const data = response?.data;

          if (
            data?.donation_id !== donationId ||
            data?.organization_id !== organizationId ||
            data?.status !== 'available'
          ) {
            this.errorMessage.set(
              'Publication could not be confirmed. Refresh before retrying.',
            );
            this.detail.set(null);
            return;
          }

          this.successMessage.set(
            'Donation published successfully.',
          );

          this.loadDonation();
        },

        error: error => {
          if (!isCurrent()) return;

          if (error?.status === 401) {
            this.session.clear();
          }

          this.errorMessage.set(
            error?.status === 409
              ? 'This donation cannot be published in its current state. Please refresh.'
              : 'Unable to publish the donation. Please refresh and try again.',
          );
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
            this.session.accessToken() !== token ||
            !this.permissions.canViewDonationDetails()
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
            this.session.accessToken() !== token ||
            !this.permissions.canViewDonationDetails()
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
      !this.isOwner() ||
      donation.donation_id !== this.donationId()
    ) {
      return;
    }

    this.editing.set(false);

    this.detail.set(null);
    this.loadDonation();

    this.successMessage.set(
      'Donation cancelled successfully.',
    );
  }
}
