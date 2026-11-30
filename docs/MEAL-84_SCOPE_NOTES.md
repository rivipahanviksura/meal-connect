# MEAL-84 scope notes

Reviewed against PR #52, the MEAL-84 code review, US-03, and the approved organization application API.

## Completed in this change

- Business and NGO organization forms stay as standalone components. Form state, validation, navigation, and submission remain in the parent registration component.
- Business verification now collects the documents the backend already requires: `registration_certificate`, `food_premises_certificate`, and `trade_licence`.
- NGO verification still requires only `registration_certificate`. Representative authorization and supporting documents stay optional.
- Organization field limits match the API: name 180, registration number 100, city 120, designation 100, phone 25.
- Organization phone is optional and, when supplied, must contain 7–15 digits. This matches PR #51 / MEAL-173 and the optional `contact_phone` API field.
- Invalid and future NGO registration dates are rejected, including impossible dates such as 2025-02-30.
- Field errors use `aria-invalid` and `aria-describedby`.
- Extracted form actions keep the existing green/white button styling and stack on screens up to 600px. Field layout still uses the MEAL-72 grid: one column below 768px, two columns from 768px.

## Deferred

| Item | Reason |
| --- | --- |
| Optional `district` field | The API accepts it, but US-03 and the current registration flow do not require it. Adding it needs a product decision, not more backend work. |
| MEAL-85 ownership rules | Already enforced in the backend on this branch. No extra organization profile fields are waiting on that API. |
| Account password maximum length and account phone format | Those rules belong to open PR #51 (`feature/meal-173`). They were not part of the organization form extraction. Merge that PR separately to avoid overlapping the same account-step diff. |
| Change PR #52 base from `main` to `develop` | This cannot be done from the workspace without GitHub write access. The feature diff is against `develop`; the pull request must be retargeted before review. |

## Responsive check

Desktop and mobile layout were checked in the styles, not with a physical device pass:

- Organization fields use `.mc-form-grid`, which is one column by default and two columns from 768px.
- Document cards, file inputs, and selected-file rows already wrap at 600px in `register.scss`.
- Extracted form buttons now stack full-width at 600px, matching the parent registration actions.
