import { Routes } from '@angular/router';

import { protectedRoute } from '../../core/guards/navigation-access.guard';

export const ngoDonationRoutes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Browse Donations | Meal Connect',
    ...protectedRoute(['ngo_staff']),
    loadComponent: () => import('./ngo-donations').then(m => m.NgoDonations),
  },
];
