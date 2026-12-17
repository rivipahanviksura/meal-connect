import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideHttpClient } from '@angular/common/http';

import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';

import { routes } from '../../../app.routes';
import { NavigationSessionService } from '../../../core/services/navigation-session';
import { ActionPermissionsService } from '../../../core/services/action-permissions';
import type { NavigationAccount } from '../../../core/models/navigation-account';
import { DonationDetailComponent } from './donation-detail.component';

describe('Donation Detail RBAC Integration', () => {
  let harness: RouterTestingHarness;
  let session: NavigationSessionService;
  let permissions: ActionPermissionsService;
  let controller: HttpTestingController;
  let router: Router;

  const ngo: NavigationAccount = {
    userId: 2,
    role: 'ngo_staff',
    isActive: true,
    accountStatus: 'active',
    organizationId: 20,
    organizationType: 'ngo',
    membershipStatus: 'active',
    membershipRole: 'owner',
    membershipActive: true,
    verificationStatus: 'approved',
    applicationStatus: 'verified',
    canAccessOrganizationFeatures: true,
  };

  const restaurant: NavigationAccount = {
    ...ngo,
    userId: 1,
    role: 'business_staff',
    organizationId: 10,
    organizationType: 'restaurant',
  };

  const bakery: NavigationAccount = {
    ...restaurant,
    organizationType: 'bakery',
  };

  const admin: NavigationAccount = {
    userId: 3,
    role: 'admin',
    isActive: true,
    accountStatus: 'active',
  };

  const pendingNgo: NavigationAccount = {
    ...ngo,
    verificationStatus: 'pending',
    applicationStatus: 'pending_verification',
    canAccessOrganizationFeatures: false,
  };

  const response = {
    data: {
      donation_id: 1,
      organization_id: 10,
      title: 'Surplus food donation',
      description: 'Freshly prepared food',
      category: 'cooked_food',
      total_quantity: '20.00',
      allocated_quantity: '0.00',
      remaining_quantity: '20.00',
      quantity_unit: 'portions',
      status: 'available',
      prepared_at: null,
      available_from: '2030-01-01T08:00:00Z',
      pickup_deadline: '2030-01-01T12:00:00Z',
      pickup_address: 'Main Street',
      pickup_city: 'Colombo',
      storage_instructions: 'Keep refrigerated',
      allergen_info: 'Contains milk',
    },
    organization: {
      organization_id: 10,
      name: 'Test Restaurant',
      type: 'restaurant',
    },
    owner_actions: {
      can_edit: true,
      can_cancel: true,
    },
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    session = TestBed.inject(NavigationSessionService);
    permissions = TestBed.inject(ActionPermissionsService);
    controller = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);

    harness = await RouterTestingHarness.create();
  });

  afterEach(() => {
    controller.verify();
    session.clear();
  });

  async function openNgoDonation() {
    session.establishSession(
      ngo,
      'ngo-token',
      1800,
    );

    return harness.navigateByUrl(
      '/ngo/donations/1',
      DonationDetailComponent,
    );
  }

  it('allows verified NGO users to view donation details', async () => {
    const component = await openNgoDonation();

    const request = controller.expectOne('/api/v1/donations/1');

    expect(request.request.method).toBe('GET');

    expect(
      request.request.headers.get('Authorization'),
    ).toBe('Bearer ngo-token');

    request.flush(response);
    harness.detectChanges();

    expect(component.donation()?.title)
      .toBe('Surplus food donation');

    const pageText = harness.routeNativeElement?.textContent ?? '';

    expect(pageText).toContain('Test Restaurant');
    expect(pageText).toContain('Restaurant');
    expect(pageText).toContain('Remaining Quantity');
    expect(pageText).toContain('20.00 portions');
    expect(pageText).toContain('Pickup Deadline');
    expect(pageText).toContain('Main Street');
    expect(pageText).toContain('Colombo');
    expect(pageText).toContain('Keep refrigerated');
    expect(pageText).toContain('Contains milk');
    expect(pageText).toContain('Food safety notice');

    expect(permissions.canViewDonationDetails()).toBe(true);
    expect(component.isOwner()).toBe(false);
    expect(component.canEdit()).toBe(false);

    expect(
      harness.routeNativeElement?.querySelector(
        'app-donation-owner-actions',
      ),
    ).toBeNull();
  });

  it('blocks direct invocation of NGO owner-only handlers', async () => {
    const component = await openNgoDonation();

    controller.expectOne('/api/v1/donations/1')
      .flush(response);

    harness.detectChanges();

    component.startEditing(1);

    expect(component.editing()).toBe(false);

    component.editing.set(true);
    component.editTitle.set('Unauthorized change');

    component.saveDonation();

    expect(component.saving()).toBe(false);

    component.onDonationCancelled(component.donation()!);

    expect(component.successMessage()).toBe('');

    controller.expectNone('/api/v1/donations/1');
    controller.expectNone('/api/v1/donations/1/cancel');
  });

  it.each([
    ['Restaurant', restaurant],
    ['Bakery', bakery],
    ['Admin', admin],
    ['Unverified NGO', pendingNgo],
  ] as const)(
    'blocks %s users from the protected NGO donation route',
    async (_, account) => {
      session.establishSession(
        account,
        'test-token',
        1800,
      );

      await harness.navigateByUrl('/ngo/donations/1');

      expect(router.url).toBe('/unauthorized');

      controller.expectNone('/api/v1/donations/1');
    },
  );

  it('redirects anonymous users to login', async () => {
    await harness.navigateByUrl('/ngo/donations/1');

    expect(router.url).toBe('/login');

    controller.expectNone('/api/v1/donations/1');
  });

  it('clears loaded donation details after NGO permissions are revoked', async () => {
    const component = await openNgoDonation();

    controller.expectOne('/api/v1/donations/1')
      .flush(response);

    harness.detectChanges();

    expect(component.donation()).not.toBeNull();

    session.setAuthenticatedAccount(pendingNgo);

    harness.detectChanges();

    expect(permissions.canViewDonationDetails()).toBe(false);
    expect(component.donation()).toBeNull();
    expect(component.canEdit()).toBe(false);

    component.loadDonation();

    controller.expectNone('/api/v1/donations/1');
  });

  it('ignores pending donation responses after permission revocation', async () => {
    const component = await openNgoDonation();

    const request = controller.expectOne('/api/v1/donations/1');

    session.setAuthenticatedAccount(pendingNgo);

    request.flush(response);

    harness.detectChanges();

    expect(component.donation()).toBeNull();
    expect(component.canEdit()).toBe(false);
  });

  it('does not display donation data when backend access is denied', async () => {
    const component = await openNgoDonation();

    controller.expectOne('/api/v1/donations/1')
      .flush({}, {
        status: 403,
        statusText: 'Forbidden',
      });

    harness.detectChanges();

    expect(component.donation()).toBeNull();

    expect(component.errorMessage())
      .toContain('not authorized');

    expect(component.canEdit()).toBe(false);
  });

  it.each([
    ['Restaurant', restaurant],
    ['Bakery', bakery],
  ] as const)(
    'allows verified %s owners to access their own donation actions',
    async (_, account) => {
      session.establishSession(
        account,
        'owner-token',
        1800,
      );

      const component = await harness.navigateByUrl(
        '/restaurant/donations/1',
        DonationDetailComponent,
      );

      controller.expectOne('/api/v1/donations/1')
        .flush(response);

      harness.detectChanges();

      expect(component.isOwner()).toBe(true);
      expect(component.canEdit()).toBe(true);

      component.startEditing(1);

      expect(component.editing()).toBe(true);

      expect(component.editTitle())
        .toBe('Surplus food donation');
    },
  );
});
