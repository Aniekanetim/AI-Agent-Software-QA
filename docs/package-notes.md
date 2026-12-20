# Package notes

**Version:** 1.18.0. **Created:** 22 October 2026. **Updated:** 10 December 2026. **State:** reusable workflow package.

## Version 1.18.0 — restorable project image

A project can keep a [project image](../automation/image/README.md): the whole project folder, including `.local/` state, `.env` files, sign-in sessions and secrets, in the user's own private GitHub repository. `image setup` creates or reuses the private repository and takes the first snapshot; `image schedule` sets timed snapshots (every 1, 4, 6 or 12 hours, daily, every 2 days, weekly, or on demand only) on the computer's own scheduler; `image restore` brings the project back on another machine byte for byte, restores the project's own Git history, writes host configuration back, reinstalls pinned tools, re-runs tool and browser checks and re-creates the schedule. Onboarding reports a restored project as complete. Installed packages, downloaded browsers and CLIs are rebuilt rather than copied. Onboarding step 5 and **Settings → Project image** offer it; portability and the agent rules name the private image as the one place where secrets may be committed.

## Version 1.17.0 — standard test-case tables in reviews

Every review now presents its cases in one [standard test-case table](../QA/Quality%20assurance/test-case-table.md): Test ID, Scenario, Test case, Preconditions, Steps to reproduce, Test data, Expected result, Actual result and Status, with a short **Why these cases** note under it. Planned cases show Not run; executed cases show what was observed. The approval rules in the QA workflow and `AGENTS.md`, the board check-in, the impact briefing and the plan, review, results, suite and handoff templates use it. `cases table` prints the table from a reviewed batch or an execution. Case records accept optional `scenario`, `testCase` and `testData`, and observations accept an optional `actual` description; existing records and approvals are unchanged and still print.

## Version 1.16.4 — documentation readability

A documentation-only release; no procedure, gate, helper or test changed. `unified_project_context.md` is now a clean template for the adopting project's state, with a capability-state table. Its package release and validation history moved unchanged to [archived shared-progress checkpoints](#archived-shared-progress-checkpoints). `AGENTS.md` opens with eight core rules and a section index, and its sections now follow the order work happens; a company-context disposition paragraph that sat under onboarding now sits with company context. Every original paragraph is retained. The README intro is shorter, with a reading order, and its sections are grouped by workflow stage with the license last.

## Version 1.16.3 — independent source work cycles

A new source-bound cycle reads only its required channels and starts/resumes a generation eligible for that boundary. Unrelated directory cooldowns or incomplete channels no longer hold an independent cycle. Actual connection/method cooldowns survive job changes and reinspection; older broad reads cannot regress newer coverage. Native preparation identifies the precise pending job for import. This completes the new-boundary branch of independent-coverage verification.

## Version 1.16.2 — disposition boundaries and retained admission evidence

Source-dependent no-change dispositions now enforce scoped G5 and post-decision closure reads. Execution operations and checkpoints retain immutable source-admission proof through renewal and recovery. Native catalog failures expose resumable progress with request-specific ownership and read-only discovery. Synthetic verification covers actual persistence crashes, competing processes, superseding decisions, separate regression defects and source-linked post-G5 reconciliation. Historical decisions remain historical; no live Slack workspace or schedule is activated. See [verification and limits](company-context-validation.md).

## Version 1.16.1 — completed source reads and release boundaries

Company-source freshness requires completed relevant page chains and actual read generations. Execution/resumption and G5/publication/closure use distinct source boundaries, preserving unchanged batch approvals and independent case progress. Catalog discovery retains successful pages, cooldowns and cursor history through failures and resumptions. The integrated synthetic journey covers changed-source review, confirmation/regression and handoff. [Upgrade and operating guidance](../automation/company-context/README.md#reviewed-execution-and-g5). Package test results are distinct from adopting-project and authenticated Slack outcomes.

## Version 1.16.0 — selected company Slack context

[Company context](../automation/company-context/README.md) adds native/API Slack access, guarded channel selection during onboarding/Settings, resumable history/thread reads, private versioned sources and separate interpretation coverage. Source-bound understanding and freshness checks extend existing execution, fix disposition and G5 handoff. Explicit decision supersession holds affected work; exact-policy equivalence can renew source evidence without another routine approval. Historical outcomes remain linked to their original basis. No live workspace, source binding or refresh schedule is shipped. [Package verification and limits](company-context-validation.md)

## Version 1.15.2 - reconcile interrupted actions and verify case outcomes

Case execution preserves applicable prerequisite evidence while other cases resume. An interrupted runner action holds the affected case until reconciliation. Conclusive Postman and WebMCP verdicts require matching case-level outcome evidence. Current parent release preparation enforces the same included-fix evidence as G5. [Upgrade guidance](../SETUP.md)

## Version 1.15.1 — enforce checkpoints and open-fix evidence

Product Postman and WebMCP runs require a reserved action with reviewed inputs. Valid prerequisite receipts carry across repeated resumes. Current fix disposition, recovery and parent release verification enforce the reviewed confirmation and regression case evidence. [Upgrade guidance](../SETUP.md)

## Version 1.15.0 — verify cases during execution

G2 or G4 approves the batch, including its source-linked understanding and case checkpoints. The case journal records actual conditions and verdict evidence, preserves interrupted work and groups flow disputes. Current release rounds require settled case evidence for conclusive verdicts. [Case execution](../automation/execution/README.md)

## Version 1.14.3 — G5 binding and fresh inventory checks

Every parent G5 decision binds the exact scope and manifest, including releases with no linked fixes. Connected-board publication, recovery and closure require an authoritative inventory recheck for the specific action. An unchanged recheck uses the existing approval. Recovery retains an already-observed write and flags missing or stale review evidence. [Release handoff](../automation/release/README.md#recheck-a-connected-board-at-publication-and-closure)

## Version 1.14.2 — scope reconciliation and reactivation

Release scope preview and binding reconcile the board, fix ledger and manifest before execution. Connected boards require an authoritative linked-ticket inventory at scope review and a fresh observation for G5. Every local Rework move and its recovery require reviewed original confirmation failure, including moves from Deferred. [Post-fix verification](../automation/regression/README.md)

## Version 1.14.1 — release reconciliation and Rework

G5 checks canonical local or connected-board defect links against the reviewed manifest and fix ledger for the exact release target. An omitted linked fix, unresolved release membership, or stale relationship evidence holds sign-off. Rework requires current G3 evidence that the original failure persists. Recovery preserves observed moves and flags stale review evidence. [Post-fix verification](../automation/regression/README.md)

## Version 1.14.0 — required post-fix regression

[Post-fix verification](../automation/regression/README.md) records confirmation and regression in separate batches under the same reviewed scope. Board check-ins surface pending evidence. Scoped Tested-Ok closure verifies both outcomes, and G5 reconciles the included fixes with the release change manifest and required baseline checks. Matching same-build results can support more than one fix. Existing historical evidence retains its original provenance.

## Version 1.13.0 — mandatory release evidence

Every parent release uses a [current module assessment](../automation/release/README.md) bound to the reviewed G1/G2 scope and exact build. G5 requires retained execution evidence, the actual human decision, and confirmed delivery with acknowledgement where required. Settings stores routing details. Local, live and human-managed board paths apply the rule, and recovery distinguishes unapplied moves from observed moves that still need release review. Open work can reuse traceable results and completed historical records retain their original scope.

This version also includes the [guided data intake](../automation/data/README.md), dataset-use context, onboarding recovery improvements, and reuse of an already connected mailbox from the updates since 1.12.0.

## Version 1.12.0 — compact test-account email aliases

Fresh aliases now keep the entire email local part at 10 characters or fewer. The generated tag uses a compact profile marker and random suffix; readable creator, purpose and run details stay in the private register. Generation checks saved identities and retries collisions. Existing recorded aliases remain unchanged and reusable, including aliases longer than the new limit. Mailbox bases that cannot fit a useful unique tag within the limit fail with a clear message.

Validation adds synthetic checks for the exact limit, collision retry, insufficient mailbox space and reuse of a legacy longer alias. These checks prepare local identities only; they do not establish live provider delivery or register application accounts.

Local validation: `npm run check` passed; `npm test` passed all 273 helper tests. The documentation-link check resolved 575 targets and anchors. CI results are recorded with the pull request after the hosted checks complete.

## Version 1.11.0 — bounded blocker reminders

Adds optional [blocker notifications](../automation/attention/README.md) without changing the seven board statuses or existing testing gates. Supported blocker facts remain on their original tickets. A recipient-specific summary initially presents up to three action groups, with full backlog/paging access. Only an actual shared dependency with matching owner, action and context is grouped. Missing ownership stays explicit; inactive tasks retain their separate review, stop and handoff duties.

Actual preferences establish the designated notifier, host conversation, timezone, quiet hours and item/recipient pacing. Configuration and receipts stay private. The optional settings path preserves completed onboarding and unrelated preferences. Previewing sends nothing; actual presentation needs an atomic claim and host observation. Unknown sends remain held for investigation, while acknowledgements and snoozes never resolve, move or approve work. The shared index is derived and narrowly mutable; immutable evidence is preserved.

Focused regression review reproduced duplicate concurrent presentation, a stale reminder after acknowledgement and an older imported response overriding a newer reminder decision, then retained tests for all three corrections. [Validation and limits](blocker-notification-validation.md) distinguish helper/CLI rehearsals, actual host presentation and adopting-project work. No recipient, ticket, outbound email channel or active schedule is configured by this package. Installed schedule prompts require a separate actual authorized update.

Further pre-merge review found an active optional edit could trap settings when its store became unreadable, and an older blocker event could replace a newer verified state. Settings can now leave that failed edit while preserving its data/recovery identity; restoration resumes the original question. Stale blocker writes are rejected and existing history is projected chronologically without mutation. Unrelated setup, legitimate later updates, idempotent replay and human gates remain intact. The validation record retains the original failures separately from corrected checks.

## Version 1.10.0 — deferred and canceled work

Adds two empty status folders and [shared board lifecycle controls](../automation/board/README.md): stable ID lookup, accountable decisions, recoverable moves, incoming-link proposals, narrowly authorized mutable-index maintenance, deferred reviews and explicit reactivation. Existing onboarding, schedules, product contexts and historical records remain preserved. Active instructions use seven statuses; dated earlier five-folder validation remains historical evidence.

GitHub intake deduplicates inactive tickets and respects assignment/revision scope. Local starts and CI dispatch require eligible ticket bindings; local runners request supported cancellation while actual process/remote outcomes remain separately observed. Reporting permission remains independent. Legacy executions require an evidence-backed reconciliation overlay instead of deletion/reset. [Validation and limits](board-lifecycle-validation.md) distinguish synthetic package checks from adopting-project work.

Pre-merge regression review reproduced evidence mutation by broad link repair, duplicate completed runs during migration and unrelated intake blocked by ordinary code fences. The corrections preserve immutable evidence, stop unsafe old recovery patches, reuse completed legacy results with their original outcomes, require a separate retry decision, and isolate actual malformed lifecycle records from independent work. The new regression cases retain the original failures and distinguish those fixes from the earlier green checkpoints.

## Version 1.9.1 — remaining validation recheck

The [origin/document review follow-up](webmcp-context-guards.md) rejects wildcard/pattern origins and binds helper execution to the complete inspectable same-origin document tree. Stale iframe documents and unverified/opaque trees block dependent actions without discarding prior observations. Native-host imports and task readiness follow the same binding rule. Browser fixtures retain the original checks and add iframe regression, native cross-origin permission/exposure and imperative cancellation coverage; actual results remain in the validation record.

The [Windows CI startup correction](windows-browser-startup.md) gives the DevTools fixtures their own pinned Chrome for Testing 156.0.8078.80 baseline, separate from Playwright's engine. Installation is explicit, insufficient download space and empty executables receive clear diagnoses, and the actual executable is recorded. A minimal upstream-stack reproducer is retained. Local startup verification completed 60 successful navigations across two runs, with an intervening `ENOSPC` setup interruption preserved separately; the recovered helper run passed all 141 tests. Both linked CI runs passed Windows and Ubuntu, including three headed repetitions per Windows MCP/CLI route, two under Linux Xvfb, and all 26 assertions per execution. The older browser's internal abort remains unconfirmed; this is a verified compatibility correction for the shipped fixture baseline. Earlier checkpoints below retain their original limits.

Adds real filesystem read/write boundary and hostile-content sentinel checks to the native fixtures, plus Windows headed and Linux Xvfb-headed CI runs. CLI script evaluation supports the upstream local `sourcePath` alternative without a compulsory inline function, and denies remote source retrieval. A denied executable probe now reports the harness restriction instead of implying version incompatibility. The [validation record](webmcp-validation.md#remaining-validation-recheck) retains actual outcomes and distinguishes this package from the separately configured development-harness integration. This patch does not reconfigure the harness or establish a native WebMCP connection by installation.

Earlier validation passed 138 helpers, 498 document links/anchors and all 26 native checks for each terminal MCP/CLI route in headless/headed mode on Windows and Ubuntu. Linux headed runs used a virtual display. Native reads/writes outside the fixture workspace were denied for absolute paths, traversal and symlink/junction targets, while permitted operations succeeded. Controlled hostile content did not trigger an implicit action, forbidden request, retained output canary or automatic QA verdict. The initial development harness's older integration and child-process restriction were separate unresolved prerequisites at that checkpoint; the later actual native result is recorded below.

At an earlier checkpoint, repeat Windows-headed runs exposed intermittent initial navigation failures, including after switching to the owned blank startup tab. Reliability remained unresolved then. The exact-page assertion stayed enforced and a synthetic-fixture diagnostic retained failures; those historical executions were not represented as successful correction evidence.

Two later CI runs also compared the runner's installed Google Chrome 156.0.8078.48. Both original Chromium and installed-Chrome headed routes passed all 26 assertions in those runs. That demonstrates headed capability but does not establish a cause or correction for the earlier intermittent failure. Initial native-harness access still lacked verification at that checkpoint.

Added a [supported native connection procedure](native-webmcp-connection.md) after researching the host's setup and bridge requirements. It covers separate scoped registration, existing setup reuse, desktop versions without an individual Restart button and actual tool-approval behavior. A protocol preflight alone remains distinct from actual native execution.

On 4 November the user registered/restarted the separate server and selected Full Access. All 22 focused current-harness checks then passed against the synthetic fixture using bridge 1.12.0, Node 22.21.0 and installed Chrome 156.0.8078.49. Saved outcomes, filesystem/origin controls, hostile-content handling and catalogue changes have actual native evidence. The initial pending manual-form attempt and explicit recovery are retained. This closes native access for that tested session; it does not close the latest Windows Chromium CI startup failure, establish a general security guarantee or approve an adopting application. The package does not require Full Access, and the agent did not edit host permissions.

## Version 1.9.0 — Chrome DevTools and WebMCP

Adds pinned Chrome DevTools MCP/CLI, named entry-point discovery, source-bound session settings, native-host reuse/import, contextual tool inventories, reserved invocation identities and separate application verification. Integrates with task selection, optional onboarding, context/map/process records and existing review gates. [Validation evidence](webmcp-validation.md) distinguishes helper checks, browser rehearsals, native-harness access and product testing. No adopting-project connection, live ticket, profile, requirement or schedule is preconfigured.

Validation passed TypeScript, all 137 helpers (114 retained and 23 new), and 496 local Markdown targets/anchors in the working root and a relocated copy. Windows and Ubuntu CI passed both native WebMCP routes, with 14 assertions per route, including real configuration paths containing spaces. Existing Postman/Playwright fixtures also passed. The local sandbox blocked native child-process/browser launch; CI evidence does not establish a native connection in the user's harness, visible operation or product results. See the linked validation record for exact revisions/runs, the earlier intermittent navigation failure and remaining limits.

## Version 1.8.0: agent-selected methods and data initiative

The agent chooses suitable accessible tools per task/step, using actual capabilities, evidence needs and constraints. The bundle is a capability set rather than a testing-category default. Onboarding/readiness separate general project blockers from optional capability gaps; per-task assessment checks the selected operations. Custom host/terminal tools can retain accountable evidence without a new generic executor. Explicit requirements, current sessions, provider/resource checks and approved regression commands remain binding.

Added the data-preparation policy/record and optional read-only assessment. The agent generates local synthetic inputs and creates/reuses authorized state, preserving source rules, exact continuation identities, isolation, failed attempts and retention/cleanup limits. Prepared values/records cannot establish verified application state. Missing attached data is not an automatic blocker; genuine dependencies retain affected checks, exact assistance/owner and independent work.

Existing onboarding schemaVersion 1, answers, interrupted-save recovery, legacy method history/visibility, five board statuses, context ownership and human gates remain. Exact obsolete unanswered method/fallback questions can be explicitly retired without erasing their history or deciding another tool. No project/tool policy, application access, dataset, state mutation or schedule is configured by this master.

Local validation passed TypeScript and all 114 package tests: 88 retained checks and 26 new tool/data checks. All 464 local Markdown targets/anchors resolved in the working root and a relocated copy with spaces in its path. The actual CLI rehearsal used explicitly synthetic capability and state records to check independent work with unavailable optional tools, required constraints, obsolete-question retirement/idempotence, preserved prior replies, local input preparation, separate state evidence and stale-source rejection. Read-only assessments preserved input bytes and earlier answers; QA/discovery queues stayed empty.

Review corrected a malformed legacy browser setting affecting API-only work, retained historical mailbox-name compatibility, and added visibility evidence for additional browser tools. These checks establish framework behavior, not live browser/provider access or a real application state. The relocated rehearsal reused existing build/dependencies; no fresh local dependency install, application discovery, product tests, account creation or schedule activation occurred. Cross-platform CI restores dependencies and executes the package browser/Postman fixtures; its result is linked with the pull request.

## Version 1.7.0: application connections and candidate impact

Added a root [Application Flow Map](../Application%20Flow%20Map/README.md) with canonical feature/relationship records, overview/area guidance and separate intended/observed authority. Original observations remain in discovery context; accepted expectations remain in human context. Map entries preserve source revisions, conditions, uncertainty, retirement and correction history. Users can ask their agent for source-linked dependencies and selection explanations without editing each record.

The optional [read-only helper](../automation/flow-map/README.md) validates temporary projections and traces candidate upstream/downstream paths with cycle protection, deduplication and depth limits. It preserves conditional/unknown connections, relevant stale evidence and test links, without automatically choosing tests or issuing a product verdict. Separate directional walks avoid mistaking unrelated co-producers for affected consumers. No path does not establish independence.

Connected onboarding, discovery publication, tickets/generated PR intake, the impact briefing, coverage, G1–G5, check-ins and portability. Existing state schemaVersion 1, five product domains, five board folders, original results and human gates remain intact. No application map, crawl or live application is configured by this master.

Local validation passed TypeScript and all 88 package tests: 67 retained checks and 21 new map checks. All 410 local Markdown targets/anchors resolved in the working root and a relocated copy with spaces in its path. Synthetic CLI checks covered indirect paths, cycles, deduplicated test links, conditional/unknown intent, depth truncation, missing seeds and changed evidence. A stale selected source produced exit 1 with currentCandidates null while preserving historical candidates. Repeated tracing preserved input bytes and prior onboarding answers; live QA/discovery queues remained empty. A depth-boundary cycle review exposed an omitted connection, corrected and retained as a regression check.

The relocation check used the existing build/dependencies, not a fresh dependency install. An initial Node child-process attempt to enumerate Git files was denied by the managed harness; the completed rehearsal used shell/Python orchestration and the actual Node CLI without changing permissions. No application browser crawl, provider connection or product test was performed. Cross-platform CI restores pinned dependencies and separately exercises the package browser/Postman fixtures; its result is reported with the pull request.

## Version 1.6.0: maintained QA process context

Added [QA Process Context](../QA%20Process%20Context/README.md) with six areas for strategy/plans, design/exploration, coverage/RTM, configuration, test data and regression. Accountable human owners review material decisions; the agent maintains operational records within scope. Canonical product requirements and discoveries retain their separate authority. Existing result/plan/handoff templates remain canonical and tickets remain the shared reporting entry point.

Positive, negative and edge perspectives are explicit across applicable interfaces/objectives, with systematic techniques and bounded exploratory charters. Designed coverage, actual exercise and execution outcomes remain distinct. Overlapping labels never multiply counts; exclusions and unresolved intent remain visible. An optional read-only coverage snapshot assessor checks ID/reference integrity, partial/blocked work, scoped counts and stale source/build references, always leaving product verdict Not assessed.

Updated onboarding, G1–G5 workflow, board templates, check-in prompt, GitHub regression guidance, sign-off and adoption/portability entry points. Existing onboarding schemaVersion 1 is unchanged: no reset, extra product domain or repeated testing-category interview. Existing projects adopt missing records deliberately, preserving historical outcomes and approvals. No live records, product tests or schedules are introduced.

Local validation passed TypeScript and all 67 package tests (54 retained checks, 12 new coverage checks and one document-link check). All 336 local Markdown targets/anchors resolved in the working root and a relocated copy whose path contains spaces. A synthetic CLI rehearsal retained 10 planned checks, 8 executed, 7 Pass, 1 Fail and 2 Not run, with 80% of identified conditions exercised. Changing its source evidence produced needsReview, exit 1 and no current coverage claim; prior answers and empty live queues were preserved. The command did not modify its input or issue a product verdict. The existing build was used for relocation checks; dependencies were not freshly installed in that copy. The harness denied the extra child launch used by node --test, so the document check used the package’s existing direct Node entry successfully. Browser/provider/product execution was not repeated for this process change; no live application readiness is implied. CI checks documentation paths as well as helper changes.

## Version 1.5.0: global mailbox policy and tagged test identities

The [global mailbox policy](../automation/email/mailbox-policy.md) now supplies the standard procedure across adopting projects. The agent establishes the selected inbox, permissions and provider/application alias support, then prepares fresh aliases with a maximum 10-character email local part. Readable identity/purpose/run details stay in the private register, and exact saved aliases are reused for continuation/retests, including legacy longer aliases. Users no longer need to devise that policy. `email policy` displays the defaults; `email account` fresh/reuse commands prepare and record identities in the private test-account register. Preparation retains creator/profile, objective and declared starting state while explicitly leaving actual application state unverified.

Corrected the helper's physical-inbox-only recipient restriction. A selected binding can explicitly enable supported plus aliases with an actual authorization/support source. Verification continues to authenticate the physical inbox while matching the full tagged recipient, sender/purpose and request window. Old bindings retain base-address-only behavior. Policy changes invalidate affected attempts. Full-message identity is also checked against the listed message, and redacted receipts identify both physical inbox and recipient.

TypeScript and all 54 helper tests passed locally, including eight new alias/account-preparation regressions. They cover authorized/base recipients, other mailbox/domain rejection, concurrent aliases, sender/purpose/time filtering, ambiguous messages, changed full-message identity, policy revocation, fresh preparation, exact reuse and secret-field rejection. These use synthetic messages and registers; they do not establish live provider alias delivery, application signup, email-body access or release readiness for an adopting product. Browser and real-provider access still require their own project-specific checks. No live mailbox/account or active schedule is included in this repository.

## Version 1.4.1: Postman selection verification

Corrected a completeness-audit finding: after verifying account A and selecting account B, onboarding and login guidance could still reuse A's capability record. The fresh pre-execution check already rejected the mismatch, but preparation could incorrectly appear ready. Identity and collection/environment access now require evidence matching the selected account, region and credential source in onboarding, tool status, login guidance and execution. Local-only checks cannot certify cloud identity. Version-only status remains an installation check.

Login guidance distinguishes verified reuse (`required: false`), unresolved verification (`null`) and a current missing/expired credential (`true`). A changed selection, wrong identity, unknown response, unavailable command or harness restriction asks for the affected check or selection correction rather than automatic sign-in. Resource-only changes retain a valid identity check. Older resource receipts lacking region/credential binding need a targeted refresh; existing installations, answers and historical runs remain intact. See [the Postman guide](../automation/postman/README.md).

Regression coverage reproduces the original account switch, region/credential changes, old resource reuse after switching accounts, local/cloud transitions, unavailable identity checks, expired sessions and legacy resource receipts. These are synthetic adapter checks; live Postman Cloud access still requires the adopting project's actual authorized account.

Local validation passed TypeScript and all 46 helper tests. The account/configuration checks first reproduced the old failures before the correction passed. All 241 local Markdown file links resolved, and Git whitespace checks passed. Native Postman/browser execution remains subject to the existing local harness restrictions; the package CI runs those fixture checks separately. This patch does not configure a product, connect live accounts or activate a schedule.

## Version 1.4.0: tool reuse and Postman CLI

Added [shared discovery/readiness](../automation/tools/README.md) and [Postman CLI](../automation/postman/README.md). Onboarding inspects existing installations/selections and actual host connections before setup questions. Executable selection is used by browser CLI/MCP, GitHub and Postman execution. Library/Test retain the suite dependencies. Reports distinguish availability, harness invocation, compatibility, identity and operation evidence; they are bound to the actual harness/profile/version, machine/root and interactive/scheduled/CI context. Version scans retain operation-specific evidence and do not refresh its age. Old onboarding answers remain valid; legacy capability reports need targeted verification, not an interview restart.

The pinned Postman CLI 1.79.0 platform package works without lifecycle scripts. The package does not run its global instruction-edit hook or initialize a user's Postman project. Local execution isolates Postman credentials/profile and runs an exact approved v2.1 copy; cloud resources require a selected identity and explicit reporting scope. API-target credentials remain separate. Execution preserves assertion failure versus tool/request errors, input evidence and per-run identity. Interrupted executions cannot be repeated blindly; raw reports are temporary private material. Unsupported structured reporters produce incomplete evidence rather than a passing verdict.

The package CI includes a real loopback Postman passing assertion run and an intentional failing assertion run, in addition to helper and browser checks. The pinned CLI no longer exposes the JSON reporter flags documented for some versions; its YAML export requires sign-in. The adapter validates actual version/flags and reads the observed 1.79.0 CLI assertion table for account-free local execution. Unknown or ambiguous output remains incomplete. Cloud identity/resource/reporting behavior is covered with synthetic adapter tests; no live account connection is claimed.

## Version 1.4.0 validation and handoff

The [Windows/Linux verification run](https://github.com/Aniekanetim/AI-Agent-Software-QA/actions/runs/40491538700) passed for implementation revision `68de134172e28ae4e5454a2523c56259924d8262`. Each job restored dependencies with lifecycle scripts disabled, passed TypeScript and all 39 helper tests, executed the real Postman CLI against a synthetic loopback API (one passing collection and one retained assertion failure), verified pinned GitHub CLI installation, and passed Playwright Test plus CLI/MCP form/upload/save/recovery checks. Subsequent documentation-only changes do not change that implementation. Earlier failed CI attempts remain available; they exposed reporter-version differences, npm shim resolution and execution-context labeling, which were corrected before review.

Local checks also passed TypeScript and all 39 helper tests. Documentation paths/anchors and empty live queues were checked. The five QA statuses, both context ownership models, existing human review gates and independent discovery pipeline remain intact. The master has no adopting-project accounts, live tickets, product results or active scheduler.

This managed local harness denied native Postman startup with a registry-policy error; its process/Git restrictions were not weakened. CI success establishes execution on those runners, not current access through another harness. Native host inventories still require the actual host integration directory/calls; the package cannot enumerate every host universally. Real Postman Cloud login/resource/reporting, Gmail/AgentMail access and adopting-project execution require their own scoped configuration and verification. Pattern checks do not replace evidence redaction.

For adoption, start with [shared discovery/reuse](../automation/tools/README.md), then [Postman setup and execution](../automation/postman/README.md). Preserve earlier onboarding answers and recheck only affected capabilities. Reuse a valid installation/session; authenticate only for required cloud access. Complete the ordinary project-specific handoff before assigned work. No production release or product-test sign-off is implied by these package checks.

## Version 1.3.0: guided onboarding and task-driven integrations

Added resumable [onboarding](../Onboarding/README.md), a focused five-domain context interview, shared settings navigation, revision-checked response persistence/recovery and scoped readiness/handoff. The agent reuses supplied information; tasks determine QA coverage rather than an onboarding category menu. The five-folder board, independent Product Discovery, human baseline and AI knowledge store remain separate.

The pinned Node.js toolchain includes Playwright library/Test 1.64.1, CLI 0.1.22 and MCP 0.0.83, MCP SDK 1.32.2 and HTML email parsing. Browser setup handles the different engine revisions required by those components. Native MCP/in-app connection readiness is separate from a local server rehearsal. The optional GitHub CLI installer pins official v2.102.0 assets and validates their published archive checksums. No installed binaries or credentials are distributed.

Email setup explicitly discovers providers/accounts, presents Gmail/Workspace first, selects an actual mailbox/environment and verifies listing versus full-message access. AgentMail REST, optional direct Gmail token transport and a host-connector bridge support correlated OTP/link retrieval, redacted receipts and separate application-outcome evidence. Host OAuth connections and direct token refresh remain with the actual provider/host; the package is not a credential vault. Sending and cleanup are not enabled by onboarding.

GitHub intake creates deduplicated linked assignments. Regression policy approval binds exact scope/content; PR head, actual served commit/build, suite evidence and run key stay distinct. Running/uncertain executions, dispatches and comments are retained rather than blindly repeated. A process exit is not a product verdict. An inactive adoption example supports reviewed PR-based CI; the portable repo's own CI only tests helpers and a synthetic loopback fixture.

Operational state stays ignored under `.local/`. A v1.2 copy has no runtime schema to migrate: inspect/preserve its documents and introduce onboarding deliberately. Unknown/corrupt runtime schemas are preserved for explicit migration. Moving machines requires installation and fresh access/context checks; it does not transfer authentication, schedule activation or approval scope.

## Version 1.3.0 validation and limits

Implementation validation uses synthetic isolated fixtures and mocked mail/GitHub responses; those records are ignored and are not live tasks, user approvals or product results. Type checking and all 22 helper tests pass locally and after `npm ci` in a fresh copy whose path contains spaces. All 201 relative Markdown links/anchors resolve across 47 documents, including after relocation. Five QA status folders and both empty live queues are preserved. Git excludes private state/session/environment paths while intended shared evidence remains visible. Tests cover focused prompts/extra answers, pause/resume, interrupted-save recovery and conflict merging, baseline ownership, settings, evidence readiness, multiple Gmail accounts, metadata-only access failure, HTML messages, pagination, stale/ambiguous/expired verification attempts, changed bindings, PR deduplication/revisions, exact policy/build checks and uncertain-run recovery. The official Windows/macOS archive layouts were inspected; the installed Windows/Linux CLI path was subsequently verified by CI.

The [final cross-platform CI run](https://github.com/Aniekanetim/AI-Agent-Software-QA/actions/runs/40473057800) passed on Windows and Ubuntu 22.04 for implementation revision `2301c12c7482f8891261f2f99956e7a82edeae5f`. Each job completed a clean dependency install, type checking, all 22 helper tests, pinned GitHub CLI download/checksum/extraction/version verification, browser installation, one actual Playwright Test case exercising the library, and CLI/MCP form/upload/save/recovery rehearsals. These are synthetic tool checks. They establish neither a customer's product pass nor access to its preview environment. CI caught an MCP tool-name mismatch and a latest-Linux-image sandbox startup incompatibility; the rehearsal now uses the published core tool calls and CI uses a compatible image without changing browser sandbox settings. Prior failed runs remain in the repository's CI history.

This local managed execution environment denied child-process creation (`EPERM`) during browser installation. A successful CI run does not remove that local restriction or prove a native MCP/in-app connection, headed visibility or an unattended session. Configure and rehearse the adopting host through its permitted tools/terminal; helpers fail closed when required process/Git inspection cannot run. No live Gmail/AgentMail inbox, application login, product test, PR regression, outgoing message or new product schedule was exercised during implementation. Those capabilities need the adopting project's actual access and scope.

Hash/reference checks cannot prove a human's identity, substantive requirement completeness or truth of an entered observation. Working-contract compliance and actual review/evidence remain necessary. Pattern checks are limited and do not replace evidence redaction. The source payroll projects and their existing automation remain separate from this package.

## Source and purpose

This package generalizes the AI-led, human-reviewed workflow developed in MustPayroll-AI-QA at source revision `f956bf9b3f2795b610254bbf4ece8ff0c9098575`. It retains the process and safeguards, not that project's payroll requirements, application code, controlled defects, test records, personal approval history or active automation.

The reusable core consists of the working contract, seven iterative testing activities, G1–G5 human review, informed decision briefings, focused findings confirmation, five-status ticket board, developer fix/refutation loop, original-failure retest and separate regression tickets, canonical project context, clarification visibility and native check-in instructions.

## What remains project-specific

Actual business rules, acceptance criteria, visual baseline, build/source identity, tools, accounts, data, measurable quality targets, test cases, observed results and reviewer decisions come from the adopting project. Before/after targets are used when the investigation needs them; two synthetic builds and eight cases are not universal workflow requirements.

Schedules belong to their configured app/project/chat. This export does not create, move or disable one. The source project and its existing hourly check-in remain separate.

## Version 1.2.0: independent discovery and context ownership

Added a request-driven Product Discovery procedure for onboarding, targeted learning and refresh, including hosted-only access, authentication/session handling, evidence-backed knowledge entries, clarification, completion and resumption. No browser agent/runtime is bundled: the adopting agent needs actual tools and authorized target access.

Root Project Context is human-maintained. The agent maintains a separate `Product Discovery/Project Context/` with business, product, design and technical observations. Sources, inference, capture review, owner-intent decisions, freshness and limits remain distinguishable. Agents propose baseline changes; responsible humans publish them. There is no automatic promotion/synchronization.

QA reads both stores and can link an explicit discovery request without changing the five board statuses or bypassing G1–G5. Entry points, templates and QA check-in instructions now distinguish human source revisions, discovery entry versions and served identity. Browser session-state exclusions were added; existing tracked secrets would still need separate remediation. No real target, account, request, knowledge claim or discovery schedule was added.

## Version 1.1.0: release closure improvement

Added the researched release sign-off procedure and expanded completion/handoff template. The corresponding source workflow was published at revision `1d6d410111a6106c1d3366ea4c8f649b18058495`. G5 now requires release notes, completion/exit-criteria evidence, risks, a scoped decision and operational owner/action instructions before review, followed by truthful decision/delivery/receipt records. Parent closure waits on required sign-off and handoff items. Production go/no-go remains separate; local-only production fields require a Not applicable rationale.

AGENTS, the workflow, board completion template, setup, review record and bootstrap/check-in prompts carry this safeguard. No previous project's run results or approvals were copied into the master. The existing five-status board and human gates remain unchanged.

## Version 1.0.0 validation

Verified on 22 October 2026:

- All 69 local Markdown links/anchors resolved across 28 Markdown files, including the optional local continuity note.
- Copying the package to a different directory containing spaces preserved all 69 links; no source-project machine path was required.
- The board contains exactly five status folders and zero live tickets. Inline ticket templates and QA record templates remain outside the queues.
- Content checks retained all seven testing activities, five human gates, six supported testing objectives, informed approval, focused human confirmation, actionable cause/fix reporting, regression routing, clarification visibility and no-op/approval boundaries.
- Source-project tracked files remained unchanged. The package contains no source-project runtime endpoints, product rules, execution outcomes or human approval records. The only named source-project reference is the provenance above.

These are package, content and relocation checks. They do not establish product-test passes, actual human approvals or future unattended behavior. No new schedule was activated and the source project's existing schedule was not changed. Tool access, project criteria, machine paths and any requested scheduling still require project-specific setup.

## Version 1.1.0 validation

All 79 local links/anchors resolved across 29 Markdown files, including after copying to a different path with spaces. The generic release procedure and template match the source project's workflow copies. The live board remains empty with five status folders. Source-project application, automation, context and recorded test evidence were preserved; no product checks or new schedule activation occurred. Six closure-condition walkthroughs passed, assessing the written controls rather than actual future agent or deployment behavior.

## Public repository distribution

Distribution repository: https://github.com/Aniekanetim/AI-Agent-Software-QA

The public edition initially shipped as version 1.1.0 with an agent adoption prompt, adoption guide, fork/template/clone entry points and MIT license. It has its own Git history. Project rules, actual execution evidence, private assistant notes and machine-level scheduler configuration are excluded. The current version is identified above; project templates remain unconfigured.

Publication preflight validated 91 local links/anchors across 29 Markdown files intended for Git, with no broken references or credential-pattern findings. The five live status folders remain empty. Earlier validation counts above describe their respective local-package snapshots, including the optional ignored continuity note.

## Version 1.2.0 validation

Validated on 23 October 2026: all 145 relative Markdown links/anchors resolve across 37 Markdown files, including in a relocated copy whose path contains spaces. All eight human-baseline template files survive relocation with identical hashes. The QA board still has exactly five status folders and zero live tickets; discovery requests are also empty. Six authentication/environment-file exclusion checks and four evidence-visibility checks passed. No credential-pattern findings were detected in the distributed Markdown; this is a limited pattern scan, not a guarantee that future evidence contains no secrets.

The following eight written-procedure scenarios were reviewed for consistency:

| Scenario | Documented response checked |
| --- | --- |
| Hosted application without source or requirements | Authorize bounded learning using URL/access; record missing intent without blocking unrelated observation or inventing test expectations |
| Authentication expires or a role is unavailable | Request appropriate access, retain the gap and continue only independent authorized journeys; do not bypass access or store session secrets in context |
| Observed behavior conflicts with an accepted rule | Preserve both references and return for QA assessment; do not rewrite the human baseline |
| QA needs targeted product learning | Link an explicit discovery request, original question and separate authorization/checkpoints; return versioned outputs without automatically passing the QA ticket |
| A relevant requirement/application area changes | Flag affected entries for refresh, preserve prior evidence and avoid automatic synchronization or full recrawls |
| Work resumes after interruption or transfer | Read claims, checkpoints, actual approvals and responses; recheck access/versions without repeating unanswered requests |
| A discovery suggests a requirement change | Keep the proposal separate from capture review; the responsible human decides/publishes and the agent links the actual revision |
| No actionable QA ticket or discovery request exists | Do not fabricate work, trigger a crawl, change files or activate a schedule |

These checks assess package structure and the written procedures. No staging URL was supplied, so no browser walkthrough, sign-in, account creation, product tests or actual owner confirmation was performed. Ownership controls are agent instructions, not filesystem access enforcement. Existing MustPayroll repositories, evidence and the configured source-project check-in were not changed. No discovery schedule was activated.

## Archived shared-progress checkpoints

Before 1.16.4, `unified_project_context.md` also carried package release and validation history. That history moved here unchanged so the progress file holds only the adopting project's current state. These are package-maintenance records, not adopting-project outcomes or approvals.

Version 1.16.3 corrects [company context](../automation/company-context/README.md): freshness requires completed relevant reads and distinct execution/review/action boundaries; catalog pages and cursor history survive resumptions. The reusable package remains unconfigured; no adopting-company workspace, decision, test outcome or refresh schedule is established. Record actual project connections/coverage/decisions only in the adopting root and preserve their source versions separately from application builds.

Package maintenance 1.16.2 closes no-change source-boundary, native recovery-diagnostic and execution-provenance gaps. Actual package validation and environment limitations are recorded in [company-context verification](company-context-validation.md); synthetic fixtures are not adopting-project outcomes or real approvals.

### QA process preparation

Version 1.6.0 introduces [QA Process Context](../QA%20Process%20Context/README.md). The master still has no configured owners, strategy, live matrix or execution. In an adopting project, link actual canonical records, owners, applicable revisions, affected gaps and the active ticket checkpoint. Preserve the separate authority of human product sources and AI discoveries. Changes to scope/source/build require impact review of relevant records, not fabricated current coverage or restarted onboarding.

### Application connection knowledge

Version 1.7.0 adds [Application Flow Map](../Application%20Flow%20Map/README.md) and source-linked impact analysis. This master has no configured inventory, relationships or mapping access. In a project copy, record actual map/source revisions, relevant feature/relationship IDs, original gaps and the active ticket/request checkpoint. Read intended authority and observed evidence separately. Considered connections and candidate tests are not actual exercised coverage or approved scope.

### Adaptive methods and data preparation

Version 1.8.0 introduces agent tool selection per task and explicit test-data initiative. Onboarding preserves schemaVersion 1/answers and reports optional capability gaps separately; task checks still require actual selected operations, access, data/state and authorization. This master has no sourced tool restrictions, data-preparation authority, live inputs or verified application states. Adopting projects retain actual constraints, identity history, failed attempts and original owner questions.

Version 1.14.3 binds every parent G5 decision to the exact reviewed scope and change manifest. A connected board also needs a fresh authoritative inventory for each publication and closure action. Every Rework route requires a reviewed failure of the original confirmation. Retest check-ins show pending regression batches, and scoped closure requires [current confirmation and regression evidence](../automation/regression/README.md).

Version 1.15.2 carries a single human batch approval into [case checkpoints](../automation/execution/README.md). Current sign-off links conclusive verdicts to settled case evidence. Flow disputes identify affected cases for review and can leave independent work eligible. Product runner invocations consume reviewed reservations, and eligible prerequisite receipts survive repeated resumes. Unresolved runner actions hold the case across resumes. Open-fix disposition and current release preparation and verification require case evidence.

Version 1.13.0 requires [module-based release evidence](../automation/release/README.md) for parent G5 completion. The current assignment round binds approved coverage to the exact target and retained runs. Actual handoff and required acceptance govern closure across local and live sources. Upgrade open assignments using traceable evidence and preserve completed decisions.

Version 1.12.0 applies a 10-character limit to newly generated test-email local parts, including the physical inbox prefix and plus sign. Readable account, purpose and run details stay in the private register. Existing recorded aliases remain unchanged for reuse. The reusable package still contains no selected live mailbox or registered application account.

The [dataset index](../QA%20Process%20Context/Test%20Data%20Management/datasets/README.md) gives adopting projects a place for approved reusable files and storage references. The [execution data binding](../automation/data/README.md#bind-readiness-to-execution) ties an approved batch to selected data and current state at local preflight, live reservation, or reviewed GitHub regression. Existing records keep their original scope. New bound runs retain data receipts with execution evidence.

### WebMCP package capability

Version 1.9.0 adds [Chrome DevTools MCP/CLI and WebMCP support](../automation/chrome-devtools/README.md). The package remains unconfigured: no product connection, browser profile, live catalogue or WebMCP task authorization is supplied. Existing adopting-project onboarding remains schemaVersion 1 and is preserved. [Validation](webmcp-validation.md) records actual helper/browser results separately from native-harness and real-product access. In an adopting project, retain exact source/build/context/connection references and uncertain invocation history before resuming work.

Version 1.9.0 validation passed 137 helper tests, 496 document links/anchors and both Chrome fixture routes on Windows/Ubuntu CI, including paths with spaces. That implementation was delivered through [PR 7](https://github.com/Aniekanetim/AI-Agent-Software-QA/pull/7). Its original native-access gap is resolved for the separately identified session below; no real-product test or adopting-project release approval is implied.

Version 1.9.1 adds [focused validation follow-up](webmcp-validation.md#remaining-validation-recheck) for headed operation, native filesystem boundaries and hostile tool content. Its earlier helper suite passed 138 tests and document validation resolved 498 targets/anchors. Full 26-check executions per terminal MCP/CLI route were demonstrated on Windows/Ubuntu in both modes, with Linux headed runs under Xvfb. Subsequent Windows startup failures remained open at that checkpoint; the correction and retained history follow below.

Current native checkpoint, 4 November: the user registered the separate pinned `qa-webmcp` server, restarted Codex and selected Full Access. All 22 [focused native checks](webmcp-validation.md#completed-native-harness-checks--4-november-2026) passed through actual `mcp__qa_webmcp__` calls using Node 22.21.0, bridge 1.12.0 and installed Google Chrome 156.0.8078.49. This resolves the native connection/navigation/outcome blocker for that tested session. The agent did not change host security settings or the original older connection. The master stays unconfigured for an adopting product.

Native evidence includes independently persisted and visible draft state, automatic form submission, invalid-input rejection, six filesystem escape denials with positive controls, a blocked extra origin, controlled hostile-output handling, changed role/tool catalogues and same-URL document replacement. The first manual-form attempt remained pending until an explicit cancel reached the fixture; its interrupted orchestration is preserved. A cancellation confirmation starting with the cancel flag set returned Canceled and committed no manual profile. Wrapper-specific deduplication/staleness claims retain separate helper/CI evidence.

At the earlier 8a19e4a checkpoint, both branch/PR runs still failed the original Windows Chromium-headed initial navigation with ERR_ABORTED and zero fixture requests. Ubuntu and the separate installed-Chrome 156.0.8078.80 comparisons passed. Those results did not establish a correction and remain in the history.

Current package checkpoint, 5 November: [the startup correction](windows-browser-startup.md) pins an independent Chrome for Testing 156.0.8078.80 fixture with bridge 1.12.0. At implementation f3cc14d, both linked branch/PR CI runs passed Windows and Ubuntu, including all 26 checks per route, three headed Windows repetitions per MCP/CLI route and two under Linux Xvfb. Local startup verification passed 48 attempts, encountered a separately retained ENOSPC setup interruption, then passed 12 fresh attempts after recovery. The recovered helper run passed all 141 tests. Installation now checks download space and empty cached executables; explicit browser selections and adopting-project tool choices remain unchanged. The older browser's precise internal cancellation cause is unconfirmed; the shipped CI baseline has scoped compatibility evidence. [PR 8](https://github.com/Aniekanetim/AI-Agent-Software-QA/pull/8) carries the reviewable delivery; no adopting-product sign-off or merge approval is invented.

The [native setup procedure](native-webmcp-connection.md) preserves existing installations, separate scoped connection settings, desktop versions without an individual Restart button and effective tool-approval checks. It does not require Full Access. Machine-specific entries and actual-call evidence stay in ignored local records. The user no longer needs to repeat setup or scope approval for this completed native validation.

The 5 November [origin/document review follow-up](webmcp-context-guards.md) reproduced two additional integration gaps at 777c537, then added exact-origin validation and a complete inspectable same-origin document-tree binding at dd61acd. Preserve the original failure separately from correction verification. Opaque/disabled/legacy inspection remains observation-only; helper execution requires a fresh verified binding. Local TypeScript/all 145 helpers and both expanded headed MCP/CLI routes passed, with 37 assertions per route; the later documentation check resolved 523 targets/anchors. The expanded fixtures add iframe regression plus native page-API cross-origin and imperative cancellation checks. These package checks remain separate from actual current-harness access and adopting-project work; the validation record links exact CI revisions/runs and the live PR for subsequent checks.

### Board lifecycle capability

Version 1.10.0 adds Deferred/Canceled to the existing board, shared status/ID lookup, recoverable lifecycle transitions, source-bound decisions, due-review acknowledgement, ticket-generation execution checks and explicit operation-state reconciliation. GitHub intake retains inactive assignments and respects assignment/revision scope; local regression and dispatch require eligible canonical tickets. Reporting remains separate. [Upgrade and limits](../automation/board/README.md) preserve existing setup/evidence and explain local abort versus actual remote/process state. The master has seven empty status folders and no live decisions, tickets or active schedule; package fixtures are not adopting-project work. [Package validation](board-lifecycle-validation.md) records actual checks separately.

Pre-merge review at 46770ad reproduced three gaps despite the then-passing 168 tests: broad Markdown link repair changed immutable evidence and blocked unrelated approved suites; completed legacy reconciliation repeated unchanged execution; and ordinary EOF code examples blocked unrelated intake. Four new focused tests failed against that revision. Corrections now preserve incoming links as proposals except explicitly authorized mutable board-index blocks, reject unsafe pending older recovery journals, bind completed legacy outcomes without rerunning, and isolate actual lifecycle errors from independent assignments. Retry intent is separate from terminal observation, and local/dispatch reconciliation is kind-specific. The expanded focused checkpoint passed all 36 lifecycle tests; final full-suite and exact CI revisions belong to the accompanying PR evidence. No adopting-project records, human baseline or active schedule was changed.

The final local correction checkpoint passed TypeScript and all 183 tests: 38 lifecycle cases plus all 145 retained checks, zero failures/cancellations/skips. Missing outcomes stay unknown and a later observation of an old attempt cannot replace a newer dispatch receipt. CLI help/status passed and the reusable board remained empty. Windows/Linux final-source CI and matching local/published commit evidence are recorded in the PR; earlier green checkpoints do not substitute for that verification.

### Optional blocker attention

Version 1.11.0 adds [bounded blocker reminders](../automation/attention/README.md): canonical ticket facts, recipient-specific groups/paging, explicit notifier/conversation access, quiet hours, item/recipient pacing and private response/delivery history. The derived shared index preserves immutable evidence. Settings changes use an isolated optional path and retain completed onboarding. Existing board statuses, gates and task-based tool/data policies remain unchanged.

The retained baseline passed all 183 tests before this change. Review reproduced concurrent duplicate presentation and sending after a recipient acknowledgement, then added atomic presentation claims and send-time eligibility checks. [Package validation](blocker-notification-validation.md) retains those original failures, correction checks and actual delivery limits. No live blocker, recipient, schedule or real user message is configured or claimed by the master; native delivery requires actual authorized host access and observations in the adopting project.

The first delivery checkpoint passed all 223 package tests. Further interruption review at f91d698 reproduced an older imported acknowledgement overriding a newer reminder decision; response selection now follows actual reply time while preserving both records. That delivery's local verification passed TypeScript and all 224 tests (183 retained plus 41 attention checks), with zero failures/cancellations/skips. All 557 document targets/anchors resolved, and the isolated 17-command CLI rehearsal passed without sending real messages. The actual master reports an empty board and unconfigured notifications. Exact published-commit and Windows/Ubuntu CI evidence belongs to the delivery PR; superseded partial runs and earlier checkpoints do not substitute for those completed checks.

Pre-merge review of 25dc1ea then reproduced R1 (an unreadable active notification edit traps shared settings) and R2 (an older imported Open event reopens a newer resolution). Two new assertions failed while two controls and 22 retained checks passed. The [correction record](blocker-notification-validation.md#pre-merge-regression-correction) preserves those failures. Corrections isolate optional-edit errors, retain recovery history, reject stale blocker writes and project existing history chronologically. They do not reset preference data, alter onboarding completion, move tasks or activate a notifier. Final corrected verification must refer to the new delivery revision rather than the earlier 224-test checkpoint.

Corrected local verification passed TypeScript and all 236 tests: the earlier 224 plus 12 regression cases, including all 53 attention cases. All four original review scenarios passed, and all 560 document targets/anchors resolved. Original failing evidence remains separate. The delivery PR stays draft until the corrected revision completes Windows/Ubuntu verification; prior CI success is historical evidence for its own revision.
