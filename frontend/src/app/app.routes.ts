
import { Routes } from '@angular/router';

import { organizationProfileGuard } from
  './features/organization/guards/organization-profile.guard';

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
  {
    path: 'organization/profile',
    title: 'Organization Profile | Meal Connect',
    canActivate: [organizationProfileGuard],
    loadComponent: () =>
      import('./features/organization/profile/profile')
        .then(m => m.Profile)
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
