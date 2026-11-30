
import { Routes } from '@angular/router';

import { navigationAccessGuard } from './core/guards/navigation-access.guard';

export const routes: Routes = [
  {
    path: '',
    title: 'Home | Meal Connect',
    loadComponent: () =>
      import('./features/home/home').then(m => m.Home)
  },
  {
    path: 'login',
    title: 'Login | Meal Connect',
    loadComponent: () =>
      import('./features/auth/login/login')
        .then(m => m.Login)
  },

  {
    path: 'register',
    title: 'Register | Meal Connect',
    loadComponent: () =>
      import('./features/auth/register/register')
        .then(m => m.Register)
  },

  // Restaurant: create a surplus-food donation listing (Surplus Food Listings
  // and Discovery). Requires an approved restaurant membership.
  {
    path: 'restaurant/donations/create',
    title: 'Create Donation | Meal Connect',
    canActivate: [navigationAccessGuard(['business_staff'])],
    loadComponent: () =>
      import('./features/donations/create-donation/create-donation')
        .then(m => m.CreateDonation)
  },

  {
    path: 'unauthorized',
    title: 'Access Denied | Meal Connect',
    loadComponent: () =>
      import('./shared/unauthorized/unauthorized')
        .then(m => m.Unauthorized)
  },
  {
    path: '**',
    redirectTo: ''
  }
];
