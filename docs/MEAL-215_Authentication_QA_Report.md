# MEAL-215 — Authentication QA Report

## Current QA status

Authentication, organization verification, PostgreSQL migration checks,
Angular draft resume, and interrupted document upload checks passed within
the scope described below. Login rate limiting remains open pending
confirmation of the expected policy and implementation. MEAL-215 remains
in progress and PR #45 remains in Draft.

## Re-review results — 10 December 2026

| Run | Result |
| --- | --- |
| Windows targeted backend suite against local PostgreSQL | **23 passed, 1 warning in 6.89s** across JWT, applicant access, and single-account tests. |
| Windows Selenium/Swagger suite against `meal_connect_test` | **10 passed, 0 failures, 0 errors, 0 skipped** across registration, authentication, and verification. Maven reported `BUILD SUCCESS`. |
| Full backend regression after synchronization with `develop` (`d53d289`) | **635 passed, 2 warnings** with the dedicated MEAL-85 migration databases configured. All three MEAL-85 cases passed. |
| Angular regression | **134 passed across 5 suites** covering login, registration, registration API, navigation access, and account-context API. |
| Live Angular draft resume | **2 passed**. Fresh browser sessions restored the Business and NGO drafts and their previously uploaded registration certificates. |
| Live interrupted upload and retry | **2 passed**. Business and NGO drafts retained their existing documents after interruption. The retry saved one complete document on each original draft. |
| Shared Selenium environment guard | Java test sources compiled and the local QA guard passed standalone checks. |

The Windows targeted run reported a Starlette `TestClient` deprecation
warning. These are local test results. The live Selenium run exercised
Swagger and the backend APIs. The live draft-resume run exercised Angular
against the backend.

## Live draft resume and interrupted upload evidence

The tests used synthetic Business and NGO accounts on a disposable local
PostgreSQL 16 database named `meal_connect_test`, migrated to revision
`57cacefc56a2`. FastAPI listened on `127.0.0.1:8000`. Angular listened on
`127.0.0.1:4200` and used its configured API proxy. Chromium provided a
fresh browser context for each account.

### Draft resume

For each account type, a draft application and registration certificate were
saved through the local API. In a new Chromium context, the applicant signed
in through Angular and selected **Continue application**. The registration
flow opened **Verification Documents** and displayed the previously uploaded
certificate. Both account types passed.

### Interrupted upload and retry

For each account type, a second document upload was interrupted before the
request body completed. The application remained in draft status, the
original certificate was still present, and the database held no partial
document metadata or file-content records. Retrying with the complete file
added exactly one document metadata record and one file-content record to the
same draft. Both account types passed.

The disposable test services were stopped after the run.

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
| `test_meal215_applicant_access.py` | 8 passed |
| Backend regression on 27 November 2026 | 412 passed, 3 skipped, 10 warnings |
| PostgreSQL single-account checks on 27 November 2026 | 3 passed |
| Selenium/TestNG on 27 November 2026 | 10 passed and Maven `BUILD SUCCESS` |
| `git diff --check` during the historical QA runs | Passed |

The three MEAL-85 migration skips belong to the historical runs. The
dedicated migration databases were configured for the 10 December full
regression, and all three cases passed.

### Automated coverage

The JWT tests use real signed tokens and the application authentication
dependencies through a test-only route. User lookup is isolated using
`FakeDB`.

The applicant access tests use the application's login, application-status,
and donation endpoints against PostgreSQL. They override the database
dependency and seed pending and rejected organizations directly. The Admin
decision workflow has separate coverage in the Selenium verification flow.

The tests cover Business and NGO applicants, pending and rejected
organizations, invited and active memberships, successful login, and
application status lookup for the account owner. They assert `403 FORBIDDEN`
for selected protected operations and check responses for password,
password hash, and token exposure.

## Manual API results

| ID | Scenario | Actual result | Status |
| --- | --- | --- | --- |
| MAN-01 | Invalid email and short password | `422 VALIDATION_ERROR`. Email and password field errors returned without echoing submitted values. | PASS |
| MAN-02 | Client supplies `role=admin` | `422`. The schema rejects the extra `role` field. | PASS |
| MAN-03 | Public `account_type=volunteer` | `422`. The API accepts `business` and `ngo` account types. | PASS |
| MAN-04 | Valid NGO registration | `201`. User `311` received the server-assigned `ngo_staff` role. The response excludes the password and hash. | PASS |
| MAN-05 | Repeat NGO registration email | `409 ALREADY_EXISTS`. | PASS |
| MAN-06 | Valid NGO login | `200`. The response contains `access_token`, `token_type`, `expires_in`, and `user`. | PASS |
| MAN-07 | Anonymous donation browsing | `401 AUTH_REQUIRED`. | PASS |
| MAN-08 | NGO without organization membership browses donations | `403 FORBIDDEN`. The account lacks a valid membership. | PASS |
| MAN-09 | Incorrect login password | `401 INVALID_CREDENTIALS`. The response excludes the password and token. | PASS |
| MAN-10 | Valid Business registration | `201`. User `312` received the server-assigned `business_staff` role. The response excludes the password and hash. | PASS |
| MAN-11 | Valid Business login | `200`. The response identifies the Business user with the `business_staff` role. | PASS |
| MAN-12 | Business reads its applications before creating a draft | `200`. The data list is empty. | PASS |
| MAN-13 | Business creates a Restaurant draft | `201`. Application and organization ID `182` returned with status `draft`. | PASS |
| MAN-14 | Submit draft without required documents | `422`. A registration certificate, trade licence, and food premises certificate are required. | PASS |
| MAN-15 | Inspect draft after failed submission | `200`. Application `182` remains a draft and retains its original details. | PASS |
| MAN-16 | Same account creates another application with a different registration number | `409 ALREADY_EXISTS`. The account already has an application. | PASS |
| MAN-17 | NGO attempts to submit Business application `182` | `404 NOT_FOUND`. | PASS |
| MAN-18 | NGO retrieves its own applications | `200`. The NGO receives an empty list and cannot see Business application `182`. | PASS |
| MAN-19 | Public `account_type=admin` | `422`. The schema rejects the value with `literal_error`. | PASS |
| MAN-20 | Registration without `last_name` | `422`. The schema identifies `last_name` as missing. | PASS |
| MAN-21 | Short password with otherwise valid fields | `422`. The schema returns `string_too_short` without echoing the password. | PASS |
| MAN-22 | Invalid email with otherwise valid fields | `422`. The schema returns `value_error` without echoing the password. | PASS |

MAN-16 covers one application per applicant. The one-account-per-organization
constraint has dedicated PostgreSQL tests. The manual table records API-level
checks. The separate live browser run records Angular draft-resume coverage.

## Local configuration observations

- Valid login returned `503 AUTH_UNAVAILABLE` when the local JWT signing
  configuration was unavailable or invalid.
- After setting a randomly generated session-only `SECRET_KEY` and restarting
  the backend, valid login returned `200`.
- Malformed Authorization headers returned `401`.
- Keep passwords, database connection strings, signing keys, and complete
  access tokens out of committed evidence, Jira comments, and PR comments.

## API documentation findings

### DOC-01 — Validation response schema mismatch

The tested `422` responses used `error.code`, `error.message`, and
`error.fields`. Swagger displayed the default `detail` example with `input`
and `ctx`. The tested runtime responses excluded the submitted password.

### DOC-02 — Error responses missing from OpenAPI

Swagger marked observed `401`, `403`, `404`, `409`, and `503` responses as
undocumented on the tested operations. Record these findings in Jira and
coordinate the documented response schemas with the API documentation owner.

## Reproduce the tests

### Targeted and full backend suites

Run the targeted suite from `backend` with the migrated local
`meal_connect_test` database configured.

```text
python -m pytest -q tests/test_meal215_applicant_access.py tests/test_meal215_jwt_http.py tests/test_meal215_single_account.py
```

For the full regression, configure the two disposable MEAL-85 migration
databases with their required revisions and fixtures, then run the full suite
from `backend`.

```text
python -m pytest -q
```

### Selenium through Swagger

Verify that the running backend uses the migrated `meal_connect_test`
database. Run these three classes from `qa/selenium`.

```text
mvn -Dqa.test.database=meal_connect_test -Dtest=SwaggerRegistrationTest,SwaggerAuthenticationFlowTest,SwaggerVerificationFlowTest test
```

Set `-Dqa.admin.file=<private-config-path>` if the QA Admin JSON is outside
`qa/selenium`. The three classes use `SwaggerQaEnvironment` to require
explicit test-database opt-in and a loopback Swagger URL. The guard checks
the page URL before the tests enter credentials. The Maven flag records
the operator's database verification.

### Angular regression

Run from `frontend`.

```text
npm test -- --watch=false --include=src/app/features/auth/register/register.spec.ts --include=src/app/features/auth/login/login.spec.ts --include=src/app/features/auth/services/registration-api.spec.ts --include=src/app/core/guards/navigation-access.guard.spec.ts --include=src/app/core/services/account-context-api.spec.ts
```

For the live check, start the local test backend on port `8000` and the
Angular dev server on port `4200`. For each account type, create a draft with
a saved registration certificate. Interrupt a second upload before the
request completes. Verify that the draft and saved certificate remain and
that no incomplete metadata or file content was stored. Retry with the
complete file and verify that exactly one new document was saved. In a fresh
browser session, sign in through Angular and use **Continue application**
to confirm the original draft and saved documents are restored.

## Test data, credentials, and evidence

The original manual run recorded these synthetic fixtures:

- NGO account `qa.meal215.ngo01@example.com`, user `311`.
- Business account `qa.meal215.business01@example.com`, user `312`.
- Business application and organization `182`, recorded as a draft.

Provision test-only Admin credentials with `backend/prepare_meal215_qa.py`.
The helper creates the config file with owner-only permissions on POSIX.
On Windows, keep the config in a private user folder. Keep `qa-admin.json`
out of source control and attachments.

Use a disposable local test database for live runs. Preserve sanitized
evidence before retiring the database. On a shared QA database, coordinate
cleanup with its owner and target only the synthetic records created by
the relevant run, including their dependent documents.

Registration evidence records scenario names and statuses. Authentication
and verification evidence retain sanitized response excerpts and mask
credential fields in browser diagnostics. Use `target/surefire-reports`
for Maven results and `target/test-evidence` for the run evidence. Record
the tested commit SHA alongside any evidence shared for re-review.

## Acceptance criteria status

| Requirement | Status |
| --- | --- |
| Registration, login, JWT, and applicant access | Covered by the targeted backend tests, Windows Selenium run, and recorded manual API checks. |
| Organization verification | Selenium covered Business and NGO submission, rejection, correction and resubmission, Admin approval, and role-specific access. |
| MEAL-85 migrations | All three opt-in cases passed against dedicated PostgreSQL migration databases. |
| Angular draft resume | Live browser checks passed for Business and NGO. The regression suites also passed. |
| Interrupted upload and retry | Live checks passed for Business and NGO. Incomplete uploads left no partial records, and retries saved complete documents. |
| Authentication rate limiting | Open. A login rate limiter was not found in the reviewed backend code. Confirm the intended policy and implementation, or obtain an agreed deferral. |
| Broader Angular routes and remaining access boundaries | This run verified the tested draft-resume and access scenarios. Map any additional required routes and access boundaries to evidence or agreed follow-up work before closing them. |

Keep PR #45 in Draft while reviewers confirm the remaining scope or agree
to defer it. The results above are local QA evidence.