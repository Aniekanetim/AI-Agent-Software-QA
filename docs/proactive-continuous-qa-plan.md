# Proactive Continuous QA implementation plan

This design targets the reusable framework at 876917c. PCQA is a third pipeline alongside Product Discovery and assigned QA. Its goal is to find and test deployed changes without someone first assigning a testing task. The implementation sequence below is proposed. No monitoring runs merely because someone clones the framework.

## Operating contract

PCQA ships disabled with no target, schedule, account, key, task or permission. Enabling it selects **Level 4 — Extended autonomy** by default. Show the effective permissions during setup and allow per-action overrides. Level 4 permits autonomous planning, design, data preparation, execution, regression, investigation, defect submission, retesting, assessment and internal closure within configured bounds. QA retains change-understanding confirmation and release authorization. A preset alone supplies no credentials, recipients, environment access or authority over another project.

| Preset | Decisions retained by QA in addition to understanding and release |
| --- | --- |
| 1 Supervised | Strategy, cases, data, execution, regression, external submission, retest, assessment and closure |
| 2 Assisted | Strategy, external submission, assessment and closure |
| 3 Autonomous | External submission |
| 4 Extended autonomy | No additional routine decisions within the configured scope |

Apply limits for environment, role, operation, data, provider, channel and destination at the moment of action. A pause, revocation or scope change stops affected work before its next action. Preserve in-flight outcomes for reconciliation. Never infer a QA response from a timer, agent output, developer message or task movement.

## What happens on each run

1. Combine existing approved knowledge with a full initial inspection. QA reviews the baseline. Keep versioned observations, confirmed intent and verified results separate. Existing features do not become a backlog of new work by default.
2. On every scheduled inspection, traverse the entire authorized scope per environment and role, including newly reachable pages and workflows. Default to all authorized areas. Respect exclusions and explicitly allowed discovery interactions, including isolated setup and cleanup. Discovery may observe behavior but cannot run formal tests for an unexplained change.
3. Compare observations with the last reliable state for each area. Capture additions, edits, removals, UI and content differences, rules, permissions, API behavior, integrations, performance shifts, configuration and unexpected behavior. Filter volatile values while retaining evidence. Never infer removal from failed access. A partial scan preserves previous observations for unvisited areas and reports gaps by severity. Log successful no-change runs silently.
4. Correlate all authorized sources, including code, deployments, tickets, designs, documents and conversations. Treat a merge without deployment as a signal awaiting runtime verification. Collect facts and source references before asking QA. Keep conflicting evidence visible.
5. Give every distinct change its own persistent register entry and conversation. Notify QA through configured channels and track delivery separately from acknowledgement. Ask **one adaptive question at a time** about one change. Save responses, unanswered questions, corrections, documents, deferrals and reminders. Allow resume, independent work and authorized requests to others. Only QA can confirm the summary.
6. Before confirmation, prohibit formal impact analysis, scenarios, test drafts, strategies, regression plans and execution for that change. Bind confirmation to the exact summary revision, evidence, environment, observed version, QA identity and time. Changes to intent invalidate dependent decisions. Record false positives and QA decisions that testing is unnecessary with reasons and scope.
7. For confirmed work requiring testing, create or link one internal PCQA task. Match existing assignments and defects before execution to avoid duplicate work. Do not take over the original board or count an existing ticket as confirmation. Rank confirmed work by risk, dependencies, urgency, history and resources. QA can override priority.
8. Trace impact, choose coverage proportionate to risk, prepare data, design cases and execute under the effective policy. Record evidence, issue reports and follow-up work. Never translate an automated assessment into human release sign-off.
9. Monitor throughout clarification and testing. On redeployment, preserve prior results, pause affected work, recheck dependencies and continue independent work. For a known fix with unchanged confirmed intent, reuse the existing basis for authorized retesting and regression. If behavior introduces an unexplained change, open a separate clarification before new design or execution for it.

## Architecture findings and proposed changes

| Existing component | Implementation decision |
| --- | --- |
| AGENTS.md and automation/execution/cases.ts | Current G1–G5 contract assigns decisions to humans. verifyCaseAuthorization checks an exact G2/G4 approval. Introduce a separate PCQA policy decision and execution entry point. Share evidence and checkpoint logic without simulating human approval or weakening the assigned-work verifier. Update the contract with the scoped exception alongside the implementation. |
| automation/company-context/schedule.ts and automation/image/image.ts | The first records scheduler evidence. The second installs snapshot jobs. Add a monitoring runner that verifies actual unattended access and records a heartbeat, missed runs and recovery. A recorded schedule alone is insufficient. |
| automation/flow-map/flow-map.ts and automation/browser | The flow map validates and traces supplied projections. Build a collector using authorized browser and API capabilities. Use the map as an inventory and compare it with observed reachability. Keep human-owned Project Context separate. |
| automation/shared/store.ts and automation/onboarding/conversation.ts | Reuse revision, locking and evidence conventions. Give each change its own prompt history, pending question and confirmation record independent of onboarding. |
| automation/board, automation/task-source and automation/regression | Reuse identifiers and links where possible. Keep a separate register and autonomous board. Coordinate assignment ownership and retests across pipelines. |
| automation/attention, automation/settings, automation/cli.ts and automation/onboarding | Add setup, natural-language controls, status, pause, resume, disable, notification routing and reporting. Verify each configured provider before claiming delivery. |

Keep project-specific records under .local/pcqa/ by default. Store a configuration revision, run history, role-specific snapshots, change records, conversations, task transitions and references to protected evidence. Redact secrets from captured output. Use a stable change identity across scans and separate revisions for new evidence. Serialize overlapping inspections per target, coalesce triggers and reconcile uncertain external writes before retrying. For remote workers use a shared authoritative store or a single writer. Never let independent clones issue duplicate external actions.

## Delivery sequence and acceptance checks

1. **Policy and state.** Implement schemas, disabled defaults, Level 4 selection, overrides and the confirmation boundary first. Verify direct CLI and worker calls cannot bypass it. Existing G1–G5 workflows must still reject missing human approvals.
2. **Inspection.** Build baseline review and full-scope comparison using a controlled application with two roles. Demonstrate a new feature, removal, transient failure, dynamic content, silent clean scan and incomplete scan. Report coverage against known and newly discovered routes.
3. **Clarification.** Persist the register and one-question conversations. Demonstrate independent confirmation, correction, deferral, restart recovery and no-test disposition. Verify that unconfirmed entries generate no test artifacts.
4. **Autonomous board.** Implement prioritization, cross-board matching, impact analysis, design, execution, reporting and retesting. Verify one confirmed change proceeds while another waits, an affected deployment pauses work, and external submission happens once. Exercise every preset and revocation.
5. **Scheduling and integrations.** Support manual runs, 30-minute, 1/4/6/12-hour, daily, selected day/time and custom schedules plus deployment, merge and build events. Support assistant sessions, local background workers and authorized remote runners. Only the remote model can operate with the local computer off. Verify each actual host and expose unavailable capabilities. Support configured assistant, desktop, Slack, Teams, email, task-platform and internal reporting channels. Keep no-change runs silent.
6. **Release validation.** Exercise onboarding and settings on a fresh clone, run type checks and the full suite on Windows and Linux, verify browser and API fixtures, inspect tracked files for project data and document recovery. Report real provider or host integrations separately from fixture results.
