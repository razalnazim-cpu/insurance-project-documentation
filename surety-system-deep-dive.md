This is a deep codebase analysis request, not a spec creation task — so I'll skip the spec workflow and dive straight into the code.

Let me do a thorough investigation of the entire codebase before giving you any explanations.

Now I have a thorough understanding of the entire codebase. Let me compile the complete, deep analysis.

---

# Complete Business & Technical Deep Dive: Subtraid Surety Application System

---

## 1. High-Level Business Explanation

**What is this system?**

This is a **Surety Bond & Line of Credit (LOC) management platform** called **Subtraid**. It digitizes and orchestrates the entire workflow between three parties:

1. A **contractor** (a construction company) who needs financial guarantees to bid on or execute construction projects
2. A **broker** (an insurance intermediary) who packages and submits the application on behalf of the contractor
3. A **surety company** (an insurance/bonding company) who reviews and approves or declines the application

**Real-world analogy:** Imagine a construction company wants to bid on building a hospital. The hospital owner (the "obligee") requires proof that if the contractor wins the bid and then fails to complete the project, someone will pay. That "someone" is the surety company. But the contractor can't go directly to the surety company — they go through a broker. This system manages the entire paperwork, review, and approval process digitally.

---

## 2. Real-World Example Scenario

> **ABC Construction** wants to bid on a $10M government building project. They need a **Bid Bond** — a guarantee that if they win the bid, they'll actually sign the contract.
>
> 1. ABC's broker creates an application in Subtraid
> 2. The broker fills out forms about ABC's company background, finances, legal status, ownership
> 3. The broker assigns some forms to ABC to fill out themselves
> 4. ABC fills them out and returns them
> 5. The broker reviews everything, optionally sends it back to ABC for a final sign-off
> 6. The broker submits the complete package to the surety company
> 7. The surety company approves → a Bid Bond is issued
> 8. ABC submits the bid. If they win, they proceed to a Final Bond. If they lose, the application is marked "Contract Lost"

---

## 3. Actor Breakdown

| Actor              | Role in System                                  | Technical Role                                                 |
| ------------------ | ----------------------------------------------- | -------------------------------------------------------------- |
| **Contractor**     | The construction company applying for bonds/LOC | `Role.Contractor` — fills forms, submits bond requests         |
| **Broker**         | Insurance intermediary managing the application | `Role.Broker` — creates apps, assigns tasks, reviews, submits  |
| **Brokerage**      | The firm the broker belongs to                  | `Role.Brokerage` — manages broker accounts, subscription plans |
| **Shareholder**    | Individual owners of the contractor company     | No login role — assigned personal financial forms via email    |
| **Surety Company** | The insurance company that approves/declines    | External entity — decision entered manually by broker          |
| **Review Agent**   | Internal reviewer (Subtraid staff)              | `Role.ReviewAgent` — reviews bond forms                        |
| **Admin**          | System administrator                            | `Role.Admin`                                                   |

---

## 4. Status-by-Status Explanation

### Application Statuses (the main lifecycle)

#### `Contractor_Draft`

**What it means:** The contractor themselves started a bond request but hasn't submitted it to their broker yet. Think of it like a contractor filling out a paper form at home before mailing it.

**Code location:** `applicationProductSelectionService.createApplication()` — when `isCreatedByContractor: true`, status is set to `Contractor_Draft`.

**Who sees it:** Only the contractor. The broker dashboard explicitly throws an error if this status appears: `"Contractor Draft status should not be visible to broker"` (`applicationStatus.provider.ts`).

---

#### `Contractor_Submitted`

**What it means:** The contractor has submitted their bond request to the broker. The broker now sees it as a "New Request" in their dashboard.

**Code location:** `contractorBondRequest.service.ts → submitApplicationToBroker()` — validates all required forms, then sets status to `Contractor_Submitted`.

**Trigger:** Contractor clicks "Submit to Broker". The system validates all required task forms before allowing submission.

---

#### `Draft_New`

**What it means:** The broker has created the application (or accepted a contractor submission) and is actively working on it. Forms are being filled out. This is the main "work in progress" state.

**Code location:** `applicationProductSelectionService.createApplication()` — when broker creates, status starts as `Draft_New`.

---

#### `Draft_FormReturned`

**What it means:** A form was assigned to the contractor, the contractor filled it out and returned it to the broker. The broker now has new activity to review.

**Note:** This status exists in the enum and stage provider but is not heavily used in the current flow — the system uses task-level `Returned` status instead, and the application stays at `Draft_New` with a `hasReturnedTask` flag.

---

#### `ClientReview_ReadyForReview`

**What it means:** All forms are completed by the broker. The application is ready to be sent to the contractor for a final review (like a "please sign off on everything before we submit"). The broker hasn't sent it yet.

**Code location:** `applicationStatus.service.ts → completeTask()` — when ALL tasks across ALL steps are completed, the application automatically transitions to `ClientReview_ReadyForReview`.

**Automatic transition:** Yes — triggered by the last task being completed.

---

#### `ClientReview_InClientReview`

**What it means:** The broker has sent the entire application to the contractor for final review. The contractor is now reviewing every form and either approving or requesting changes.

**Code location:** `applicationStatus.service.ts → sendToReview()` — broker manually triggers this. All tasks get status `FinalReview_InFinalReview`, all steps get `FinalReview_InFinalReview`, and the application moves to `ClientReview_InClientReview`.

**Email sent:** Yes — `sendClientReviewEmail()` notifies the contractor.

---

#### `ClientReview_FormReturned`

**What it means:** During client review, the contractor returned a form with comments. Exists in the enum/stage provider but the current flow uses task-level statuses to track this rather than changing the application status.

---

#### `PendingSuretyApproval_ReadyForSubmission`

**What it means:** The application is 100% complete and ready to be submitted to the surety company for their decision. This is the "package is sealed and ready to mail" state.

**Code location:** Two paths lead here:

1. `completeTask()` — when all steps are completed AND final review is active/done
2. `returnReviewToBroker()` — when contractor completes final review and all steps are `FinalReview_Completed`
3. `markReviewComplete()` — broker manually skips client review and marks everything complete

**Business meaning:** The broker now submits the physical/digital package to the surety underwriter outside this system, then enters the decision back in.

---

#### `PendingSuretyApproval_Reopened`

**What it means:** The application was at `ReadyForSubmission` but the **broker** reopened a task to make corrections. The surety hasn't decided yet, but the broker found something to fix.

**Code location:** `applicationStatus.service.ts → reopenTask()` — when application is at `ReadyForSubmission` and broker reopens a task, status becomes `PendingSuretyApproval_Reopened`.

**Real-world:** The broker realized they made an error in the financial data before submitting to the surety company.

---

#### `PendingSuretyApproval_Reopened_By_Contractor`

**What it means:** The application was at `ReadyForSubmission` but the **contractor** requested to reopen a task to make changes. This is tracked separately from broker-reopened so the broker knows who initiated the change.

**Code location:** `applicationStatus.service.ts → reopenTaskByContractor()` — contractor triggers this.

**Real-world:** The contractor noticed their banking information was wrong and asked to fix it before the broker submits.

---

#### `PendingSuretyApproval_Closed`

**What it means:** The surety company has made a decision — either **Approved** or **Declined**. The application is now "closed" from a workflow perspective.

**Code location:** `applicationService.approveDecision()` and `applicationService.declineApplication()` — broker enters the surety's decision.

**Sub-states (via `bondDecisionStatus` / `facilityDecisionStatus`):**

- `Approved` → Bond/LOC is approved
- `Declined` → Bond/LOC is rejected (with rejection reason)
- `Issued` → Bond has been physically issued

---

#### `PendingBidOutcome_InBidding`

**What it means:** A Bid Bond was approved and issued. The contractor has submitted their bid. Now everyone is waiting to find out if the contractor won the contract.

**Code location:** `applicationService.approveDecision()` — for Bid Bond applications, approval transitions to `PendingBidOutcome_InBidding` instead of just `Closed`.

**Automatic expiry:** The `bidExpiryCheck` cron job runs every hour. It checks the tender date + acceptance period. If expired, it automatically moves to `PendingBidOutcome_BidClosed`.

---

#### `PendingBidOutcome_BidClosed`

**What it means:** The bid acceptance period has expired without a recorded outcome. The bid window is closed.

**Code location:** `bidExpiryCheck.cron.ts` — automatic transition based on `tenderDate + acceptancePeriodInDays + 7 days`.

---

#### `PendingBidOutcome_ContractAwarded`

**What it means:** The contractor WON the bid. They were awarded the construction contract. This typically triggers the need for a Final Bond.

**Code location:** `applicationService.bidOutcome()` — broker records the outcome as `Awarded`.

---

#### `PendingBidOutcome_ContractLost`

**What it means:** The contractor LOST the bid. Another company was awarded the contract. The Bid Bond is no longer needed.

**Code location:** `applicationService.bidOutcome()` — broker records the outcome as `Lost`.

---

## 5. Backend Workflow Internals

### Application Creation Flow

```
Broker creates application
  → applicationProductSelectionService.createApplication()
  → Validates brokerage plan credits
  → Determines checklistNumber (1-28) based on applicationType + hasFacility
  → Creates SuretyApplication record (status: Draft_New)
  → applicationService.createStepsAndTasks() — creates all Steps and Tasks in DB
  → planService.deductApplicationCredits() — deducts from brokerage subscription
  → auditTrailService.applicationCreated() — logs audit trail
```

### Checklist Number System

The `checklistNumber` (1–28) is a critical concept. It determines which steps and tasks are created for the application. Found in `applicationCheckList.provider.ts → provideStepsAndTasks()`.

**Examples:**

- Checklist 1–2: Full facility application (Company Profile + Business Questionnaire + Legal + Ownership)
- Checklist 3–6: Bond-only (Project Details + Bond-specific forms)
- Checklist 7–14: Combined LOC + Bond
- Checklist 16: Facility Renewal
- Checklist 17–20: Bond-only for existing clients (no full questionnaire)

---

## 6. Transition Rules

### Who can do what

| Action                     | Who                    | Method                                       | Validation                                                 |
| -------------------------- | ---------------------- | -------------------------------------------- | ---------------------------------------------------------- |
| Create application         | Broker                 | `createApplication()`                        | Plan credits, contractor exists                            |
| Create bond request        | Contractor             | `contractorBondRequest.create()`             | Has facility, plan credits                                 |
| Submit to broker           | Contractor             | `submitApplicationToBroker()`                | All required forms valid                                   |
| Assign task to contractor  | Broker                 | `assignTaskToContractor()`                   | App not closed, task not completed/in-review               |
| Assign task to shareholder | Broker                 | `assignTaskToShareholder()`                  | Task has keyId (shareholder node)                          |
| Withdraw task              | Broker                 | `withdrawTask()`                             | Task assigned to contractor                                |
| Complete task              | Broker                 | `completeTask()`                             | Task not completed, not on contractor, not in final review |
| Reopen task                | Broker                 | `reopenTask()`                               | Task completed, app not finalized                          |
| Reopen task                | Contractor             | `reopenTaskByContractor()`                   | App at ReadyForSubmission                                  |
| Return task                | Contractor/Shareholder | `returnTask()`                               | Task assigned to them                                      |
| Send to final review       | Broker                 | `sendToReview()`                             | All tasks completed                                        |
| Withdraw review            | Broker                 | `withdrawReview()`                           | App in ClientReview                                        |
| Return review              | Contractor             | `returnReviewToBroker()`                     | Task in FinalReview                                        |
| Approve/Decline            | Broker                 | `approveDecision()` / `declineApplication()` | App at ReadyForSubmission                                  |
| Record bid outcome         | Broker                 | `bidOutcome()`                               | App in PendingBidOutcome                                   |

---

## 7. Reopening Deep Dive

There are **two distinct reopening flows**:

### Broker Reopens a Task (Pre-Submission)

**Scenario:** Application is in `Draft_New` or `PendingSuretyApproval_ReadyForSubmission`. Broker finds an error.

**Code:** `applicationStatus.service.ts → reopenTask()`

**What happens:**

1. Task status → `InProgress`
2. Step status → `InProgress`
3. Application status logic:
   - If app was `PendingSuretyApproval_ReadyForSubmission` → becomes `PendingSuretyApproval_Reopened`
   - If app was already `PendingSuretyApproval_Reopened` → stays `PendingSuretyApproval_Reopened`
   - If app was `PendingSuretyApproval_Reopened_By_Contractor` → stays that
   - Otherwise → becomes `Draft_New`

**Guard:** Cannot reopen if app is finalized (`PendingSuretyApproval_Closed` or any `PendingBidOutcome_*`).

### Contractor Reopens a Task (Post-Submission)

**Scenario:** Application is at `PendingSuretyApproval_ReadyForSubmission`. Contractor wants to correct something.

**Code:** `applicationStatus.service.ts → reopenTaskByContractor()`

**What happens:**

1. Task status → `Reopened` (not `InProgress` — this is a distinct status)
2. Application status → `PendingSuretyApproval_Reopened_By_Contractor`
3. When contractor starts editing → task becomes `Rework`
4. When contractor returns the task → broker gets email "Reopened form updated by client"

**Key distinction:** `Reopened` vs `Rework` — `Reopened` means contractor just opened it, `Rework` means they're actively editing.

### Final Review Reopening

**Scenario:** Application is in `ClientReview_InClientReview`. Contractor wants to edit a form they're reviewing.

**Code:** `applicationStatus.service.ts → finalReviewReopenTask()`

**What happens:**

1. Task status → `FinalReview_Reopened`
2. Contractor edits and returns → task becomes `FinalReview_Updated` (signals to broker that changes were made)

---

## 8. Task System Explanation

### Task Status Lifecycle

```
New (broker side, not yet assigned)
  ↓ broker assigns to contractor
Assigned (contractor receives it)
  ↓ contractor opens it
InProgress (contractor is editing)
  ↓ contractor submits
Returned (back to broker)
  ↓ broker reviews and marks complete
Completed

--- OR if broker reopens ---
Completed → InProgress (broker reopened)

--- OR if contractor reopens ---
Completed → Reopened (contractor just opened)
Reopened → Rework (contractor is editing)
Rework → Returned (contractor submits again)

--- Final Review path ---
Completed → FinalReview_InFinalReview (sent to client review)
FinalReview_InFinalReview → FinalReview_Completed (no changes)
FinalReview_InFinalReview → FinalReview_Reopened (contractor wants to edit)
FinalReview_Reopened → FinalReview_Updated (contractor made changes)
FinalReview_Updated → FinalReview_Completed (broker finalizes)
FinalReview_InFinalReview → FinalReview_Returned (old path, now deprecated)
FinalReview_Returned → FinalReview_Resolved (broker acknowledges)
FinalReview_Resolved → FinalReview_Completed (broker marks final)
```

### Task Assignment to Shareholders

The `ownershipAndPersonalFinancial_personalFinancial` task is special — it's assigned to individual **shareholders** (company owners), not the contractor company. Each shareholder gets their own task instance (identified by `keyId` = the shareholder node ID in the ownership chart). This is why `provideStepsAndTasks()` has special handling for the `ownershipAndPersonalFinancial` step.

### Automatic Task Completion Cascade

In `completeTask()`, there's a cascade:

1. Mark the task as `Completed`
2. Count all tasks in the step — if all completed → mark step as `Completed`
3. Count all steps in the application — if all completed → mark application as `ClientReview_ReadyForReview` (or `PendingSuretyApproval_ReadyForSubmission` if in final review)

This is done inside a **Prisma transaction** to ensure atomicity.

---

## 9. Database + Prisma Flow

### Key Models

```
SuretyApplication
  ├── status: SuretyApplicationStatus
  ├── statusForBroker: JSON (computed broker dashboard status)
  ├── statusBeforeFinalReview: (snapshot for rollback)
  ├── applicationType: SuretyApplicationType
  ├── bondType / facilityType
  ├── bondDecisionStatus / facilityDecisionStatus
  ├── checklistNumber: Int
  ├── contractorId → Contractor
  ├── referenceFacilityId → SuretyFacility
  ├── sourceApplicationId → SuretyApplication (for riders/conversions)
  ├── bondRequisition_* (JSON fields for each form section)
  └── suretyCheckListSteps[]
        └── suretyCheckListTasks[]

SuretyCheckListStep
  ├── key: SuretyCheckListStepKey
  ├── status: SuretyCheckListStepStatus
  ├── statusBeforeFinalReview
  └── suretyCheckListTasks[]

SuretyCheckListTask
  ├── key: SuretyCheckListTaskKey
  ├── keyId: String? (for shareholder tasks)
  ├── status: SuretyCheckListTaskStatus
  ├── statusBeforeFinalReview
  ├── assignedBrokerId → Broker
  ├── assignedContractorId → Contractor
  ├── assignedShareholderId → String (ownership node ID)
  ├── docRequestListItemId → DocRequestListItem (for document tasks)
  └── contractorComments

SuretyFacility
  ├── contractorId
  ├── aggregateLimit / singleLimit
  ├── renewalDate / expiryDate
  └── suretyProviders

SuretyBond
  ├── suretyApplicationId
  ├── status: SuretyBondStatus
  └── (bond form data)
```

### The `statusForBroker` Auto-Sync Extension

This is a sophisticated Prisma extension in `suretyApplication.extension.ts`. Every time a `SuretyApplication`, `SuretyCheckListStep`, or `SuretyCheckListTask` is updated with a status change, the extension **automatically recomputes** the broker dashboard status (`statusForBroker`) and saves it as a JSON field.

This means the broker dashboard status is always pre-computed and stored — no need to recalculate on every read. The `provideApplicationStatusForBroker()` function in `applicationStatus.provider.ts` contains the full logic for what label to show.

### Prisma Transactions

Used extensively in status transitions to ensure consistency:

```typescript
// Example from completeTask():
await prisma.$transaction(async (tx) => {
  // 1. Update task status
  await tx.suretyCheckListTask.update(...)
  // 2. Check if all tasks in step are done → update step
  await tx.suretyCheckListStep.update(...)
  // 3. Check if all steps are done → update application
  await tx.suretyApplication.update(...)
});
```

The `statusBeforeFinalReview` fields on Application, Step, and Task are used as a **snapshot** so that when a review is withdrawn (`withdrawReview()`), everything can be rolled back to its pre-review state.

---

## 10. Full Application Journey Diagram

### Path A: Broker Creates Facility Application (New Client)

```
[Broker] Creates Application
         ↓
    Draft_New
    (Broker fills forms, assigns tasks to contractor)
         ↓
    [Contractor fills assigned tasks → returns them]
    [Broker completes tasks one by one]
         ↓ (all tasks completed automatically)
    ClientReview_ReadyForReview
         ↓ [Broker sends to client review - optional]
    ClientReview_InClientReview
    (Contractor reviews each form, returns with/without comments)
         ↓ (all forms reviewed by contractor)
    PendingSuretyApproval_ReadyForSubmission
         ↓ [Broker submits to surety company externally]
         ↓ [Broker enters decision]
    PendingSuretyApproval_Closed
    (bondDecisionStatus = Approved / Declined)
```

### Path B: Broker Creates Bid Bond (Existing Client)

```
[Broker] Creates Bid Bond Application
         ↓
    Draft_New
    (Fewer forms - just bond requisition)
         ↓ (all tasks completed)
    ClientReview_ReadyForReview
         ↓ [optional final review]
    PendingSuretyApproval_ReadyForSubmission
         ↓ [Broker enters Approved decision]
    PendingSuretyApproval_Closed (Approved)
         ↓ [Bid Bond issued → contractor submits bid]
    PendingBidOutcome_InBidding
         ↓ [Broker records outcome]
    PendingBidOutcome_ContractAwarded ──→ [Convert to Final Bond]
    PendingBidOutcome_ContractLost
    PendingBidOutcome_BidClosed (auto-expired by cron)
```

### Path C: Contractor Creates Bond Request

```
[Contractor] Creates Bond Request
         ↓
    Contractor_Draft
    (Contractor fills project details, bond details)
         ↓ [Contractor submits]
    Contractor_Submitted
    (Broker sees "New Request" in dashboard)
         ↓ [Broker accepts/processes]
    Draft_New
    (Broker takes over, may assign more tasks)
         ↓ ... continues as Path B
```

### Reopening Paths

```
PendingSuretyApproval_ReadyForSubmission
         ↓ [Broker reopens a task]
    PendingSuretyApproval_Reopened
         ↓ [Broker fixes and re-completes]
    PendingSuretyApproval_ReadyForSubmission

PendingSuretyApproval_ReadyForSubmission
         ↓ [Contractor requests reopen]
    PendingSuretyApproval_Reopened_By_Contractor
         ↓ [Contractor edits and returns]
    PendingSuretyApproval_Reopened_By_Contractor (with returned task)
         ↓ [Broker re-completes]
    PendingSuretyApproval_ReadyForSubmission
```

---

## 11. Important Business Insights

1. **Two types of applications:** Facility (LOC — Line of Credit) and Bond. A contractor must have an approved Facility before they can get individual Bonds. The system enforces this: `"Cannot create a bond application without an active facility"`.

2. **Combined applications exist:** A broker can create a combined `FacilityBidBond` application — applying for the LOC and a Bid Bond simultaneously. This maps to higher checklist numbers (7–14).

3. **Bid Bond → Final Bond conversion:** When a contractor wins a bid, the broker can convert the Bid Bond application into a Final Bond application (`convertBidBondToFinalBond()`). The new application is pre-filled with data from the original.

4. **Subscription credits:** The brokerage pays for a plan that includes a certain number of facility and bond credits. Every application creation deducts credits. This is enforced in `planService.checkApplicationCredits()` before creation.

5. **Shareholder personal financials:** Each company owner (shareholder) fills out their own personal financial statement. These are tracked as separate task instances with `keyId` pointing to the ownership chart node.

6. **D&B (Dun & Bradstreet) integration:** Legal status data is auto-populated from D&B via `contractorDuns.service.ts`. The system notes: "We retrieved the contractor's legal information from Dun & Bradstreet if available."

7. **Master Profile sync:** Contractor profile data can be synced into the application forms. The `applicationAutoSync.service.ts` handles automatic sync, and brokers can trigger manual sync.

---

## 12. Important Technical Insights

1. **Prisma Extension for auto-computed status:** The `suretyApplication.extension.ts` intercepts every `update` call on Application/Step/Task and automatically recomputes `statusForBroker`. This is a reactive denormalization pattern — the computed status is stored, not calculated on read.

2. **`statusBeforeFinalReview` snapshot pattern:** Before entering final review, the current status of every application/step/task is saved in `statusBeforeFinalReview`. If the broker withdraws the review, everything is restored from this snapshot. This is a manual rollback mechanism.

3. **Checklist number as a configuration key:** The `checklistNumber` (1–28) is the single key that determines the entire form structure of an application. It's computed once at creation time by `provideChecklistNumber()` based on `applicationType` and `hasFacility`.

4. **Task `keyId` for multi-instance tasks:** The `ownershipAndPersonalFinancial_personalFinancial` task can have multiple instances — one per shareholder. The `keyId` field stores the shareholder's node ID from the ownership chart. This is the only task type that works this way.

5. **Cron jobs for automation:**
   - `bidExpiryCheck` (every hour): Auto-closes expired bid bonds
   - `finalReviewReminder` (every 2 hours): Reminds contractors about pending final reviews
   - `aiScan` (every 5 min): AI scanning of uploaded documents
   - `pdfConversion` (every 1 min): Converts uploaded documents to PDF

6. **Raw SQL for contractor bond listing:** The `getContractorBondApplications()` method uses `prisma.$queryRaw` with dynamic `ORDER BY` clauses for sorting on JSON fields. This is because Prisma ORM doesn't support sorting on JSON-extracted values natively.

---

## 13. Hidden Complexities

1. **The `provideTaskKeysToOmit` and `provideTaskKeysContractorCantAccess` lists** — certain tasks (like `coverPage`, `gatherDocument`, `clientFinalReview`) are excluded from completion counting and contractor visibility. This is why the step completion logic has `OR` conditions with `notIn` filters.

2. **`FinalReview_Updated` is treated as completed** — `isTaskCompleted()` returns `true` for `FinalReview_Updated`. This means a task with contractor changes is still considered "done" for progress purposes, but the broker can see the indicator that changes were made.

3. **The `Draft_FormReturned` and `ClientReview_FormReturned` statuses exist in the enum but are not actively used** in the current flow. The system uses task-level `Returned` status + `hasReturnedTask` flag instead. These appear to be legacy or planned statuses.

4. **`PendingSuretyApproval_Reopened_By_Contractor` is missing from `provideStatusesFromStage()`** — it's not included in the `PendingSuretyApproval` stage list in `applicationStage.provider.ts`. This means it won't appear in stage-filtered queries. This looks like a bug or intentional omission.

5. **The `statusForBroker` JSON field** is a denormalized computed field. If the extension fails or is bypassed (e.g., `updateMany`), this field could become stale. The extension only intercepts `update`, not `updateMany`.

6. **Bid bond auto-close adds 7 extra days** beyond the acceptance period: `tenderDate + acceptancePeriodInDays + 7`. This grace period is hardcoded.

7. **Applications are filtered from the broker dashboard** after 2 weeks of inactivity for `PendingSuretyApproval_Closed` and closed bid outcome statuses. This is a soft-hide, not a deletion.

---

## 14. Advice for New Developers

1. **Start with `applicationStatus.service.ts`** — this is the heart of the system. Every status transition lives here. Read it top to bottom before touching anything else.

2. **Understand the three-level hierarchy:** Application → Step → Task. Status changes cascade upward (task completion can trigger step completion, which can trigger application status change). Always look for the cascade logic in `completeTask()` and `returnReviewToBroker()`.

3. **The `checklistNumber` is your map.** When you see a bug about "wrong forms showing up" or "missing tasks," trace it to `provideChecklistNumber()` and `provideStepsAndTasks()`.

4. **`statusBeforeFinalReview` is a snapshot, not a history.** It only stores the last pre-review state. If you need full history, use the audit trail.

5. **The Prisma extension in `suretyApplication.extension.ts` runs on every status update.** If you're debugging why `statusForBroker` is wrong, check if the extension is being triggered (it only fires on `update`, not `updateMany` or `upsert`).

6. **Two different "reopen" concepts exist:** broker-reopen (task goes to `InProgress`) vs contractor-reopen (task goes to `Reopened` then `Rework`). The distinction matters for email notifications and status labels.

7. **The `terminalApplicationStatuses` array** in `applicationStatus.provider.ts` is the gate for "is this application done?" Many guards check `isApplicationFinalized()` which uses this array. If you add a new terminal status, add it here.

8. **Cron jobs are your background workers.** The bid expiry check is the only automated status transition. Everything else is manual (triggered by API calls). Don't assume status changes happen automatically unless you see a cron job doing it.
