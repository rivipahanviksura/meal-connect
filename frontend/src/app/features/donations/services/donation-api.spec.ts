import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { DonationApi, donationApiErrorMessage, parseDonationApiError } from './donation-api';
import type { CreateDonationRequest, DonationResponse } from '../models/donation';

describe('DonationApi – MEAL-92', () => {
  let api: DonationApi;
  let http: HttpTestingController;

  const request: CreateDonationRequest = {
    status: 'draft',
    title: 'Rice packets',
    category: 'prepared_meal',
    description: 'Prepared today',
    total_quantity: '50.00',
    quantity_unit: 'portions',
    allergen_info: 'Contains soy',
    storage_instructions: 'Keep cool',
    prepared_at: '2026-11-15T06:30:00+05:30',
    available_from: '2026-11-15T08:00:00+05:30',
    pickup_deadline: '2026-11-15T11:00:00+05:30',
    pickup_address: 'Example address',
    pickup_city: 'Colombo',
  };

  const response: DonationResponse = {
    data: {
      donation_id: 6,
      organization_id: 4,
      created_by_user_id: 1,
      title: request.title,
      category: request.category,
      description: request.description,
      total_quantity: '50.00',
      allocated_quantity: '0.00',
      quantity_unit: request.quantity_unit,
      allergen_info: request.allergen_info,
      storage_instructions: request.storage_instructions,
      prepared_at: request.prepared_at,
      available_from: request.available_from,
      pickup_deadline: request.pickup_deadline,
      pickup_address: request.pickup_address,
      pickup_city: request.pickup_city,
      status: 'draft',
      created_at: '2026-11-15T02:00:00Z',
      updated_at: '2026-11-15T02:00:00Z',
    },
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    api = TestBed.inject(DonationApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('posts a draft to POST /api/v1/donations with a bearer token', () => {
    const onSuccess = vi.fn<(result: DonationResponse) => void>();

    api.createDonation(request, 'test-token').subscribe(onSuccess);

    const httpRequest = http.expectOne({
      method: 'POST',
      url: '/api/v1/donations',
    });

    expect(httpRequest.request.body).toEqual(request);
    expect(httpRequest.request.body.status).toBe('draft');
    expect(httpRequest.request.headers.get('Authorization')).toBe('Bearer test-token');

    httpRequest.flush(response, {
      status: 201,
      statusText: 'Created',
    });

    expect(onSuccess).toHaveBeenCalledExactlyOnceWith(response);
  });

  it('patches the same draft instead of creating a duplicate', () => {
    const { status: _status, ...updateRequest } = request;

    api.updateDonation(6, updateRequest, 'test-token').subscribe();

    const httpRequest = http.expectOne({
      method: 'PATCH',
      url: '/api/v1/donations/6',
    });

    expect(httpRequest.request.body).toEqual(updateRequest);
    expect(httpRequest.request.body).not.toHaveProperty('status');
    expect(httpRequest.request.headers.get('Authorization')).toBe('Bearer test-token');

    httpRequest.flush(response);
  });

  it('reads a donation from GET /api/v1/donations/{id} with a bearer token', () => {
    api.getDonation(6, 'test-token').subscribe();

    const httpRequest = http.expectOne({
      method: 'GET',
      url: '/api/v1/donations/6',
    });

    expect(httpRequest.request.headers.get('Authorization')).toBe('Bearer test-token');

    const { created_by_user_id: _createdByUserId, ...detailData } = response.data;

    httpRequest.flush({
      data: {
        ...detailData,
        remaining_quantity: '50.00',
      },
    });
  });

  it('calls the MEAL-226 publish endpoint with an empty body', () => {
    api.publishDonation(6, 'test-token').subscribe();

    const httpRequest = http.expectOne({
      method: 'POST',
      url: '/api/v1/donations/6/publish',
    });

    expect(httpRequest.request.body).toEqual({});
    expect(httpRequest.request.headers.get('Authorization')).toBe('Bearer test-token');

    httpRequest.flush({
      data: { ...response.data, status: 'available' },
    });
  });

  it('parses the DEC-02 error envelope and preserves fields', () => {
    const error = new HttpErrorResponse({
      status: 422,
      error: {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Please correct the invalid request fields.',
          fields: [
            {
              field: 'pickup_deadline',
              message: 'Pickup deadline must be after available from.',
              code: 'value_error',
            },
          ],
        },
      },
    });

    expect(parseDonationApiError(error)).toEqual({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Please correct the invalid request fields.',
        fields: [
          {
            field: 'pickup_deadline',
            message: 'Pickup deadline must be after available from.',
            code: 'value_error',
          },
        ],
      },
    });
  });

  it('ignores malformed error payloads', () => {
    expect(parseDonationApiError(new Error('unknown'))).toBeNull();
    expect(
      parseDonationApiError(new HttpErrorResponse({ status: 500, error: '<html>' })),
    ).toBeNull();
  });

  it('uses API error messages and maps 403 safely', () => {
    expect(
      donationApiErrorMessage(
        new HttpErrorResponse({
          status: 409,
          error: {
            error: {
              code: 'DONATION_EXPIRED',
              message: 'An expired donation cannot be published.',
              fields: [],
            },
          },
        }),
        'fallback',
      ),
    ).toBe('An expired donation cannot be published.');

    expect(donationApiErrorMessage(new HttpErrorResponse({ status: 403 }), 'fallback')).toContain(
      'not permitted',
    );
  });
});
