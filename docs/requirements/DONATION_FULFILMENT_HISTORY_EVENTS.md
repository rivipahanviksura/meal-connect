
# Donation and Fulfilment History Event Specification

## 1. Document Overview

| Property | Description |
| --- | --- |
| Project | MealConnect |
| Team | Team Apex |
| Project Area | Donation Requests and Fulfilment |
| Workstream | Maintain Donation and Fulfilment Status History |
| Task | List status changes and actions that should create history entries |
| Document Version | 1.0 |
| Status | Proposed for review |

## 2. Objective

Define the status transitions, workflow milestones, and business
decisions that must generate history or audit entries throughout
the donation and fulfilment lifecycle.

The history mechanism must support:

- Workflow traceability.
- Accountability of responsible actors.
- Donation allocation tracking.
- Request decision tracking.
- Pickup and distribution tracking.
- Investigation of workflow disputes.
- Consistent and reliable audit records.

## 3. Scope

This specification covers:

- Donations.
- Donation requests.
- Quantity allocation.
- Pickup and handover.
- Pickup PIN authorization.
- Food distribution.
- Cancellation, expiration, and failure events.

Organization registration, authentication, and administrative
verification history are outside the scope of this specification.

## 4. Responsible Actors

| Actor | Responsibility |
| --- | --- |
| Business Staff | Create and manage donations, approve or reject requests, verify pickup PINs, and confirm handovers |
| NGO Staff | Submit requests, cancel eligible requests, obtain pickup PINs, and record food distributions |
| System | Perform authorized automated transitions and maintain workflow consistency |

Administrators may access history where explicitly authorized
by the approved API contract.

Pickup representatives are not authenticated platform actors.

All operations must follow the existing role permission matrix,
organization ownership rules, and verification requirements.

## 5. Donation Lifecycle Events

| Event ID | Event | Previous Status | New Status | Actor |
| --- | --- | --- | --- | --- |
| DON-01 | Donation created as draft | NULL | draft | Business |
| DON-02 | Donation published | draft | available | Business |
| DON-03 | Donation created directly as available, where permitted | NULL | available | Business |
| DON-04 | Donation partially allocated | available | partially_allocated | System |
| DON-05 | Donation fully allocated | available / partially_allocated | fully_allocated | System |
| DON-06 | Allocation released | fully_allocated / partially_allocated | partially_allocated / available | System |
| DON-07 | Donation collection completed | Eligible allocated status | collected | System |
| DON-08 | Donation expired | Eligible active status | expired | System |
| DON-09 | Donation cancelled | Eligible cancellable status | cancelled | Business |

### 5.1 Donation Creation

Record an initial history entry whenever a donation is successfully
created.

The previous status must be NULL.

The new status must match the initial persisted donation status.

### 5.2 Donation Publication

Record the transition from draft to available when a donation
is successfully published.

Publication must follow existing validation and authorization
requirements.

### 5.3 Donation Allocation

Record donation status changes resulting from successful request
approval and quantity allocation.

Partial allocation and full allocation must be distinguishable.

Allocation changes that do not change the donation status must
remain traceable through an appropriate audit mechanism.

### 5.4 Allocation Release

Record an allocation release when an authorized operation restores
reserved quantity.

Quantity must not be released more than once for the same
reservation.

Pickup cancellation or failure must not automatically restore
allocated quantity.

Any stock reavailability decision must follow approved lifecycle
and food safety rules.

### 5.5 Donation Collection

Record the transition to collected only when the applicable
donation collection conditions are satisfied.

A single pickup must not automatically mark a donation as fully
collected when other allocations or pickups remain outstanding.

The exact donation-level completion conditions require
confirmation under the fulfilment lifecycle specification.

### 5.6 Donation Expiration

Record expiration when the system successfully transitions
an eligible donation to expired under the approved deadline
and lifecycle rules.

Do not create duplicate expiration entries.

### 5.7 Donation Cancellation

Record every successful authorized donation cancellation.

Include the cancellation reason where available or required.

## 6. Donation Request Lifecycle Events

| Event ID | Event | Previous Status | New Status | Actor |
| --- | --- | --- | --- | --- |
| REQ-01 | Request submitted | NULL | pending | NGO |
| REQ-02 | Request approved | pending | approved | Business |
| REQ-03 | Request rejected | pending | rejected | Business |
| REQ-04 | Pending request cancelled | pending | cancelled | NGO |
| REQ-05 | Approved request cancelled, where permitted | approved | cancelled | NGO |
| REQ-06 | Request fulfilled | approved | fulfilled | System |

### 6.1 Request Submission

Record a history entry when an authorized NGO successfully
submits a donation request.

The initial request status must be pending.

Submitting a pending request must not allocate donation quantity.

### 6.2 Request Approval

Record the approval decision when the owning business
successfully approves a pending request.

The full requested quantity must be allocated.

Partial approval is not supported by the approved MVP contract.

Request approval, quantity allocation, associated donation status
changes, eligible pickup creation, and corresponding history
entries must be recorded atomically where applicable.

### 6.3 Request Rejection

Record the rejection decision when a business rejects a
pending request.

Include the decision note when provided.

Rejected requests must not allocate donation quantity.

### 6.4 Request Cancellation

Record successful cancellation of an eligible donation request.

Include the cancellation reason when available or required.

An approved request may release reserved quantity only when
permitted by the approved lifecycle rules.

### 6.5 Request Fulfilment

Record the transition from approved to fulfilled when the
approved fulfilment completion conditions are satisfied.

PIN verification alone must not fulfil a donation request.

The exact request fulfilment trigger must be confirmed against
the approved fulfilment lifecycle specification.

## 7. Pickup Lifecycle Events

| Event ID | Event | Previous Status | New Status | Actor |
| --- | --- | --- | --- | --- |
| PCK-01 | Pickup created | NULL | assigned | System |
| PCK-02 | Pickup scheduled, where supported | assigned | scheduled | Authorized actor |
| PCK-03 | Physical handover confirmed | Eligible pickup status | picked_up | Business |
| PCK-04 | Pickup failed | Eligible pickup status | failed | Authorized actor / System |
| PCK-05 | Pickup cancelled | Eligible pickup status | cancelled | Authorized actor |

### 7.1 Pickup Creation

Record the initial pickup history entry when an eligible pickup
is successfully created for an approved donation request.

Only one pickup may exist for each donation request.

### 7.2 Pickup Scheduling

Record a pickup status transition when pickup scheduling is
supported and successfully changes the pickup status.

Rescheduling without a status transition must be recorded
through an appropriate audit mechanism.

### 7.3 Physical Handover Confirmation

Record pickup completion only after the owning business explicitly
confirms the physical handover.

Successful PIN verification and physical handover confirmation
are separate workflow events.

The handover must satisfy the approved verification,
authorization, expiry, and single-use requirements.

### 7.4 Pickup Failure

Record a pickup failure when an authorized operation successfully
changes the pickup to failed.

Record the reason where available or required.

Do not automatically release allocated donation quantity.

### 7.5 Pickup Cancellation

Record successful cancellation of an eligible pickup.

Record the responsible actor and cancellation reason.

Invalidate the associated pickup PIN according to the approved
pickup lifecycle rules.

Do not automatically release allocated donation quantity.

### 7.6 Legacy Delivered Status

The delivered value exists in the current PickupStatus enum.

It must not be used to represent NGO food distribution completion
without an explicitly approved lifecycle decision.

No new status value may be introduced without appropriate
schema and contract approval.

## 8. Non-Status Workflow and Audit Events

Important business actions must remain traceable even when
the entity status does not change.

| Event ID | Event | Related Entity | Actor |
| --- | --- | --- | --- |
| AUD-01 | Quantity allocated | Donation | System |
| AUD-02 | Quantity released | Donation | System |
| AUD-03 | Significant donation availability changed | Donation | Business |
| AUD-04 | Stock reavailability approved | Donation | Business |
| AUD-05 | Pickup PIN issued | Pickup | NGO |
| AUD-06 | Pickup PIN regenerated | Pickup | NGO |
| AUD-07 | Pickup PIN successfully verified | Pickup | Business |
| AUD-08 | Pickup rescheduled, where supported | Pickup | Authorized actor |
| AUD-09 | Pickup PIN invalidated or expired, when durably recorded | Pickup | System |
| AUD-10 | Food distribution recorded | Distribution / Pickup | NGO |

### 8.1 Pickup PIN Issuance

Record successful issuance of a pickup PIN for an eligible
approved pickup.

The audit entry must never contain the plaintext PIN,
PIN verifier, or cryptographic secret.

### 8.2 Pickup PIN Regeneration

Record successful regeneration of a pickup PIN.

Regeneration must invalidate the previously issued PIN.

No secret PIN value may be included in the audit record.

### 8.3 Pickup PIN Verification

Record successful PIN verification as a separate milestone.

Successful verification must not automatically change
the pickup status to picked_up.

Failed verification attempts belong to security auditing,
not successful workflow status history.

### 8.4 Food Distribution

Record successful creation of the final food distribution record.

Distribution must occur only after confirmed physical handover.

The audit event should reference the relevant pickup and
distribution record.

Only one final distribution record is permitted per pickup.

Distribution completion must not automatically introduce
a new pickup status or overwrite previous history.

## 9. History Record Structure

The existing status_history model provides the following fields.

| Field | Description | Requirement |
| --- | --- | --- |
| status_history_id | Unique history identifier | Required |
| entity_type | Type of related entity | Required |
| entity_id | Identifier of related entity | Required |
| old_status | Previous persisted status | Nullable for initial creation |
| new_status | New persisted status | Required |
| changed_by_user_id | Responsible authenticated user | Nullable for system events |
| changed_at | Server-generated UTC timestamp | Required |
| change_reason | Reason or explanation | Where applicable |

The actual persisted status values must match the existing
database enums.

Entity types must follow the approved server-side allowlist.

## 10. Example Status History

The following records are illustrative.

| Entity | Previous Status | New Status | Reason |
| --- | --- | --- | --- |
| Donation 15 | NULL | draft | Donation created |
| Donation 15 | draft | available | Donation published |
| Request 42 | NULL | pending | Request submitted |
| Request 42 | pending | approved | Request approved |
| Donation 15 | available | fully_allocated | Full quantity allocated |
| Pickup 10 | NULL | assigned | Pickup created |
| Pickup 10 | assigned | picked_up | Physical handover confirmed |

## 11. History Recording Rules

### HR-01: Successful Transitions

Every successful authorized status transition must create
a corresponding status history entry.

### HR-02: Initial State

Entity creation must record the initial status with a NULL
previous status.

### HR-03: Valid Status Values

History entries must use existing canonical database status
values.

Do not invent status values for non-status workflow actions.

### HR-04: Actor Identification

The responsible actor must be determined from the authenticated
server-side user context.

Client-supplied user IDs must not be trusted as audit identity.

System-generated operations may use a NULL actor ID when no
authenticated user initiated the operation.

### HR-05: Timestamp Consistency

All history timestamps must be timezone-aware and normalized
to UTC.

The history timestamp should match the corresponding
business operation timestamp.

### HR-06: Transaction Consistency

The status transition and its history entry must be persisted
within the same database transaction.

If either operation fails, both must be rolled back.

### HR-07: Duplicate Prevention

Repeated, concurrent, or retried operations must not generate
duplicate history entries for the same successful transition.

### HR-08: Failed Operations

Unauthorized, invalid, rejected-by-validation, and rolled-back
operations must not create successful status history entries.

An authorized business decision to reject a donation request
is a valid status transition and must be recorded.

Failed security operations may be recorded separately through
the appropriate security audit mechanism.

### HR-09: History Integrity

Existing history entries must not be modified or deleted
through normal application workflows.

History access must follow approved role and ownership rules.

### HR-10: Sensitive Information

History entries must never contain:

- Plaintext pickup PINs.
- PIN verifiers.
- Passwords.
- Password hashes.
- Authentication tokens.
- Cryptographic secrets.
- Unnecessary personal information.

### HR-11: Change Reasons

Record relevant reasons for rejection, cancellation, failure,
and stock reavailability decisions.

User-provided reasons must be validated and safely handled.

### HR-12: Multiple Entity Transitions

When a single operation changes multiple entities, each
actual status transition must have its own history entry.

All associated changes must remain transactionally consistent.

### HR-13: Non-Status Events

Actions that do not change a status must be recorded through
an approved audit mechanism.

The current status_history schema does not provide a dedicated
event_type field.

Non-status events must not be represented using invented
status values.

## 12. Existing Implementation Alignment

The existing MEAL-137 implementation provides:

- StatusHistory database model.
- Shared record_status_change service.
- Donation creation history recording.
- Donation publication history recording.
- Donation cancellation history recording.
- UTC timestamp normalization.
- Transaction rollback coverage in integration tests.
- Duplicate cancellation prevention coverage.
- Unauthorized operation test coverage.

This specification extends the event requirements across the
remaining donation request and fulfilment workflows.

It does not claim that every listed event has already been
implemented or tested.

## 13. Future Design Decisions

The following decisions require confirmation before implementing
the remaining history events:

| Decision ID | Decision Required |
| --- | --- |
| HIST-D01 | Approve the mechanism for recording non-status events |
| HIST-D02 | Define the exact donation collection completion condition |
| HIST-D03 | Define the exact request fulfilment trigger |
| HIST-D04 | Confirm eligible donation expiration and cancellation states |
| HIST-D05 | Confirm pickup scheduling and failure transition rules |
| HIST-D06 | Confirm approved request cancellation and allocation release conditions |

For non-status actions, possible approaches include extending
the current history model with a structured event type or
using a dedicated audit event mechanism.

No database schema change is approved by this document alone.

## 14. Acceptance Criteria Coverage

Acceptance criterion:

> Events cover major workflow milestones and decisions.

| Coverage Area | Included |
| --- | --- |
| Donation creation and publication | Yes |
| Donation allocation and release | Yes |
| Donation expiration and cancellation | Yes |
| Request submission | Yes |
| Request approval and rejection | Yes |
| Request cancellation | Yes |
| Request fulfilment | Yes |
| Pickup creation and scheduling | Yes |
| Pickup PIN lifecycle | Yes |
| Physical handover | Yes |
| Pickup cancellation and failure | Yes |
| Food distribution | Yes |
| Actor identification and timestamps | Yes |
| History integrity and security | Yes |

The acceptance criterion is covered at the documentation level.

Implementation and runtime verification are outside the scope
of this requirements identification task.

## 15. References

- [MVP API Endpoints and Integration Contract](../API_ENDPOINTS.md)
- [Role Permission Matrix](../ROLE_PERMISSION_MATRIX.md)
- [Donation Model](../../backend/app/db/models/donation.py)
- [Donation Request Model](../../backend/app/db/models/donation_request.py)
- [Pickup Model](../../backend/app/db/models/pickup.py)
- [Status History Model](../../backend/app/db/models/status_history.py)
- [Status History Service](../../backend/app/services/status_history_service.py)
- [Status History Persistence Tests](../../backend/tests/test_status_history_persistence.py)
