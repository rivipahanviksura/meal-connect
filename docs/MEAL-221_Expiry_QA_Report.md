# MEAL-221 — Donation expiry verification

## QA status

The donation discovery and shared expiry guard checks passed. HTTP
request-creation deadline enforcement and concurrent request checks remain
blocked on the request-creation API. PR #46 remains in Draft.

## Verified scope

The six PostgreSQL cases cover available and partially allocated donations
just before, exactly at, and after the pickup deadline. They verify that:

- Before the deadline, an eligible donation appears in NGO browse and detail.
- At and after the deadline, browse excludes the donation and detail returns `404`.
- Browse pagination totals exclude expired donations.
- The shared expiry guard rejects actions at and after the deadline.
- Reading an expired listing preserves its persisted donation status.

The tests use a dedicated local PostgreSQL database. Fixture records are
isolated in a transaction and rolled back after each case.

## Test results

| Run | Result |
| --- | --- |
| Original run at `a4d777c` | 6 targeted tests passed. Full backend regression reported 407 passed and 3 MEAL-85 skips. |
| PostgreSQL opt-in verification after synchronizing with `develop` (`d53d289`) | 6 tests passed with the opt-in URL configured. All 6 skipped with the opt-in URL unset. |
| Windows targeted rerun on 10 December 2026 | **6 passed, 1 warning in 4.15s** against local `meal_connect_test`. |
| Full backend regression on the synchronized MEAL-221 changes | **618 passed, 2 warnings** against local PostgreSQL. |

The Windows targeted run reported a Starlette `TestClient` deprecation
warning. The targeted and full regression runs completed without failures.

## Reproduce the targeted tests

Use a migrated local PostgreSQL database named `meal_connect_test`. Set
`MEAL221_TEST_DATABASE_URL` to the connection string for that database.
Run this command from `backend`:

```text
python -m pytest -q tests/test_meal221_expiry_postgresql.py
```

When the opt-in variable is unset, the six cases skip. When it is set, the
URL must point to a loopback PostgreSQL instance, and the live connection
must report `meal_connect_test`. Record the tested commit SHA and the
pass, fail, and skip totals for future reruns.

## Review dependencies

- **Request-creation deadline enforcement remains blocked.** The synchronized
  backend router does not register the request-creation endpoint. Once it is
  available, verify that requests at and after the deadline return
  `409 DONATION_EXPIRED` and persist no request record. Include transaction
  and concurrent-operation coverage. [API contract](API_ENDPOINTS.md#45-ngo-requests-and-business-approval) · [Backend router](../backend/app/api/router.py)
- **Shared test ownership needs agreement.** PR #48 contains the same original
  expiry test file. The proposed approach is for PR #46 to carry the shared
  tests and PR #48 to retain its MEAL-112 report and any unique coverage.
  Agree on the merge order before removing overlapping tests.
  [PR #48](https://github.com/rivipahanviksura/meal-connect/pull/48)
- **Partial merge requires reviewer agreement.** The verified scope covers
  discovery and the shared expiry guard. Keep MEAL-221 open for the remaining
  HTTP and transaction acceptance criteria.
  [PR #46 review feedback](https://github.com/rivipahanviksura/meal-connect/pull/46#issuecomment-7512491851)