# MEAL-106 — Donation Filtering and Boundary-Value QA

## PR #50 re-review — 14 December 2026

The review changes were tested on PR head `8f7c57d` integrated locally with
`develop` at `a319965`. The local integration merge was `f3470ce`. This base
includes the [MEAL-224 backend filtering change](https://github.com/rivipahanviksura/meal-connect/pull/34).

## Acceptance criteria

| Criterion | Evidence |
| --- | --- |
| Combined API filters | PostgreSQL-backed HTTP tests verify that city, category, minimum remaining quantity, `available_before`, and `pickup_deadline_before` are applied together. City and category matching are case-insensitive. A donation that matches the other filters is excluded when its pickup deadline exceeds the cutoff. |
| Remaining quantity | The minimum is inclusive and applies to the stock remaining after allocations. |
| Availability and pickup deadline boundaries | Both cutoff tests cover just before, exactly at, and just after the fixture timestamp. Equivalent UTC and Sri Lanka timestamps return the same donation. A pickup deadline exactly at the cutoff is included. |
| Empty results and pagination | Empty results return zero total items and pages. Deadline-filtered results preserve sort order and page boundaries. Tightening the cutoff updates both item and page totals. |
| API filter reset | Removing optional query parameters restores eligible test donations in the same order and keeps hidden test donations excluded. The test reads all result pages and tolerates unrelated records in the test database. |
| PostgreSQL isolation | The tests use synthetic accounts and donations, signed bearer tokens, and a fixed clock. A repeatable-read transaction isolates each test and rolls back the fixtures. Before writing any fixtures, the test verifies the live database name and loopback server address. |
| Angular Reset and filter state | Browser verification remains pending under MEAL-104. It should confirm that Reset clears the controls and reloads results using the default query. |

## Test results

| Run | Result |
| --- | --- |
| Focused PostgreSQL HTTP tests in the integration workspace | **22 passed, 2 warnings** in 2.39s. |
| Focused PostgreSQL HTTP tests on Windows | **22 passed, 1 warning** in 12.14s. |
| Focused suite with the opt-in variable unset | **22 skipped, 2 warnings**. |
| Database guard | Rejected a configured URL pointing to a different local database. |
| Full backend regression in the integration workspace | **1,088 passed, 2 warnings** in 23.46s, including all three MEAL-85 migration checks. |

The Windows warning was the Starlette `TestClient` deprecation warning. The
integration workspace also reported dependency deprecation warnings.

## Reproduce the tests

Migrate a dedicated local PostgreSQL database named `meal_connect_test`. Set
`MEAL106_TEST_DATABASE_URL` to its loopback PostgreSQL connection URL.
Run the focused suite from `backend`.

```text
python -m pytest -q tests/test_meal106_filtering_postgresql.py
```

The focused suite skips when `MEAL106_TEST_DATABASE_URL` is unset. It runs
through FastAPI's test client and does not require a separate API server.

For the full regression, configure `DATABASE_URL` for the same dedicated
database, set a local JWT signing key, and configure the two disposable
MEAL-85 migration databases as described in
[test_meal85_postgres_integration.py](../backend/tests/test_meal85_postgres_integration.py).

```text
python -m pytest -q
```

## Review status

The backend filtering checks and regression are complete for the tested
integration. Record the final PR head SHA with the results when posting the
update. Keep PR #50 in Draft while the remaining review and MEAL-104 browser
verification are coordinated.

[PR #50 review comment](https://github.com/rivipahanviksura/meal-connect/pull/50#issuecomment-7317721512)