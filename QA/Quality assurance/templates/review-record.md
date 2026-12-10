# Human QA review: <ticket, gate and revision>

**Template — no decision or human verification is recorded yet.** Retain each actual decision; do not overwrite earlier requests or replies.

| Field | Recorded fact |
| --- | --- |
| Ticket / gate / request revision | <ID and G1–G5> |
| Target build / context revision | <exact identities> |
| Discovery references / versions | <OBS IDs and entry versions or None used; separate from human sources and served build> |
| Request date / human reviewer | <actual values> |
| Decision requested | <one specific scope, finding, execution or handoff decision> |
| Supporting plan/results | <direct links> |
| Feature understanding | <reviewed revision, flow and criterion IDs, material changes or open questions> |
| Case evidence | <G2/G4 batch reference or G3/G5 settled checkpoint evidence as applicable> |

## Briefing supplied

Summarize the objective, itemized checks/claims, expected outcomes or evidence, rationale, alternatives, uncertainty, limits and exact next authorization. The conversational request itself must contain essential context; a link here cannot replace it.

Record the cases under review in the [standard test-case table](../test-case-table.md), as presented to the reviewer:

| Test ID | Scenario | Test case | Preconditions | Steps to reproduce | Test data | Expected result | Actual result | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |

**Why these cases:** <selection rationale and exclusions as briefed>.

## Focused confirmation for G3

Supply exact preconditions, inputs, numbered actions and observable checkpoints to confirm the finding. Include the cause/evidence check, severity impact, priority urgency, current defect state and corrective approach. Ask for observations and an approve/reject/change/investigate/blocked response. The human need not replay the entire agent suite.

## Actual response and review method

Not received. When supplied, record the human's actual reply and date, what they reviewed or reproduced, observations, conditions and unresolved limits. If the method was not supplied, say so. A brief approval is not evidence of unreported manual testing or source inspection.

## Consequences and next checkpoint

Record exactly what is now authorized and what remains unapproved. Findings acceptance does not authorize fixed execution; a local QA handoff is not production release authority. Record waiting state and avoid duplicate unanswered requests.

For G5, link the prepared [release-notes/sign-off/handoff packet](completion-handoff.md). Identify the target, exit-criteria evidence, accepted conditions, next-owner actions, authorized delivery and any required receipt. Record the actual decision first, then update delivery/receipt from observations. Do not claim that publication establishes another owner's acceptance or close required handoff work while it remains pending.

For a G3 return to Rework, link the failed original confirmation, current defect ticket revision, fix key, assessed target and assessment digest. Record the actual reviewer and decision before the move. [Rework evidence](../../../automation/regression/README.md#return-the-original-failure-to-rework)

## Applicable process records

Link strategy/coverage/design/data/configuration or regression revisions actually reviewed, the affected condition/case/charter IDs and their limits. Preserve the original reply and decision scope. A record revision or helper-generated count does not establish approval. Link any material change to its affected gate through [QA Process Context](../../../QA%20Process%20Context/README.md).

## Connection reasoning reviewed

Company-source basis and decision versions, when configured: <exact manifest/understanding references>. Actual thread/history freshness and analysis coverage: <receipts and limits>. Applicable release/environment/effective timing and changed rules/cases: <IDs and rationale>. Distinguish an owner decision already made in Slack from this human QA gate decision. Record one focused material question when needed; unchanged evidence refresh does not require routine reapproval.

Record the applicable [map](../../../Application%20Flow%20Map/README.md) revision/IDs, candidate paths, actual source authority and uncertainties supplied to the reviewer. Preserve corrections and responsible-owner decisions. Review of map capture, approval of intended policy and bounded execution authorization must not be conflated.
