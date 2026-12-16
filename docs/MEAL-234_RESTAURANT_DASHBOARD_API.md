# MEAL-234 Restaurant Dashboard Integration

## Status

Proposed backend API extension for frontend integration.
Team review and approval are required before merging.

## Endpoints

- GET /api/v1/restaurant/dashboard
- GET /api/v1/restaurant/donations

Both endpoints require an authenticated, active business staff
account with active membership in an approved organization.

Restaurant and bakery organizations use the existing business
authorization rules.

## Dashboard response

The data object contains integer counts:

- total
- draft
- available
- partially_allocated
- fully_allocated
- collected
- expired
- cancelled

Counts reflect persisted donation statuses scoped to the
authenticated user's organization.

## Donations listing

Supported query parameters:

- status: optional existing DonationStatus enum value
- page: integer starting at 1 (default 1)
- page_size: 1 through 100 (default 20)

Records are sorted by created_at descending, with donation_id
descending as the tie-breaker.

Response includes data and pagination.

Pagination includes page, page_size, total_items and total_pages.

Organization ownership is determined by backend authentication
and membership dependencies, not client-supplied organization IDs.

## Validation

- SQLite security and API integration: 50 passed
- PostgreSQL integration: 3 passed
- Ownership isolation verified
- Filtering and pagination verified
- Publish and cancellation statistics refresh verified
- No database migration introduced

Angular page integration and browser-based lifecycle testing
remain outstanding.
