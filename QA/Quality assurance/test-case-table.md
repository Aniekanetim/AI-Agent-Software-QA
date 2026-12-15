# Standard test-case table

Every review presents its cases in one table, so the QA engineer can see at a glance what was tested, what is planned next and what happened. The same table is used in the conversation, in plans, in results and in review records.

| Test ID | Scenario | Test case | Preconditions | Steps to reproduce | Test data | Expected result | Actual result | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| <stable case ID> | <the feature or behavior in plain words> | <the specific thing this case checks> | <starting state that must be true before step 1> | 1. <action><br>2. <action> | <exact inputs, accounts and records used> | <observable outcome from the agreed test basis> | <what was actually observed, or Not run> | <Not run / Pass / Fail / Partial / Blocked> |

Below the table, add a short **Why these cases** note: why these cases were selected, what they cover and what is deliberately left out. The informed-approval rules require this reason; the table carries the cases, the note carries the selection.

## How to fill each column

| Column | Rule |
| --- | --- |
| Test ID | The case's stable ID. Keep it unchanged across plans, runs and retests. |
| Scenario | The feature or user behavior, written so someone new to the project understands it. |
| Test case | One sentence naming the specific check. |
| Preconditions | The starting state the first step relies on: role, account, data and page or record. |
| Steps to reproduce | Numbered actions a person could follow without opening other files. Keep technical preparation out of the steps. |
| Test data | The exact values, accounts, records or payload names used, so the case can be repeated. |
| Expected result | The observable outcome taken from the agreed test basis, not from the implementation. Number it per step when several steps have checkpoints. |
| Actual result | What was observed, with a link to the evidence. Write **Not run** for planned cases. Never edit the expected result to match what happened. |
| Status | **Not run** for planned cases; otherwise the actual verdict: **Pass**, **Fail**, **Partial** (conditions became invalid part-way) or **Blocked** (the precondition could not be established). |

## Which rows each review shows

| Review | Rows in the table |
| --- | --- |
| G1/G2 plan and execution approval | Every proposed case, each with Actual result and Status **Not run** |
| During execution | Executed rows with their actual results; remaining rows still **Not run** |
| G3 findings | The failed and blocked rows, linked to their defect tickets |
| G4 fix and retest | The original failing case and each regression case: planned rows before approval, actual results after the run |
| G5 completion and handoff | The executed rows behind the release decision, or a link to the full results table when it is long |

A planned table and an executed table can be one table: run rows show actual results, the rest show **Not run**. Defect reports keep their own reproduction section; the table shows the case and links the defect.

## Producing the table from case records

The case-execution helper prints this table from the reviewed records:

```shell
npm run qa -- cases table --input <batch reference JSON>
npm run qa -- cases table --id <execution ID>
```

The first form prints a reviewed batch as planned cases. The second prints an execution with what each checkpoint observed. Case records can carry `scenario`, `testCase` and `testData`, and each observation can carry `actual`, the plain-language description shown as the Actual result. Older records without these fields still print; the helper falls back to the feature, check ID and recorded outcome. See [case checkpoints](../../automation/execution/README.md).
