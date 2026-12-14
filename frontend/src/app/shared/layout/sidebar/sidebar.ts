import { Component, computed, input } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

import type { NavigationAccount } from '../../../core/models/navigation-account';

import {
  canAccessAdminFeatures,
  canAccessRestaurantFeatures,
  canAccessNgoFeatures,
  canViewApplication,
  canEditApplication,
  canStartApplication,
} from '../../../core/permissions/navigation-permissions';

interface NavigationItem {
  label: string;
  path: string;
  queryParams?: { tab: string };
}

const RESTAURANT_NAV: NavigationItem[] = [
  { label: 'Restaurant Dashboard', path: '/restaurant/dashboard' },
  { label: 'My Donations', path: '/restaurant/donations' },
  { label: 'Create Donation', path: '/restaurant/donations/create' },
  { label: 'Donation Requests', path: '/restaurant/requests' },
  { label: 'Pickup Verification / Handover', path: '/restaurant/pickups' },
];

const NGO_NAV: NavigationItem[] = [
  { label: 'NGO Dashboard', path: '/ngo/dashboard' },
  { label: 'Browse Donations', path: '/ngo/donations' },
  { label: 'My Donation Requests', path: '/ngo/requests' },
  { label: 'Approved Requests / Pickup PINs', path: '/ngo/pickups' },
  { label: 'Distribution Records', path: '/ngo/distributions' },
];

const ADMIN_NAV: NavigationItem[] = [
  { label: 'Admin Dashboard', path: '/admin/dashboard' },
  { label: 'Organizations', path: '/admin/dashboard', queryParams: { tab: 'organizations' } },
  { label: 'User Accounts', path: '/admin/dashboard', queryParams: { tab: 'accounts' } },
  { label: 'Donations', path: '/admin/dashboard', queryParams: { tab: 'donations' } },
  { label: 'Donation Requests', path: '/admin/dashboard', queryParams: { tab: 'requests' } },
];

const APPLICATION_NAV: NavigationItem[] = [
  { label: 'Organization Profile', path: '/organization/profile' },
  { label: 'Verification Status', path: '/organization/verification' },
];

const APPLICATION_EDIT_NAV: NavigationItem[] = [
  { label: 'Documents / Resubmission', path: '/organization/documents' },
];

@Component({
  selector: 'app-sidebar',
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss',
})
export class Sidebar {
  readonly account = input<NavigationAccount | null>(null);

  readonly items = computed<NavigationItem[]>(() => {
    const account = this.account();

    if (!account || !account.isActive) {
      return [];
    }

    if (canAccessAdminFeatures(account)) {
      return [...ADMIN_NAV];
    }

    const items: NavigationItem[] = [];

    if (canAccessRestaurantFeatures(account)) {
      items.push(...RESTAURANT_NAV);
    }

    if (canAccessNgoFeatures(account)) {
      items.push(...NGO_NAV);
    }

    if (canViewApplication(account)) {
      items.push(...APPLICATION_NAV);
    }

    if (canEditApplication(account)) {
      items.push(...APPLICATION_EDIT_NAV);
    }

    if (canStartApplication(account)) {
      items.push({
        label: 'Start Organization Application',
        path: '/login',
      });
    }

    return items;
  });

  readonly visible = computed(() => this.items().length > 0);
}
