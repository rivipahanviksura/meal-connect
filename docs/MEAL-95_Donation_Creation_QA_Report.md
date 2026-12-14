# MEAL-95 — Donation creation QA

## Re-review results

| Run | Result |
| --- | --- |
| Original targeted PostgreSQL run at `f770227` | 31 passed. |
| Targeted rerun after synchronization with `develop` | **35 passed** on local PostgreSQL. |
| Full backend regression | **644 passed, 3 skipped, 2 warnings**. The three MEAL-85 cases require two separate migration databases. |

These runs used a disposable local PostgreSQL database migrated to the current
schema. The source of application behavior is the real create route with a
test database dependency and signed test credentials.

## Acceptance coverage

| Area | Evidence |
| --- | --- |
| Required and invalid input | HTTP cases cover missing fields, blank values, quantity limits and precision, title length, invalid or timezone-naive dates, elapsed deadlines, and a client-supplied allocation field. |
| Access and ownership | HTTP cases cover anonymous users, NGO accounts, unverified Business accounts, inactive accounts, and attempts to set another organization's ID. Existing account-context PostgreSQL tests also cover missing, removed and disallowed memberships. |
| No records on rejection | Each test checks for changes by its unique title marker, synthetic organization IDs and synthetic creator IDs. Fixture changes roll back. |
| Successful creation | The current API creates a `draft` when status is omitted and accepts an explicit future `available` listing. Tests assert the persisted status, initial quantity, creator and organization. |
| Draft publishing | MEAL-226 has separate publish tests. This PR verifies draft creation before publishing. |
| Additional timestamp checks | Existing schema and API suites cover prepared-time order and timezone handling. Validation of extreme values during UTC conversion remains a follow-up. |

## Reproduction

Migrate a disposable loopback PostgreSQL database named
`meal_connect_test`, set `MEAL95_TEST_DATABASE_URL`, and run from `backend`.

```text
python -m pytest -q tests/test_meal95_creation_postgresql.py
python -m pytest -q
```

Set `DATABASE_URL` and the local test signing configuration for the full
backend suite. The focused cases skip without the opt-in variable and verify
the database name on the live connection before writing. Record the tested
commit SHA and sanitized results for re-review. Angular UI tests are tracked
separately. [MEAL-95 review](https://github.com/rivipahanviksura/meal-connect/pull/49#issuecomment-7512980182)
