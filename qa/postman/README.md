# MEAL-172 API test set

Use a disposable local PostgreSQL database named `meal_connect_test`,
migrated to the current backend revision. Keep the blank Postman environment
template in the repository. Use local runtime values for credentials and
tokens.

## Run Core and Approved

1. Start the backend on `127.0.0.1:8001` with the dedicated test database
   and a valid local JWT signing key.
2. Import the Core and Approved collection JSON files and
   `MEAL172-Local.postman_environment.json` into Postman.
3. Select that environment. After verifying the backend database, set
   `allow_test_writes` to `true` and keep the loopback `base_url`.
4. Run Core in order with one iteration. It creates synthetic applicants
   and application drafts and exercises account context.
5. From `backend`, run `python -m scripts.prepare_meal172_accounts` to
   prepare synthetic approved accounts. Use those generated values in the
   local Postman environment. Run Approved in order with one iteration.
   It creates, publishes, and cancels the synthetic donation.

On 14 December 2026 Newman 6.2.3 completed **47 requests and 168 passing
assertions with zero failures** against the synchronized backend. The Core
and Approved scripts clear stale tokens and IDs at startup. They clear
credentials, tokens and IDs on normal completion. Setup failures stop
dependent requests. The collection guard requires a loopback API URL and
write opt-in. Automatic redirects are disabled.

To reproduce with Newman, use a private environment file outside the
repository. Use the blank template as the starting point. Add the approved
fixture credentials to the private file before running Approved. Run from
`qa/postman`.

```text
newman run MEAL172-Core.postman_collection.json -e <private-environment-file>
newman run MEAL172-Approved.postman_collection.json -e <private-environment-file>
```

Retain sanitized request and assertion totals. Keep the private file and raw
runner logs out of repository commits and review attachments.

## Manual verification examples

Run only the selected example. Each example matched the current local
OpenAPI method, route, query parameters and body schema where applicable.
Runtime verification of the nine examples is separate from the Core and
Approved runs.

| Example | Required fixture or state |
| --- | --- |
| Admin login | Active synthetic QA Admin and private local credentials. |
| Pending Admin queue | QA Admin token and a dedicated QA database. |
| Upload registration evidence | Applicant token, owned draft or editable rejected application, and a synthetic file. |
| Submit business application | Owned draft with registration certificate, food premises certificate, and trade licence. |
| Admin review detail | QA Admin token and a submitted test application ID. |
| Review one submitted document | Pending application and the ID of one submitted document. Repeat per required document. |
| Reject application | Pending application and a suitable review reason. |
| Resubmit corrected application | Rejected owned application with updated evidence uploaded. |
| Approve application | Pending application with all required document reviews approved. Use a separate path from rejection. |

## Cleanup and evidence

Use a fresh disposable database instance dedicated to the QA run. After
the run, save the sanitized totals, stop the QA backend, and retire that
disposable instance. This removes the synthetic accounts, drafts and
donations created during the run. Use a new migrated instance for the
next run. For shared QA instances, record the exact fixture IDs and
coordinate cleanup with the database owner.

After an interrupted or manual run, clear generated passwords, approved
and Admin credentials, tokens and IDs from Postman. Set `allow_test_writes`
back to `false` and remove the private environment file when finished.
Keep populated exports, secrets and raw response evidence out of GitHub
and Jira. Record the tested commit SHA and runner configuration with the
sanitized totals.
[QA report](../../docs/MEAL-172_API_Test_Set_QA_Report.md)
