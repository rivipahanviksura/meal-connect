# MEAL-91 — Unverified organization access QA

## Scope and recorded results

The original Swagger/TestNG run at `4e9d5e0` reported two passed lifecycle flows
(Business and NGO), six skipped placeholders, and zero failures. The lifecycle
flows cover pending and rejected applicants, application ownership, document
access, correction/resubmission, Admin approval, and permission changes using
the original applicant login. Those counts apply to the original commit.

The Angular navigation access guard, account context API and navigation session
specifications were rerun against the synchronized branch. **108 tests passed
across three suites**. This is regression evidence for Angular routing and
account context. Browser-to-API behavior still needs an integrated run. The PostgreSQL account
context file also passed all 14 cases, including the suspension fixture check.

## Acceptance criteria

| Case | Status | Evidence or dependency |
| --- | --- | --- |
| Request creation and donor decisions | Blocked | The [request contract](API_ENDPOINTS.md#45-ngo-requests-and-business-approval) specifies creation, approval and rejection. The synchronized [router](../backend/app/api/router.py) does not register these operations. |
| Pickup PIN and handover | Blocked | [MEAL-128](https://savesoon-team.atlassian.net/browse/MEAL-128) and the [pickup contract](API_ENDPOINTS.md#46-pickup-pin-verification-and-distribution--dec-07-planned) govern these operations. The pickup authorization helpers do not expose an HTTP operation. |
| Distribution | Blocked | The [distribution contract](API_ENDPOINTS.md#46-pickup-pin-verification-and-distribution--dec-07-planned) defines the operation. The synchronized router does not register it. |
| Organization verification revocation with an existing session | Blocked for Admin API workflow | The [Admin verification routes](../backend/app/api/admin_verification.py) handle submitted applications and document review. An Admin route for revoking the verification of an already approved organization is needed. The [PostgreSQL account context test](../backend/tests/test_account_context_postgres.py) covers suspension with a fixture state change. Account moderation in [PR #66](https://github.com/rivipahanviksura/meal-connect/pull/66) acts on user account status. |
| Cross-organization profile read/edit | Blocked | The [organization endpoints contract](API_ENDPOINTS.md) defines profile resources. The synchronized router does not expose the profile read/edit workflow. Application and document isolation are covered by the lifecycle flows. |
| Angular frontend regression | 108 specs passed, integrated browser check pending | [MEAL-82](https://savesoon-team.atlassian.net/browse/MEAL-82), [MEAL-227](https://savesoon-team.atlassian.net/browse/MEAL-227). Reproduce with the command below. |

Record team-approved deferrals in this table. The current PR review requests
dependency links and approval for deferred coverage. The discovered blockers
above have no recorded deferral approval in the PR review.

When the Admin revocation API is available, verify protected donation access
while approved, revoke organizational verification, and retry the same action
using the original applicant token. Expect `403 FORBIDDEN` after revocation.

## Reproduction and data isolation

1. Start the backend with the migrated, dedicated local PostgreSQL
   `meal_connect_test` database. Confirm the backend's configured connection uses
   that database before opting in.
2. Reuse the private QA Admin setup from [PR #45](https://github.com/rivipahanviksura/meal-connect/pull/45).
   Give Maven the absolute config path with `-Dqa.admin.file=...` if the file is
   outside `qa/selenium`. The browser accepts only a loopback Swagger URL. The
   database flag records operator opt-in and does not query the server database.
3. Run from `qa/selenium`.

   ```text
   mvn -Dqa.test.database=meal_connect_test -Dtest=SwaggerUnverifiedAccessTest test
   ```

4. Run from `frontend`.

   ```text
   npm test -- --watch=false --include=src/app/core/guards/navigation-access.guard.spec.ts --include=src/app/core/services/account-context-api.spec.ts --include=src/app/core/services/navigation-session.spec.ts
   ```

Use a disposable instance of the dedicated QA database for the live Selenium
run. It commits synthetic records, so retire the disposable database after
capturing evidence. On a shared QA database, coordinate cleanup using the
specific user and application IDs from the run so unrelated records stay intact.

Use `target/surefire-reports` for Maven results and
`target/test-evidence/meal91_*` for sanitized responses and screenshots.
Keep admin JSON, credentials, and tokens out of the PR and evidence attachments.
Record the tested revision with `git rev-parse --short HEAD`, the exact command,
and the pass/fail/skip totals before requesting re-review.

Local Selenium rerun on 10 December 2026 using meal_connect_test: 2 lifecycle flows passed (Business and NGO), 0 failures, 0 errors, and 6 cases skipped. Maven reported BUILD SUCCESS. Both flows verified pending and rejected access restrictions and confirmed that the original login session gained access after Admin approval.