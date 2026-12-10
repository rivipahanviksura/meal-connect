# MEAL-215 — Authentication QA Report

## Original QA environment — 26 November 2026

- Branch `feature/MEAL-215-authentication-qa`
- Python 3.13.5
- Local PostgreSQL database `meal_connect_test`
- Alembic revision `57cacefc56a2`
- Local API `http://127.0.0.1:8001`
- Manual testing tool Swagger UI

## Original automated results

| Run | Result |
| --- | --- |
| Backend baseline | 389 passed, 3 skipped, 10 warnings |
| Backend after adding MEAL-215 tests | 409 passed, 3 skipped, 10 warnings |
| `test_meal215_jwt_http.py` | 12 passed |
| `test_meal215_applicant_access.py` | 8 passed |
| `git diff --check` | Passed |

### Automated coverage

The JWT tests use real signed tokens and the application authentication
dependencies through a test-only route. User lookup is isolated using `FakeDB`.

The applicant access tests use the application's login, application-status,
and donation endpoints against PostgreSQL. They override the database
dependency and seed pending and rejected organizations directly. The Admin
decision workflow is covered separately by the Selenium verification flow.

The applicant access matrix covers:

- Business and NGO applicants.
- Pending and rejected organizations.
- Invited and active memberships.
- Successful login and application status lookup for the account owner.
- HTTP `403 FORBIDDEN` for the selected protected operation.
- Response envelopes checked for password, password hash, and token exposure.

### Originally skipped migration tests

The original backend run skipped three tests in
`test_meal85_postgres_integration.py`. The suite requires dedicated migration
databases configured through `MEAL85_TEST_DATABASE_URL` and
`MEAL85_UPGRADE_TEST_DATABASE_URL`. All three cases passed in the
10 December full backend regression.

## Manual API results

| ID | Scenario | Actual result | Status |
| --- | --- | --- | --- |
| MAN-01 | Invalid email and short password | `422 VALIDATION_ERROR`. Email and password field errors returned without echoing submitted values. | PASS |
| MAN-02 | Client supplies `role=admin` | `422`. The schema rejects the extra `role` field. | PASS |
| MAN-03 | Public `account_type=volunteer` | `422`. The API accepts `business` and `ngo` account types. | PASS |
| MAN-04 | Valid NGO registration | `201`. User 311 received the server-assigned `ngo_staff` role. The response excludes the password and hash. | PASS |
| MAN-05 | Repeat NGO registration email | `409 ALREADY_EXISTS`. | PASS |
| MAN-06 | Valid NGO login | `200`. The response contains `access_token`, `token_type`, `expires_in`, and `user`. | PASS |
| MAN-07 | Anonymous donation browsing | `401 AUTH_REQUIRED`. | PASS |
| MAN-08 | NGO without an organization membership browses donations | `403 FORBIDDEN`. The account lacks a valid membership. | PASS |
| MAN-09 | Incorrect login password | `401 INVALID_CREDENTIALS`. The response excludes the password and token. | PASS |
| MAN-10 | Valid Business registration | `201`. User 312 received the server-assigned `business_staff` role. The response excludes the password and hash. | PASS |
| MAN-11 | Valid Business login | `200`. The response identifies the Business user with the `business_staff` role. | PASS |
| MAN-12 | Business reads its applications before creating a draft | `200`. The data list is empty. | PASS |
| MAN-13 | Business creates a Restaurant draft | `201`. Application and organization ID `182` returned with status `draft`. | PASS |
| MAN-14 | Submit draft without required documents | `422`. Registration certificate, trade licence, and food premises certificate are required. | PASS |
| MAN-15 | Inspect draft after failed submission | `200`. Application `182` remains a draft and retains its original details. | PASS |
| MAN-16 | Same account creates another application with a different registration number | `409 ALREADY_EXISTS`. The account already has an application. | PASS |
| MAN-17 | NGO attempts to submit Business application `182` | `404 NOT_FOUND`. | PASS |
| MAN-18 | NGO retrieves its own applications | `200`. The NGO receives an empty list and cannot see Business application `182`. | PASS |
| MAN-19 | Public `account_type=admin` | `422`. The schema rejects the value with `literal_error`. | PASS |
| MAN-20 | Registration without `last_name` | `422`. The schema identifies `last_name` as missing. | PASS |
| MAN-21 | Short password with otherwise valid fields | `422`. The schema returns `string_too_short` without echoing the password. | PASS |
| MAN-22 | Invalid email with otherwise valid fields | `422`. The schema returns `value_error` without echoing the password. | PASS |

These manual results cover the tested API scenarios. Angular browser flows
and remaining role and ownership boundaries require separate verification.
MAN-16 covers one application per applicant. The one-account-per-organization
constraint also has dedicated PostgreSQL tests.

## Local configuration observations

- The initial valid login returned `503 AUTH_UNAVAILABLE` while the local JWT
  signing configuration was unavailable or invalid.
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
undocumented on the tested operations. Record the findings in Jira and
coordinate the documented response schemas with the API documentation owner.

## Historical QA results — 27 November 2026

- Backend regression reported **412 passed, 3 skipped, 10 warnings**.
- All three PostgreSQL single-account checks passed.
- Selenium/TestNG reported **10 passed** and Maven reported `BUILD SUCCESS`.
- `git diff --check` passed.

This run covered registration, login, account restrictions, organization
ownership, document submission, rejection, correction and resubmission,
Admin approval, and role-specific access. The three migration skips belong
to this historical run.

## Re-review results — 10 December 2026

| Run | Result |
| --- | --- |
| Windows targeted backend suite against local PostgreSQL | **23 passed, 1 warning in 6.89s** across JWT, applicant access, and single-account tests. |
| Windows Selenium/Swagger suite against `meal_connect_test` | **10 passed, 0 failures, 0 errors, 0 skipped** across registration, authentication, and verification. Maven reported `BUILD SUCCESS`. |
| Full backend regression after synchronizing with `develop` (`d53d289`) | **635 passed, 2 warnings** with the dedicated MEAL-85 migration databases configured. All three MEAL-85 cases passed. |
| Shared Selenium environment guard | Java test sources compiled and the local QA guard passed standalone checks. |

The Windows targeted run reported a Starlette `TestClient` deprecation
warning. These are local test results. The live Selenium run exercised
Swagger and the backend APIs.

## Reproduce the tests

Run the targeted backend suite from `backend` with the migrated local
`meal_connect_test` database configured.

```text
python -m pytest -q tests/test_meal215_applicant_access.py tests/test_meal215_jwt_http.py tests/test_meal215_single_account.py
```

To reproduce the full backend regression, configure the two disposable
MEAL-85 migration databases with their required revisions and fixtures,
then run the full suite from `backend`.

```text
python -m pytest -q
```

Before running Selenium, verify that the backend uses the migrated
`meal_connect_test` database and start it locally. Run the three classes
from `qa/selenium`.

```text
mvn -Dqa.test.database=meal_connect_test -Dtest=SwaggerRegistrationTest,SwaggerAuthenticationFlowTest,SwaggerVerificationFlowTest test
```

Use `-Dqa.admin.file=<private-config-path>` if the QA Admin JSON is outside
`qa/selenium`. The three classes use `SwaggerQaEnvironment` to require
explicit test-database opt-in and a loopback Swagger URL. The guard checks
the page URL before the tests enter credentials. The Maven flag records
the operator's database verification.

## Test data, credentials, and evidence

The original manual run recorded these synthetic fixtures:

- NGO account `qa.meal215.ngo01@example.com`, user `311`.
- Business account `qa.meal215.business01@example.com`, user `312`.
- Business application and organization `182`, recorded as a draft.

Provision test-only Admin credentials with `backend/prepare_meal215_qa.py`.
The helper creates the config with owner-only permissions on POSIX. On
Windows, keep the config in a private user folder. Keep `qa-admin.json` out
of source control and evidence attachments.

Use a disposable local test database for live Selenium runs. Preserve
sanitized evidence before retiring that database. For a shared QA database,
coordinate cleanup with its owner and target the specific synthetic account,
organization, application, and related document records from the run.

Registration evidence records scenario names and statuses. Authentication
and verification evidence retain sanitized response excerpts and mask
credential fields in browser diagnostics. Use `target/surefire-reports`
for Maven results and `target/test-evidence` for the run evidence. Record
the tested commit SHA with the evidence before requesting re-review.

## Acceptance criteria status

| Requirement | Status |
| --- | --- |
| Registration, login, JWT, and applicant access | Covered by the targeted backend tests, Windows Selenium run, and recorded manual API checks. |
| Organization verification | Selenium covered Business and NGO submission, rejection, correction and resubmission, Admin approval, and role-specific access. |
| MEAL-85 PostgreSQL migrations | All three opt-in cases passed against dedicated migration databases. |
| Angular browser integration | MEAL-82 and MEAL-227 provide related unit-level coverage. The integrated Angular browser run remains open. |
| Authentication rate limiting | Open. Confirm the intended limits and implementation before recording a result or agreed deferral. |
| Interrupted upload and onboarding resume | Open. Invalid uploads and failed-submission persistence have coverage. Actual interruption and resume require separate verification. |
| Remaining disabled-account and cross-organization privacy scenarios | Existing checks cover selected cases. Map the remaining acceptance cases to evidence or agreed follow-up work. |

MEAL-215 remains **In Progress** and PR #45 remains **Draft** while the
remaining cases are verified or formally deferred.