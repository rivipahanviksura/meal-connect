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
import { forkJoin, Subscription } from 'rxjs';

import {
  NavigationSessionService,
} from '../../../core/services/navigation-session';

import {
  ActionPermissionsService,
} from '../../../core/services/action-permissions';

import {
  SummaryCards,
  type DashboardMetric,
} from '../components/summary-cards/summary-cards';

import {
  DonationRecords,
  type DonationRecord,
} from '../components/donation-records/donation-records';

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

type DashboardState =
  | { kind: 'loading' }
  | { kind: RestaurantFailure }
  | {
      kind: 'loaded';
      metrics: readonly DashboardMetric[];
      records: readonly DonationRecord[];
    };

@Component({
  selector: 'app-restaurant-dashboard',
  standalone: true,
  imports: [RouterLink, SummaryCards, DonationRecords],
  templateUrl: './restaurant-dashboard.html',
  styleUrl: './restaurant-dashboard.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RestaurantDashboard {
  private readonly api = inject(RestaurantDashboardApi);
  private readonly session = inject(NavigationSessionService);
  private readonly permissions = inject(ActionPermissionsService);
  private readonly destroyRef = inject(DestroyRef);

  private request?: Subscription;

  private readonly resultScope =
    signal<RestaurantScope | null>(null);

  private readonly result =
    signal<DashboardState>({ kind: 'loading' });

  private readonly scope = computed(() =>
    currentRestaurantScope(this.session, this.permissions)
  );

  protected readonly state = computed<DashboardState>(() => {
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

  protected readonly canCreate = computed(() =>
    this.scope() !== null &&
    this.permissions.canCreateDonation() &&
    this.state().kind !== 'forbidden' &&
    this.state().kind !== 'sign-in'
  );

  constructor() {
    effect(() => {
      this.scope();
      untracked(() => this.load());
    });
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

    this.result.set({ kind: 'loading' });

    this.request = forkJoin({
      dashboard: this.api.getDashboard(),
      recent: this.api.getDonations('all', 1, 5),
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: ({ dashboard, recent }) => {
        if (!sameRestaurantScope(scope, this.scope())) {
          return;
        }

        const data = dashboard.data;

        this.result.set({
          kind: 'loaded',
          metrics: [
            {
              key: 'total',
              label: 'Total Donations',
              value: data.total,
            },
            {
              key: 'available',
              label: 'Available Donations',
              value: data.available,
            },
            {
              key: 'collected',
              label: 'Collected Donations',
              value: data.collected,
            },
            {
              key: 'draft',
              label: 'Draft Donations',
              value: data.draft,
            },
          ],
          records: recent.data,
        });
      },

      error: (error: unknown) => {
        if (!sameRestaurantScope(scope, this.scope())) {
          return;
        }

        const kind = restaurantFailure(error);

        if (kind === 'sign-in') {
          this.session.clear();
        }

        this.result.set({ kind });
      },
    });
  }
}
