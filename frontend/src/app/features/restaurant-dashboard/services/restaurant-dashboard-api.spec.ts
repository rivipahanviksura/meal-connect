import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';

import {
  NavigationSessionService,
} from '../../../core/services/navigation-session';

import {
  ActionPermissionsService,
} from '../../../core/services/action-permissions';

import { RestaurantDashboardApi } from './restaurant-dashboard-api';

describe('MEAL-234 Restaurant Dashboard API', () => {
  let api: RestaurantDashboardApi;
  let http: HttpTestingController;

  const endpoint = '/api/v1/restaurant';
  const token = signal<string | null>('qa-token');

  const account = signal({
    userId: 1,
    organizationId: 10,
  });

  const allowed = signal(true);
  const expired = vi.fn(() => false);

  const statistics = {
    total: 2,
    draft: 1,
    available: 1,
    partially_allocated: 0,
    fully_allocated: 0,
    collected: 0,
    expired: 0,
    cancelled: 0,
  };

  const donation = {
    donation_id: 253,
    organization_id: 10,
    title: 'QA Donation',
    category: 'prepared_meal',
    total_quantity: '10.00',
    allocated_quantity: '0.00',
    quantity_unit: 'portions',
    status: 'available',
    pickup_deadline: '2030-01-01T03:00:00Z',
    created_at: '2030-01-01T00:00:00Z',
    updated_at: '2030-01-01T00:00:00Z',
  };

  function listResponse() {
    return {
      data: [{ ...donation }],
      pagination: {
        page: 1,
        page_size: 20,
        total_items: 1,
        total_pages: 1,
      },
    };
  }

  beforeEach(() => {
    token.set('qa-token');
    account.set({ userId: 1, organizationId: 10 });
    allowed.set(true);
    expired.mockReturnValue(false);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: NavigationSessionService,
          useValue: {
            accessToken: token,
            account,
            isAuthenticated: () => token() !== null,
            expireSessionIfNeeded: expired,
          },
        },
        {
          provide: ActionPermissionsService,
          useValue: {
            canManageDonations: allowed,
          },
        },
      ],
    });

    api = TestBed.inject(RestaurantDashboardApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('loads real dashboard statistics using authentication', async () => {
    const result = firstValueFrom(api.getDashboard());

    const request = http.expectOne(`${endpoint}/dashboard`);

    expect(request.request.method).toBe('GET');

    expect(request.request.headers.get('Authorization'))
      .toBe('Bearer qa-token');

    request.flush({ data: statistics });

    expect(await result).toEqual({ data: statistics });
  });

  it('sends server-side status and pagination parameters', async () => {
    const result = firstValueFrom(
      api.getDonations('available', 1, 20)
    );

    const request = http.expectOne(
      req => req.url === `${endpoint}/donations`
    );

    expect(request.request.params.get('status'))
      .toBe('available');

    expect(request.request.params.get('page')).toBe('1');
    expect(request.request.params.get('page_size')).toBe('20');

    request.flush(listResponse());

    expect((await result).data).toHaveLength(1);
  });

  it('omits status when All Statuses is selected', async () => {
    const result = firstValueFrom(api.getDonations());

    const request = http.expectOne(
      req => req.url === `${endpoint}/donations`
    );

    expect(request.request.params.has('status')).toBe(false);
    expect(request.request.params.has('organization_id')).toBe(false);

    request.flush(listResponse());
    await result;
  });

  it('rejects requests without a session token', async () => {
    token.set(null);

    await expect(firstValueFrom(api.getDashboard()))
      .rejects.toMatchObject({ kind: 'sign-in' });

    http.expectNone(`${endpoint}/dashboard`);
  });

  it('rejects requests after session expiration', async () => {
    expired.mockReturnValue(true);

    await expect(firstValueFrom(api.getDashboard()))
      .rejects.toMatchObject({ kind: 'sign-in' });

    http.expectNone(`${endpoint}/dashboard`);
  });

  it('does not request data without Restaurant permission', async () => {
    allowed.set(false);

    await expect(firstValueFrom(api.getDashboard()))
      .rejects.toMatchObject({ kind: 'forbidden' });

    http.expectNone(`${endpoint}/dashboard`);
  });

  it('rejects invalid organization identities', async () => {
    account.set({ userId: 1, organizationId: 0 });

    await expect(firstValueFrom(api.getDashboard()))
      .rejects.toMatchObject({ kind: 'forbidden' });

    http.expectNone(`${endpoint}/dashboard`);
  });

  it('rejects invalid page numbers', async () => {
    await expect(firstValueFrom(api.getDonations('all', 0)))
      .rejects.toThrow('Invalid donation listing filters.');

    http.expectNone(req => req.url === `${endpoint}/donations`);
  });

  it('rejects an excessive page size', async () => {
    await expect(firstValueFrom(api.getDonations('all', 1, 101)))
      .rejects.toThrow('Invalid donation listing filters.');
  });

  it('rejects inconsistent dashboard totals', async () => {
    const result = firstValueFrom(api.getDashboard());

    http.expectOne(`${endpoint}/dashboard`)
      .flush({ data: { ...statistics, total: 100 } });

    await expect(result).rejects.toThrow(
      'Invalid restaurant API response.'
    );
  });

  it('rejects a malformed dashboard response', async () => {
    const result = firstValueFrom(api.getDashboard());

    http.expectOne(`${endpoint}/dashboard`)
      .flush({ data: { total: 2 } });

    await expect(result).rejects.toThrow(
      'Invalid restaurant API response.'
    );
  });

  it('rejects another organizations donation records', async () => {
    const result = firstValueFrom(api.getDonations());

    const response = listResponse();
    response.data[0].organization_id = 20;

    http.expectOne(req => req.url === `${endpoint}/donations`)
      .flush(response);

    await expect(result).rejects.toThrow(
      'Invalid restaurant API response.'
    );
  });

  it('rejects duplicate donation identifiers', async () => {
    const result = firstValueFrom(api.getDonations());

    const response = listResponse();
    response.data.push({ ...donation });
    response.pagination.total_items = 2;

    http.expectOne(req => req.url === `${endpoint}/donations`)
      .flush(response);

    await expect(result).rejects.toThrow(
      'Invalid restaurant API response.'
    );
  });

  it('rejects records that do not match the requested filter', async () => {
    const result = firstValueFrom(api.getDonations('draft'));

    http.expectOne(req => req.url === `${endpoint}/donations`)
      .flush(listResponse());

    await expect(result).rejects.toThrow(
      'Invalid restaurant API response.'
    );
  });

  it('rejects incorrect pagination metadata', async () => {
    const result = firstValueFrom(api.getDonations());

    const response = listResponse();
    response.pagination.total_pages = 9;

    http.expectOne(req => req.url === `${endpoint}/donations`)
      .flush(response);

    await expect(result).rejects.toThrow(
      'Invalid restaurant API response.'
    );
  });

  it('rejects stale responses after a token change', async () => {
    const result = firstValueFrom(api.getDashboard());
    const request = http.expectOne(`${endpoint}/dashboard`);

    token.set('different-token');

    request.flush({ data: statistics });

    await expect(result)
      .rejects.toMatchObject({ kind: 'stale' });
  });

  it('rejects stale responses after an organization change', async () => {
    const result = firstValueFrom(api.getDashboard());
    const request = http.expectOne(`${endpoint}/dashboard`);

    account.set({ userId: 2, organizationId: 20 });

    request.flush({ data: statistics });

    await expect(result)
      .rejects.toMatchObject({ kind: 'stale' });
  });

  it('preserves unauthorized HTTP responses for UI handling', async () => {
    const result = firstValueFrom(api.getDashboard());

    http.expectOne(`${endpoint}/dashboard`).flush(
      { error: { code: 'AUTH_REQUIRED' } },
      { status: 401, statusText: 'Unauthorized' },
    );

    await expect(result).rejects.toMatchObject({ status: 401 });
  });

  it('preserves forbidden HTTP responses for UI handling', async () => {
    const result = firstValueFrom(api.getDashboard());

    http.expectOne(`${endpoint}/dashboard`).flush(
      { error: { code: 'FORBIDDEN' } },
      { status: 403, statusText: 'Forbidden' },
    );

    await expect(result).rejects.toMatchObject({ status: 403 });
  });
});
