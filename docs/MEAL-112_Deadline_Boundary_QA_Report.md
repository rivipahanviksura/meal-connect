# MEAL-112 — Deadline boundary QA

Original QA date: 27 November 2026  
Integration review: 18 December 2026  
Branch: `feature/MEAL-112-deadline-boundary-qa`  
Shared coverage: [MEAL-221 / PR #46](https://github.com/rivipahanviksura/meal-connect/pull/46)

## Requirement

Verify the just-before, exact-deadline and just-after pickup deadline scenarios
against the documented rule:

```text
available_from <= now < pickup_deadline
```

The pickup deadline is exclusive; the availability start is inclusive.
Other eligibility requirements (status, remaining quantity, and NGO access)
still apply.

## Coverage

The canonical [MEAL-221 PostgreSQL suite](../backend/tests/test_meal221_expiry_postgresql.py)
covers each boundary for both available and partially allocated donations.
The original six cases are retained via the merged PR #46; no duplicate
implementation is added by MEAL-112.

| Scenario | NGO discovery (real API) | Shared expiry guard (direct service call) |
| --- | --- | --- |
| One microsecond before deadline | Eligible donation appears in browse and detail returns `200`. | Allows operation. |
| Exactly at deadline | Donation excluded from browse; detail returns `404 NOT_FOUND`. | Raises `DonationExpiredError`. |
| One microsecond after deadline | Donation excluded from browse; detail returns `404 NOT_FOUND`. | Raises `DonationExpiredError`. |

The discovery checks also assert pagination totals and preservation of the stored
donation status. They do not create a donation request.

| Test level | Existing source | What it verifies |
| --- | --- | --- |
| PostgreSQL discovery and direct expiry guard | [test_meal221_expiry_postgresql.py](../backend/tests/test_meal221_expiry_postgresql.py) | Six combined cases using authenticated browse/detail HTTP requests and direct guard calls. |
| Unit boundary coverage | [test_donation_availability.py](../backend/tests/test_donation_availability.py) | Exclusive deadline, inclusive availability start, remaining quantity, status, timezone equivalence and DST. |
| Timezone unit coverage | [test_timezone_rules.py](../backend/tests/test_timezone_rules.py) | UTC/Sri Lanka conversion and rejection of naive datetimes. |
| HTTP error-envelope contract | [test_deadline_error_contract.py](../backend/tests/test_deadline_error_contract.py) | `422 VALIDATION_ERROR` and `409 DONATION_EXPIRED` from a test application, not the request-creation endpoint. |
| Request-creation HTTP integration | Pending dependent endpoint | Requires real request creation, rejection and persistence assertions. |

## Consolidation and isolation

PR #46 was merged before synchronization of PR #48 with develop
(`d69ec87`). The MEAL-112 report is the unique contribution; all original
boundary cases already exist in the shared suite. The canonical fixture is
retained unchanged, including its dedicated `MEAL221_TEST_DATABASE_URL`
opt-in, URL validation, verification of the connected database name and
loopback server address, separate engine, and outer transaction rollback
with session savepoints. Do not point the tests at a production database.

## Verification

Historical results from the original MEAL-112 local run (not new CI results):

- Targeted checks: 36 passed, 1 warning.
- Full backend regression: 407 passed, 3 skipped, 19 warnings.
- Pytest exit code: 0; the three MEAL-85 migration checks were opt-in skips.

The [shared focused workflow](../.github/workflows/meal221-expiry.yml)
and [full backend workflow](../.github/workflows/backend-regression.yml)
run for this QA report as well as backend changes. See
[PR #48 checks](https://github.com/rivipahanviksura/meal-connect/pull/48/checks)
for results tied to the synchronized commit; the historical counts above
must not be treated as current verification.

To reproduce the focused checks, migrate a disposable loopback PostgreSQL
database named `meal_connect_test` and set `MEAL221_TEST_DATABASE_URL` to
its connection URL. Run from `backend`:

```bash
python -m pytest -q tests/test_meal221_expiry_postgresql.py tests/test_deadline_error_contract.py tests/test_donation_availability.py tests/test_timezone_rules.py
```

For the complete backend regression, configure the disposable database and
other opt-in fixtures as documented in the backend regression workflow, then run:

```bash
python -m pytest -q -rs --tb=short
```

## Request-creation follow-up (MEAL-221)

The synchronized router exposes donation discovery, incoming request listing,
and request approval/rejection, but does not register
`POST /api/v1/donations/{donation_id}/requests`. Thus request-creation HTTP
coverage remains blocked, not passed.

Coordinate with the MEAL-221 and request-creation owners once that route is
integrated. Extend the shared regression suite (rather than creating a
duplicate test file) to verify:

- Before deadline: creation succeeds for an otherwise eligible donation.
- At and after deadline: `409 DONATION_EXPIRED` with the documented error envelope.
- Rejected attempts persist no request and do not change allocation or history.
- Relevant concurrent requests and the transactional expiry check preserve the
  deadline rule and avoid partial writes.

See the [API contract](API_ENDPOINTS.md#45-ngo-requests-and-business-approval)
and [MEAL-221 QA report](MEAL-221_Expiry_QA_Report.md) for related scope.

## Review status

Core discovery and direct-guard boundary QA was accepted in review.
PR #48 remains Draft; do not merge until consolidation and final verification
are reviewed. The request-creation integration follow-up is not complete.
