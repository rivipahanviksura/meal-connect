import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';

import { DonationsApi, type CreateDonationRequest } from './donations-api';

/**
 * Verifies the donation creation workflow against the current backend
 * contract (PR #59 review #4):
 *
 * - draft creation and direct publishing both use `POST /api/v1/donations`
 *   with `status` set to `draft` or `available`;
 * - publishing an existing draft uses the MEAL-226 endpoint
 *   `POST /api/v1/donations/{donation_id}/publish`;
 * - both send the bearer token held by the shared navigation session.
 */
describe('DonationsApi', () => {
  let api: DonationsApi;
  let http: HttpTestingController;

  const request: CreateDonationRequest = {
    status: 'draft',
    title: 'Vegetable rice packets',
    category: 'prepared_meal',
    description: null,
    total_quantity: 50,
    quantity_unit: 'portions',
    allergen_info: null,
    storage_instructions: null,
    prepared_at: null,
    available_from: '2026-12-02T04:00:00.000Z',
    pickup_deadline: '2026-12-02T12:00:00.000Z',
    pickup_address: '12 Main Street',
    pickup_city: 'Colombo',
  };

  const donation = {
    donation_id: 101,
    organization_id: 7,
    title: 'Vegetable rice packets',
    category: 'prepared_meal',
    description: null,
    total_quantity: 50,
    allocated_quantity: 0,
    quantity_unit: 'portions',
    allergen_info: null,
    storage_instructions: null,
    prepared_at: null,
    available_from: request.available_from,
    pickup_deadline: request.pickup_deadline,
    pickup_address: '12 Main Street',
    pickup_city: 'Colombo',
    status: 'draft',
    created_at: '2026-12-02T00:00:00.000Z',
    updated_at: '2026-12-02T00:00:00.000Z',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    api = TestBed.inject(DonationsApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('creates a draft through POST /api/v1/donations', () => {
    api.createDonation(request, 'draft-token').subscribe((response) => {
      expect(response.data.donation_id).toBe(101);
      expect(response.data.status).toBe('draft');
    });

    const req = http.expectOne({ method: 'POST', url: '/api/v1/donations' });

    expect(req.request.headers.get('Authorization')).toBe('Bearer draft-token');
    expect(req.request.body).toEqual(request);

    req.flush({ data: donation });
  });

  it('publishes directly by creating the listing with status "available"', () => {
    api
      .createDonation({ ...request, status: 'available' }, 'draft-token')
      .subscribe();

    const req = http.expectOne({ method: 'POST', url: '/api/v1/donations' });

    expect(req.request.body.status).toBe('available');

    req.flush({ data: { ...donation, status: 'available' } });
  });

  it('publishes an existing draft through the MEAL-226 endpoint', () => {
    api.publishDonation(101, 'draft-token').subscribe((response) => {
      expect(response.data.status).toBe('available');
    });

    const req = http.expectOne({
      method: 'POST',
      url: '/api/v1/donations/101/publish',
    });

    expect(req.request.headers.get('Authorization')).toBe('Bearer draft-token');

    req.flush({ data: { ...donation, status: 'available' } });
  });
});
