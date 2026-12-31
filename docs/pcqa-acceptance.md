# PCQA v2.0.0 acceptance matrix

Review against the agreed choices, including every full-scope inspection, separate one-question conversations, a dedicated board, silent clean runs and Level 4 on enable. [Operating guide](../automation/pcqa/README.md) · [Original tests](../automation/tests/pcqa.test.ts) · [Remediation tests](../automation/tests/pcqa-remediation.test.ts).

The evidence column distinguishes checks on controlled applications, simulated transports and implementation review. A fixture cannot certify an adopting project's host or authorize real-world actions. No production target or private project is required.

| ID | Phase | Implementation | Evidence and remaining environment checks |
| --- | --- | --- | --- |
| 1 | A/B | Source feeds, project Markdown, live board reader, deployed HTTP and browser observations | Loopback JSON and local context tested. Verify access and freshness for each real provider. |
| 2 | A | Full inventory per role, scoped link and query traversal, bounded interactive exploration, explicit journeys | Default link, query and tab fixtures. Map hidden workflows and review gaps before accepting completeness. |
| 3 | A | DOM, visual, API, permission, workflow, latency and configuration observations | Browser and HTTP fingerprints tested. Business rules and integrations need observable signals or profiles. |
| 4 | A | Independent role contexts and marker checks | Two-role inspection and missing access tests. Verify real sessions. |
| 5 | F | Time slots, intervals, manual runs, deduplicated queued events and build, deployment or merge signal polling | Interval, slot, duplicate, overlap and build poll fixtures. Verify subscribed targets. |
| 6 | F | Agent-guided onboarding, Settings, setup preview and natural interval and level parsing | Preview parsing tested. Exercise the adopting host conversation. |
| 7 | F | Interactive command, worker, local service registration and remote Linux provisioning | Service and remote plans tested. Actual OS startup, logged-out behavior and remote access require separate verification. |
| 8 | A | Validated map, project context and QA-confirmed inspection baseline | Unlinked map route fixture with human baseline decision. |
| 9 | A | Environment, roles, allowed paths, excluded prefixes and workflow permissions | Route and scope-change tests. |
| 10 | B | Collect supporting sources before clarification and use them for reasoning | Local context and controlled source endpoint. Validate real information scope. |
| 11 | B | Single pending question with adaptive domain and model follow-ups | Transaction and locale clarification fixtures. Real model quality requires evaluation. |
| 12 | B | Separate conversation, revision, deferral and decision per change | Two independent changes, stale correction checks. |
| 13 | B/D | Reminders, corrections, deferred work, stakeholder questions and explicit contact permission | Contact authorization, delivery state and deferral tested. Verify actual recipients. |
| 14 | B | Confirmed independent tasks run while unresolved dependencies hold affected work | Independent execution fixture. |
| 15 | C | Post-confirmation impact tracing, model plans, boundary partitions, browser/API journeys and regression | Numeric boundaries, model protocol, dependent case and Chrome fixtures. Review generated cases with the actual model. |
| 16 | G | Per-action review, deny or automatic execution. Release sign-off remains external. | Preset, execution approval, stale decision and write denial tests. |
| 17 | C/F | Build and deployment binding, queued signals, supersession and evidence retention | Same-content build change and interrupted event queue tests. |
| 18 | C/E | Discovery log and independent task lifecycle | No draft before confirmation, defect and retest sequence. |
| 19 | D | Exact cross-reference, title candidates and required duplicate disposition | Title matching fixture. Review ambiguous matches and provider reach. |
| 20 | D | Inbox, desktop, Slack, Teams, Graph email, GitHub, Jira, ClickUp, summaries and acknowledgements | Simulated provider receipts. Confirm actual desktop, API identities and delivery separately. |
| 21 | E | No routine success notifications on unchanged inspection | Silent no-change fixture. Reminders, digests and blocked work are separate events. |
| 22 | E | Inspection timeline, classifications, change and result history, historical filters | Change history and verified fix fixture. Check historical completeness after migration. |
| 23 | E | QA no-test receipt and reason without task creation | Explicit no-test fixture. |
| 24 | E | Separate observations, confirmation revisions, verification snapshots and contradictory outcomes | Failed and corrected requirement history tested. |
| 25 | G | Third CLI pipeline with independent state and no assigned-ticket release transition | Pipeline and existing regression suite. |
| 26 | G | No project, actor, state, job or provider selection on clone | Empty-state and disable tests. |
| 27 | G | Level 4 default on explicit enable | Preset and activation assertions. |
| 28 | G | Action overrides, journey and provider allowlists, signed QA input option | Override, deny, identity and replay fixtures. Verify key ownership and OS access controls. |
| 29 | C/D | Confirmed fix candidates, deployment retest, retained attempts, external issue comments | Automatic text retest and simulated tracker update. Unexplained changes return to QA. |
| 30 | A/G | Read-only default and separate scoped discovery steps for approved interactions | Browser profile and simulated API authorization tested. Verify each real operation and cleanup plan. |
| 31 | A | Map gaps, blocked paths, inaccessible roles, page and state limits, severity and coverage counters | Unavailable role and mapped route fixtures. Unobservable features need an independent inventory. |
| 32 | G | Weighted risks, dependencies, historical failures, release urgency, capacity cost and QA override | Override tested. Calibrate weights for the adopting application. |

## Second audit regression coverage

The [PCQA regression suite](../automation/tests/pcqa-remediation.test.ts) exercises the following behaviors on disposable applications. Run the full suite with npm test. After building, run the compiled automation/tests/pcqa.test.js under .local/build with PCQA_TEST_BROWSER=1 and an installed Chromium. Browser tests are conditional in the default local command.

| Phase | Requirements revisited | Evidence to review |
| --- | --- | --- |
| I | 1, 10, 11, 12, 14, 15, 17, 24 | Repeated corrections discard superseded limits. Context changes invalidate pending and confirmed work. |
| J | 15, 24, 29 | HTTP cannot prove display. Hidden text fails in Chromium and the corrected UI passes on a separate attempt. |
| K | 16, 27, 28, 30 | Deny strategy, cases or data before planning. Suppress unauthorized discovery requests and report the gap. |
| L | 2, 3, 4, 8, 9, 31 | Explore scripted navigation, report unknown controls, reconcile inventory and retain missing observations. |
| M | 11, 12, 13, 14 | Restore the pending question after deferral and a further inspection. |
| N | 17, 22, 23, 24, 29 | Distinguish expired verification, failed attempts, retests and explicit no-test decisions. |
| O | 19, 20, 21, 32 | Match related titles, distinguish acceptance from delivery, reconcile interrupted dispatch, resume a bounded worker. |
| P | 5, 6, 7, 18, 25, 26 and cross-cutting checks | Run existing schedule, worker, clean-state, independent board and pipeline tests alongside the new regression scenarios. |

These are controlled checks. The observed inventory bounds coverage. Unmapped business rules need explicit sources and journeys. Title matching produces candidates for QA review. It cannot establish semantic identity for every ticket.

## Third audit acceptance scenarios

The [independent command-level suite](../automation/tests/pcqa-acceptance.test.ts) starts a disposable HTTP application and uses the same command interface as the worker. It derives expected outcomes from the test scenario and observes requests, decisions and recorded attempts. It uses an isolated provider fixture for matching. No external credentials are necessary.

| Phase | Requirements | What the test or review establishes |
| --- | --- | --- |
| Q | 10, 11, 12, 15, 24 | Opposing statements block confirmation. Corrected rules can proceed. A wrong literal or unrelated HTTP status cannot verify a confirmed text or JSON outcome. |
| R | 15, 24, 29 | Chrome rejects a transparent ancestor and verifies the subsequent visible fix. The test uses the current viewport. |
| S | 14, 17, 22, 24, 32 | A split attempt restarts when an earlier label changes. An expired prerequisite blocks the dependent task. Fresh regression cases use the right scope. |
| T | 1, 2, 3, 4, 8, 9, 31 | Missing supporting information is identified before intent review. A keyboard-focusable custom control exposes a changed scripted view. Validate inventory against independently maintained maps for the adopting project. |
| U | 15, 16, 28, 29, 30 | An approved GET operation can be retested after a same-build fix. A successful POST is held for replay review. |
| V | 13, 20, 21 | A queued request for a resolved question receives no delivery receipt. Delivery already completed cannot be recalled. |
| W | 19, 32 | A late model match blocks execution, a stale disposition is rejected and a scoped decision allows distinct work. Check and time budgets bound scheduling between actions. |
| X | 5, 6, 7, 18, 23, 25, 26, 27 and the full matrix | Run the new suite alongside existing lifecycle, service-plan, onboarding, no-test, isolated board, Level 4, clean-clone and pipeline regressions. |

### Fourth audit remediation

The [acceptance scenarios](../automation/tests/pcqa-acceptance.test.ts) use disposable applications. The matrix above remains the baseline for all 32 requirements.

| Phase | Requirements revisited | Acceptance criteria |
| --- | --- | --- |
| Y | 11, 15 | Detect opposing active and passive permissions. Ask for a correction when an outcome is unresolved. Check every confirmed outcome against manual, model and adapter plans. |
| Z | 3, 15, 24 | Reject a matching JSON body on an unexpected HTTP error. Check status and payload on one request. Detect prohibited browser text below the fold. |
| AA | 17, 22, 24 | Hold writes when the operation build differs. Prevent reuse of an old plan after profile changes. Keep historical results. |
| AB | 1, 2, 3, 8, 31 | Inspect unlinked dependencies, report excluded targets and detect changed behavior behind delegated navigation. |
| AC | 19, 20 | Ignore canceled or completed local references. Retire queued confirmation requests when their revision expires. |
| AD | 1–32 | Run repository regressions and browser scenarios. Inspect current versus historical verification after configuration changes. Repeat the adoption checks below for a real environment. |

Run npm test for repository checks. With Chromium configured, set PCQA_TEST_BROWSER=1 and run node .local/build/automation/tests/pcqa.test.js for browser-enabled coverage. The controlled checks do not establish exhaustive discovery of an arbitrary product, universal natural-language understanding or live provider delivery.

## Fifth audit remediation

The [executable acceptance cases](../automation/tests/pcqa-acceptance.test.ts) cover the following failure paths. Run the browser cases as well as the default suite. The 32-row matrix above remains the release checklist.

| Phase | Requirements | Evidence to check |
| --- | --- | --- |
| AE | 11, 12, 13 | Conflicting statuses prevent confirmation. A conditional rule supports stakeholder contact, ordinary answers and binding to the approved state profile. |
| AF | 14, 15, 24, 29 | A POST and unrelated GET cannot jointly pass one response contract. Retesting observes the original changed element. |
| AG | 4, 15, 24 | The selected Save response reports HTTP 500 even when the document and banner imply success. Monitoring masks leave prohibited text available for verification. |
| AH | 16, 28, 30 | Replay denial holds duplicate cases, repeated discovery writes and duplicate submissions within a browser action. Explicitly permitted repeatable discovery can continue. |
| AI | 1, 2, 3, 31 | Source-only changes enter QA triage. Field length changes, lost permissions and delegated controls beside a recognized control are observable. |
| AJ | 4, 8, 17, 30 | Conflicting operation builds block the baseline. Wrong-role evidence holds a write for reconciliation. Inaccessible routes cannot run discovery writes. |
| AK | 19, 22, 29 | Unknown tickets and longer references cannot absorb a task. Executed failures differ from routes with no test history. A real component fix can still close the task. |
| AL | 1–32 | Run type checking, the complete repository suite, Chromium scenarios and the Windows and Ubuntu package checks. Verify configured provider delivery and actual worker access separately. |

## Sixth audit remediation

The [acceptance scenarios](../automation/tests/pcqa-acceptance.test.ts) exercise the following decisions with disposable applications. Run the browser cases with `PCQA_TEST_BROWSER=1` and a configured Chromium executable.

| Phase | Requirements | Expected behavior |
| --- | --- | --- |
| AM | 11, 15, 24 | An expired-session condition returns to QA. Exact display text rejects a longer phrase and a weaker plan. |
| AN | 15, 24, 29 | A new footer, sibling or parent cannot repair the original defect. A stable ID permits a genuine correction. |
| AO | 4, 24, 30 | A failed fetch fails the operation even when the page reports success. Losing the role marker blocks verification. |
| AP | 16, 28, 30 | Two cases with different unused inputs and the same empty POST body require replay permission. |
| AQ | 8, 10, 16, 24 | Changed evidence invalidates stale baseline and summary decisions and current verification. A changed named operation cannot run under earlier consent. |
| AR | 2, 3, 31 | Detect option values, swaps between query destinations, delegated section controls and changed content after access recovery. |
| AS | 19, 22 | A missing ticket triggers review. History isolates environments and respects time limits on verification records. |
| AT | 1–32 | Run type checking, the repository suite, PCQA browser cases and package checks. Use the matrix above for provider and host validation. |

## Before operational sign-off

Use a disposable test deployment, dedicated accounts and controlled notification recipients. Verify measured versus expected coverage, denied operations, role isolation, actor authentication, duplicate handling, restart recovery, cost and rate limits. Run a real model conversation with deliberate contradictions. Confirm the planner stays idle until the correct QA decision. Exercise a deployment during execution and independently verify destination receipts and cleanup. Keep release authorization separate from internal task closure.
