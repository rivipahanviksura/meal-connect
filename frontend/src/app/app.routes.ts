import { Routes } from '@angular/router';

import { navigationAccessGuard } from './core/guards/navigation-access.guard';

const unavailableFeature = () =>
  import('./shared/feature-unavailable/feature-unavailable').then((m) => m.FeatureUnavailable);

export const routes: Routes = [
  // Public routes
  {
    path: '',
    title: 'Home | Meal Connect',
    loadComponent: () => import('./features/home/home').then((m) => m.Home),
  },
  {
    path: 'login',
    title: 'Login | Meal Connect',
    loadComponent: () => import('./features/auth/login/login').then((m) => m.Login),
  },

  {
    path: 'register',
    title: 'Register | Meal Connect',
    loadComponent: () => import('./features/auth/register/register').then((m) => m.Register),
  },

  // Restaurant protected routes
  {
    path: 'restaurant',
    canActivate: [navigationAccessGuard(['business_staff'])],
    canActivateChild: [navigationAccessGuard(['business_staff'])],
    children: [
      {
        path: 'dashboard',
        title: 'Restaurant Dashboard | Meal Connect',
        loadComponent: () =>
          import('./features/restaurant-dashboard/dashboard/restaurant-dashboard')
            .then(m => m.RestaurantDashboard),
      },
      {
        path: 'donations/create',
        title: 'Create Donation | Meal Connect',
        loadComponent: () =>
          import('./features/donations/create-donation/create-donation').then(
            (m) => m.CreateDonation,
          ),
      },
      {
        path: 'donations/:id',
        title: 'Donation Details | Meal Connect',
        loadComponent: () =>
          import('./features/donations/donation-detail/donation-detail.component').then(
            (m) => m.DonationDetailComponent,
          ),
      },
      {
        path: 'donations',
        title: 'My Donations | Meal Connect',
        loadComponent: () =>
          import('./features/restaurant-dashboard/my-donations/my-donations')
            .then(m => m.MyDonations),
      },
      {
        path: 'requests',
        title: 'Donation Requests | Meal Connect',
        loadComponent: unavailableFeature,
      },
      {
        path: 'pickups',
        title: 'Pickup Verification | Meal Connect',
        loadComponent: unavailableFeature,
      },
      {
        path: '',
        pathMatch: 'full',
        redirectTo: 'dashboard',
      },
    ],
  },

  // NGO protected routes
  {
    path: 'ngo',
    canActivate: [navigationAccessGuard(['ngo_staff'])],
    canActivateChild: [navigationAccessGuard(['ngo_staff'])],
    children: [
      {
        path: 'dashboard',
        title: 'NGO Dashboard | Meal Connect',
        loadComponent: unavailableFeature,
      },
      {
        path: 'donations/:id',
        title: 'Donation Details | Meal Connect',
        loadComponent: () =>
          import('./features/donations/donation-detail/donation-detail.component').then(
            (m) => m.DonationDetailComponent,
          ),
      },
      {
        path: 'donations',
        title: 'Browse Donations | Meal Connect',
        loadChildren: () =>
          import('./features/ngo-donations/ngo-donations.routes')
            .then(m => m.ngoDonationRoutes),
      },
      {
        path: 'requests',
        title: 'My Donation Requests | Meal Connect',
        loadComponent: unavailableFeature,
      },
      {
        path: 'pickups',
        title: 'Approved Pickups | Meal Connect',
        loadComponent: unavailableFeature,
      },
      {
        path: 'distributions',
        title: 'Distribution Records | Meal Connect',
        loadComponent: unavailableFeature,
      },
      {
        path: '',
        pathMatch: 'full',
        redirectTo: 'dashboard',
      },
    ],
  },

  // Admin protected routes
  {
    path: 'admin',
    canActivate: [navigationAccessGuard(['admin'])],
    canActivateChild: [navigationAccessGuard(['admin'])],
    children: [
      {
        path: 'dashboard',
        title: 'Admin Dashboard | Meal Connect',
        runGuardsAndResolvers: 'paramsOrQueryParamsChange',
        loadComponent: () =>
          import('./features/admin-dashboard/admin-dashboard.component').then(
            (m) => m.AdminDashboardComponent,
          ),
      },
      {
        path: 'applications',
        pathMatch: 'full',
        redirectTo: '/admin/dashboard?tab=organizations',
      },
      {
        path: 'documents',
        pathMatch: 'full',
        redirectTo: '/admin/dashboard?tab=organizations',
      },
      {
        path: 'verifications',
        pathMatch: 'full',
        redirectTo: '/admin/dashboard?tab=organizations',
      },
      {
        path: 'history',
        pathMatch: 'full',
        redirectTo: '/admin/dashboard?tab=history',
      },
      {
        path: '',
        pathMatch: 'full',
        redirectTo: 'dashboard',
      },
    ],
  },

  // Organization applicant routes
  {
    path: 'organization/profile',
    title: 'Organization Profile | Meal Connect',
    canActivate: [
      navigationAccessGuard(
        ['business_staff', 'ngo_staff'],
        'application-view'
      ),
    ],
    loadComponent: () =>
      import('./features/organization/profile/profile')
        .then(m => m.Profile),
  },
  {
    path: 'organization/verification',
    title: 'Verification Status | Meal Connect',
    canActivate: [navigationAccessGuard(['business_staff', 'ngo_staff'], 'application-view')],
    loadComponent: () =>
      import('./features/organization-feedback/organization-feedback').then(
        (m) => m.OrganizationFeedback,
      ),
  },
  {
    path: 'organization/documents',
    title: 'Documents / Resubmission | Meal Connect',
    canActivate: [navigationAccessGuard(['business_staff', 'ngo_staff'], 'application-edit')],
    loadComponent: () =>
      import('./features/organization-feedback/organization-feedback').then(
        (m) => m.OrganizationFeedback,
      ),
  },

  // Access denied
  {
    path: 'unauthorized',
    title: 'Access Denied | Meal Connect',
    loadComponent: () => import('./shared/unauthorized/unauthorized').then((m) => m.Unauthorized),
  },

  // Fallback
  {
    path: '**',
    redirectTo: '',
  },
];
