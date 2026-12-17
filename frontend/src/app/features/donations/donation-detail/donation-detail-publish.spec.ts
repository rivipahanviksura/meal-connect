import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideHttpClient } from '@angular/common/http';

import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';

import {
  afterEach, beforeEach, describe, expect, it,
} from 'vitest';

import {
  NavigationSessionService,
} from '../../../core/services/navigation-session';

import type {
  NavigationAccount,
} from '../../../core/models/navigation-account';

import {
  DonationDetailComponent,
} from './donation-detail.component';

describe('MEAL-234 Saved Draft Publication', () => {
  let session: NavigationSessionService;
  let http: HttpTestingController;
  let harness: RouterTestingHarness;
  let component: DonationDetailComponent;

  const detailUrl = '/api/v1/donations/253';
  const publishUrl = `${detailUrl}/publish`;

  const restaurant: NavigationAccount = {
    userId: 1,
    role: 'business_staff',
    isActive: true,
    accountStatus: 'active',
    organizationId: 10,
    organizationType: 'restaurant',
    membershipStatus: 'active',
    membershipRole: 'owner',
    membershipActive: true,
    verificationStatus: 'approved',
    applicationStatus: 'verified',
    canAccessOrganizationFeatures: true,
  };

  function detail(
    status = 'draft',
    organizationId = 10,
    deadline = Date.now() + 86400000,
  ) {
    return {
      data: {
        donation_id: 253,
        organization_id: organizationId,
        title: 'QA Vegetable Rice',
        category: 'prepared_meal',
        description: null,
        total_quantity: '10.00',
        allocated_quantity: '0.00',
        remaining_quantity: '10.00',
        quantity_unit: 'portions',
        status,
        allergen_info: null,
        storage_instructions: null,
        prepared_at: null,
        available_from: new Date().toISOString(),
        pickup_deadline: new Date(deadline).toISOString(),
        pickup_address: 'QA Address',
        pickup_city: 'Colombo',
      },
      owner_actions: {
        can_edit: true,
        can_cancel: true,
      },
    };
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'restaurant/donations/:id',
            component: DonationDetailComponent,
          },
          {
            path: 'ngo/donations/:id',
            component: DonationDetailComponent,
          },
        ]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    }).compileComponents();

    session = TestBed.inject(NavigationSessionService);
    http = TestBed.inject(HttpTestingController);

    session.establishSession(
      restaurant,
      'restaurant-token',
      60,
    );

    harness = await RouterTestingHarness.create();
  });

  afterEach(() => {
    http.verify({ ignoreCancelled: true });
    session.clear();
  });

  async function load(
    response = detail(),
    route = '/restaurant/donations/253',
  ) {
    component = await harness.navigateByUrl(
      route,
      DonationDetailComponent,
    );

    http.expectOne(detailUrl).flush(response);
    harness.detectChanges();
  }

  function publishButton(): HTMLButtonElement | null {
    return harness.routeNativeElement!
      .querySelector('.publish-button');
  }

  function pageText(): string {
    return harness.routeNativeElement?.textContent ?? '';
  }

  it('shows publication and return navigation for an owned draft', async () => {
    await load();

    expect(publishButton()).not.toBeNull();

    expect(harness.routeNativeElement?.querySelector(
      'a[href="/restaurant/donations"]'
    )).not.toBeNull();
  });

  it('does not show publication for an available donation', async () => {
    await load(detail('available'));

    expect(publishButton()).toBeNull();

    component.publishDonation(253);

    http.expectNone(publishUrl);
  });

  it('does not allow expired drafts to be published', async () => {
    await load(detail('draft', 10, Date.now() - 1000));

    expect(publishButton()).toBeNull();

    component.publishDonation(253);

    http.expectNone(publishUrl);
  });

  it('rejects publication of another organizations donation', async () => {
    await load(detail('draft', 20));

    expect(publishButton()).toBeNull();

    component.publishDonation(253);

    http.expectNone(publishUrl);
  });

  it('does not expose publication to NGO accounts', async () => {
    session.establishSession(
      {
        ...restaurant,
        userId: 2,
        role: 'ngo_staff',
        organizationId: 20,
        organizationType: 'ngo',
      },
      'ngo-token',
      60,
    );

    await load(
      detail('available', 10),
      '/ngo/donations/253',
    );

    expect(publishButton()).toBeNull();

    component.publishDonation(253);

    http.expectNone(publishUrl);
  });

  it('publishes through the actual endpoint and reloads details', async () => {
    await load();

    publishButton()!.click();

    const request = http.expectOne(publishUrl);

    expect(request.request.method).toBe('POST');

    expect(request.request.headers.get('Authorization'))
      .toBe('Bearer restaurant-token');

    request.flush({ data: detail('available').data });

    http.expectOne(detailUrl).flush(detail('available'));

    harness.detectChanges();

    expect(pageText()).toContain('Donation published successfully.');
    expect(publishButton()).toBeNull();
  });

  it('prevents duplicate publish requests', async () => {
    await load();

    component.publishDonation(253);
    component.publishDonation(253);

    const request = http.expectOne(publishUrl);

    request.flush({ data: detail('available').data });

    http.expectOne(detailUrl).flush(detail('available'));

    harness.detectChanges();

    http.expectNone(publishUrl);
  });

  it('does not report success when publication is rejected', async () => {
    await load();

    component.publishDonation(253);

    http.expectOne(publishUrl).flush(
      {},
      { status: 409, statusText: 'Conflict' },
    );

    harness.detectChanges();

    expect(pageText()).not.toContain('Donation published successfully.');
    expect(pageText()).toContain('cannot be published');
  });

  it('rejects unexpected publication response status', async () => {
    await load();

    component.publishDonation(253);

    http.expectOne(publishUrl).flush({
      data: detail('draft').data,
    });

    harness.detectChanges();

    expect(pageText()).not.toContain('Donation published successfully.');
    expect(pageText()).toContain('Publication could not be confirmed.');
  });

  it('ignores publication responses from an older session', async () => {
    await load();

    component.publishDonation(253);

    const request = http.expectOne(publishUrl);

    session.establishSession(
      { ...restaurant, userId: 2, organizationId: 20 },
      'new-token',
      60,
    );

    request.flush({
      data: detail('available').data,
    });

    harness.detectChanges();

    expect(pageText()).not.toContain('Donation published successfully.');

    http.expectNone(detailUrl);
  });
});
