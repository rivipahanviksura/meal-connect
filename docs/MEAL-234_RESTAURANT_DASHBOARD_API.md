# MEAL-234 Restaurant Dashboard and My Donations API

## Endpoints

- `GET /api/v1/restaurant/dashboard`
- `GET /api/v1/restaurant/donations`

Both endpoints require a valid bearer access token, an active user account,
an active authorized membership, and an Admin-approved organization whose
DB type is exactly `restaurant`. Bakery, NGO, volunteer and Admin accounts
cannot use these Restaurant endpoints.

The organization ID is resolved from the authenticated user's active
membership. The client cannot choose an organization ID. Every donation
query is constrained by that server-resolved organization ID.

## Dashboard

The response is wrapped in `data` and `recent_donations`:

- `total`: all persisted donations belonging to the Restaurant.
- `active`: donations in `available`, `partially_allocated`, or
  `fully_allocated` state (published and not yet collected, expired or
  cancelled).
- `draft`, `available`, `partially_allocated`, `fully_allocated`,
  `collected`, `expired`, and `cancelled`: persisted status counts.
- `recent_donations`: up to five most recently created donations, ordered
  by `created_at DESC, donation_id DESC`, scoped to the Restaurant.

## My Donations listing

Query parameters:

| Parameter | Default | Allowed values |
|---|---:|---|
| `status` | omitted | Any existing `DonationStatus` value |
| `page` | 1 | Integer >= 1 |
| `page_size` | 20 | Integer 1–100 |
| `sort` | `-created_at` | `created_at`, `-created_at`, `pickup_deadline`, `-pickup_deadline` |

The donation response includes `total_quantity`, `allocated_quantity`,
computed `remaining_quantity`, `quantity_unit`, `pickup_deadline`, and
persisted `status`. Ties in the selected sort field are ordered by
`donation_id DESC` for stable pagination.

The response uses the standard list envelope:

```json
{
  "data": [],
  "pagination": {
    "page": 1,
    "page_size": 20,
    "total_items": 0,
    "total_pages": 0
  }
}
```

## Security and validation

- Missing, invalid or expired bearer tokens return 401.
- Inactive accounts, non-Restaurant roles, non-Restaurant organization types,
  unapproved organizations, and inactive/unauthorized memberships return 403.
- Unsupported query parameters, invalid status/sort values, and out-of-range
  pagination return the existing 422 validation envelope.
- No organization ID is accepted from query parameters; ownership is always
  applied in SQL before count, ordering, offset and limit.
- No database migration is required.

## OpenAPI / Swagger

The routes are registered through the existing API router and expose operation
summaries, descriptions, query parameters, and response schemas in FastAPI's
OpenAPI document. When the backend is running, inspect `/docs` or
`/openapi.json`.

## QA

The focused tests cover authentication, account and organization verification,
Restaurant-only access, organization isolation, persisted status counts,
recent donation isolation, remaining quantity, filtering, sorting and bounded
pagination. Test execution must be recorded from the CI/local test result; this
document does not claim tests have passed.
