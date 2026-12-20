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

## Before operational sign-off

Use a disposable test deployment, dedicated accounts and controlled notification recipients. Verify measured versus expected coverage, denied operations, role isolation, actor authentication, duplicate handling, restart recovery, cost and rate limits. Run a real model conversation with deliberate contradictions. Confirm the planner stays idle until the correct QA decision. Exercise a deployment during execution and independently verify destination receipts and cleanup. Keep release authorization separate from internal task closure.
