# MEAL-91 — Unverified organization access QA

## PR #47 re-review — 14 December 2026

The local integration merged PR head `1e4c170` with `develop` at `a319965`
in `221ac70`. The results below cover the review changes on that integration.

| Run | Result |
| --- | --- |
| Full backend regression | **1,066 passed, 2 warnings**, including all three MEAL-85 migration checks. |
| PostgreSQL account-context suite | **14 passed, 2 warnings**. The suspension case uses an organization state change in its fixture. |
| Full Angular regression | **685 passed across 22 suites**, including navigation permissions, account-context handling, and session behavior. |
| Shared QA launcher and Java guard | The launcher accepted a live local `meal_connect_test` connection and rejected a different database. The Java guard rejected missing opt-in and an unavailable readiness endpoint. |
| Angular browser-to-API smoke | **4 passed**. Pending and rejected Restaurant and NGO accounts signed in through Angular, loaded live account context, and were redirected from protected routes. The backend returned `403 FORBIDDEN` for the corresponding donation requests using the same login tokens. |
| Windows Selenium/TestNG lifecycle rerun | **2 passed, 0 failures, 0 errors, 0 skipped**. Both Business and NGO flows passed against the guarded local PostgreSQL backend. Maven reported **BUILD SUCCESS** in **14 minutes and 9 seconds**. Hosted CI verification remains pending. |

The two Selenium cases cover the Business and NGO lifecycle flows. The
operations that could not be exercised are recorded below.

## Acceptance criteria and dependencies

| Area | Scope and status |
| --- | --- |
| Pending and rejected organization access | Selenium covered protected donation actions, rejection, correction, resubmission, Admin approval, and permission changes using the original applicant session. The Angular browser smoke also verified restricted navigation and matching API denials for both organization types. |
| Application and document ownership | The lifecycle flows covered attempts to read or change a different applicant's application and obtain a private document. |
| NGO request creation and donor decisions | Blocked. The API exposes Admin request listing. NGO request creation and donor approval and rejection routes remain pending. [Request contract](API_ENDPOINTS.md#45-ngo-requests-and-business-approval) |
| Pickup PIN and handover | Blocked on the HTTP routes for the planned workflow. [MEAL-128](https://savesoon-team.atlassian.net/browse/MEAL-128) · [Pickup contract](API_ENDPOINTS.md#46-pickup-pin-verification-and-distribution--dec-07-planned) |
| Distribution | Blocked on the planned distribution route. [Distribution contract](API_ENDPOINTS.md#46-pickup-pin-verification-and-distribution--dec-07-planned) |
| Organization verification revocation with an existing session | The PostgreSQL account-context fixture verifies permissions after an organization state change. An Admin API for revoking verification of an approved organization remains unavailable. User account moderation is a separate action. [Account-context tests](../backend/tests/test_account_context_postgres.py) · [Admin verification routes](../backend/app/api/admin_verification.py) |
| Cross-organization profile read and edit | Blocked on organization profile routes. Application and document ownership checks are covered separately. [API contract](API_ENDPOINTS.md) |
| Angular QA | Full regression and four live browser smoke cases passed. Navigation and account-context coverage relates to [MEAL-82](https://savesoon-team.atlassian.net/browse/MEAL-82) and [MEAL-227](https://savesoon-team.atlassian.net/browse/MEAL-227). |

When the organization revocation route is available, perform a protected
donation operation while approved, revoke organizational verification through
the supported Admin action, and retry the operation with the same applicant
token. Expect `403 FORBIDDEN` after revocation.

Jira publication and reviewer-approved deferrals remain pending. Keep MEAL-91
open and PR #47 in Draft while these items are reviewed.
[PR #47 review](https://github.com/rivipahanviksura/meal-connect/pull/47#issuecomment-7677114159)

## Shared QA setup and reproduction

This branch uses the launcher, Admin seeder, and Selenium guard from
[PR #45 at `de6da7d`](https://github.com/rivipahanviksura/meal-connect/pull/45).
The shared files use the same paths and implementation. Coordinate the merge
order so the repository retains one shared version.

From `backend`, configure a disposable, migrated local PostgreSQL database
named `meal_connect_test` and a local JWT signing key. Provision the private
Admin JSON and start the guarded backend. The Windows Selenium run used
port `8002`.

```text
python prepare_meal215_qa.py --output "<private-config-path>"
python serve_meal215_qa.py --port 8002
```

The launcher checks the live PostgreSQL database name and loopback address
at startup and on database-backed requests. Selenium requires a loopback
Swagger URL, explicit test-database opt-in, and a successful readiness check.

From `qa/selenium`, run the two lifecycle flows.

```text
mvn "-Dqa.test.database=meal_connect_test" "-Dswagger.url=http://127.0.0.1:8002/docs" "-Dqa.admin.file=<private-config-path>" "-Dtest=SwaggerUnverifiedAccessTest" test
```

For the full backend suite, configure the dedicated test database and the two
disposable MEAL-85 migration fixtures, then run from `backend`.

```text
python -m pytest -q
```

For the full Angular regression, run from `frontend`.

```text
npm test -- --watch=false
```

### Browser-to-API smoke

Start the guarded backend on port `8000` and run the Angular development
server with its API proxy. On the disposable database, use synthetic pending
and rejected Restaurant and NGO applicants with active accounts and
memberships.

Sign in through Angular and verify that the live account-context request
succeeds. Attempt in-app navigation to `/restaurant/donations/create` for
Restaurant and `/ngo/donations` for NGO, and expect `/unauthorized`.
Use the same login token on the corresponding donation create or browse
endpoint and expect `403 FORBIDDEN`. The smoke run used fixture states.
Admin verification revocation remains a separate pending check.

## Cleanup and evidence

The browser flows commit synthetic accounts, applications, and documents.
After saving sanitized evidence, stop the QA backend and retire the disposable
database instance prepared for the run. For a shared test instance, coordinate
cleanup with its owner using the exact synthetic user and application IDs.

Use `target/surefire-reports` for the Maven results and
`target/test-evidence/meal91_*` for sanitized evidence. Keep the Admin JSON,
passwords, and tokens out of review attachments. Include the final tested
commit SHA and pass, fail, and skip totals with the evidence.