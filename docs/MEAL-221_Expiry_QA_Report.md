# MEAL-221 — Donation expiry verification

## QA status

Donation discovery and shared expiry guard checks passed. HTTP deadline
enforcement in donation-request creation, verification that rejected requests
leave no database record, and concurrent request checks remain blocked on the
NGO request-creation endpoint. PR #46 remains in Draft pending reviewer
agreement on the discovery and guard scope.

## Verified scope

The six PostgreSQL cases cover available and partially allocated donations
just before, exactly at, and just after the pickup deadline.

| Scenario | NGO discovery | Shared expiry guard |
| --- | --- | --- |
| One microsecond before the deadline | Browse includes the eligible donation and detail returns `200`. | Allows the operation. |
| Exactly at the deadline | Browse excludes the donation and detail returns `404 NOT_FOUND`. | Rejects the operation. |
| One microsecond after the deadline | Browse excludes the donation and detail returns `404 NOT_FOUND`. | Rejects the operation. |

The tests also verify that browse pagination totals exclude expired donations
and that discovery preserves the stored donation status. They use a dedicated
PostgreSQL test database and roll back fixtures after each case.

The expiry guard assertions call the shared service directly. Separate
deadline-contract tests verify the error response envelopes in a test
application.

## Re-review — 14 December 2026

Local integration merged PR head `33f540a` with `develop` at `a319965`
in `484810c`, then tested the changes in this update. The OpenAPI schema for
that integration did not register the documented NGO request-creation route,
`POST /api/v1/donations/{donation_id}/requests`.

| Run | Result |
| --- | --- |
| Focused checks in the local integration workspace | **8 passed, 2 warnings**. Six PostgreSQL cases cover discovery and the shared guard. Two cases verify deadline response envelopes in a test application. |
| Focused checks on Windows | **8 passed, 1 warning in 6.91s**. The warning was the Starlette `TestClient` deprecation. |
| Shared PostgreSQL suite without the opt-in variable | **6 skipped**, as expected. |
| Full backend regression in the local integration workspace | **1,072 passed, 2 warnings**, including all three MEAL-85 migration checks. |
| GitHub Actions | The first hosted run failed during fixture setup because PostgreSQL reported its Docker bridge address. The workflow now binds PostgreSQL directly to runner loopback. The hosted rerun is pending. |

## Earlier test results

| Run | Result |
| --- | --- |
| Original run at `a4d777c` | 6 targeted tests passed. The full backend regression reported 407 passed and 3 MEAL-85 skips. |
| PostgreSQL opt-in checks after synchronization with `develop` at `d53d289` | All 6 cases passed with the opt-in URL configured and skipped when it was unset. |
| Windows targeted rerun on 10 December 2026 | **6 passed, 1 warning in 4.15s** against local `meal_connect_test`. |
| Earlier full backend regression on the synchronized MEAL-221 changes | **618 passed, 2 warnings** against local PostgreSQL. |

## PostgreSQL checks in CI

The [MEAL-221 PostgreSQL expiry workflow](../.github/workflows/meal221-expiry.yml)
runs for pull requests targeting `develop` that change backend files or the
workflow. It starts a disposable PostgreSQL 16 container with host networking
and binds PostgreSQL to `127.0.0.1` on the Linux runner. It applies the Alembic
migrations and runs both test files with the database opt-in enabled. The
fixture continues to verify the live database name and loopback address. Record
the hosted result with the final PR commit SHA.

## Reproduce the tests

Use a migrated local PostgreSQL database named `meal_connect_test`. Set
`MEAL221_TEST_DATABASE_URL` to its loopback connection URL. Run from `backend`.

```text
python -m pytest -q tests/test_meal221_expiry_postgresql.py tests/test_deadline_error_contract.py
```

The six PostgreSQL cases skip when the opt-in variable is unset. When it is
set, the fixture checks that the live connection reports `meal_connect_test`
and a loopback server address before inserting any test records.

For the full regression, configure the application database, local signing key,
and the two disposable MEAL-85 migration databases described in
[test_meal85_postgres_integration.py](../backend/tests/test_meal85_postgres_integration.py).
Then run from `backend`.

```text
python -m pytest -q
```

## Review dependencies

- **Request-creation deadline enforcement.** Once the endpoint is available,
  verify that requests at and after the deadline return `409 DONATION_EXPIRED`
  and that the database contains no rejected request record. Verify the guard
  inside the request transaction, including relevant concurrent operations.
  Coordinate this work with the request-creation implementation owner.
  [API contract](API_ENDPOINTS.md#45-ngo-requests-and-business-approval) · [Backend router](../backend/app/api/router.py)
- **Shared test ownership.** The proposed merge order is for PR #46 to carry
  the shared expiry test and PR #48 to preserve the MEAL-112 report and any
  unique coverage. A local merge rehearsal retained the PR #46 test and
  left only the MEAL-112 report in the PR #48 diff. Reviewer agreement on the
  merge order is pending.
  [PR #48](https://github.com/rivipahanviksura/meal-connect/pull/48)
- **Partial merge.** Keep PR #46 in Draft until the reviewer agrees on the
  discovery and guard scope and the hosted checks are verified. Keep MEAL-221
  open for the request-creation, transaction, and concurrency criteria.
  [PR #46 review feedback](https://github.com/rivipahanviksura/meal-connect/pull/46#issuecomment-7512491851)