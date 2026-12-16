import { HttpErrorResponse } from '@angular/common/http';

import type {
  NavigationSessionService,
} from '../../../core/services/navigation-session';

import type {
  ActionPermissionsService,
} from '../../../core/services/action-permissions';

import {
  RestaurantAccessError,
} from './restaurant-dashboard-api';

export interface RestaurantScope {
  token: string;
  userId: number;
  organizationId: number;
}

export type RestaurantFailure =
  'sign-in' | 'forbidden' | 'error';

export function currentRestaurantScope(
  session: NavigationSessionService,
  permissions: ActionPermissionsService,
): RestaurantScope | null {
  const token = session.accessToken();
  const account = session.account();
  const organizationId = account?.organizationId;

  if (
    !token ||
    !account ||
    !session.isAuthenticated() ||
    !permissions.canManageDonations() ||
    typeof organizationId !== 'number' ||
    !Number.isSafeInteger(organizationId) ||
    organizationId <= 0
  ) {
    return null;
  }

  return {
    token,
    userId: account.userId,
    organizationId,
  };
}

export function sameRestaurantScope(
  first: RestaurantScope | null,
  second: RestaurantScope | null,
): boolean {
  return first !== null &&
    second !== null &&
    first.token === second.token &&
    first.userId === second.userId &&
    first.organizationId === second.organizationId;
}

export function restaurantFailure(
  error: unknown,
): RestaurantFailure {
  if (error instanceof RestaurantAccessError) {
    if (error.kind === 'sign-in') return 'sign-in';
    if (error.kind === 'forbidden') return 'forbidden';
  }

  if (error instanceof HttpErrorResponse) {
    if (error.status === 401) return 'sign-in';
    if (error.status === 403) return 'forbidden';
  }

  return 'error';
}
