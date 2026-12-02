
import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { OrganizationProfileSession } from
  '../services/organization-profile-session';

export const organizationProfileGuard: CanActivateFn = () => {
  const router = inject(Router);

  const profileSession = inject(OrganizationProfileSession);

  if (!profileSession.isAuthenticated()) {
    return router.createUrlTree(['/login']);
  }

  return true;
};
