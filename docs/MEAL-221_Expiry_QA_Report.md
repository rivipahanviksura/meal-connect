# MEAL-221 — Donation expiry verification

## Verified scope

The six PostgreSQL cases cover available and partially allocated donations
before, at, and after the pickup deadline. They verify NGO browse visibility,
donation detail responses, pagination totals, the shared expiry guard, and
preservation of the persisted listing status.

The tests run against a dedicated local `meal_connect_test` database. Test
records are isolated in a transaction and rolled back after each case.

## Local test results

| Run | Result |
| --- | --- |
| Original run at `a4d777c` | 6 targeted tests passed. Full backend regression reported 407 passed and 3 MEAL-85 skips. |
| Re-review run after synchronizing with `develop` (`d53d289`) | 6 cases passed on PostgreSQL 16 with the opt-in URL. All 6 skipped when the opt-in URL was unset. |
| Windows rerun on 10 December 2026 | **6 passed, 1 warning in 4.15s** using local `meal_connect_test`. |

The Windows run reported a Starlette `TestClient` deprecation warning. The
targeted expiry run completed successfully.

## Reproduce the tests

Use a migrated local PostgreSQL database named `meal_connect_test`. Set
`MEAL221_TEST_DATABASE_URL` to its PostgreSQL connection string, then run the
following from `backend`.

```text
python -m pytest -q tests/test_meal221_expiry_postgresql.py
```

The six cases skip when `MEAL221_TEST_DATABASE_URL` is unset. When it is set,
the URL must point to a local PostgreSQL instance, and the live connection
must report `meal_connect_test`. Record the tested commit SHA and the
pass, fail, and skip totals for future reruns.

## Review dependencies

- **Request creation and deadline enforcement are blocked** on the live
  [request-creation API](API_ENDPOINTS.md#45-ngo-requests-and-business-approval).
  The synchronized [router](../backend/app/api/router.py) does not register
  that operation. Once the API is available, verify that requests submitted
  at or after the pickup deadline return `409 DONATION_EXPIRED` and that no
  request record is persisted. Include transaction and concurrent-operation
  coverage.
- [PR #48](https://github.com/rivipahanviksura/meal-connect/pull/48) contains
  the same original expiry test file. The proposed merge order is for PR #46
  to carry the shared tests and PR #48 to retain its MEAL-112 report and
  unique coverage. Confirm ownership and merge order with the reviewers
  before removing shared coverage from either branch.
- A partial merge for discovery and expiry-guard QA requires reviewer
  agreement. The HTTP request-creation and transaction acceptance criteria
  remain open.