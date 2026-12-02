# MEAL-92 — Donation Creation Workflow

**Project:** Meal Connect (Team Apex)
**Ticket:** MEAL-92 (Surplus Food Listings and Discovery) — related: MEAL-226 (donation publish API), MEAL-82 (route/action guards), MEAL-227 (account context), MEAL-110 (deadline/timezone rules)
**Frontend:** `frontend/src/app/features/donations/create-donation/`
**Backend:** `POST /api/v1/donations`, `POST /api/v1/donations/{donation_id}/publish`

This document records the donation creation workflow implemented by the MEAL-92
donation form, verified against the current backend contract (`DonationCreate`
schema, MEAL-226 publish API) as required by the PR #59 review.

## 1. Entry point and access control

- Route: `/restaurant/donations/create` — the existing protected child route of
  the `restaurant` parent route. The parent's `navigationAccessGuard(['business_staff'])`
  (`canActivate` + `canActivateChild`) remains the single navigation gate; the
  component is lazy-loaded into that child route instead of a duplicate route.
- Session and permissions come from the shared services introduced by MEAL-82
  and MEAL-227:
  - `NavigationSessionService` owns the access token (`accessToken()`), the
    account, and expiry (`expireSessionIfNeeded()`), consistent with login,
    logout and the guards. The component keeps **no separate token store**.
  - `ActionPermissionsService.canCreateDonation` decides whether the signed-in
    account may save listings (approved business account with active
    membership). The form disables its save actions and shows a sign-in
    guidance panel when this is false.

## 2. The three flows

### 2.1 Save as draft

`POST /api/v1/donations` with `status: "draft"`.

- Drafts are visible only to the restaurant's own organization.
- A draft may carry a pickup deadline in the past; the backend only enforces
  the future-deadline rule for `available` listings.
- On success (`201 Created`, `{ data: DonationResponseData }`) the form shows a
  confirmation and points the user to **My Donations** to publish later.

### 2.2 Save and publish (direct publish)

`POST /api/v1/donations` with `status: "available"`.

- The backend rejects expired listings with `409 DONATION_EXPIRED`
  ("An available donation must have a future pickup deadline.").
- The form pre-checks the same rule client-side (`hasFutureDeadline()`) and
  blocks the publish action with an inline message, so the user never receives
  a late 409 for something the form could have caught.
- On success the listing is immediately visible to approved NGOs under
  **Browse Donations**.

### 2.3 Publish an existing draft (MEAL-226)

`POST /api/v1/donations/{donation_id}/publish` (`DonationsApi.publishDonation`).

- Only `draft` listings can be published; the backend answers `409
  INVALID_STATE_TRANSITION` otherwise and `409 DONATION_EXPIRED` for past
  deadlines, then re-validates the stored listing against `DonationCreate`
  before flipping it to `available`.
- The MEAL-92 form does not call this endpoint itself — publishing saved
  drafts happens from the **My Donations** page (MEAL-95+). The API client
  method ships with this PR so that page consumes the same typed contract,
  and the draft confirmation message documents the intended path.

## 3. Payload mapping (form → `DonationCreate`)

| Form control | Payload field | Notes |
| --- | --- | --- |
| title | `title` | trimmed; max 180 |
| category (`other` → customCategory) | `category` | free text, max 100 |
| description | `description` | `null` when blank |
| totalQuantity | `total_quantity` | number > 0, ≤ 2 decimals (NUMERIC(12,2)) |
| quantityUnit | `quantity_unit` | trimmed; max 30 |
| allergenInfo / storageInstructions | `allergen_info` / `storage_instructions` | `null` when blank |
| preparedAt | `prepared_at` | `null` when blank; ≤ pickup deadline |
| availableFrom | `available_from` | required |
| pickupDeadline | `pickup_deadline` | required; > available_from |
| pickupAddress / pickupCity | `pickup_address` / `pickup_city` | trimmed; 255 / 120 max |

- `organization_id` is never sent: the backend resolves the organization from
  the authenticated membership (`extra="forbid"` on the schema).
- **Timezone (MEAL-110):** `datetime-local` values are wall-clock times
  interpreted as **Asia/Colombo** (fixed UTC+05:30, no DST) and serialized as
  equivalent UTC instants (`toISOString()`). The browser's default timezone is
  never used, and impossible calendar dates (e.g. `2026-02-30`) are rejected
  client-side instead of rolling over.

## 4. Error handling (DEC-02)

All backend errors use `{ error: { code, message, fields[] } }`
(`core/models/api-error.ts`):

- **401** — the session service ends the session (`setAnonymous()`), the form
  shows "session expired" guidance and the sign-in panel.
- **403** — "organization not approved" guidance; the session is kept (the
  account simply lacks permission until re-verified).
- **409** — backend business rules (expired listing, invalid state transition);
  the message is shown as-is.
- **422 `VALIDATION_ERROR`** — `fields[]` entries are mapped onto controls via
  `SERVER_FIELD_MAP`. A `category` field error maps to the custom-category
  control while "Other" is selected, because the backend stores the merged
  free-text category.
- The validation summary (`#validation-summary`) lists the controls needing
  attention after a failed save and **shrinks as the user corrects fields**
  (each corrected control is dropped from the summary as soon as its error
  clears).

## 5. Verification status

- Unit tests: `create-donation.spec.ts` (form behaviour, quantity DOM-event
  regression, numeric runtime-value regression, validation summary refresh,
  custom-category error mapping, strict datetimes, session expiry, 401/403,
  unapproved/NGO accounts) and `donations-api.spec.ts` (create/publish
  endpoints and auth header).
- Route guards: covered by `app.routes.spec.ts` (MEAL-82) — approved
  restaurant access is allowed, anonymous/applicant/NGO accounts are blocked.
- Backend contract: `POST /api/v1/donations` (201/409/422) and
  `POST /api/v1/donations/{id}/publish` (200/409) are covered by the backend
  test suites (`backend/tests/`); an end-to-end run against a live backend is
  still recommended before release (see PR checklist).