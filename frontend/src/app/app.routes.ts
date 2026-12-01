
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

  {
    path: 'unauthorized',
    title: 'Access Denied | Meal Connect',
    loadComponent: () =>
      import('./shared/unauthorized/unauthorized')
        .then(m => m.Unauthorized)
  },

  {
    path: 'donations/:id',
    title: 'Donation Details | Meal Connect',
    canActivate: [navigationAccessGuard(['business_staff', 'ngo_staff', 'admin'])],
    loadComponent: () =>
      import('./features/donations/donation-detail/donation-detail')
        .then(m => m.DonationDetailComponent)
  },


  {
    path: '**',
    redirectTo: ''
  }
];
