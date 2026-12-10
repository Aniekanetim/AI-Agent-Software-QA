# Test plan: <assignment ID and objective>

**Template — not an approved plan or execution record.** Replace fields with supplied facts. Link this plan from its board ticket.

| Field | Value |
| --- | --- |
| Assignment / plan revision / author / date | <values> |
| Testing objective and types | <UI, API, usability, performance, accessibility, security or combination> |
| Target build and environment | <exact identity and location> |
| Test basis | <source sections, context/design revisions, rule/criterion IDs> |
| Discovery references | <OBS IDs/entry versions and request, or None used; observations are not requirement authority> |
| Human reviewer and current gate | <reviewer; G1/G2; Pending unless decided> |

## Scope and risk selection

State the user/business risk, in-scope behavior, exclusions, entry/exit criteria, assumptions and missing information. Rank plausible failure areas by impact, likelihood/uncertainty and effort. Explain why these checks were selected and what reasonable alternatives remain uncovered. Use the number of cases the objective needs; do not inherit another assessment's minimum.

## Proposed checks

| Test ID | Scenario | Test case | Preconditions | Steps to reproduce | Test data | Expected result | Actual result | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| <stable ID> | <feature or behavior> | <specific check> | <starting state> | 1. <action><br>2. <action> | <exact inputs/accounts> | <observable outcome from the test basis> | Not run | Not run |

**Why these cases:** <why they were selected over alternatives, the requirement or risk each covers, and what is deliberately excluded>. **Method:** <tool or runner per case where it matters>.

Use the [standard test-case table](../test-case-table.md) column rules. Link the actual suites for concrete inputs and numbered steps. Distinguish technical preparation from the action being tested. Non-functional work needs named criteria, workload/measurement or inspection method, and limits.

## Readiness and execution bounds

Record tool/script/assertion checks, target identity verification, access, isolated data, working directories/commands, expected duration/resource limits and stop conditions. Identify any rerun policy; do not silently retry a failed observation until green. Tool availability does not prove readiness of the test oracle.

## Review request and record

Present the complete self-contained briefing in the conversation before requesting a decision. State exact allowed next work and exclusions. Record the actual reply, scope/build/plan revision and reviewed evidence in a [review record](review-record.md). Do not pre-fill approval. A material change returns to the affected gate.

## Project process and design basis

Link applicable [QA Process Context](../../../QA%20Process%20Context/README.md) strategy/risk, coverage, data/configuration and regression records with revisions and actual owners. Identify coverage items and denominator before execution. Explain the chosen interface/objective, techniques and relevant positive/negative/edge challenges. Link bounded exploratory charters for additional questions; no perspective or technique quota applies. Missing intent remains an original owner question; proposed checks cannot establish their own expected behavior.

## Change-impact basis

Link [Application Flow Map](../../../Application%20Flow%20Map/README.md) revision/IDs and the [impact briefing](../../../QA%20Process%20Context/Regression%20Management/impact-analysis.md). Explain source-backed propagation, selected checks, exclusions, conditions and gaps. A helper candidate list is supporting preparation, not the full human approval briefing or a test verdict.

## Tool and data decisions

Link [tool selection](../../../automation/tools/task-selection.md) and the actual [data preparation record](../../../QA%20Process%20Context/Test%20Data%20Management/data-preparation-record.md). Explain selected tools/operations and fit, alternatives/limits, actual constraints, generation/preparation/reuse mechanism, required state and permission sources. Routine synthetic inputs need no per-value approval within task preparation. Distinguish prepared inputs from verified application state; list precise blockers and independent work. Keep existing review gates and commands applicable.
