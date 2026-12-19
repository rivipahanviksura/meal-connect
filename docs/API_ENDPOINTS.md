# Meal Connect — MVP API Endpoints & Integration Contract

**Team:** Team Apex
**Target stack:** Angular 21 / TypeScript / SCSS · FastAPI · PostgreSQL 17 · localhost (no Docker)
**Document version:** 1.6 — MEAL-80 approved onboarding refinements; MEAL-62 synchronization pending (2026-11-06)
**Prepared:** 2026-11-06
**API base:** `http://127.0.0.1:8000/api/v1` (the hostname/port are configurable)
**Status:** DEC-01–DEC-07 and MEAL-80 onboarding refinements approved by team leader; synchronization with MEAL-62 v1.6 and implementation review pending. Routes remain **Planned** unless specifically marked **Implemented / verified**.

> **Source of truth.** This is the synchronized, developer-friendly companion to **MEAL-62 — Complete MVP API Contract & Implementation Guide v1.6 (APPROVED)**. DEC-01 through DEC-07 were approved by Team Leader RV (DEC-06 and DEC-07 confirmed in project discussions) and are now canonical **specification decisions**, not claims of implemented functionality. The checked-in SQLAlchemy models and Alembic revisions `d99d12936307` and `66af9d4181e5` are authoritative for DB identifiers/enum constraints; checked-in backend schemas/OpenAPI must be checked during feature PR review. Any later deviation requires approved change control.

**Design decisions:** DEC-01 through DEC-07 approved (2026-11-06); two MEAL-80 refinements approved by the team leader. **MEAL-80 refined decisions:** approved by team leader; downstream documentation sync pending. **Implementation:** MEAL-213 database foundation verified; API routes pending except previously verified health and validation foundation.

### MEAL-80 integration gates — do not infer implementation

- **Already merged:** MEAL-213 adds `organization_documents`, `organizations.submitted_at`/registration fields, membership-per-organization uniqueness, and pickup PIN/handover storage. Verified development revision: `66af9d4181e5`.
- **MEAL-80 APPROVED — registration roles:** Add a constrained public `account_type` (`business` or `ngo`) to the *planned* `/auth/register` request; the backend alone maps it to `business_staff` or `ngo_staff` respectively. `role` remains forbidden in client input. Both roles receive **zero organization privileges** until an active matching organization membership and Admin-approved verification are present. Existing MEAL-74 `UserCreate` and MEAL-62 v1.6 must be updated before the endpoint is implemented. The legacy `volunteer` enum must not be used for new applicants.
- **MEAL-80 APPROVED — identifier mapping:** In `/organization-applications/{application_id}`, `application_id` is an **API alias for `organizations.organization_id`**. Responses using both identifiers MUST return the same integer; no new application table or independent ID is required. Implement ownership checks against `organization_id`. Align this approved convention with MEAL-62 v1.6 before endpoint implementation.
- **Ownership gap:** The database enforces at most one membership **per organization**. It does not yet enforce one organization **per applicant user**; backend must implement race-safe ownership/duplicate checks (consider a reviewed unique constraint on `organization_memberships.user_id` if policy remains global).
- **Workflow statuses:** `draft` and `pending_verification` are API labels, not DB enum members. `submitted_at = NULL` is the draft signal; `organizations.verification_status` remains `pending`, `approved`, `rejected`, or `suspended`.

## 1. Implementation status legend

| Status | Meaning |
|---|---|
| **Implemented / verified** | Confirmed in the project's development history or local testing. |
| **Foundation only** | Supporting schemas, middleware or data models exist; this does not imply a functional endpoint. |
| **Planned** | API contract from MEAL-62; backend implementation and QA pending. |
| **Decision required** | Contract clashes with current implementation or leaves a material choice unresolved. |

**Known implemented route:** `GET /api/v1/health` returns `200` and `{"status":"ok","service":"meal-connect-api"}`. The route's status is based on prior project verification, not a live repository inspection for this document.

**Known foundation only:** MEAL-74 Pydantic user/common schemas and validation exception handler; MEAL-213 database models, migration, and metadata tests. At the latest project verification, the backend test suite reported **16 passed, 1 nonblocking warning**. These tests **do not** prove registration, login, verification, or PIN endpoints exist.

## 2. Request, response and transport conventions

| Concern | Target convention (DEC-01–DEC-07 / MEAL-62 v1.6) |
|---|---|
| Prefix | `/api/v1` |
| Media type | `application/json`, UTF-8 |
| Route naming | Lowercase plural resources, IDs in path, actions as `/requests/{request_id}/approve` |
| JSON field names | `snake_case`; identifiers are integers |
| Datetimes | Timezone-aware ISO 8601; API emits UTC `Z` or `+00:00` |
| Quantities | Positive decimal values, maximum two decimal places; unit belongs to donation |
| Authentication | `Authorization: Bearer <access_token>` for protected routes |
| List query | `page=1`, `page_size=20` by default; maximum `page_size=100` |
| List result | `{"data":[...],"pagination":{"page":1,"page_size":20,"total_items":0,"total_pages":0}}` |
| Target successful response | `{"data": {...}}` or `{"data":[...]}`; **exception:** currently implemented health response is bare JSON |
| Mutation validation | Pydantic request models; reject unexpected client-controlled fields |
| CORS | Only approved localhost frontend origins, typically `http://localhost:4200` |

### HTTP statuses

`200` read/update/workflow action · `201` creation · `401` missing/invalid/expired authentication · `403` insufficient role, membership, verification or assignment · `404` absent or intentionally undisclosed entity · `409` duplicate/state/expiry/quantity conflict · `422` invalid fields/filter/sort · `500` safe unexpected error. Optional `503` for temporary service failure.

### Approved canonical error format — DEC-02

**APPROVED DEC-02:** All new API errors use `error.code`, `error.message`, and `error.fields` (an array). Each field entry has `field`, `message`, and `code`. This retains the tested MEAL-74 422 validation handler instead of the unimplemented v1.3 `error.details`. Neither `error.details` nor `error.request_id` is required. Angular reads `error.fields`. For non-field errors, return `fields: []`.

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Please correct the invalid request fields.",
    "fields": [
      {"field": "email", "message": "value is not a valid email address", "code": "value_error"}
    ]
  }
}
```

The message/code values in individual field entries above are illustrative; actual Pydantic validation messages can differ. This is **verified only for the request-validation handler**. Other endpoint error responses (`401`/`403`/`409` etc.) are **planned** and must use the same envelope when implemented. The former MEAL-62 v1.3 envelope with `details` and required `request_id` is **superseded** by the approved v1.5 contract. Never include user-submitted passwords, validation `input`/`ctx`, tokens, hashes, stack traces, or SQL errors in client errors or logs.

| Error code | HTTP | Expected frontend behavior |
|---|---:|---|
| `VALIDATION_ERROR` | 422 | Highlight affected form fields |
| `AUTH_REQUIRED` | 401 | Prompt login / expire current session |
| `FORBIDDEN` | 403 | Explain access restriction |
| `NOT_FOUND` | 404 | Display a generic not-found state |
| `ALREADY_EXISTS` | 409 | Show duplicate operation warning |
| `QUANTITY_CONFLICT` | 409 | Refresh stock before retry |
| `DONATION_EXPIRED` | 409 | Refresh donation and disable request |
| `INVALID_STATE_TRANSITION` | 409 | Refresh request/pickup status |
| `INTERNAL_ERROR` | 500 | Generic error, use correlation ID if available |

## 3. Identity, membership and authorization

Existing database global role values: `admin`, `business_staff`, `ngo_staff`, `volunteer`. `volunteer` is a **legacy compatibility enum value**, not a sanctioned registration choice or implemented pickup user role. **No Volunteer registration, login experience, or pickup account exists in the MVP target.** Authentication alone does **not** grant access to an organization: FastAPI must verify an **active** `organization_memberships` record and relevant membership role. Business/NGO actions that require verification must check the organization's approved/verified state server-side. No public admin signup. Angular route guards are user experience only, not security enforcement.

**Authentication design target:** short-lived JWT bearer access token. Re-login on expiry is sufficient for MVP; no refresh endpoint is required by MEAL-62. Exact token expiry and hashing implementation must be reviewed in MEAL-37/MEAL-176.

## 4. Endpoint catalog

All catalog entries below are **Planned** unless noted otherwise. Paths are relative to `/api/v1`.

### 4.1 System health

| Method | Path | Access | Target behavior | Status |
|---|---|---|---|---|
| `GET` | `/health` | Public | `200` `{"status":"ok","service":"meal-connect-api"}` | **Implemented / verified** |

### 4.2 Authentication and users

| Method | Path | Access | Request | Success / rules |
|---|---|---|---|---|
| `POST` | `/auth/register` | Public | `first_name`, `last_name`, `email`, `password`, `phone?`, **`account_type` (`business` or `ngo`)**; client `role` forbidden | `201` target; server maps account type to `business_staff` or `ngo_staff`; no organization privileges before approval; **MEAL-74 schema update required** |
| `POST` | `/auth/login` | Public | `email`, `password` | `200`; `access_token`, `token_type: bearer`, `expires_in`, user summary; invalid credentials → `401` |
| `GET` | `/auth/me` | Active user with a Bearer token | — | `200` Account context in `data` with `user_id`, `role`, `account_status`, `is_active`, `organization_id`, `organization_type`, `membership_status`, `membership_role`, `membership_active`, `verification_status`, `application_status` and `can_access_organization_features`. No name, email or password hash. Missing or invalid token returns `401`. |

**APPROVED DEC-01 / DEC-05 / DEC-06 / DEC-07 — registration and organization application:** The public UI offers **Restaurant/Business** or **NGO/Charity** only. There is **no public Volunteer or Admin signup**. The existing MEAL-74 `UserCreate` request currently lacks `account_type`; the approved target adds a validated public applicant category to `/auth/register`, not a client-selected `role`. The current Pydantic schema must be updated before implementation; clients may not assign or elevate roles. The Angular registration wizard proceeds through account, organization, documents, and review/submit operations; an unfinished application can be resumed. Exactly one authorized login account is permitted per organization, and no organization-specific privileges activate before Admin approval.

**MEAL-80 APPROVED — initial account role assignment:** The planned `/auth/register` request includes `account_type: "business" | "ngo"`. On registration, the backend validates this allowlist and **server-side** maps `business` to `users.role = business_staff` or `ngo` to `users.role = ngo_staff`. No public route may create `admin` or `volunteer` accounts; reject any supplied `role`, `membership_role`, `account_status`, or `verification_status`. A selected `account_type` grants no organization access: do not activate donation, request, PIN, or distribution permissions until the account is active, membership is valid, and the related organization is Admin-approved. Once an application is submitted, its account type and organization category must match; prevent switching to another type to bypass review. The existing MEAL-74 `UserCreate` schema and MEAL-62 v1.6 need explicit synchronized updates before MEAL-77 implements the endpoint.

**Authorization even after a role is assigned:** `business_staff` and `ngo_staff` do not by themselves grant donation/pickup permissions. Every protected operation requires an active user account, active organization membership, approved organization, correct role, resource ownership, and valid lifecycle state. Admin has separate internal provisioning and is not required to belong to an organization.

**Organization type mapping:** The public UI categories are **Business** and **NGO**; the DB values are `restaurant`, `bakery`, and `ngo`. `business` is **not** a database enum literal. Before implementation, the organization application API must validate/marshal Business to either `restaurant` or `bakery` based on the applicant's subtype selection; NGO maps to `ngo`. Bakery is not a distinct login role.

**One-account rule:** The database enforces one membership per organization (`uq_membership_single_account_per_org`); the separate one-organization-per-applicant-user rule requires race-safe backend checks and possible future DB uniqueness. No user may use a member or organization ID from the request body as proof of authorization.

**Approved target register request** (MEAL-80 refinement; **does not yet match the existing MEAL-74 `UserCreate` schema**; endpoint still planned):

```json
{
  "first_name": "Demo",
  "last_name": "User",
  "email": "demo@example.com",
  "password": "ExamplePassword123!",
  "phone": null,
  "account_type": "ngo"
}
```

Target successful login **shape** (illustrative data):

```json
{
  "data": {
    "access_token": "<redacted-access-token>",
    "token_type": "bearer",
    "expires_in": 1800,
    "user": {"user_id": 1, "email": "demo@example.com", "role": "ngo_staff"}
  }
}
```

`expires_in: 1800` is an **example**, not an agreed timeout; the JSON `data` wrapper follows the target success envelope and needs to be verified against implementation before frontend integration.

### 4.3 Organizations and administrative verification — DEC-05 (approved design; planned implementation)

The **user-facing registration is one wizard** (choose Restaurant or NGO → account-holder details → organization details → documents → review/submit). The **backend uses multiple durable operations** to support retries and secure storage. `account_type` is a validated public applicant category; only the backend maps it to `users.role`. `organization_type`/business subtype must match that category. Never submit `role`, `account_status`, `verification_status` or `membership_role` as client-controlled access fields.

#### 4.3.1 Self-service organization application routes

| Method | Path | Access | Payload | Target behavior |
|---|---|---|---|---|
| `POST` | `/organization-applications` | Authenticated, non-admin applicant | JSON: `organization_type` (`business` or `ngo`), business subtype (`restaurant` or `bakery`) if needed; category must match the authenticated account type; `name`, `registration_number?`, `contact_email`, `contact_phone?`, `address_line`, `city`, `district?`, `representative_name`, `representative_designation?`; Business: `pickup_location?`; NGO: `registration_authority?`, `registration_date?` (YYYY-MM-DD, no future dates), `operational_details?` with `operating_area?`, `distribution_area?`, and `operational_capability?` | `201` `{data:{application_id,organization_id,status:"draft"}}` where `application_id = organization_id`; create draft organization + owning membership, **no privileged organization access** until approved |
| `PUT` | `/organization-applications/{application_id}` | Owning applicant with a draft | Same JSON as creation. Send the complete draft profile, including optional fields to retain. | `200` draft with the same application and organization IDs. Existing membership and uploaded evidence are preserved. Only unsubmitted drafts can be updated. |
| `PUT` | `/organization-applications/{application_id}/corrections` | Owning applicant with a rejected application | Complete application profile; organization category and privileged fields cannot change | `200` `{data:{application_id,organization_id,status:"rejected"}}`; preserves ownership, previous submissions and document evidence |
| `GET` | `/organization-applications/me` | Applicant | — | `200` own application only; includes `organization_details`, verification status, document metadata and pagination. Existing `draft_details` remains available for drafts. |
| `GET` | `/organization-applications/{application_id}` | Applicant or admin | — | `200` own application including document metadata and current review outcome; not public |
| `POST` | `/organization-applications/{application_id}/documents` | Owning applicant with draft/rejected application | `multipart/form-data` with `file` and `document_type` | `201` document metadata; private binary storage and server-generated file identifier |
| `DELETE` | `/organization-applications/{application_id}/documents/{document_id}` | Owning applicant in editable state | — | `200` removal or revocation of uploaded draft; no changing submitted evidence in place |
| `POST` | `/organization-applications/{application_id}/submit` | Owning applicant | `{}` | `200` `pending_verification`; required documents present; freeze submission snapshot |
| `POST` | `/organization-applications/{application_id}/resubmit` | Owning applicant after rejection | Corrected fields through the corrections endpoint when needed; corrected verification evidence remains mandatory | `200` pending verification; preserve previous decision/audit trail |
| `GET` | `/admin/organization-applications` | Admin | `status?`, pagination | `200` paginated review queue, no public document URLs |
| `GET` | `/admin/organization-applications/{application_id}/documents/{document_id}` | Admin | — | `200` authenticated document streaming, restrictive headers, no public/static URL |
| `POST` | `/admin/organization-applications/{application_id}/decision` | Admin | `decision` must be `approved`, `rejected` or `request_corrections`. Only approval allows an optional `review_note`. | `200` Record the decision and audit history atomically. Never elevate a role from a client field. |

**Organization decision notes**

- For `approved`, the client may omit `review_note`, send `null` or leave it blank. The server stores a null note and still records the reviewer, timestamp and decision. All evidence and approval checks still apply.
- For `rejected` and `request_corrections`, a missing, null or blank note returns `422`.
- For all three decisions, a nonblank note must contain 10–2,000 characters after trimming. Invalid lengths return `422`. Individual document reviews still require a note.

**Example: create application** (after account registration and login):

```json
{
  "organization_type": "ngo",
  "name": "Community Relief Foundation",
  "registration_number": "EXAMPLE-123",
  "contact_email": "contact@example.com",
  "address_line": "Example Street",
  "city": "Colombo",
  "representative_name": "Demo User"
}
```

The registration wizard collects the applicable business or NGO fields above. These fields are persisted on the organization record, with the three NGO operating fields stored under `operational_details`. They remain optional at the API boundary for existing clients and drafts, and the owner’s saved draft summary returns the values that were provided.

**Upload:** the Angular UI uses a genuine multipart upload (`file`, `document_type`); **do not** pass base64 documents inside JSON. Proposed MVP accepted document types: `registration_certificate`, `representative_authorization`, `supporting_document`. Required minimum: one relevant organization-registration evidence file and contact/representative details. For businesses, use business registration evidence; for NGOs, NGO/charity registration or other accepted registration proof. This is **platform policy**, not a declaration of statutory compliance. Admin must make an evidence-based judgment; approving an upload is not a guarantee of food safety.

**Security and integrity rules:** Allow only PDF/JPEG/PNG, max **5 MiB per file**, max **3 files per application** (proposed implementation limits; confirm with team before coding); validate content/signature and reject mismatched types; random storage filenames; malware scanning if available (otherwise block unsafe formats and document residual risk); store outside public/static/Angular directories; never expose storage paths. Authenticated owner/admin access only, with audit records and no sensitive metadata in logs. Do not let an unapproved applicant read another applicant's documents. Enforce application ownership server-side on **every** operation. Use generic `404` where appropriate to prevent enumeration. Implement upload rate limits and retention/deletion policy before handling real production documents.

**State machine:** `draft -> pending_verification -> verified` on approval; `draft -> pending_verification -> rejected -> pending_verification` on corrected resubmission; admins may later suspend/revoke. These are **API workflow labels**, not PostgreSQL enum literals. In MEAL-213, `submitted_at IS NULL` means draft and a submitted application uses the DB `verification_status` values `pending`/`approved`/`rejected`/`suspended`. The approval service must preserve evidence snapshots and decision history on resubmission; `submitted_at` alone does not implement versioned evidence.

**Database implementation status — MEAL-213:** Migration `66af9d4181e5` has been implemented, tested, and merged into `develop`. The schema includes the `organization_documents` table, additional organization registration fields, the one-membership-per-organization unique constraint, and pickup PIN/handover persistence fields. Existing `organizations` and `organization_verifications` tables support organization records and Admin decision history. The `submitted_at` field supports draft-versus-submitted application tracking. No separate `organization_applications` table or `application_id` column was introduced. For this target API, `application_id` aliases `organizations.organization_id` (same integer), approved in MEAL-80; implementation must preserve that alias. No extra application table is implied. Registration, document upload, Admin verification, and related services remain planned.

**Approval transaction (DEC-06):** Lock the organization/application for review; check required evidence and Admin authorization; record decision actor/timestamp and audit history; activate **organization-specific privileges** only after approval. Whether an existing membership is marked active at draft creation or approval must be consistent with the chosen onboarding service and always gated by organization verification. The global role is already server-assigned at registration; on approval verify its consistency with the approved organization category and never grant access on role alone. Enforce **one membership per organization** and **one organization per applicant account** using database uniqueness constraints. The global `user_id` constraint applies regardless of membership status; a removed membership does not permit self-service rejoining another organization. Ownership recovery or transfer must be Admin-mediated. Concurrency and duplicate registration-number checks are mandatory. No privileged access on application creation, uploads or submission; never auto-promote `admin`. Approval conflicts return `409` in DEC-02 format. Legacy `volunteer` enum remains for compatibility; no new account may acquire volunteer privileges.

**Applicant dashboard:** `draft` = resume, `pending_verification` = view status only, `verified` = authorized feature dashboard, `rejected` = show a safe review note and resubmission option. Pending/rejected applications may log in and inspect only their own account/application; no donation creation or NGO requests.

#### 4.3.2 Existing organization administration endpoints (planned)

| Method | Path | Access | Target behavior |
|---|---|---|---|
| `POST` | `/organizations` | Disabled for public self-service in MVP; Admin-only if retained | Legacy creation route must not permit additional organizations or bypass DEC-05 verification; deprecate if unused |
| `GET` | `/organizations/me` | Active approved business/NGO member | Organization summaries; applicants use `/organization-applications/me` until approval |
| `POST` | `/organizations/{organization_id}/verification-submission` | Legacy, not an MVP applicant entry point | Consolidate/deprecate in favor of `/organization-applications/{application_id}/submit` |
| `GET` | `/admin/organizations` | Admin | Existing paginated org list |
| `POST` | `/admin/organizations/{organization_id}/verification-decision` | Admin (legacy route) | Consolidate/deprecate; new applications use `/admin/organization-applications/{application_id}/decision` with shared audited policy |

**Contract implementation note:** The route names, exact multipart field names and upload thresholds are **implementation details pending team review**; the application-ID alias is approved in MEAL-80 under the approved DEC-05 workflow. MEAL-213 database fields are already merged. The routes above are *target additions/clarifications* to MEAL-62, not claims of running APIs. Backend owners must choose one canonical review service and keep both API docs synchronized. No anonymous file-upload or self-verification endpoint is allowed.

### 4.4 Donations

| Method | Path | Access | Request | Success / rules |
|---|---|---|---|---|
| `GET` | `/donations` | Approved NGO or other specifically authorized actor | `city?`, `category?`, `status?`, `min_quantity?`, `available_before?`, `pickup_deadline_before?`, `sort?`, `page?`, `page_size?` | `200`; paginated; exclude expired/cancelled from discovery by default |
| `GET` | `/donations/{donation_id}` | Approved NGO or owning Restaurant (scope enforced) | — | `200`; detail including computed `remaining_quantity`, permitted donor `organization` summary (organization_id, name, type), and `owner_actions`. Private organization details are not exposed. |
| `POST` | `/donations` | Approved business member | See donation creation body below | `201`; `allocated_quantity = 0` server-side |
| `PATCH` | `/donations/{donation_id}` | Owning approved business | Allowed editable fields only | `200`; quantities/deadlines change only if no approved allocation |
| `POST` | `/donations/{donation_id}/publish` | Owning approved business | `{}` | `200`; validate completeness; set `available` |
| `POST` | `/donations/{donation_id}/cancel` | Owning business | `reason?` | `200`; only if existing allocations/pickups permit safe cancellation |


**Donation edit and cancellation implementation.** The public
`PATCH /api/v1/donations/{donation_id}` and
`POST /api/v1/donations/{donation_id}/cancel` endpoints are registered by
`app.api.donations` and use `app.services.donation_lifecycle`. The earlier
`app.api.donation_edit_cancel` router is unregistered. Use the public endpoint
regression tests when verifying current API behavior.

Create donation target body:

```json
{
  "organization_id": 3,
  "title": "Rice packets",
  "category": "prepared_meal",
  "description": "Prepared today",
  "total_quantity": 50,
  "quantity_unit": "portions",
  "allergen_info": "Contains soy",
  "storage_instructions": "Keep cool",
  "prepared_at": "2026-11-06T06:30:00Z",
  "available_from": "2026-11-06T08:00:00Z",
  "pickup_deadline": "2026-11-06T11:00:00Z",
  "pickup_address": "Example address",
  "pickup_city": "Colombo",
  "status": "draft"
}
```

Optional properties in MEAL-62: `description`, `allergen_info`, `storage_instructions`, `prepared_at`. `status` may be `draft` or `available` subject to validation. The backend must validate organization ownership, not accept `organization_id` as proof of authority.

Target query example:

```http
GET /api/v1/donations?city=Colombo&category=prepared_meal&min_quantity=5&sort=pickup_deadline&page=1&page_size=20
```

Permitted sort keys: `pickup_deadline`, `-pickup_deadline`, `created_at`, `-created_at`. `min_quantity` refers to **remaining** stock. Invalid filters, sort keys or pagination should yield `422`.

The verified NGO browse endpoint returns listings from approved restaurants and bakeries. Its results and pagination totals exclude listings from suspended publishers. `available_before` is an inclusive upper bound on `available_from` and applies within the current availability window.

**MEAL-105 / MEAL-224 approved additive filter:** `pickup_deadline_before` accepts a timezone-aware ISO 8601 timestamp and includes donations whose `pickup_deadline` is at or before that instant. All supplied filters combine using logical AND; the same predicates apply to listing items and pagination totals. `available_before` continues to filter `available_from`. Both timestamp cutoffs and the discovery clock are compared as UTC instants. Already expired or otherwise non-requestable donations remain excluded.

Both cutoff fields must be convertible to a representable Python UTC datetime (years 1–9999). Invalid cutoff timestamps return `422 VALIDATION_ERROR` with the affected field(s) in `error.fields`, before any database query. This cutoff pre-validation runs before DB-backed authorization; valid requests still require an authorized, verified NGO. This filter is an approved backward-compatible extension to the MEAL-62 API contract.

Example: `GET /api/v1/donations?city=Colombo&category=prepared_meal&min_quantity=5&pickup_deadline_before=2026-12-01T18%3A00%3A00%2B05%3A30`

### 4.5 NGO requests and business approval

| Method | Path | Access | Request | Success / rules |
|---|---|---|---|---|
| `POST` | `/donations/{donation_id}/requests` | Approved NGO member | `ngo_organization_id`, `requested_quantity`, `request_note?` | `201`; create `pending` request against **existing** donation |
| `GET` | `/requests/me` | Approved NGO member | `status?`, `page?`, `page_size?` | `200`; only NGO's accessible requests |
| `GET` | `/donations/{donation_id}/requests` | Owning business | `status?`, `page?`, `page_size?` | **Implemented (MEAL-22)**; `200`; requests for owned donation |
| `POST` | `/requests/{request_id}/approve` | Owning business | `decision_note?` | **Implemented (MEAL-22)**; `200`; allocate **entire requested quantity**, never partial |
| `POST` | `/requests/{request_id}/reject` | Owning business | `decision_note?` | **Implemented (MEAL-22)**; `200`; request `rejected`, no allocation |
| `POST` | `/requests/{request_id}/cancel` | Requesting NGO | `reason?` | `200`; cancellation/release subject to lifecycle rules |

Create request example:

```http
POST /api/v1/donations/15/requests
Authorization: Bearer <access_token>
Content-Type: application/json

{"ngo_organization_id": 8, "requested_quantity": 20, "request_note": "For evening distribution"}
```

Target response (`201`):

```json
{
  "data": {
    "request_id": 42,
    "donation_id": 15,
    "ngo_organization_id": 8,
    "requested_quantity": 20,
    "status": "pending",
    "created_at": "2026-11-06T09:00:00Z"
  }
}
```

**MEAL-22 implemented business endpoints (follow-up contract):**

- Access: authenticated, active `business_staff` account with an active owner, manager or staff membership in the approved restaurant/bakery that owns the donation. The organization is determined from authentication, never from client input.
- Listing: `status` optionally filters by `pending`, `approved`, `rejected`, `cancelled`, or `fulfilled`. Results are ordered by newest `created_at`, then descending `request_id`. Defaults: `page=1`, `page_size=20`; page range 1–2147483647, page size 1–100. Resource IDs must be positive and fit a signed 64-bit integer.
- Approval and rejection: the optional JSON body may be omitted, `null`, `{}`, or contain only `decision_note` (optional string or null). The note is trimmed, may contain up to 500 characters after trimming, and cannot contain Unicode control or surrogate characters (including NUL, tabs and line breaks). Empty or whitespace-only notes become null in the stored response. Unicode text and normal punctuation are supported. Other fields, including `approved_quantity`, are forbidden.
- Both decisions are allowed only for pending requests. Approval creates an assigned pickup without issuing a PIN, updates donation quantity/status, and records request, donation (if status changes), and pickup history atomically. Rejection records request history without changing allocated stock or creating a pickup.

Incoming request list example (`200`) — `GET /api/v1/donations/15/requests?status=pending&page=1&page_size=20`:

```json
{
  "data": [
    {
      "request_id": 42,
      "donation_id": 15,
      "ngo_organization_id": 8,
      "requested_quantity": 20,
      "request_note": "For evening distribution",
      "status": "pending",
      "created_at": "2026-11-06T09:00:00Z",
      "decision_note": null,
      "reviewed_at": null
    }
  ],
  "pagination": {"page": 1, "page_size": 20, "total_items": 1, "total_pages": 1}
}
```

An empty page returns an empty `data` array; pagination totals reflect all matching requests, not just the returned page.

Approve request example:

```http
POST /api/v1/requests/42/approve
Authorization: Bearer <access_token>
Content-Type: application/json

{"decision_note": "Collection approved"}
```

Implemented `200` response (same fields for rejection, with `status: "rejected"` and the supplied rejection note or null):

```json
{
  "data": {
    "request_id": 42,
    "donation_id": 15,
    "ngo_organization_id": 8,
    "requested_quantity": 20,
    "request_note": "For evening distribution",
    "status": "approved",
    "created_at": "2026-11-06T09:00:00Z",
    "decision_note": "Collection approved",
    "reviewed_at": "2026-11-06T09:05:00Z"
  }
}
```

Reject example: `POST /api/v1/requests/42/reject` with `{"decision_note":"Unable to supply"}`.

| HTTP status | Error code | Condition |
|---|---|---|
| 401 | `AUTH_REQUIRED` | Missing, invalid or expired JWT, or user not found |
| 403 | `FORBIDDEN` | Inactive account, wrong role, unapproved organization or invalid membership |
| 404 | `NOT_FOUND` | Donation/request missing or owned by another donor |
| 409 | `INVALID_STATE_TRANSITION` | Request no longer pending; approval conflicts with NGO verification or donation availability/state |
| 409 | `DONATION_EXPIRED` | Approval attempts to allocate an expired donation |
| 409 | `QUANTITY_CONFLICT` | Requested quantity exceeds remaining stock |
| 422 | `VALIDATION_ERROR` | Invalid IDs, pagination/status filters, decision note or extra body fields |

Errors use the canonical `{"error":{"code":"...","message":"...","fields":[...]}}` envelope. Validation errors identify the invalid field; authorization and conflict errors have an empty fields list.

**Non-negotiable transactional allocation:** On approval, lock the pending request and donation in a PostgreSQL transaction; verify authenticated owner, NGO verification, deadline, availability and state; update `allocated_quantity` and statuses, insert `status_history`, and commit atomically. Rejected approval must roll back. Reject client field `approved_quantity` (`422`); there is **no partial approval**. Concurrent approvals exceeding supply: at most one succeeds; the other gets `409 QUANTITY_CONFLICT`. Client-side availability is not authority.

**Allocation and cancellation rule:** Pending requests do not allocate quantity. Rejection does not allocate. Approved NGO cancellation before collection releases reservation **at most once**, if permitted by agreed state rules; do not bypass lifecycle checks.

### 4.6 Pickup PIN verification and distribution — DEC-07 (planned)

**Approved interaction:** verified NGO requests food → owning verified Restaurant approves full requested quantity or rejects → pickup record becomes eligible → NGO securely obtains a **one-time 6-digit PIN** → NGO tells its **pickup representative** → owning Restaurant enters PIN → backend verifies → Restaurant explicitly confirms real handover → pickup completes → NGO later records **distribution**. Pickup representatives are **not platform users**; they never log in or change pickup statuses. A PIN is authorization evidence for a handover, **not proof of personal identity**.

| Method | Path | Access | Request | Success / rules |
|---|---|---|---|---|
| `GET` | `/pickups/me` | Owning NGO or Restaurant | `status?`, page parameters | `200` scoped pickup list; **no PIN in list responses** |
| `GET` | `/pickups/{pickup_id}` | Related NGO, owning Restaurant, Admin | — | `200` scoped details; **no plaintext PIN** |
| `POST` | `/pickups/{pickup_id}/pin/issue` | Owning verified NGO | `{}` | `200` **one-time display** of newly issued PIN and expiry, only for an approved pickup with no active issued PIN; never reveal to Restaurant |
| `POST` | `/pickups/{pickup_id}/pin/regenerate` | Owning verified NGO | `{}` | `200` one-time new PIN; atomically invalidates old PIN, with rate limits and audit |
| `POST` | `/pickups/{pickup_id}/pin/verify` | Owning verified Restaurant | `{"pin":"482916"}` | `200` successful verification state/short-lived handover authorization; invalid/expired/locked code rejected |
| `POST` | `/pickups/{pickup_id}/confirm-handover` | Owning verified Restaurant | `{}` | `200` explicit handover confirmation, only following successful, unexpired verification for same pickup; status `picked_up` (mapped to actual DB enum) |
| `POST` | `/pickups/{pickup_id}/cancel` | Authorized Restaurant/NGO per MEAL-128 | `reason` | `200` valid cancellation, invalidate PIN; do not restore quantity automatically |
| `POST` | `/distributions` | Related verified NGO | `pickup_id`, `distributed_quantity`, `beneficiary_count`, `distributed_at`, `notes?` | `201`; only after pickup has been confirmed; one final distribution per pickup |
| `GET` | `/distributions/me` | Verified NGO | page parameters | `200` own distribution records |

**Important PIN delivery refinement:** Approval creates/activates the eligible pickup, **not a recoverable plaintext PIN**. The system issues a PIN on the first authenticated NGO dashboard request after approval; the response shows it once. This achieves the intended “PIN becomes available after approval” flow while retaining only a **keyed PIN verifier** (e.g. HMAC with a protected server secret), not a retrievable plaintext PIN. If the NGO loses the PIN, it must regenerate; the old code is invalidated. The example `482916` above is fictional and never a fixed PIN. A production feature PR must define PIN TTL (no later than pickup deadline), attempt limit, temporary lock duration and issue/regeneration limits. This issue/reissue behavior is a **specific implementation refinement of DEC-07**, to be confirmed in MEAL-128 before coding.

**Authorization and transaction invariants:** Restaurant cannot read the PIN; NGO cannot verify it or confirm handover; other organizations cannot access another pickup. Use cryptographically secure randomness, enforce attempt limits, prevent timing leaks, log no raw secrets, and lock pickup on verification/handover to prevent double completion. Treat successful verify and confirmed handover as **distinct events**. `UNIQUE(pickups.request_id)` and `UNIQUE(distribution_records.pickup_id)` are required where consistent with actual models. Pickup `picked_up` can represent completed Restaurant handover in the existing MEAL-6 enum; the legacy `delivered` value must not be used to imply completed NGO distribution without deliberate lifecycle review. Do not introduce new enum literals without migration.

**Cancellation and quantity:** Cancelling or failing a pickup must not automatically release allocated stock. Any reavailability requires the approved business safety/availability decision and a transaction, and must be audited. Distributions must satisfy `distributed_quantity > 0`, `distributed_quantity <= approved request quantity`, `beneficiary_count >= 0`, same quantity unit, and confirmed pickup. Pickup completion and distribution completion are separate.

**Pickup database implementation — MEAL-213:** Alembic migration `66af9d4181e5` has been implemented and merged into `develop`. The `pickups` table now includes the PIN verifier, PIN expiry, failed-attempt counter, temporary lockout timestamp, PIN generation version, successful verification timestamp, and explicit Restaurant handover confirmation fields.

The legacy `collector_user_id` column remains temporarily for database compatibility. It must not be used to create or authorize Volunteer or pickup representative login accounts.

The database foundation is implemented, but the PIN issuance, regeneration, verification, rate limiting, and handover authorization API services remain planned.

PIN verification and Restaurant handover confirmation are separate operations. Food distribution completion is a subsequent NGO action. Existing PickupStatus enum values must be respected.

### 4.7 Notifications, audit and impact

| Method | Path | Access | Request | Success / rules |
|---|---|---|---|---|
| `GET` | `/notifications/me` | Authenticated | `page?`, `page_size?`, `is_read?` | `200`; recipient-only paginated notifications |
| `PATCH` | `/notifications/{notification_id}` | Notification recipient | `is_read: true` | `200`; set `read_at` on server |
| `GET` | `/reports/summary` | Admin | `from?`, `to?` | `200`; donation, request, pickup, distributions and beneficiaries summary |
| `GET` | `/status-history/{entity_type}/{entity_id}` | Active Admin / authorized owner or participant | `page?`, `page_size?` | **Implemented (MEAL-138)**; `200`; scoped, paginated history |

**MEAL-138 — authorized status history**

`GET /api/v1/status-history/{entity_type}/{entity_id}` requires a valid bearer JWT and an active account. For business and NGO staff, the backend resolves the organization from the account's single active membership; the organization must be approved, match the account role and have a permitted membership role.

| Caller | Donation history | Donation request history | Pickup history |
|---|---|---|---|
| Active Admin | Any existing donation | Any existing request | Any existing pickup |
| Approved restaurant/bakery staff (owner, manager, staff) | Own organization's donation | Requests for own organization's donations | Pickups for requests on own organization's donations |
| Approved NGO staff (owner, manager, staff, coordinator) | **Not permitted**, even with a related request | Own organization's requests | Pickups associated with own organization's requests |

Related NGOs intentionally cannot read donation-level history under the confirmed least-privilege policy. An otherwise authorized caller requesting a missing or unrelated resource receives the same `404 NOT_FOUND` response; this avoids revealing resource existence.

- `entity_type`: one of `donation`, `donation_request`, `pickup`.
- `entity_id`: integer from 1 to 9223372036854775807.
- `page`: integer from 1 to 2147483647, default 1.
- `page_size`: integer from 1 to 100, default 20.
- Rows are ordered by `changed_at` descending, then `status_history_id` descending. Empty pages return an empty data array; totals describe the entire matching history.
- Only `status_history_id`, `old_status`, `new_status`, and UTC `changed_at` are returned. Internal reasons and actor IDs are never included, even for Admins.

Example `200` response:

```json
{
  "data": [
    {
      "status_history_id": 42,
      "old_status": "draft",
      "new_status": "available",
      "changed_at": "2026-11-06T09:00:00Z"
    }
  ],
  "pagination": {"page": 1, "page_size": 20, "total_items": 1, "total_pages": 1}
}
```

| HTTP status | Error code | Condition |
|---|---|---|
| 401 | `AUTH_REQUIRED` | Missing/invalid/expired JWT or unknown account |
| 403 | `FORBIDDEN` | Inactive account, unsupported role, missing/revoked membership, disallowed membership role or unapproved organization |
| 404 | `NOT_FOUND` | Resource missing or outside the caller's permitted scope |
| 422 | `VALIDATION_ERROR` | Invalid entity type, ID, page or page size |

Errors follow the canonical error envelope. The endpoint is read-only and does not change history or lifecycle state.

Reports must derive from durable DB records. **Do not sum incompatible quantity units**, e.g., `kg` and `portions`. `status_history` and `notifications` polymorphic references must be validated server-side.

### 4.8 Account, food safety and administration reference

The examples use fictional records. Each request is independent. For protected routes send `Authorization: Bearer <access_token>`. Use positive integer IDs in paths. Send JSON writes with `Content-Type: application/json` and only the fields shown. Required reasons and review notes must contain 10–2,000 characters after trimming. Admins cannot review submissions they made or organizations they belong to.

| Method | Path relative to `/api/v1` | Allowed caller |
|---|---|---|
| `GET` | `/food-safety/{location}` | Public, no token required |
| `GET` | `/admin/accounts` | Active `admin` |
| `PATCH` | `/admin/accounts/{account_id}/status` | Active `admin` |
| `GET` | `/admin/history` | Active `admin` |
| `GET` | `/admin/organization-applications/{application_id}` | Active `admin` |
| `POST` | `/admin/organization-applications/{application_id}/reject` | Active `admin` |
| `POST` | `/admin/organization-applications/{application_id}/request-corrections` | Active `admin` |
| `POST` | `/admin/organization-applications/{application_id}/documents/{document_id}/review` | Active `admin` |

#### `GET /api/v1/auth/me`

**Access** — Active `admin`, `business_staff` or `ngo_staff`.

**Request** — No body. Send the current session token. No query parameters.

**200 OK** — Account context for the caller. An admin has no organization context. For staff, use the returned access flag to display organization features.

```json
{
  "data": {
    "user_id": 7,
    "role": "admin",
    "account_status": "active",
    "is_active": true,
    "organization_id": null,
    "organization_type": null,
    "membership_status": null,
    "membership_role": null,
    "membership_active": false,
    "verification_status": null,
    "application_status": null,
    "can_access_organization_features": false
  }
}
```

**Errors** — `401` missing or invalid token, `403` inactive account or unsupported role, `500` account context lookup failed.

#### `GET /api/v1/food-safety/{location}`

**Access** — Public, no token required.

**Request** — No body. Use `donation_creation`, `donation_details` or `pickup` as the location. Example request `GET /api/v1/food-safety/pickup`.

**200 OK** — The response contains the title and message directly, without a `data` wrapper.

```json
{
  "title": "Safe Food Collection",
  "message": "Follow the provided handling and storage instructions during collection. Do not collect food if its safety is in doubt. Meal Connect does not certify food safety."
}
```

**Errors** — `404` unknown location.

#### `GET /api/v1/admin/accounts`

**Access** — Active `admin`.

**Request** — No body. No query parameters.

**200 OK** — All non-admin accounts ordered by user ID. This list has no pagination.

```json
{
  "data": [
    {
      "user_id": 42,
      "first_name": "Sam",
      "last_name": "Perera",
      "email": "sam@example.com",
      "role": "ngo_staff",
      "account_status": "active",
      "created_at": "2026-11-01T08:00:00Z",
      "updated_at": "2026-11-01T08:00:00Z"
    }
  ]
}
```

**Errors** — `401` missing or invalid token, `403` inactive or non-admin caller.

#### `PATCH /api/v1/admin/accounts/{account_id}/status`

**Access** — Active `admin`.

**Request** — Use the target user ID (1 through 2⁶³−1). Send `account_status` (`active` or `suspended`) and a required `reason`. Example request `PATCH /api/v1/admin/accounts/42/status`.

```json
{
  "account_status": "suspended",
  "reason": "Account suspended after administrative review."
}
```

**200 OK** — Returns the account. Repeating its current status succeeds without another history entry.

```json
{
  "data": {
    "user_id": 42,
    "first_name": "Sam",
    "last_name": "Perera",
    "email": "sam@example.com",
    "role": "ngo_staff",
    "account_status": "suspended",
    "created_at": "2026-11-01T08:00:00Z",
    "updated_at": "2026-11-12T09:30:00Z"
  }
}
```

**Errors** — `401` missing or invalid token, `403` inactive or non-admin caller or admin target, `404` unknown account, `409` disabled account cannot be suspended directly, `422` invalid ID, status or reason.

#### `GET /api/v1/admin/history`

**Access** — Active `admin`.

**Request** — No body. Optional query parameters are `entity_type` (`user_account`, `organization` or `organization_document`), `page` (default 1, minimum 1) and `page_size` (default 20, range 1–100). Example request `GET /api/v1/admin/history?entity_type=user_account&page=1&page_size=20`.

**200 OK** — Paginated status changes made by admins for the supported entity types.

```json
{
  "data": [
    {
      "status_history_id": 81,
      "entity_type": "user_account",
      "entity_id": 42,
      "old_status": "active",
      "new_status": "suspended",
      "changed_by_user_id": 7,
      "changed_by_name": "Alex Silva",
      "change_reason": "Account suspended after administrative review.",
      "changed_at": "2026-11-12T09:30:00Z"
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

**Errors** — `401` missing or invalid token, `403` inactive or non-admin caller, `422` invalid filter, pagination, offset or unexpected query field.

#### `GET /api/v1/admin/organization-applications/{application_id}`

**Access** — Active `admin`.

**Request** — No body. Use the organization ID as `application_id` (1 through 2⁶³−1). Example request `GET /api/v1/admin/organization-applications/17`.

**200 OK** — Submitted application with document metadata, submission snapshots, reviews and status history. Download document content through the separate authenticated document endpoint.

```json
{
  "data": {
    "application_id": 17,
    "organization_id": 17,
    "name": "Example Kitchen",
    "organization_type": "restaurant",
    "registration_number": "DEMO-17",
    "contact_email": "kitchen@example.org",
    "contact_phone": null,
    "address_line": "12 Lake Road",
    "city": "Colombo",
    "district": null,
    "registration_authority": null,
    "registration_date": null,
    "registration_expiry_date": null,
    "representative_name": "Sam Perera",
    "representative_designation": "Manager",
    "pickup_location": null,
    "operational_details": null,
    "submitted_at": "2026-11-12T09:30:00Z",
    "verification_status": "pending",
    "documents": [
      {
        "document_id": 31,
        "document_type": "registration_certificate",
        "original_filename": "registration.pdf",
        "content_type": "application/pdf",
        "file_size_bytes": 20480,
        "review_status": "pending",
        "uploaded_at": "2026-11-12T09:20:00Z"
      }
    ],
    "submissions": [
      {
        "submission_id": 12,
        "submitted_at": "2026-11-12T09:30:00Z",
        "snapshot": {
          "organization_type": "restaurant",
          "details": {},
          "document_ids": {
            "registration_certificate": 31
          }
        }
      }
    ],
    "reviews": [],
    "status_history": []
  }
}
```

**Errors** — `401` missing or invalid token, `403` inactive or non-admin caller, `404` missing or unsubmitted application, `422` invalid ID.

#### `POST /api/v1/admin/organization-applications/{application_id}/reject`

**Access** — Active `admin`.

**Request** — Send a required `reason` for the pending application. This route does not accept `review_note`. Example request `POST /api/v1/admin/organization-applications/17/reject`.

```json
{
  "reason": "The registration certificate is invalid."
}
```

**200 OK** — Rejects the application and records the reason.

```json
{
  "data": {
    "application_id": 17,
    "organization_id": 17,
    "action": "reject",
    "status": "rejected",
    "reviewed_by_user_id": 7,
    "reviewed_at": "2026-11-12T10:00:00Z",
    "reason": "The registration certificate is invalid."
  }
}
```

**Errors** — `401` missing or invalid token, `403` inactive or non-admin caller or self-review, `404` application not found, `409` no current submission awaiting review, `422` invalid ID or body.

#### `POST /api/v1/admin/organization-applications/{application_id}/request-corrections`

**Access** — Active `admin`.

**Request** — Send a required `reason` for the pending application. This route does not accept `review_note`. Example request `POST /api/v1/admin/organization-applications/17/request-corrections`.

```json
{
  "reason": "Please upload a legible registration certificate."
}
```

**200 OK** — Returns the application for correction and resubmission. The stored status is `rejected`. Use `action` to distinguish this outcome from rejection.

```json
{
  "data": {
    "application_id": 17,
    "organization_id": 17,
    "action": "request_corrections",
    "status": "rejected",
    "reviewed_by_user_id": 7,
    "reviewed_at": "2026-11-12T10:00:00Z",
    "reason": "Please upload a legible registration certificate."
  }
}
```

**Errors** — `401` missing or invalid token, `403` inactive or non-admin caller or self-review, `404` application not found, `409` no current submission awaiting review, `422` invalid ID or body.

#### `POST /api/v1/admin/organization-applications/{application_id}/documents/{document_id}/review`

**Access** — Active `admin`.

**Request** — Use a document from the current submission. Send `decision` (`approved` or `rejected`) and a required `review_note` for either decision. Example request `POST /api/v1/admin/organization-applications/17/documents/31/review`.

```json
{
  "decision": "approved",
  "review_note": "Registration certificate verified."
}
```

**200 OK** — Records the individual document review. The organization still requires a separate decision.

```json
{
  "data": {
    "application_id": 17,
    "document_id": 31,
    "review_status": "approved",
    "reviewed_by_user_id": 7,
    "reviewed_at": "2026-11-12T10:00:00Z",
    "review_note": "Registration certificate verified."
  }
}
```

**Errors** — `401` missing or invalid token, `403` inactive or non-admin caller or self-review, `404` unknown application or document outside the submission, `409` invalid submission, stale version or previously reviewed document, `422` invalid IDs, input, organization type or document content.

#### Example error for an unknown food safety location

`GET /api/v1/food-safety/unknown` returns `404 Not Found`.

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "Guidance not found",
    "fields": []
  }
}
```

## 5. Canonical statuses and DB constraints

Follow MEAL-6 database enum values; do not invent new status strings in Angular or FastAPI.

| Entity | Target values |
|---|---|
| Donation | `draft`, `available`, `partially_allocated`, `fully_allocated`, `collected`, `expired`, `cancelled` |
| Donation request | `pending`, `approved`, `rejected`, `cancelled`, `fulfilled` |
| Pickup | `assigned`, `scheduled`, `picked_up`, `delivered`, `failed`, `cancelled` |

`remaining_quantity = total_quantity - allocated_quantity` is **computed**. Never maintain a separately editable `remaining_quantity` DB column. Every state transition must be authorized, validated and durably recorded in `status_history` within its transaction.

## 6. QA / acceptance test matrix

| ID | Scenario | Required result |
|---|---|---|
| API-01 | Health route | `200`, stable known JSON |
| API-02 | Bad registration email or missing field | `422`, safe field validation message |
| API-03 | Registration supplies `role=admin`, `role=volunteer` or `role=ngo_staff` | `422 VALIDATION_ERROR`; all client-supplied `role` values forbidden; server derives role from validated `account_type` |
| API-04 | Unauthenticated protected route | `401 AUTH_REQUIRED` |
| API-05 | Business not verified attempts publication | `403 FORBIDDEN` |
| API-06 | NGO tries a general request not attached to donation | No `/food-requests` creation route |
| API-07 | Zero / negative `requested_quantity` | `422 VALIDATION_ERROR` |
| API-08 | Request against expired donation | `409 DONATION_EXPIRED` |
| API-09 | Approval contains `approved_quantity` | `422` extra field rejected |
| API-10 | Two concurrent approvals over remaining stock | At most one commits; other `409 QUANTITY_CONFLICT` |
| API-11 | Same request approved twice | Second `409 INVALID_STATE_TRANSITION` |
| API-12 | Unrelated Restaurant/NGO accesses another pickup | `403` or documented resource-hiding `404` |
| API-13 | Distribution before confirmed Restaurant handover | `409 INVALID_STATE_TRANSITION` |
| API-14 | Second pickup for same request | `409 ALREADY_EXISTS`; DB uniqueness enforced |
| API-15 | NGO accesses unrelated organization data | `403` or `404`; no data leak |
| API-16 | Form errors include sensitive raw input | Raw passwords, `input` and `ctx` **must not** be echoed |
| API-17 | Two distributions for same pickup | Second rejected; DB uniqueness enforced |
| API-18 | Mixed quantity units in summary | Totals separated by `quantity_unit` |

| API-19 | Restaurant applicant submits required business evidence | Application enters pending verification; no privileged organization actions before review |
| API-20 | NGO applicant submits registration evidence | Pending application; cannot create NGO request before approval |
| API-21 | Public registration supplies `role=admin`, invalid `account_type`, or a mismatched organization category | `422` for role/invalid category; category mismatch rejected safely during application creation; valid `account_type` is `business` or `ngo` |
| API-22 | Applicant reads/uploads another applicant's document | `403` or `404`; no content disclosure |
| API-23 | Upload oversized file, unsupported type, or fake extension | Safe `422` (validation) or `413` (size); no persisted unsafe content |
| API-24 | Submit without minimum required evidence | `422` with `error.fields`, no status promotion |
| API-25 | Two admins review same application concurrently | One state transition; other `409`, no duplicate memberships |
| API-26 | Admin approves NGO application | Atomic verification decision + membership activation/authorization; role already server-assigned as `ngo_staff` at registration; NGO features unlock only after approval |
| API-27 | Admin rejects with reason then applicant resubmits | Reason visible only to applicant/admin; revision and prior audit preserved; returns to pending |
| API-28 | Pending/rejected user attempts donation creation or NGO request | `403 FORBIDDEN`; login/status access remains available |
| API-29 | Document stored by upload service | Not publicly served; only authenticated applicant/admin can retrieve per policy |
| API-30 | Failed multipart upload / interrupted wizard | Draft remains resumable; no duplicate user accounts or automatic verification |

Test case IDs in this document are tracking labels, **not Jira issue IDs** and not claims that all tests exist or pass. Existing MEAL-74 tests verify only the schema/validation foundation, not the above entire API.

### 6.1 Pickup QA additions (MEAL-131/142)

- Correct PIN can be verified by the owning Restaurant; cannot directly complete pickup without a second explicit handover action.
- Incorrect, expired, reused, cancelled or rate-limited codes fail safely without exposing the expected value.
- Successful handover invalidates further verification; duplicate/concurrent handover calls do not duplicate pickup/history records.
- NGO PIN issuance is single-display; reissue revokes old code and is restricted to the owning NGO.
- Pickup is not distribution; NGO can record distribution only after handover and within approved quantity.
- Missing volunteer accounts do not block food collection; no volunteer-login endpoints exist.

## 7. Angular and FastAPI implementation handover

**Angular:** Centralize typed API calls in injectable `HttpClient` services; configure API URL in environments; attach bearer only for trusted API origin; standardize error handling; show `409` as refresh/resolve rather than blindly resubmitting; guard routes for UX while trusting backend permissions as authority. Do not submit `password_hash`, `allocated_quantity`, `created_at` or server-managed reviewer identities.

**FastAPI:** Define Pydantic requests/responses with `extra="forbid"` on mutation inputs; business rules belong in service layer; use DB transactions for allocation and lifecycle transitions; resolve user + membership + verified status server-side; never assume submitted `organization_id` is proof of authority; make tests verify `401`, `403`, `409`, `422`, and scope isolation.

**Local verification:**

```powershell
# From repository root, using the activated local virtual environment
cd backend
python -m pip install -r requirements.txt
python -m pytest -v
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

API documentation (when FastAPI is running): `http://127.0.0.1:8000/docs` and `http://127.0.0.1:8000/openapi.json`. **Swagger shows implemented routes**, whereas this file documents the target contract. Compare them during PR review.

## 8. Approved alignment decisions and remaining implementation gates

| Decision | Approved specification | Implementation action (not yet verified) | Jira |
|---|---|---|---|
| **DEC-01 — APPROVED; MEAL-80 refinement APPROVED** | Public `/auth/register` accepts validated `account_type` (`business`/`ngo`) but rejects any `role`. Backend maps to `business_staff`/`ngo_staff`; role alone never grants organization privileges before approval. Legacy `volunteer` is not a new-account default. | Update MEAL-74 `UserCreate`, MEAL-62 v1.6, error/QA examples, then implement server mapping, hashing, and authorization tests before MEAL-77 endpoint release. | MEAL-80, MEAL-77, MEAL-78, MEAL-76, MEAL-10 |
| **DEC-02 — APPROVED** | Errors use `error.code`, `error.message`, `error.fields` (array of `{field,message,code}`); no required `details` or `request_id`. | Reuse MEAL-74 422 handler; standardize other error handlers; update Angular error parser and QA. | MEAL-62, MEAL-76, MEAL-79 |
| **DEC-03 — APPROVED** | One entity `{ "data": {...} }`; paginated lists `{ "data": [...], "pagination": {...} }`; health response unchanged. | Add typed list response schemas and verify OpenAPI. Existing dict-only `DataResponse` is not a list envelope. | MEAL-74 follow-up / endpoint owners |
| **DEC-04 — APPROVED** | Backend role + active membership + verification + ownership/assignment/state enforcement. Angular guards alone are not security. | Complete permission matrix and secure dependencies; test 401/403, scope isolation and admin controls. | MEAL-80, MEAL-81, MEAL-83, MEAL-11 |
| **DEC-05 — APPROVED** | Registration wizard collects business/NGO identity, supporting documents and admin decision; separate backend operations; no automatic privilege activation. | MEAL-213 DB migration **done**; implement application workflow, secure uploads, Admin queue and audited, rollback-safe approval; cover API-19–30. | MEAL-76, MEAL-77, MEAL-78, MEAL-80, MEAL-81, MEAL-83 and organization verification issues |

**Remaining implementation work:** MEAL-213 migration and organization-document/PIN persistence **are complete**. Still pending: implementing the approved registration account-type mapping and updating the existing MEAL-74 and MEAL-62 contracts; token lifetime/JWT signing (MEAL-37), password hashing (MEAL-176), application creation and private document upload services, Admin-reviewed provisioning/decision service, backend role authorization dependencies (MEAL-81), typed list responses, secure PIN operations, and Angular/backend integration. Approval of DEC-01–07 is **not** evidence that those endpoints are implemented.

### DEC-06 and DEC-07 implementation alignment — approved

- **DEC-06:** One authorized login account per Restaurant/NGO; one organization per applicant account in this MVP; no invitation or shared-credential workflows. Both `organization_memberships.organization_id` and global `organization_memberships.user_id` uniqueness are implemented. The `user_id` constraint applies even when the existing membership is `removed`; rejoining another organization requires Admin-mediated ownership recovery or transfer.
- **DEC-07:** Volunteer registration/login and volunteer-assigned pickups are removed from the target. NGO-managed pickup representative presents a one-time PIN to the owning Restaurant; backend verifies; explicit Restaurant handover completes pickup; NGO distribution remains separate.
- **Schema compatibility:** `users.role = volunteer` is a **legacy enum member only**, not an approved default for new applicants. The initial account-type-to-role strategy is approved under MEAL-80, but remains a MEAL-77/MEAL-76 implementation and schema-update requirement; protected access is always verification/ownership-gated.
- **Implementation gates:** Implement the approved applicant-role mapping and `application_id = organization_id` alias, finalize business subtype handling; confirm MEAL-128 PIN TTL/lockout/reissue parameters; synchronize any resulting payload changes with MEAL-62 v1.6 and decision record; revise Angular/API tests. MEAL-213 schema and migrations are already implemented; no invented live endpoints.

## 9. Pull request completion checklist

- [ ] Endpoint matches this approved contract (path, method, body, status, roles).
- [ ] Inputs use Pydantic; server-managed fields cannot be supplied by client.
- [ ] Authentication and **active membership / org verification** checks apply where required.
- [ ] Relevant transactions, uniqueness and lifecycle invariants enforced in PostgreSQL.
- [ ] Positive, negative, authorization and concurrency tests added as appropriate.
- [ ] Angular TypeScript types/services and API examples updated where affected.
- [ ] `/docs` and `/openapi.json` reflect the implementation.
- [ ] `python -m pytest -v` passes on latest `develop` after merge.
- [ ] PR reviewed by another team member; no tokens/passwords/real personal data committed.
- [ ] Relevant Jira issue linked; status updated only after acceptance criteria are satisfied.

## 10. Related project documents

- **MEAL-62 — Complete MVP API Contract & Implementation Guide v1.6 (APPROVED):** canonical approved API contract and endpoint inventory; earlier v1.3/v1.5 drafts superseded.
- **MEAL-62 — API Conventions & Standard Error Format:** earlier design draft; v1.3 is the more detailed implementation reference.
- **MEAL-5 — System Architecture and API Conventions:** architecture context and actors.
- **MEAL-55 — Role-Based User Stories:** role requirements and acceptance conditions.
- **MEAL-60 — Workflow Edge Cases & Open Decisions:** lifecycle boundary and error conditions.
- **MEAL-213 database schema:** checked-in SQLAlchemy models, revision `66af9d4181e5`, and `docs/ER_DIAGRAM.md` are authoritative for implemented DB columns/constraints; MEAL-6 supplies historical design context.

**Change control:** MEAL-80 refinements are approved by the team leader; this revised document must still be synchronized with MEAL-62 v1.6, MEAL-74 schemas, and reviewed by the team before it is a fully synchronized implementation contract. Any agreed route, payload or error-format change must update this document, canonical MEAL-62 v1.6, FastAPI schemas/OpenAPI, Angular service types and QA cases together. Keep status labels honest: a documented planned route is not a working endpoint.

---


## MEAL-143 — Admin Overview and Record Lists

**Implementation status:** Implemented and locally tested on
`feature/MEAL-143-admin-overview-record-lists`; pending review
and integration into `develop`.

| Method | Path | Access |
|---|---|---|
| GET | `/admin/overview` | Active Admin |
| GET | `/admin/users` | Active Admin |
| GET | `/admin/organizations` | Active Admin |
| GET | `/admin/donations` | Active Admin |
| GET | `/admin/requests` | Active Admin |

These endpoints provide read-only dashboard statistics and
paginated administrative records.

The user listing endpoint supports case-insensitive search,
role filtering, account status filtering, and pagination.

Password hashes and phone numbers are excluded from user
record responses.

For request parameters, response schemas, pagination,
authorization rules, frontend integration guidance,
test coverage, and known limitations, refer to:

[MEAL-143 Admin API Integration Guide](./MEAL-143_ADMIN_API_GUIDE.md)

Account activation and moderation remain within MEAL-144.
The account listing contract must be coordinated with MEAL-144
during integration to avoid redundant frontend dependencies.


---

## MEAL-234 — Restaurant Dashboard and My Donations (implemented contract)

**Status:** Backend implementation is present on the feature branch pending review and test execution.

| Method | Path | Access | Behavior |
|---|---|---|---|
| GET | `/restaurant/dashboard` | Active, verified Restaurant member | Organization-scoped persisted status counts and up to five recent donations |
| GET | `/restaurant/donations` | Active, verified Restaurant member | Organization-scoped, filterable, sortable and paginated donation list |

Dashboard `data` includes `total`, `active`, `draft`, `available`, `partially_allocated`, `fully_allocated`, `collected`, `expired`, and `cancelled`. Active means `available + partially_allocated + fully_allocated`.

The dashboard also returns `recent_donations` (maximum five), ordered by `created_at DESC, donation_id DESC`. Donation list query parameters are `status`, `page`, `page_size` (1–100), and `sort` (`created_at`, `-created_at`, `pickup_deadline`, `-pickup_deadline`). Each list item includes total, allocated and computed remaining quantity, unit, pickup deadline and status. Both endpoints derive organization ownership from the authenticated membership; no client-supplied organization ID is trusted.

See [MEAL-234 Restaurant Dashboard API](./MEAL-234_RESTAURANT_DASHBOARD_API.md) for the complete response and security contract.
