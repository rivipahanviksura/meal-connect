import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { defer, map, Observable } from 'rxjs';

import {
  NavigationSessionService,
} from '../../../core/services/navigation-session';

import {
  ActionPermissionsService,
} from '../../../core/services/action-permissions';

import {
  DONATION_STATUS_FILTERS,
  type DonationStatusFilter,
} from '../models/donation-status-filter';

import type {
  RestaurantDashboardResponse,
  RestaurantDonationListResponse,
} from '../models/restaurant-dashboard.model';

import {
  validDashboardResponse,
  validDonationListResponse,
} from '../models/restaurant-dashboard-validation';

export class RestaurantAccessError extends Error {
  constructor(
    readonly kind: 'sign-in' | 'forbidden' | 'stale',
  ) {
    super('Restaurant dashboard access is unavailable.');
  }
}

@Injectable({ providedIn: 'root' })
export class RestaurantDashboardApi {
  private readonly http = inject(HttpClient);
  private readonly session = inject(NavigationSessionService);
  private readonly permissions = inject(ActionPermissionsService);

  private readonly baseUrl = '/api/v1/restaurant';

  getDashboard(): Observable<RestaurantDashboardResponse> {
    return this.get(
      '/dashboard',
      new HttpParams(),
      (value): value is RestaurantDashboardResponse =>
        validDashboardResponse(value),
    );
  }

  getDonations(
    status: DonationStatusFilter = 'all',
    page = 1,
    pageSize = 20,
  ): Observable<RestaurantDonationListResponse> {
    return defer(() => {
      if (
        !Number.isSafeInteger(page) ||
        page < 1 ||
        !Number.isSafeInteger(pageSize) ||
        pageSize < 1 ||
        pageSize > 100 ||
        !Number.isSafeInteger((page - 1) * pageSize) ||
        !DONATION_STATUS_FILTERS.some(
          filter => filter.value === status
        )
      ) {
        throw new Error('Invalid donation listing filters.');
      }

      let params = new HttpParams()
        .set('page', page)
        .set('page_size', pageSize);

      if (status !== 'all') {
        params = params.set('status', status);
      }

      return this.get(
        '/donations',
        params,
        (value, organizationId):
          value is RestaurantDonationListResponse =>
          validDonationListResponse(
            value, organizationId, page, pageSize, status
          ),
      );
    });
  }

  private get<T>(
    path: string,
    params: HttpParams,
    validate: (value: unknown, organizationId: number) => value is T,
  ): Observable<T> {
    return defer(() => {
      if (this.session.expireSessionIfNeeded()) {
        throw new RestaurantAccessError('sign-in');
      }

      const token = this.session.accessToken();
      const account = this.session.account();

      if (!token || !this.session.isAuthenticated()) {
        throw new RestaurantAccessError('sign-in');
      }

      const organizationId = account?.organizationId;

      if (
        !account ||
        !this.permissions.canManageDonations() ||
        typeof organizationId !== 'number' ||
        !Number.isSafeInteger(organizationId) ||
        organizationId <= 0
      ) {
        throw new RestaurantAccessError('forbidden');
      }

      return this.http.get<unknown>(
        `${this.baseUrl}${path}`,
        {
          params,
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      ).pipe(
        map(value => {
          if (
            this.session.accessToken() !== token ||
            this.session.account()?.organizationId !== organizationId ||
            this.session.account()?.userId !== account.userId ||
            this.session.expireSessionIfNeeded() ||
            !this.permissions.canManageDonations()
          ) {
            throw new RestaurantAccessError('stale');
          }

          if (!validate(value, organizationId)) {
            throw new Error('Invalid restaurant API response.');
          }

          return value;
        }),
      );
    });
  }
}
