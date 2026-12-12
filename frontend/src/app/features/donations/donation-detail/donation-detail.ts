import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, catchError, merge, of, switchMap } from 'rxjs';
import { DonationDetailApi, ApiErrorState } from '../services/donation-detail-api';
import { DonationDetail } from '../models/donation-detail.model';
import { NavigationSessionService } from '../../../core/services/navigation-session';
import { ActionPermissionsService } from '../../../core/services/action-permissions';

const TERMINAL_OR_UNAVAILABLE_STATUSES = new Set([
  'fully_allocated',
  'collected',
  'expired',
  'cancelled',
]);

@Component({
  selector: 'app-donation-detail',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './donation-detail.html',
  styleUrl: './donation-detail.scss',
})
export class DonationDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly donationApi = inject(DonationDetailApi);
  private readonly sessionService = inject(NavigationSessionService);
  protected readonly permissions = inject(ActionPermissionsService);

  private readonly retryTrigger$ = new Subject<void>();

  readonly donation = signal<DonationDetail | null>(null);
  readonly loading = signal<boolean>(true);
  readonly error = signal<ApiErrorState | null>(null);

  readonly listingsRoute = computed<string[]>(() => {
    const role = this.sessionService.account()?.role;
    if (role === 'business_staff') {
      return ['/restaurant/donations'];
    }
    if (role === 'ngo_staff') {
      return ['/ngo/donations'];
    }
    return ['/'];
  });

  readonly listingsLabel = computed<string>(() => {
    const role = this.sessionService.account()?.role;
    if (role === 'business_staff' || role === 'ngo_staff') {
      return 'Back to Listings';
    }
    return 'Back to Home (Fallback)';
  });

  readonly isExpiredDeadline = computed(() => {
    const current = this.donation();
    if (!current?.pickup_deadline) {
      return false;
    }
    const deadlineMs = Date.parse(current.pickup_deadline);
    return !Number.isNaN(deadlineMs) && deadlineMs <= Date.now();
  });

  readonly isUnavailableOrExpired = computed(() => {
    const current = this.donation();
    if (!current) {
      return false;
    }
    const normalizedStatus = current.status.trim().toLowerCase();
    return (
      TERMINAL_OR_UNAVAILABLE_STATUSES.has(normalizedStatus) ||
      current.remaining_quantity <= 0 ||
      this.isExpiredDeadline()
    );
  });

  ngOnInit(): void {
    const paramId$ = this.route.paramMap.pipe(
      switchMap((params) => of(params.get('id')))
    );

    const retry$ = this.retryTrigger$.pipe(
      switchMap(() => of(this.route.snapshot.paramMap.get('id')))
    );

    merge(paramId$, retry$)
      .pipe(
        switchMap((id) => {
          this.donation.set(null);
          this.error.set(null);

          if (!id || !id.trim()) {
            this.loading.set(false);
            this.error.set({
              status: 400,
              title: 'Invalid Donation Link',
              message: 'No donation ID was provided in the URL.',
            });
            return of(null);
          }

          this.loading.set(true);

          return this.donationApi.getDonationById(id.trim()).pipe(
            catchError((err: ApiErrorState) => {
              this.donation.set(null);
              this.error.set(err);
              this.loading.set(false);
              return of(null);
            })
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((data) => {
        if (data) {
          this.donation.set(data);
          this.loading.set(false);
        }
      });
  }

  retryLoad(): void {
    this.retryTrigger$.next();
  }
}
