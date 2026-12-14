# MEAL-172 — Reusable API test set QA

## Re-review results — 14 December 2026

The verification used PR head `67be671` integrated with `develop` at
`a319965` in local merge `d846fba`. The runs included the review changes.

| Run | Requests | Passed assertions | Failures |
| --- | ---: | ---: | ---: |
| Original Core Postman run | 31 | 117 | 0 |
| Original Approved Postman run | 14 | 47 | 0 |
| Updated Core Newman run | 32 | 119 | 0 |
| Updated Approved Newman run | 15 | 49 | 0 |
| Updated collections total | **47** | **168** | **0** |

The updated collections ran against the synchronized local backend with
a disposable PostgreSQL `meal_connect_test` database. The full backend
suite reported **1,066 passed, 2 warnings**, including all three opt-in
MEAL-85 migration cases. These are local results.

## Changes verified

- Core includes a live account-context smoke request for MEAL-227.
- Approved creates, publishes, and cancels a synthetic donation, including
  the MEAL-226 publish operation.
- Newman dispatched **zero requests** without write opt-in, without a
  required setup token, and when the target was outside the API prefix.
  Automatic redirects are disabled. A controlled redirect test confirmed
  that Newman did not visit the redirect target.
- Core and Approved clear stale tokens and identifiers before their runs.
  After normal completion, Core clears its generated credentials, and
  Approved clears its provisioned credentials. Both clear derived tokens
  and identifiers. An intentionally failed local login stopped Approved
  after the first request and left no stale token or donation ID.
- All nine manual examples matched the live OpenAPI methods, paths, query
  parameters and request body schemas where applicable. Their prerequisites
  appear in the README. Runtime verification of the nine manual actions
  remains outside the collection rerun results.

## Evidence and remaining scope

Follow the [Postman README](../qa/postman/README.md) for reproducible
setup, execution order, and cleanup. Use private local credentials for
synthetic accounts. Record the tested commit SHA with sanitized assertion
totals. The disposable API and database were stopped after verification.

The collections cover API smoke testing. Angular workflows and manual
verification have separate evidence requirements. Request creation, pickup
and distribution remain outside the recorded runs. CI execution and final
review remain pending.
