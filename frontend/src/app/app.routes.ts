
import { Routes } from '@angular/router';

import {
  navigationAccessGuard,
} from './core/guards/navigation-access.guard';

const unavailableFeature = () =>
  import('./shared/feature-unavailable/feature-unavailable')
    .then(m => m.FeatureUnavailable);

export const routes: Routes = [
  // Public routes
  {
    path: '',
    title: 'Home | Meal Connect',
    loadComponent: () =>
      import('./features/home/home').then(m => m.Home),
  },
  {

    path: 'login',
    title: 'Login | Meal Connect',
    loadComponent: () =>
      import('./features/auth/login/login')
        .then(m => m.Login),
  },
  {
    path: 'register',
    title: 'Register | Meal Connect',
    loadComponent: () =>
      import('./features/auth/register/register')
        .then(m => m.Register),
  },

  // Restaurant protected routes
  {
    path: 'restaurant',
    canActivate: [
      navigationAccessGuard(['business_staff']),
    ],
    canActivateChild: [
      navigationAccessGuard(['business_staff']),
    ],
    children: [
      {
        path: 'dashboard',
        title: 'Restaurant Dashboard | Meal Connect',
        loadComponent: unavailableFeature,
      },
      {
        path: 'donations/create',
        title: 'Create Donation | Meal Connect',
        loadComponent: unavailableFeature,
      },
      {
        path: 'donations',
        title: 'My Donations | Meal Connect',
        loadComponent: unavailableFeature,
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
    canActivate: [
      navigationAccessGuard(['ngo_staff']),
    ],
    canActivateChild: [
      navigationAccessGuard(['ngo_staff']),
    ],
    children: [
      {
        path: 'dashboard',
        title: 'NGO Dashboard | Meal Connect',
        loadComponent: unavailableFeature,
      },
      {
        path: 'donations',
        title: 'Browse Donations | Meal Connect',
        loadComponent: unavailableFeature,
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
    canActivate: [
      navigationAccessGuard(['admin']),
    ],
    canActivateChild: [
      navigationAccessGuard(['admin']),
    ],
    children: [
      {
        path: 'dashboard',
        title: 'Admin Dashboard | Meal Connect',
        loadComponent: unavailableFeature,
      },
      {
        path: 'applications',
        title: 'Organization Applications | Meal Connect',
        loadComponent: unavailableFeature,
      },
      {
        path: 'documents',
        title: 'Verification Documents | Meal Connect',
        loadComponent: unavailableFeature,
      },
      {
        path: 'verifications',
        title: 'Verification Decisions | Meal Connect',
        loadComponent: unavailableFeature,
      },
      {
        path: 'history',
        title: 'Verification History | Meal Connect',
        loadComponent: unavailableFeature,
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
    loadComponent: unavailableFeature,
  },
  {
    path: 'organization/verification',
    title: 'Verification Status | Meal Connect',
    canActivate: [
      navigationAccessGuard(
        ['business_staff', 'ngo_staff'],
        'application-view'
      ),
    ],
    loadComponent: unavailableFeature,
  },
  {
    path: 'organization/documents',
    title: 'Organization Documents | Meal Connect',
    canActivate: [
      navigationAccessGuard(
        ['business_staff', 'ngo_staff'],
        'application-edit'
      ),
    ],
    loadComponent: unavailableFeature,
  },

  // Access denied
  {
    path: 'unauthorized',
    title: 'Access Denied | Meal Connect',
    loadComponent: () =>
      import('./shared/unauthorized/unauthorized')
        .then(m => m.Unauthorized),
  },

{
    path: 'organization-feedback',
    title: 'Organization Feedback | Meal Connect',
    canActivate: [
      navigationAccessGuard(['business_staff', 'ngo_staff']),
    ],
    loadComponent: () =>
      import('./features/organization-feedback/organization-feedback').then(
        (m) => m.OrganizationFeedback
      ),
  },
  {
    path: 'admin/organization-verification/:id',
    title: 'Organization Verification Decision | Meal Connect',
    canActivate: [navigationAccessGuard(['admin'])],
    loadComponent: () =>
      import('./features/organization-decision/organization-decision').then(
        (m) => m.OrganizationDecision
      ),
  },

  // Fallback
  {
    path: '**',
    redirectTo: '',
  },
];