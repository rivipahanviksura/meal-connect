# MEAL-215 — Authentication QA Report

## Current QA status

The 14 December scope re-review verified the focused authentication and
applicant-access tests, the backend regression, and the Selenium test database
guard. The combined Windows Selenium run recorded passing authentication and
verification steps and reported a registration setup timeout. The standalone
registration rerun passed all six cases. Rate-limiting confirmation and the Jira
and PR updates remain open. Keep PR #45 in Draft during re-review.

## PR #45 scope re-review — 14 December 2026

The MEAL-79 scope review covered the changes to PR head `84d5345` integrated
locally with `develop` at `e26e40f`. The backend used disposable local
PostgreSQL databases.

| Review requirement | Evidence |
| --- | --- |
| One authorized account per organization | Two independently registered applicants attempt the same registration identity for Restaurant and NGO. The second request returns `409 ALREADY_EXISTS`. The database retains one organization and only the first applicant membership. |
| Password storage | `test_registration_contract_with_argon2id` registers through the API, reads the stored password hash, verifies its Argon2id format and checks the submitted password against it. |
| Invalid organization details | An invalid Restaurant subtype, a future NGO registration date and an invalid contact email for either type return `422` with the expected field. The applicant has no draft after the invalid request and can create one after correcting the details. |
| Private verification information | A second applicant sees only their own application through `/me`. Applicant requests to the other organization's Admin review details and document download endpoints return `403`. |
| Selenium database isolation | The QA launcher and Admin seeder verified the live local database and refused an alternate database. The Java guard accepted the verified QA backend and rejected missing opt-in, a non-loopback URL and an unavailable readiness endpoint. The guarded Windows backend served Business and NGO browser flows. |
| Authentication rate limiting | No login limiter was found in the reviewed backend. Confirmation of the intended policy and any infrastructure-level enforcement remains open. |
| Jira results and defects | Publication of the regression results, both Selenium outcomes, and findings DOC-01 and DOC-02 remains pending. |
| PR description | Update PR #45 with the tested commit, current results and outstanding items. Keep the PR in Draft during re-review. |

| Run | Result |
| --- | --- |
| Focused backend suite on Windows | **32 passed, 1 warning in 16.81s**. The warning was the Starlette TestClient deprecation. |
| Full backend regression in the local integration workspace | **1,097 passed, 2 warnings**, including all three opt-in MEAL-85 migration checks. |
| Combined Windows Selenium run with the guarded backend | Business and NGO authentication and verification steps recorded passes. Maven reported **BUILD FAILURE** after `SwaggerRegistrationTest.openSwagger` timed out while waiting for Swagger operations to render. |
| Standalone Windows `SwaggerRegistrationTest` rerun with the guarded backend | **6 passed, 0 failures, 0 errors, 0 skipped**. Maven reported **BUILD SUCCESS** in 2 minutes. |

The standalone registration rerun covered invalid email, short password, missing
last name, Volunteer signup, Admin signup and a client-supplied Admin role.

## Re-review results — 10 December 2026

| Run | Result |
| --- | --- |
| Windows focused backend suite against local PostgreSQL | **23 passed, 1 warning in 6.89s** across JWT, applicant access and single-account tests. |
| Windows Selenium suite against `meal_connect_test` | **10 passed, 0 failures, 0 errors, 0 skipped** across registration, authentication and verification. Maven reported `BUILD SUCCESS`. |
| Full backend regression after synchronization with `develop` at `d53d289` | **635 passed, 2 warnings**. All three MEAL-85 cases passed with the dedicated migration databases configured. |
| Angular regression | **134 passed across five suites** covering login, registration, the registration API, navigation access and the account-context API. |
| Live Angular draft resume | **2 passed**. Fresh browser sessions restored the Business and NGO drafts and their previously uploaded registration certificates. |
| Live interrupted upload and retry | **2 passed**. Both drafts retained their existing documents after interruption. The retry saved one complete document on each original draft. |
| Shared Selenium environment guard | Java test sources compiled and the local QA guard passed standalone checks. |

## Live Angular evidence

The tests used synthetic Business and NGO accounts on disposable PostgreSQL 16
database `meal_connect_test`, migrated to revision `57cacefc56a2`. FastAPI
listened on `127.0.0.1:8000`. Angular listened on `127.0.0.1:4200` with its
configured API proxy. Each account used a fresh Chromium context.

### Draft resume

For each account type, a draft application and registration certificate were
saved through the local API. In a fresh browser session, the applicant signed in
through Angular and selected **Continue application**. The registration flow
opened **Verification Documents** and displayed the previously uploaded
certificate. Both account types passed.

### Interrupted upload and retry

For each account type, a second document upload was interrupted before the
request body completed. The original application remained a draft, the previously
saved certificate remained visible, and the database held no partial document
metadata or file-content records. Retrying with the complete file added exactly
one metadata record and one file-content record to the same draft. Both account
types passed.

## Original QA environment — 26 November 2026

- Branch `feature/MEAL-215-authentication-qa`
- Python 3.13.5
- Local PostgreSQL database `meal_connect_test`
- Alembic revision `57cacefc56a2`
- Local API `http://127.0.0.1:8001`
- Manual testing tool Swagger UI

## Historical automated results

| Run | Result |
| --- | --- |
| Original backend baseline | 389 passed, 3 skipped, 10 warnings |
| Original backend run after adding MEAL-215 tests | 409 passed, 3 skipped, 10 warnings |
| `test_meal215_jwt_http.py` | 12 passed |
| Original `test_meal215_applicant_access.py` | 8 passed |
| Backend regression on 27 November 2026 | 412 passed, 3 skipped, 10 warnings |
| PostgreSQL single-account checks on 27 November 2026 | 3 passed |
| Selenium/TestNG on 27 November 2026 | 10 passed and Maven `BUILD SUCCESS` |
| `git diff --check` during the historical QA runs | Passed |

The three MEAL-85 skips occurred in the historical runs. All three cases ran and
passed in the 10 and 14 December full regressions with the dedicated migration
databases configured.

### Automated coverage

- JWT tests use signed tokens and application authentication dependencies
  through a test-only route. `FakeDB` isolates user lookup.
- Applicant tests use the application's login, application-status and donation
  endpoints against PostgreSQL. They override the database dependency and cover
  pending and rejected organizations with invited and active memberships.
- Applicant tests check successful login, access to the applicant's own status,
  `403 FORBIDDEN` for selected protected operations, and absence of passwords,
  hashes and tokens from restricted responses.
- The Selenium verification flow exercises the separate Admin decision workflow.

## Manual API results

| ID | Scenario | Actual result | Status |
| --- | --- | --- | --- |
| MAN-01 | Invalid email and short password | `422 VALIDATION_ERROR`. Email and password field errors returned without echoing the submitted values. | PASS |
| MAN-02 | Client supplies `role=admin` | `422`. The schema rejects the extra `role` field. | PASS |
| MAN-03 | Public `account_type=volunteer` | `422`. The API accepts `business` and `ngo` account types. | PASS |
| MAN-04 | Valid NGO registration | `201`. User `311` received the server-assigned `ngo_staff` role. The response excludes the password and hash. | PASS |
| MAN-05 | Repeat NGO registration email | `409 ALREADY_EXISTS`. | PASS |
| MAN-06 | Valid NGO login | `200`. The response contains `access_token`, `token_type`, `expires_in` and `user`. | PASS |
| MAN-07 | Anonymous donation browsing | `401 AUTH_REQUIRED`. | PASS |
| MAN-08 | NGO without organization membership browses donations | `403 FORBIDDEN`. The account lacks a valid membership. | PASS |
| MAN-09 | Incorrect login password | `401 INVALID_CREDENTIALS`. The response excludes the password and token. | PASS |
| MAN-10 | Valid Business registration | `201`. User `312` received the server-assigned `business_staff` role. The response excludes the password and hash. | PASS |
| MAN-11 | Valid Business login | `200`. The response identifies the Business account with the `business_staff` role. | PASS |
| MAN-12 | Business reads its applications before creating a draft | `200`. The data list is empty. | PASS |
| MAN-13 | Business creates a Restaurant draft | `201`. Application and organization ID `182` returned with status `draft`. | PASS |
| MAN-14 | Submit draft without required documents | `422`. A registration certificate, trade licence and food premises certificate are required. | PASS |
| MAN-15 | Inspect draft after failed submission | `200`. Application `182` remains a draft and retains its original details. | PASS |
| MAN-16 | Same account creates another application with a different registration number | `409 ALREADY_EXISTS`. The account already has an application. | PASS |
| MAN-17 | NGO attempts to submit Business application `182` | `404 NOT_FOUND`. | PASS |
| MAN-18 | NGO retrieves its applications | `200`. The NGO receives an empty list and cannot see Business application `182`. | PASS |
| MAN-19 | Public `account_type=admin` | `422`. The schema rejects the value with `literal_error`. | PASS |
| MAN-20 | Registration without `last_name` | `422`. The schema identifies `last_name` as missing. | PASS |
| MAN-21 | Short password with otherwise valid fields | `422`. The schema returns `string_too_short` without echoing the password. | PASS |
| MAN-22 | Invalid email with otherwise valid fields | `422`. The schema returns `value_error` without echoing the password. | PASS |

MAN-16 covers one application per applicant. Separate PostgreSQL tests cover the
one-account-per-organization constraint. The 14 December re-review adds API-level
checks for a second applicant attempting the same registration identity.

## Local configuration observations

- Valid login returned `503 AUTH_UNAVAILABLE` when the local JWT signing
  configuration was unavailable or invalid.
- After setting a random session-only `SECRET_KEY` and restarting the backend,
  valid login returned `200`.
- Malformed Authorization headers returned `401`.
- Keep passwords, signing keys, database connection strings and complete access
  tokens out of committed evidence, Jira and PR comments.

## API documentation findings

### DOC-01 — Validation response schema mismatch

The tested `422` responses used `error.code`, `error.message` and `error.fields`.
Swagger displayed the default `detail` example with `input` and `ctx`. The tested
runtime responses excluded the submitted password.

### DOC-02 — Error responses missing from OpenAPI

Swagger marked observed `401`, `403`, `404`, `409` and `503` responses as
undocumented on the tested operations. Record these findings in Jira and
coordinate the documented response schemas with the API documentation owner.

## Reproduce the tests

### Focused and full backend suites

Run the focused suite from `backend` with `DATABASE_URL` configured for the
migrated local `meal_connect_test` database.

```text
python -m pytest -q tests/test_meal215_applicant_access.py tests/test_meal215_jwt_http.py tests/test_meal215_single_account.py tests/test_user_persistence.py::test_registration_contract_with_argon2id
```

For the full regression, configure the two disposable MEAL-85 migration
databases with their required revisions and fixtures, then run from `backend`.

```text
python -m pytest -q
```

### Selenium through Swagger

Configure `DATABASE_URL` for the migrated local `meal_connect_test` PostgreSQL
database and set a local JWT signing key. Start the QA launcher from `backend`
and leave it running.

```text
python serve_meal215_qa.py --port 8001
```

From `qa/selenium`, run all three classes with Maven or IntelliJ's Maven runner.

```text
mvn "-Dqa.test.database=meal_connect_test" "-Dtest=SwaggerRegistrationTest,SwaggerAuthenticationFlowTest,SwaggerVerificationFlowTest" test
```

For a registration-only rerun, use:

```text
mvn "-Dqa.test.database=meal_connect_test" "-Dtest=SwaggerRegistrationTest" test
```

Provision test-only Admin credentials using `backend/prepare_meal215_qa.py`.
Set `-Dqa.admin.file=<private-config-path>` if the Admin JSON is outside
`qa/selenium`. The Selenium guard checks the loopback Swagger URL and queries the
QA launcher's readiness endpoint before opening the test flow. The launcher
verifies the live PostgreSQL database name and server address at startup and
when opening the application's database session for a request.

### Angular regression

Run from `frontend`.

```text
npm test -- --watch=false --include=src/app/features/auth/register/register.spec.ts --include=src/app/features/auth/login/login.spec.ts --include=src/app/features/auth/services/registration-api.spec.ts --include=src/app/core/guards/navigation-access.guard.spec.ts --include=src/app/core/services/account-context-api.spec.ts
```

For the live check, start the local test backend on port `8000` and Angular on
port `4200`. Create a draft and save a registration certificate for each
account type. Interrupt a second upload, then check that the draft and original
certificate remain and that the database has no partial records. Retry with the
complete file and check that one complete document was saved. In a fresh
browser session, sign in and use **Continue application** to verify that the
original draft and saved documents are restored.

## Test data and evidence

The original manual run used these synthetic fixtures:

- NGO account `qa.meal215.ngo01@example.com`, user `311`
- Business account `qa.meal215.business01@example.com`, user `312`
- Business application and organization `182`, recorded as a draft

Store the test Admin JSON in a private user folder and keep it out of source
control and evidence attachments. Use a disposable local test database for live
runs. On a shared QA database, coordinate cleanup with its owner and target
only the synthetic records created by the relevant run.

Maven results are in `target/surefire-reports`. Selenium screenshots and run
evidence are in `target/test-evidence`. Record the tested commit SHA with any
shared evidence and redact sensitive data.

## Acceptance criteria status

| Requirement | Status |
| --- | --- |
| Registration, login, JWT and applicant access | Covered by the focused backend tests, passing Windows authentication steps, standalone registration rerun and recorded manual API checks. |
| Organization verification | Passing Selenium steps cover Business and NGO submission, rejection, correction and resubmission, Admin approval and role-specific access. The combined run reported a registration setup timeout. |
| MEAL-85 migrations | All three opt-in cases passed against dedicated PostgreSQL migration databases. |
| Angular draft resume | Live browser checks passed for Business and NGO. The Angular regression suites also passed. |
| Interrupted upload and retry | Live checks passed for Business and NGO. Incomplete uploads left no partial records, and retries saved complete documents. |
| Authentication rate limiting | Open pending confirmation of the policy and implementation, or an agreed deferral. |
| Broader Angular routes and access boundaries | The tested draft-resume and access scenarios are recorded above. Map any additional required cases to evidence or agreed follow-up work before closing them. |

Keep PR #45 in Draft while reviewers confirm the remaining scope or agree to
defer it. Jira publication and the PR description update are pending.