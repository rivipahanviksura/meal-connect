
import { inject } from '@angular/core';
import {
  CanActivateFn,
  Router,
} from '@angular/router';

import { NavigationSessionService } from '../services/navigation-session';

import type {
  AccountRole,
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

    const account = session.account;

    if (!hasAllowedRole(account, allowedRoles)) {
      return router.createUrlTree(['/unauthorized']);
    }

    let allowed = false;

    switch (accessLevel) {
      case 'authenticated':
        allowed = true;
        break;

      case 'organization':
        allowed =
          account.role === 'admin'
            ? canAccessAdminFeatures(account)
            : canAccessOrganizationFeatures(account);
        break;

      case 'application-view':
        allowed = canViewApplication(account);
        break;

      case 'application-edit':
        allowed = canEditApplication(account);
        break;

      case 'application-start':
        allowed = canStartApplication(account);
        break;
    }

    return allowed
      ? true
      : router.createUrlTree(['/unauthorized']);
  };
}
