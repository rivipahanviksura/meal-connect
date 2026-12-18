import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';

import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';

import {
  NavigationSessionService,
} from '../../../core/services/navigation-session';

import {
  ActionPermissionsService,
} from '../../../core/services/action-permissions';

import {
  DonationRecords,
} from '../components/donation-records/donation-records';

import {
  DonationListControls,
} from '../components/donation-list-controls/donation-list-controls';

import {
  DONATION_STATUS_FILTERS,
  type DonationStatusFilter,
} from '../models/donation-status-filter';

import type {
  RestaurantDonationListResponse,
} from '../models/restaurant-dashboard.model';

import {
  RestaurantDashboardApi,
} from '../services/restaurant-dashboard-api';

import {
  currentRestaurantScope,
  sameRestaurantScope,
  restaurantFailure,
  type RestaurantScope,
  type RestaurantFailure,
} from '../services/restaurant-page-state';

type ListState =
  | { kind: 'loading' }
  | { kind: RestaurantFailure }
  | {
      kind: 'loaded';
      response: RestaurantDonationListResponse;
    };

@Component({
  selector: 'app-my-donations',
  standalone: true,
  imports: [
    RouterLink,
    DonationRecords,
    DonationListControls,
  ],
  templateUrl: './my-donations.html',
  styleUrl: './my-donations.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyDonations {
  private readonly api = inject(RestaurantDashboardApi);
  private readonly session = inject(NavigationSessionService);
  private readonly permissions = inject(ActionPermissionsService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly pageSize = 20;
  private request?: Subscription;

  protected readonly selectedStatus =
    signal<DonationStatusFilter>('all');

  protected readonly currentPage = signal(1);

  private readonly resultScope =
    signal<RestaurantScope | null>(null);

  private readonly result =
    signal<ListState>({ kind: 'loading' });

  private readonly scope = computed(() =>
    currentRestaurantScope(this.session, this.permissions)
  );

  protected readonly state = computed<ListState>(() => {
    const scope = this.scope();

    if (!scope) {
      return {
        kind: this.session.accessToken() &&
          this.session.isAuthenticated()
            ? 'forbidden'
            : 'sign-in',
      };
    }

    if (!sameRestaurantScope(scope, this.resultScope())) {
      return { kind: 'loading' };
    }

    return this.result();
  });

  protected readonly totalPages = computed(() => {
    const view = this.state();

    return view.kind === 'loaded'
      ? view.response.pagination.total_pages
      : 0;
  });

  protected readonly canCreate = computed(() =>
    this.scope() !== null &&
    this.permissions.canCreateDonation() &&
    this.state().kind !== 'forbidden' &&
    this.state().kind !== 'sign-in'
  );

  constructor() {
    effect(() => {
      this.scope();

      untracked(() => {
        this.selectedStatus.set('all');
        this.currentPage.set(1);
        this.load();
      });
    });
  }

  protected changeStatus(status: DonationStatusFilter): void {
    const view = this.state();

    if (
      view.kind === 'loading' ||
      view.kind === 'sign-in' ||
      view.kind === 'forbidden' ||
      !DONATION_STATUS_FILTERS.some(
        filter => filter.value === status
      ) ||
      status === this.selectedStatus()
    ) {
      return;
    }

    this.selectedStatus.set(status);
    this.currentPage.set(1);
    this.load();
  }

  protected changePage(page: number): void {
    if (
      this.state().kind !== 'loaded' ||
      !Number.isSafeInteger(page) ||
      page < 1 ||
      page > this.totalPages() ||
      page === this.currentPage()
    ) {
      return;
    }

    this.currentPage.set(page);
    this.load();
  }

  protected load(): void {
    this.request?.unsubscribe();

    if (this.session.expireSessionIfNeeded()) {
      this.resultScope.set(null);
      this.result.set({ kind: 'sign-in' });
      return;
    }

    const scope = this.scope();

    this.resultScope.set(scope);

    if (!scope) {
      this.result.set({ kind: 'sign-in' });
      return;
    }

    const status = this.selectedStatus();
    const page = this.currentPage();

    this.result.set({ kind: 'loading' });

    const request = new Subscription();
    this.request = request;

    request.add(
      this.api.getDonations(
        status,
        page,
        this.pageSize,
      ).pipe(
        takeUntilDestroyed(this.destroyRef),
      ).subscribe({
        next: response => {
          if (
            !sameRestaurantScope(scope, this.scope()) ||
            this.selectedStatus() !== status ||
            this.currentPage() !== page
          ) {
            return;
          }

          const lastPage = Math.max(
            1,
            response.pagination.total_pages,
          );

          if (page > lastPage) {
            this.currentPage.set(lastPage);
            this.load();
            return;
          }

          this.result.set({
            kind: 'loaded',
            response,
          });
        },

        error: (error: unknown) => {
          if (
            !sameRestaurantScope(scope, this.scope()) ||
            this.selectedStatus() !== status ||
            this.currentPage() !== page
          ) {
            return;
          }

          const kind = restaurantFailure(error);

          if (kind === 'sign-in') {
            this.session.clear();
          }

          this.result.set({ kind });
        },
      }),
    );
  }
}
