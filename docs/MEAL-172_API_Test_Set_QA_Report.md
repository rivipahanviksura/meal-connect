**MEAL-172 — Reusable API Test Set QA Report**



Date: 29 November 2026



**Requirement**



Provide positive and negative API requests using environment

variables for base URLs and tokens, without hard-coded secrets.



**Local execution results**



| Collection | Requests | Passed assertions | Failed | Errors |

|---|---:|---:|---:|---:|

| Core API checks | 31 | 117 | 0 | 0 |

| Approved-account checks | 14 | 47 | 0 | 0 |

| Total | 45 | 164 | 0 | 0 |



Results were observed in the user's local Postman Desktop runs.

These are local results, not CI results.



**Coverage**



\- Business and NGO registration and login.

\- Duplicate registration and invalid registration inputs.

\- Missing authentication and invalid tokens.

\- Application drafts, own status and application access restrictions.

\- Pending organization restrictions and admin access denial.

\- Donation creation validation.

\- Draft donation creation, owner read, edit and cancellation.

\- Approved NGO browsing and invalid query parameters.

\- Expected HTTP statuses, error envelopes and sensitive-input checks.



**Repeatability**



\- Import the supplied collection and blank environment JSON files.

\- Follow qa/postman/README.md.

\- Use the isolated local meal\_connect\_test database.

\- Configure a valid local JWT signing key before starting the backend.

\- Run Core in order with one iteration.

\- Prepare synthetic approved accounts before running Approved in order.

\- Credentials and tokens belong in local environment values.

\- Commit only the blank environment template.



**Test fixtures**



Approved accounts were created directly in the local test database.

This prepares donation API test data; it does not prove the Admin

approval workflow works.



Runs create synthetic accounts, application drafts and donation records.

Test data is not automatically deleted.



**Initial configuration issue**



An earlier run encountered login HTTP 503 and invalid-token HTTP 500

while the JWT signing key was missing or invalid.



After local configuration was corrected, the final Core run passed.

No production code fix is claimed by this report.



**Evidence**



\- MEAL-172-Core-PASS.png

\- MEAL-172-Approved-PASS.png



Postman reported that a saved response body was deleted due to limited

disk space. Assertion summaries remain visible in the screenshots.



**Limitations**



\- The nine manual verification examples have not been executed.

\- Admin approval, rejection, document review and resubmission are not

&#x20; claimed as passed by this test set.

\- Request creation, pickup and distribution were absent from the

&#x20; supplied OpenAPI and are not covered.

\- Angular UI and full end-to-end workflows were not tested.

\- The existing backend regression suite was not rerun for this task.

\- Pull Request review remains outstanding.



**Conclusion**



The two executed collections passed all 164 assertions across

45 requests in the local test environment.
