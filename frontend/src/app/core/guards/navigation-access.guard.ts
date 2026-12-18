
import { inject } from '@angular/core';
import {
  type ActivatedRouteSnapshot,
  CanActivateFn,
  Router,
} from '@angular/router';

import { NavigationSessionService } from '../services/navigation-session';

import type {
  AccountRole,
  NavigationAccount,
} from '../models/navigation-account';

import {
  hasAllowedRole,
  canAccessAdminFeatures,
  canAccessOrganizationFeatures,
  canViewApplication,
  canEditApplication,
  canStartApplication,
} from '../permissions/navigation-permissions';

export type NavigationAccessLevel =
  | 'authenticated'
  | 'organization'
  | 'application-view'
  | 'application-edit'
  | 'application-start';

export function navigationAccessGuard(
  allowedRoles: readonly AccountRole[],
  accessLevel: NavigationAccessLevel = 'organization'
): CanActivateFn {
  return () => {
    const router = inject(Router);
    const sessionService = inject(NavigationSessionService);
    if (sessionService.expireSessionIfNeeded()) {
      return router.createUrlTree(['/login']);
    }

    const session = sessionService.session();

    if (session.status === 'anonymous') {
      return router.createUrlTree(['/login']);
    }

    if (session.status !== 'authenticated') {
      return router.createUrlTree(['/unauthorized']);
    }

    return canAccessRoute(session.account, allowedRoles, accessLevel)
      ? true
      : router.createUrlTree(['/unauthorized']);
  };
}

function canAccessRoute(
  account: NavigationAccount,
  allowedRoles: readonly AccountRole[],
  accessLevel: NavigationAccessLevel,
): boolean {
  if (!hasAllowedRole(account, allowedRoles)) {
    return false;
  }

  switch (accessLevel) {
    case 'authenticated':
      return true;
    case 'organization':
      return account.role === 'admin'
        ? canAccessAdminFeatures(account)
        : canAccessOrganizationFeatures(account);
    case 'application-view':
      return canViewApplication(account);
    case 'application-edit':
      return canEditApplication(account);
    case 'application-start':
      return canStartApplication(account);
  }
}

// Declare the policy once for initial navigation and later account refreshes.
export function protectedRoute(
  allowedRoles: readonly AccountRole[],
  accessLevel: NavigationAccessLevel = 'organization',
) {
  const guard = navigationAccessGuard(allowedRoles, accessLevel);
  return {
    canActivate: [guard],
    canActivateChild: [guard],
    data: { accessPolicy: { allowedRoles, accessLevel } },
  };
}

export function canAccessActiveRoute(
  route: ActivatedRouteSnapshot,
  account: NavigationAccount,
): boolean {
  // Read each route's own policy, including protected parents of lazy pages.
  const policy: ReturnType<typeof protectedRoute>['data']['accessPolicy'] | undefined =
    route.routeConfig?.data?.['accessPolicy'];

  if (policy && !canAccessRoute(account, policy.allowedRoles, policy.accessLevel)) {
    return false;
  }
  return route.children.every(child => canAccessActiveRoute(child, account));
}
