
# MEAL-143 — Admin Overview and Record Lists

## 1. Implementation Summary

- Project: Meal Connect
- Team: Team Apex
- Jira Task: MEAL-143
- Component: Backend — Admin Management Dashboard
- Backend: FastAPI, SQLAlchemy, PostgreSQL
- Frontend: Angular / TypeScript
- API Version: v1
- Implementation Status: Implemented on feature branch
- Integration Status: Pending pull request review and merge
- Database Migration: Not required

This feature provides read-only administrative dashboard
statistics and paginated user, organization, donation,
and donation request records.

## 2. API Base URL

http://127.0.0.1:8000/api/v1

The hostname and port depend on the deployment environment.

Frontend applications should use their configured API base URL
instead of hardcoding the server address.

## 3. Authentication and Authorization

All MEAL-143 endpoints require an authenticated, active user
with the `admin` role.

Required HTTP header:

    Authorization: Bearer <access_token>

The backend enforces authorization through:

    require_roles(UserRole.admin)

Access is denied for:

- Missing, invalid, or expired access tokens.
- Nonexistent user accounts.
- Business staff accounts.
- NGO staff accounts.
- Legacy volunteer accounts.
- Suspended administrator accounts.
- Disabled administrator accounts.

Account status and role are checked against the database.
Previously issued tokens cannot retain administrator access
after an account is deactivated or its role is changed.

Angular route guards are not a replacement for backend
authorization.

## 4. Endpoint Summary

| Method | Endpoint | Purpose |
|---|---|---|
| GET | /admin/overview | Dashboard statistics |
| GET | /admin/users | User records |
| GET | /admin/organizations | Organization records |
| GET | /admin/donations | Donation records |
| GET | /admin/requests | Donation request records |

All endpoints return JSON and require admin authorization.

These endpoints are read-only and do not perform account
activation, verification, moderation, or request approval.

## 5. Dashboard Overview

### GET /admin/overview

Returns aggregate statistics across users, organizations,
donations, and donation requests.

### Example Response — HTTP 200

The following values are illustrative.

```json
{
  "data": {
    "users": {
      "total": 5,
      "active": 3,
      "suspended": 1,
      "disabled": 1
    },
    "organizations": {
      "total": 5,
      "draft": 1,
      "pending": 1,
      "approved": 2,
      "rejected": 1,
      "suspended": 0
    },
    "donations": {
      "total": 4,
      "draft": 1,
      "available": 1,
      "partially_allocated": 1,
      "fully_allocated": 0,
      "collected": 0,
      "expired": 0,
      "cancelled": 1
    },
    "requests": {
      "total": 3,
      "pending": 1,
      "approved": 1,
      "rejected": 0,
      "cancelled": 1,
      "fulfilled": 0
    },
    "generated_at": "2026-12-09T10:00:00Z"
  }
}
```

### Statistics Rules

- User statistics include all user roles, including admins.
- Organizations with a null `submitted_at` are counted as drafts.
- Submitted organizations are grouped by verification status.
- Drafts are not double-counted as submitted pending applications.
- Donation statistics use persisted donation statuses.
- Request statistics use persisted request statuses.
- Missing status groups return zero.
- `generated_at` is a UTC timestamp.
- Statistics are calculated from multiple database queries and
  do not guarantee a single consistent snapshot during concurrent
  database updates.

## 6. Shared Pagination

All four record listing endpoints support pagination.

| Parameter | Type | Default | Validation |
|---|---|---|---|
| page | Integer | 1 | Minimum 1 |
| page_size | Integer | 20 | Between 1 and 100 |

Pagination offsets must not exceed the PostgreSQL signed
64-bit integer limit.

### Response Format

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

Rules:

- `total_items` counts all matching records before pagination.
- `total_pages` is calculated from the filtered result count.
- Empty results return HTTP 200 with an empty data array.
- A page beyond the final page returns an empty data array
  while retaining the filtered total count.
- Results are sorted by `created_at` descending and then by
  the corresponding record ID descending.
- The ID tie-breaker provides deterministic ordering.
- Concurrent writes may change results between page requests.

## 6.1 User Records

### GET /admin/users

Returns paginated user identification, role, and account
status information.

Access is restricted to authenticated, active administrators.

### Query Parameters

All filters are optional.

| Parameter | Type | Description |
|---|---|---|
| search | String | First name, last name, or email |
| role | Enum | admin, business_staff, ngo_staff, volunteer |
| account_status | Enum | active, suspended, disabled |
| page | Integer | Requested page, default 1 |
| page_size | Integer | Records per page, default 20 |

### Example Request

    GET /admin/users?role=business_staff&account_status=active&page=1&page_size=20

### Example Response

```json
{
  "data": [
    {
      "user_id": 10,
      "first_name": "Example",
      "last_name": "User",
      "email": "user@example.com",
      "role": "business_staff",
      "account_status": "active",
      "created_at": "2026-12-10T10:00:00Z",
      "updated_at": "2026-12-10T10:00:00Z"
    }
  ],
  "pagination": {
    "page": 1,
    "page_size": 20,
    "total_items": 1,
    "total_pages": 1
  }
}
```

### User Filter Rules

- Search performs case-insensitive partial matching.
- Search applies to first name, last name, and email
  independently.
- Combined full-name matching is not supported.
- Search length must be between 1 and 180 characters.
- Blank and whitespace-only search strings are rejected.
- SQL wildcard characters are treated as literal characters.
- Role and account status filters use exact enum matching.
- Multiple filters are combined using logical AND.
- All user roles and account statuses may be listed.
- Results are sorted by created_at descending and then
  user_id descending.
- Shared pagination rules apply.

### Security and Privacy

- Active administrator authorization is mandatory.
- Suspended and disabled administrators cannot access records.
- Password hashes and phone numbers are excluded.
- Only explicitly selected user identification and account
  status fields are retrieved.
- This endpoint does not modify user accounts.

### Frontend Account Status Display

| Account Status | Display Label |
|---|---|
| active | Active |
| suspended | Suspended |
| disabled | Disabled |

Account activation and moderation actions belong to MEAL-144.

## 7. Organization Records

### GET /admin/organizations

Returns organization identification and verification information.

### Query Parameters

All filters are optional.

| Parameter | Type | Description |
|---|---|---|
| search | String | Name or registration number |
| organization_type | Enum | restaurant, bakery, ngo |
| verification_status | Enum | pending, approved, rejected, suspended |
| is_draft | Boolean | Draft or submitted records |
| page | Integer | Requested page |
| page_size | Integer | Records per page |

### Example Request

    GET /admin/organizations?organization_type=ngo&verification_status=approved&page=1&page_size=20

### Example Response

```json
{
  "data": [
    {
      "organization_id": 30,
      "name": "Community Foundation",
      "organization_type": "ngo",
      "registration_number": "EXAMPLE-REG-30",
      "city": "Colombo",
      "verification_status": "approved",
      "is_draft": false,
      "submitted_at": "2026-12-09T10:00:00Z",
      "created_at": "2026-12-09T09:00:00Z",
      "updated_at": "2026-12-09T10:00:00Z"
    }
  ],
  "pagination": {
    "page": 1,
    "page_size": 20,
    "total_items": 1,
    "total_pages": 1
  }
}
```

### Organization Filter Rules

- Search is case-insensitive partial matching.
- Search length must be between 1 and 180 characters.
- `is_draft=true` returns records with no submission timestamp.
- `is_draft=false` returns submitted records.
- Verification status filters apply only to submitted records.
- Combining `is_draft=true` with a verification status returns
  an empty result.
- Multiple filters are combined using logical AND.
- `registration_number` and `submitted_at` may be null.

### Frontend Status Display

Use `is_draft` before interpreting `verification_status`.

| Condition | Display Label |
|---|---|
| is_draft = true | Draft |
| Submitted and pending | Pending Verification |
| Submitted and approved | Approved |
| Submitted and rejected | Rejected |
| Submitted and suspended | Suspended |

Organization application review and document inspection remain
the responsibility of the existing admin organization application
and verification endpoints.

## 8. Donation Records

### GET /admin/donations

Returns donation records across all organizations and lifecycle
statuses.

### Query Parameters

| Parameter | Type | Description |
|---|---|---|
| search | String | Donation title or organization name |
| status | Enum | Donation lifecycle status |
| organization_id | Integer | Publisher organization ID |
| category | String | Food category |
| city | String | Pickup city |
| page | Integer | Requested page |
| page_size | Integer | Records per page |

### Supported Donation Statuses

- draft
- available
- partially_allocated
- fully_allocated
- collected
- expired
- cancelled

### Example Request

    GET /admin/donations?status=available&city=Colombo&page=1&page_size=20

### Example Response

```json
{
  "data": [
    {
      "donation_id": 200,
      "organization_id": 10,
      "organization_name": "Golden Restaurant",
      "title": "Vegetable Meals",
      "category": "Prepared Food",
      "total_quantity": "30.50",
      "allocated_quantity": "10.25",
      "remaining_quantity": "20.25",
      "quantity_unit": "portions",
      "pickup_city": "Colombo",
      "available_from": "2026-12-09T10:00:00Z",
      "pickup_deadline": "2026-12-10T10:00:00Z",
      "status": "partially_allocated",
      "created_at": "2026-12-09T10:00:00Z",
      "updated_at": "2026-12-09T10:00:00Z"
    }
  ],
  "pagination": {
    "page": 1,
    "page_size": 20,
    "total_items": 1,
    "total_pages": 1
  }
}
```

The example response illustrates the record structure for a
partially allocated donation, rather than the available-status
request shown above.

### Donation Rules

- Search performs case-insensitive partial matching.
- Category and city filters perform case-insensitive exact
  matching.
- Search length: 1–180 characters.
- Category length: 1–100 characters.
- City length: 1–120 characters.
- Organization IDs must be positive signed 64-bit integers.
- Multiple filters use logical AND.
- Remaining quantity equals total quantity minus allocated
  quantity.
- Quantities are serialized as decimal strings.
- All donation statuses are visible to authorized admins.
- Returned status reflects the persisted database status.

Donation expiry reconciliation belongs to the expiry workflow.
MEAL-143 does not independently modify donation status when
a pickup deadline passes.

## 9. Donation Request Records

### GET /admin/requests

Returns donation request records with associated donation and
NGO information.

### Query Parameters

| Parameter | Type | Description |
|---|---|---|
| search | String | Donation title or NGO name |
| status | Enum | Request lifecycle status |
| donation_id | Integer | Associated donation |
| ngo_organization_id | Integer | Requesting NGO |
| page | Integer | Requested page |
| page_size | Integer | Records per page |

### Supported Request Statuses

- pending
- approved
- rejected
- cancelled
- fulfilled

### Example Request

    GET /admin/requests?status=approved&donation_id=200

### Example Response

```json
{
  "data": [
    {
      "request_id": 2000,
      "donation_id": 200,
      "donation_title": "Vegetable Meals",
      "ngo_organization_id": 30,
      "ngo_organization_name": "Community Foundation",
      "requested_quantity": "10.25",
      "quantity_unit": "portions",
      "status": "approved",
      "created_at": "2026-12-09T10:00:00Z",
      "updated_at": "2026-12-09T10:00:00Z"
    }
  ],
  "pagination": {
    "page": 1,
    "page_size": 20,
    "total_items": 1,
    "total_pages": 1
  }
}
```

### Request Rules

- Search performs case-insensitive partial matching.
- Search length must be between 1 and 180 characters.
- Donation and NGO IDs must be positive signed 64-bit integers.
- Multiple filters use logical AND.
- Quantity unit is obtained from the associated donation.
- Requested quantity is serialized as a decimal string.
- This endpoint does not permit admins to approve or reject
  donation requests.
- Existing authorized business workflows remain responsible
  for request decisions.

## 10. Query Validation and Search Safety

All record listing endpoints:

- Strip leading and trailing whitespace from string filters.
- Reject blank strings and excessive string lengths.
- Reject unsupported enum values.
- Reject unexpected query parameters.
- Reject invalid pagination and identifier values.
- Treat SQL wildcard characters such as `%` and `_` as literal
  search characters.
- Use SQLAlchemy parameterized expressions.

Frontend applications should omit unused optional parameters
instead of sending empty strings.

## 11. Error Responses

| HTTP Status | Error Code | Meaning |
|---|---|---|
| 200 | — | Successful response |
| 401 | AUTH_REQUIRED | Authentication required or invalid |
| 403 | FORBIDDEN | Insufficient privileges or inactive account |
| 422 | VALIDATION_ERROR | Invalid query parameters |

Errors use the existing application error envelope.

Example authorization error:

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Access denied.",
    "fields": []
  }
}
```

The message above is illustrative. Frontend logic should depend
on HTTP status and stable error codes rather than exact message
text.

## 12. Angular Integration Guidance

### Shared TypeScript Interfaces

```typescript
export interface AdminPagination {
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
}

export interface AdminListResponse<T> {
  data: T[];
  pagination: AdminPagination;
}

export interface AdminDataResponse<T> {
  data: T;
}

export type OrganizationType =
  | 'restaurant'
  | 'bakery'
  | 'ngo';

export type VerificationStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'suspended';

export type DonationStatus =
  | 'draft'
  | 'available'
  | 'partially_allocated'
  | 'fully_allocated'
  | 'collected'
  | 'expired'
  | 'cancelled';

export type RequestStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'cancelled'
  | 'fulfilled';
```

### User Record

```typescript
export type UserRole =
  | 'admin'
  | 'business_staff'
  | 'ngo_staff'
  | 'volunteer';

export type AccountStatus =
  | 'active'
  | 'suspended'
  | 'disabled';

export interface AdminUserRecord {
  user_id: number;
  first_name: string;
  last_name: string;
  email: string;
  role: UserRole;
  account_status: AccountStatus;
  created_at: string;
  updated_at: string;
}

export interface AdminUserQuery {
  search?: string;
  role?: UserRole;
  account_status?: AccountStatus;
  page?: number;
  page_size?: number;
}
```

The user listing API returns:

```typescript
AdminListResponse<AdminUserRecord>
```

Use server-side filtering and pagination. Reset the current
page to 1 when filters change.

Account moderation actions must use the authorized MEAL-144
endpoints after their integration.

### Organization Record

```typescript
export interface AdminOrganizationRecord {
  organization_id: number;
  name: string;
  organization_type: OrganizationType;
  registration_number: string | null;
  city: string;
  verification_status: VerificationStatus;
  is_draft: boolean;
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
}
```

### Donation Record

```typescript
export interface AdminDonationRecord {
  donation_id: number;
  organization_id: number;
  organization_name: string;
  title: string;
  category: string;
  total_quantity: string;
  allocated_quantity: string;
  remaining_quantity: string;
  quantity_unit: string;
  pickup_city: string;
  available_from: string;
  pickup_deadline: string;
  status: DonationStatus;
  created_at: string;
  updated_at: string;
}
```

### Donation Request Record

```typescript
export interface AdminRequestRecord {
  request_id: number;
  donation_id: number;
  donation_title: string;
  ngo_organization_id: number;
  ngo_organization_name: string;
  requested_quantity: string;
  quantity_unit: string;
  status: RequestStatus;
  created_at: string;
  updated_at: string;
}
```

### Frontend Integration Rules

- Reuse the existing authentication interceptor.
- Bind dashboard statistics to the overview API.
- Replace mock donation and request lists with API responses.
- Use server-side pagination and filtering.
- Reset the current page to 1 after filter changes.
- Implement loading, empty, error, and success states.
- Debounce search input where appropriate.
- Preserve decimal strings for quantity display.
- Parse timezone-aware timestamps correctly and convert them
  to the desired display timezone.
- Record timestamps may contain non-UTC timezone offsets.
- Do not assume that every timestamp ends with Z.
- Handle HTTP 401 according to existing session policy.
- Handle HTTP 403 as an access restriction.
- Handle HTTP 422 as invalid filter input.
- Do not display an approval or moderation action unless
  a corresponding authorized backend endpoint exists.

JavaScript numbers cannot represent every signed 64-bit integer
exactly. The current number-based ID interfaces are suitable for
ordinary project IDs within JavaScript's safe integer range.
A future contract change is required if larger IDs must be
supported losslessly.

## 13. Automated Test Coverage

| Test File | Passed Tests |
|---|---:|
| test_admin_overview_schemas.py | 122 |
| test_admin_overview_security.py | 104 |
| test_admin_overview_service.py | 83 |
| test_admin_overview_postgres.py | 27 |
| Total | 336 |

User listing implementation added 103 automated test cases.

All 336 targeted MEAL-143 tests passed.
The security test suite reported one existing Starlette
TestClient deprecation warning.

### Final Regression and Manual API Verification

| Verification | Result |
|---|---|
| Schema tests | 122 passed |
| Service tests | 83 passed |
| Security tests | 104 passed |
| PostgreSQL integration tests | 27 passed |
| Total targeted tests | 336 passed |
| Full backend regression | 945 passed, 3 skipped, 1 warning |
| Regression execution time | 15.99 seconds |
| Failed tests | 0 |
| Database | PostgreSQL – meal_connect_test |
| Alembic revision | 57cacefc56a2 (head) |

### Manual Swagger Verification

| Test Case | Scenario | Result |
|---|---|---|
| MEAL143-TC001 | Admin dashboard overview | PASS |
| MEAL143-TC002.1 | Default user listing | PASS |
| MEAL143-TC002.2 | Combined filters and pagination | Response body PASS |
| MEAL143-TC002.3 | Case-insensitive user search | Response body PASS |
| MEAL143-TC003 | Organization records | PASS |
| MEAL143-TC004 | Donation records | PASS |
| MEAL143-TC005 | Empty donation request listing | PASS |

### QA Observations

- Three existing MEAL-85 integration tests were skipped because dedicated database environment variables were not configured.
- One existing Starlette HTTPX deprecation warning was observed. The additional HTTPX2 regression run was intentionally skipped.
- Legacy demo organizations contain inconsistent draft and verification status values.
- A legacy demo donation retains its available status despite an elapsed pickup deadline. Expiry reconciliation is outside the scope of this listing endpoint.
- The MEAL-143 user listing contract should be coordinated with the MEAL-144 account management API.
- HTTP status codes were not separately recorded for TC002.2 and TC002.3.
- Non-empty donation request listing was covered by automated tests but was not manually verified.

**Final QA Verdict:** Automated regression passed. All five admin endpoints were manually verified, with the limitations documented above.

```bash
python -m pytest tests/test_admin_overview_schemas.py \
  tests/test_admin_overview_security.py \
  tests/test_admin_overview_service.py \
  tests/test_admin_overview_postgres.py -v
```

Run full backend regression tests:

```bash
python -m pytest -q
```

PostgreSQL integration tests require the dedicated
`meal_connect_test` database and the expected Alembic revision
`57cacefc56a2`.

Test transactions are rolled back after execution.

## 14. Dependencies and Known Limitations

- User identification, search, filtering, and pagination
  are implemented through GET /admin/users.
- Account activation and moderation depend on MEAL-144.
- The MEAL-144 branch also introduces GET /admin/accounts.
  Overlapping account listing contracts require coordination
  during integration.
- Combined full-name search is not supported.
- User records exclude password hashes and phone numbers.
- Organization verification actions remain in the existing
  administrative verification workflow.
- Donation expiry reconciliation is outside this implementation.
- Legacy organization records with an approved status and a
  null submission timestamp are classified as drafts under
  the current draft rule. Existing seed data requires review.
- Frontend integration and end-to-end UI validation are pending.
- Pull request review and final merge are pending.

## 15. Implementation Files

- backend/app/schemas/admin_overview.py
- backend/app/services/admin_overview_service.py
- backend/app/api/admin_overview.py
- backend/app/api/router.py
- backend/tests/test_admin_overview_schemas.py
- backend/tests/test_admin_overview_security.py
- backend/tests/test_admin_overview_service.py
- backend/tests/test_admin_overview_postgres.py

## 16. References

- Jira MEAL-143
- Jira MEAL-144
- Jira MEAL-111
- Existing MVP API Endpoints and Integration Contract
- Existing FastAPI OpenAPI specification
