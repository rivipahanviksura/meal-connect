# MEAL-172 API test set

Prepared from the supplied MEAL172-openapi.json. Structural validation passed. Live API checks have NOT been run by the author. HTTP expectations must be confirmed against the local test backend before reporting this task as passed.

## Start with Core only

1. Extract this ZIP to a folder.
2. In Postman select Import. Import MEAL172-Core.postman_collection.json and MEAL172-Local.postman_environment.json.
3. Select the MEAL172 local environment from the environment selector.
4. Start the backend from the repository's backend folder using `python -m uvicorn app.main:app --reload --port 8001`. Ensure its DATABASE_URL points to your isolated meal_connect_test database before starting it. Keep that terminal running.
5. In Postman environment values, set base_url to http://127.0.0.1:8001 without a trailing slash. Only after confirming the test database, change allow_test_writes to true. Save.
6. Open the Core collection menu, choose Run collection, select all requests in their existing order, set iterations to 1, and Run.
7. Record the passed/failed summary and failed response details. Do not declare success from HTTP responses alone: review the assertion results.

Core contains 31 requests. Each run creates two new synthetic accounts and application drafts in the test database; these are not automatically deleted. Registration/login generate runtime identities/passwords and capture tokens into environment variables. A registration failure may cause dependent checks to fail; fix the first failure first. Requests intentionally exercise invalid payloads and denied access. The local-only guard rejects remote server URLs.

## Approved-account collection (14 requests)

Import MEAL172-Approved.postman_collection.json separately. Supply approved_business_email/password and approved_ngo_email/password using synthetic, approved, active test accounts. These values remain local. Run in order after Core. It creates and then cancels its own draft donation. It checks creation validation, owner access, browsing and invalid filters. It does not approve pending accounts for you.

## Manual verification examples (9 requests)

Import MEAL172-Verification-Examples.postman_collection.json only when ready. Do NOT Run All. Read each request description first. Set local admin credentials and valid application/document IDs. Select synthetic evidence files in the multipart request. A business application requires registration certificate, food premises certificate and trade licence, uploaded and reviewed separately. Approval, rejection and resubmission require different application states: they are alternative paths, not one linear run. Invalid state responses must not be counted as a successful verification scenario.

## Sharing and evidence

Commit these blank templates and README under qa/postman if desired. Never commit/export/share a populated runtime environment, passwords, tokens or private evidence. Postman reports can include full requests, including credentials: review and redact them before attaching to Jira or a PR. Keep only synthetic data. VALIDATION.json describes preparation checks, not live passing results. Record your actual collection run results separately.

## Coverage limits

This is a reusable core API test set, not exhaustive backend or frontend QA. It does not verify Angular screens, concurrent behavior, database persistence directly, external food-safety data, or binary document downloads. Request creation, pickup and distribution operations were absent from the supplied OpenAPI and are not claimed as covered. Optional workflows need prepared accounts/documents. Re-run existing backend regression tests separately for PR validation.


## Create approved test accounts

From the backend folder, set DATABASE_URL to your local
meal_connect_test database, then run:

```powershell
python -m scripts.prepare_meal172_accounts
```

Copy the four generated credentials into the matching local Postman
environment variables. Do not share or commit the generated values.

These are database fixtures, not evidence of Admin approval testing.