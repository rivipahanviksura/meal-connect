import { Routes } from '@angular/router';

import { navigationAccessGuard } from '../../core/guards/navigation-access.guard';

export const ngoDonationRoutes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Browse Donations | Meal Connect',
    canActivate: [navigationAccessGuard(['ngo_staff'])],
    loadComponent: () => import('./ngo-donations').then(m => m.NgoDonations),
  },
];
