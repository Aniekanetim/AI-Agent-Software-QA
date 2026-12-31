# Proactive Continuous QA

PCQA watches a **test environment**. It records changes independently of assigned tickets. A new clone has no target, permissions, schedule or project data. To see that default, run `npm run qa -- pcqa status`. Enabling monitoring selects Level 4 unless you choose another level. Only QA can confirm intended behavior or authorize a release.

See the [32-requirement review matrix](../../docs/pcqa-acceptance.md) for coverage and verification limits.

## Set up a project

In onboarding or Settings → Proactive Continuous QA, tell the agent which environment, roles, routes, exclusions, time zone, notification destinations and runner to use. Review the effective permissions before enabling. The agent translates natural language instructions into the commands below. Run `pcqa setup` to ask for the next missing item. Use `pcqa setup --input .local/monitor.json --request "every 4 hours at level 3"` to preview edits. Save the exact draft privately and pass its review digest to `configure --review` alongside the input path to protect against intervening edits. Configure activates the policy, and `review-config` shows the current selection. All input files must be private project-relative JSON under .local/. Protect this folder with OS access controls. State is local to one working copy in .local/pcqa/state.json. Use one authoritative worker and keep backups protected.

Example .local/monitor.json for a local fixture, with no real project data

```json
{
  "environment": "staging",
  "origin": "http://127.0.0.1:8080",
  "roles": [{"id": "visitor", "routes": ["/", "/products", "/api/catalog"]}],
  "linksUnder": ["/products/"],
  "exclude": ["/products/export/"],
  "qa": ["qa-owner"],
  "level": 4,
  "overrides": {"submit": "review"},
  "dependencies": {"visitor:/products": ["visitor:/api/catalog"]},
  "schedule": {"minutes": 60, "timezone": "UTC", "slots": ["Mon 09:30"], "events": ["deployment", "merge", "build"]},
  "reminderMinutes": 1440
}
```

```shell
npm run qa -- pcqa configure --input .local/monitor.json
npm run qa -- pcqa scan
npm run qa -- pcqa report
```

Configure replaces the settings and enables monitoring. A target or inspection scope change requires a fresh baseline. Use separate copies for simultaneous independent environments. Inspect the first complete run and its inventory. Only after an actual QA review, use the candidate ID as the id in .local/reply.json and run `npm run qa -- pcqa baseline --input .local/reply.json`. The initial inventory does not create a testing backlog. The human project context remains unchanged.

Every review command accepts a private reply in this form. Replace the example with the actual response and its verifiable host reference. The CLI checks the configured actor and required fields. Authentication and attribution are responsibilities of the trusted host. Never expose the CLI or writable state to the application under test.

```json
{"id":"CHG-1","actor":"qa-owner","source":"conversation/actual-message-id","text":"The page should display \"Welcome back\"."}
```

## Review and execution safeguards

Each change retains its transcript and a numbered set of effective requirements. For a correction, supply the complete replacement answer and the one-based answer number in the optional field "replaces". A matching integer rule or quoted display requirement can be corrected directly. Otherwise an unnumbered correction replaces the latest answer. Review the numbered summary before confirming. A changed evidence snapshot invalidates the old revision. Shared context without route bindings affects all changes. Recheck evidence and supply fresh answers when asked. A new candidate ticket requires disposition even after planning.

The worker checks strategy, cases and data permissions before requesting a bundled plan. Review permissions require approval for the proposed scope and again for the resulting plan before execution. Discovery with test-data permission requires automatic data and write permissions. Denied or review-only discovery steps produce named coverage gaps. No human release decision is automated.

Use checksPerRun to limit executed cases and workMinutes to budget the work phase. Both take positive integers. The worker checks elapsed time between actions and lets an in-flight action finish. A prerequisite inherits the highest priority of work waiting on it. Within a priority band the worker favors shorter remaining plans. PCQA resumes an attempt only while its evidence remains compatible. Leave the limit unset for unrestricted case count. Use history filters "expired", "awaiting retest" and "unverified" to separate stale results from current evidence. A change of build or dependency can invalidate a prior pass.

### Confirmed criteria and current results

Each numbered answer retains its text and gets an ID such as CHG-1-R1.1. Correct the conflicting answer by sending a complete replacement with the one-based replaces field. Explicit opposing rules and incompatible scalar values hold confirmation. A gap in a selected context file, map, source or board holds the summary until that evidence is restored. Keep every business exception in the confirmed explanation.

For example, each of these first answers can be paired with a separate reply of "No exceptions" for the built-in planner.

- Must contain "Approved"
- Must not display "Restricted"
- Must return HTTP 200
- order.paid must equal JSON true

PCQA checks quoted and unquoted text, HTTP status, JSON paths and supported integer contracts. The private summary shows each answer alongside its interpreted outcome. The model can supply one or more plain-language outcomes tied to a one-based answer number. Review those interpretations before confirming. For an unresolved answer, use `correct` with `replaces` set to that number. Unknown expectations block new test work. QA can still record a no-test decision or link existing work. No case design starts during clarification.

If QA gives an unsupported condition such as “Guests must never see Approved after expiry”, PCQA asks for a verifiable outcome. Use `answer` to replace the unresolved statement, `correct` with a numbered replacement, or `contact` to ask an authorized stakeholder. Use a profile that establishes and checks the relevant state. For example, `Using expired, Guests must never see "Approved"` requires an approved browser profile named `expired` for the observed role and route. Configure that profile to wait for evidence of expiry. The profile name alone does not prove the precondition. Conflicting HTTP status requirements need correction before confirmation.

For a single API operation, combine requirements in one reply with a semicolon between clauses. One example is `Must return HTTP 201; order.paid must equal JSON true`. A case can use one of `contains`, `assertion` or `assertions`. Supply an array for multiple checks on a single response.

```json
{
  "assertions": [
    { "kind": "status", "value": "201" },
    { "kind": "json", "path": "order.paid", "value": "true" }
  ]
}
```

All predicates must pass. Content checks require a 2xx response by default. A confirmed negative status and its error payload must match the same response. Use an approved operation profile for requests beyond ordinary successful inspection. When an HTTP status or JSON field is required, bind the related expectations to one case. A separate GET cannot supply missing evidence from a POST. When two operations have distinct expected statuses, give each its own answer prefixed with `Using` and its profile name. For a browser journey, use `rendered` for a UI result and `text` or `json` for the selected response. A single approved write is selected automatically. A read journey can capture one same-origin fetch, XHR or main-frame navigation after page load. Specify `response` if the action starts multiple requests. HTTP and JSON assertions require an operation response. The role marker must remain visible at the end of the journey. To specify the operation, set `response` on its browser profile, for example `{"method":"POST","path":"/orders"}`. Only allowlisted writes may be selected. A missing or ambiguous response holds the operation for review. Make the journey wait for the final UI state.

Use `The status must read "Approved"` for exact rendered text after whitespace normalization. Use `Must contain "Approved"` for a substring. Quote literal labels containing words like “after” or “in”. For a conditional rule, describe the state to QA and select a profile that establishes it, for example `Using expired, Guests must never see Approved`. Configure a role marker and a wait step or response marker that identifies the state. A profile name alone cannot establish that the application is in the expected state.

For direct content checks, PCQA binds the first positive expectation to the changed element. Additional labels bind to unique exact text matches from the reviewed scan, falling back to the changed element. Ambiguous structural changes can prevent automatic retesting. Prefer stable IDs or a browser profile with a scoped selector for complex components. Monitoring masks affect discovery. Prohibited text checks still inspect the full document.

Changes to evidence inputs such as dependencies, context files or feeds invalidate pending baseline and summary decisions. Scan again before accepting a new revision. If a named operation changes after confirmation, reopen the change and review its profile before planning.

Each execution records its evidence fingerprint, including the plan, role settings, operation profiles and adapter identity. If these execution settings change, reopen the change and confirm the new understanding before reusing the work. Reconcile any uncertain writes first. Configure a stable build header on both inspection and operation responses to detect deployments during execution. An unversioned target cannot distinguish identical deployments without an independent deployment signal. A changed route or dependency invalidates the previous attempt. Its results remain in history. Previously closed tasks whose evidence is stale cannot satisfy an explicit dependency. Older records without per-case fingerprints require fresh verification. A passing test cannot supply evidence for another deployment simply because its task is closed.

For an approved read-only operation, a newly passing probe can start a separate retest. The probe itself cannot close the task. A repeated operation that can change state uses the replay permission in addition to the original permissions. It defaults to review at every level, including Level 4. Verify the previous outcome, cleanup and need for fresh data before approving. Use replay set to auto only for explicitly repeatable operations on disposable targets. An uncertain write still requires reconciliation. HTTP replay checks use the mapped body. Changing unused test fields cannot authorize another submission.

Replay checks use a persisted fingerprint of the environment, role, route, operation and data across case indices and scans. Approval of a repeated case is consumed on execution. For recurring discovery, review or denial of replay produces a coverage gap after the first write. To repeat a discovery step, explicitly authorize replay for a disposable setup or use a read-only probe. Keep write permissions narrow. Even when replay is authorized, one verification must identify one unambiguous response.

## Inspection coverage

When selected project evidence changes without a corresponding application change, PCQA queues a project review. Reply with the affected observed role and route such as `guest:/orders`, or defer or dismiss the signal. PCQA asks about intent next. No tests are drafted for an unbound source change.

A change to HTTP 401 or 403 is recorded as a permission change with a coverage gap. Discovery suspends operations on inaccessible routes. Use a consistent build identifier across the configured scope. Conflicting builds block baseline acceptance and verification. A mismatched write response requires reconciliation before another attempt. Verify authenticated API results with a role-specific `responseMarker` in the operation profile. In HTTP-only mode the role marker is the default. Browser CSS selectors cannot stand in for API response markers.

Dependency sources and targets join the discovery inventory even without links. Keep them within the authorized role and path scope. An excluded dependency leaves a coverage gap. Browser exploration recognizes delegated navigation on identifiable elements and reports unsupported controls. Declare journeys for custom widgets, frames, virtual lists and states requiring interaction. An absence check covers the current document only.

Each scan visits every configured route for every role and all previously discovered routes, including newly linked same-origin paths. Without linksUnder, the whole authorized origin is in scope. Use an empty list for only the supplied inventory. Exclude endpoints that can mutate state on read. Do not scan production. Query keys page, tab, view, step, q, sort and filter accept short nonsecret values. Use queryKeys to specify a narrower or different list. Unknown keys, sensitive paths, hash routing and limits produce gaps. Do not put identifiers or secrets in URLs. Configure the full inventory, including unlinked pages and API paths. Use HTTPS except on loopback. The default HTTP mode reads GET responses. For client-rendered apps set browser to true, install Chromium and set PLAYWRIGHT_BROWSERS_PATH to the project's absolute .local/browsers directory before starting Node, or supply PCQA_CHROME pointing to a compatible executable.

For an authenticated browser role add storage referencing a private Playwright storage-state file and marker containing a visible role-specific CSS selector. Recheck expiration and permissions. In HTTP mode marker is a required response substring. Chromium also explores tabs, disclosure controls, menus and dialogs with non-read requests blocked. Use explore set to false to restrict discovery to static routes and authorized journeys. The worker also examines ordinary navigation buttons, custom focusable controls and supported ARIA roles. During exploration a browser initialization script tracks directly registered interaction listeners. Unmapped listeners and unsafe controls generate an interactive gap. This cannot infer every delegated handler or application state. Map required journeys explicitly. Form actions and unknown or potentially destructive controls need an explicitly scoped profile. An unresolved control produces an interactive gap. HTTP inspection reports scripted pages and forms as requiring a browser unless exploration was explicitly excluded. maxStates defaults to 30 per page. Set evidenceText to true only for sanitized test data to keep short visible text excerpts alongside hashes. Pattern redaction cannot guarantee removal of personal data. Use hide for volatile CSS selectors in browser mode, slowMs for a latency threshold, buildHeader for the response build header and maxPages for a per-role ceiling (default 500). The browser records a screenshot digest and structural and content fingerprints. Raw page bodies, screenshots and cookies are not written to the register. Review actual pages when explaining differences. Use sanitized paths without identifiers or secrets.

A scan cannot infer hidden workflows, query-dependent states, permission rules or all business behavior from links. The default browser permits same-origin GET and HEAD. Redirects and WebSockets are blocked. Only scoped journey rules permit requests that change state. Scope to a test deployment where these reads are safe. External resources, login redirects and client-side transitions may require a dedicated adapter. Declare specialized discovery steps individually. The runner reports failed routes, missing sources and inspection ceilings as gaps. A failed read retains the previous observation. Successful unchanged scans add history without a routine notification. Pending reminders and task outcomes have separate notifications.

## Clarify one change at a time

1. Run `pcqa status` and `pcqa change --id CHG-1` using the same npm prefix. Gather supporting references, explain the observation, then ask the current question. Do not propose scenarios, impacts or tests yet.
2. Use `pcqa answer --input .local/reply.json` once per real QA reply. After the intent and rules questions, use `pcqa question --id CHG-1 --input .local/question.json` with a single question field for each unresolved point. Ask about acceptance criteria, dependencies, errors and exceptions as relevant. Use correct, defer or resume-change with a reply to preserve progress. Deferred work does not hold up independent work.
3. Run `pcqa summary --id CHG-1`. Present the entire understanding, including corrections and references. Ask QA if it is complete and accurate. Add the returned revision to the genuine decision reply. Use confirm to create an independent task, or no-test with the reason when testing is unnecessary. Use dismiss for documented noise. Reopen a confirmed change before revising its intent.
4. When confirming, include ticket for already covered work or depends for prerequisite PCQA task IDs. Review matching local tickets and connected boards before execution. A local ticket in Ready for QA or Retest with a standalone change ID followed by @ and the originating scan ID is linked automatically. Manual links require an eligible ticket ID from the most recent scan. Use link with a task ID and ticket for other verified matches. Linked tasks defer to the existing workflow. If a healthy inventory loses a linked ticket, review the hold. Use `link` with a replacement ticket or `distinct` with the task ID and current `ticketReview.revision` to resume independent work. Use priority with a task ID and numeric priority to override the order.
5. Trigger a scan after confirmation or let the next scheduled scan process the queue. Review `pcqa task --id PCQA-1` for history, result evidence and the standard case table. No command in this pipeline grants release sign-off.

## Test planning and autonomy

Without a configured model the deterministic planner supports literal text and explicit integer contracts. For example, QA says 'The page should display "Welcome back".' and 'No exceptions'. The verbs "show" and "display" require a rendered text check in browser mode. Enable the browser before accepting the baseline. Use "contain" only when QA means content presence. The planner can reuse verified text cases for declared dependencies. Do not paraphrase an ambiguous reply to force a match. For other requirements the configured model or trusted agent prepares a plan after confirmation through the planner adapter or `pcqa plan --id PCQA-1 --input .local/plan.json`. Without a planner the task waits for agent design.

```json
{
  "impact": "Visitors see the products heading on the catalog page.",
  "strategy": "Check the heading and verify the catalog API still returns the required collection.",
  "cases": [
    {"role":"visitor","route":"/products","expected":"The page contains Products","contains":"Products"},
    {"role":"visitor","route":"/api/catalog","expected":"The response includes items","contains":"items","regression":true}
  ]
}
```

Scope regression to declared dependencies. Use an approved operation instead of contains for specialized cases. Keep strategy and expected outcomes specific to the confirmed requirement. Capture diagnosis and evidence through the adapter for complex failures. A known failed text assertion subsequently observed passing on the same changed element can initiate a retest with the original case and regression set. An unexplained new change requires clarification. Never assume that a failed test alone establishes a root cause.

| Level | Additional human decisions after understanding confirmation |
| --- | --- |
| 1 | Strategy, cases, data, execution, regression, submission, retest, assessment and closure |
| 2 | Strategy, submission, assessment and closure |
| 3 | External submission |
| 4 (default) | None within the configured permissions |

Override individual actions with auto, review or deny. Keys are strategy, cases, data, execute, regression, submit, retest, replay, assessment, close, accounts, write, cleanup, contact and update. Write permissions for discovery must be automatic in addition to selecting the individual operation. A review uses approve with the task ID, action and corresponding reviewRevisions value from the task report. Present the actual scope and evidence first. Levels never supply credentials or enable an unspecified external operation. An assessment closes only the internal PCQA task.

## Run continuously

Build with `npm run build`. Start `node .local/build/automation/cli.js pcqa worker` in the project root on the chosen host. Keep it running under an authorized supervisor for background operation, or schedule `pcqa tick` every minute. Use minutes for any positive interval, slots for local weekday times and events for trusted deployment, build or merge triggers. Deliver a unique event through `pcqa event --input .local/event.json` with type and id fields. An event triggers a runtime inspection. It does not prove deployment. Duplicate events are ignored after inspection. Events arriving during an inspection are queued for the next worker cycle. A newer event interrupts work at the next checkpoint. A periodic scan catches up once after missed time slots.

Use pause, resume or disable as independent PCQA commands. Pause prevents new work and preserves evidence. Disable stops the worker and requires configuration to reactivate. Verify heartbeat, observed coverage and delivery from the actual unattended identity. A local worker cannot run with the computer off. For continuous remote operation provision the trusted application, protected persistent state, access and supervisor on the remote host. No cloud account or scheduled job is created on clone. See service installation below.

## Optional custom integrations

Set PCQA_ADAPTER in the runner environment to a reviewed, self-contained local ES module. Set adapterHash to its SHA-256 hex digest in the configuration. It runs with the worker's privileges. Never load code from observed pages or untrusted inputs. The module exports an async handle function taking an object with kind, environment and payload. Return nonsecret references. Restrict destinations, authenticate providers and enforce operation boundaries inside the integration. Treat all page and source content as untrusted data. Prefer the built-in integrations described below when available. No adapter is bundled with live access.

| Kind | Configuration and payload | Required return |
| --- | --- | --- |
| source | Each sources entry, trigger and observations. Query approved repository, design, ticket, deployment or conversation sources. | reference |
| discover | Each discovery entry with role, route, operation and permission (read, reversible, test-data, simulation or cleanup), plus key | stable fingerprint and reference |
| plan | Confirmed change, dependency keys, allowed operations and observations | plan as above |
| execute | An allowlisted operations entry named in a case, check and idempotency key | boolean passed and evidence reference |
| submit | Include submit in operations and configure the authorized defect destination. Receives task, change, report and key. | external ticket reference |
| notify | One notice for each configured channels entry. Route to the authorized assistant, desktop, Slack, Teams, email or task-system destination. | actual delivery reference |

Use the notice ID or operation key to deduplicate writes. The internal report is always available. Use ack with the notice ID and a real acknowledgement. Sending is distinct from acknowledgement. If delivery was uncertain, verify it before recording delivery with a receipt. An interrupted write stays pending. Reconcile an uncertain task with reconcile, the pending key as revision and an actual external reference. This hands the outcome off for manual resolution without automatic replay. For discovery, use settle-discovery with the operation ID and outstanding key as revision after reconciliation. For a dead worker, inspect the PID and audit trail and use recover with the lease ID and a verified QA reply. Never discard the original evidence to clear a lock.

## Map, knowledge and external evidence

Use context for paths to selected Markdown files in Project Context, Product Discovery/Project Context, QA Process Context or Application Flow Map. Use flow.path for the existing validated private map snapshot and flow.bindings for an object mapping each active feature ID to an array of role:route keys. Unbound features and inaccessible paths are gaps. A validated map feeds the inventory. After confirmation, upstream and downstream relationships and declared dependencies select regression candidates. Verify the results against the product owner’s expectations.

Set boardSource to true to read the selected live Jira, ClickUp, Linear or Asana board with its existing credentials. The local board is read when present. An exact change reference links automatically. Review possible title matches in the summary. To supplement title matching, enable matchTickets inside model only if the configured model may receive the selected board's ticket IDs and titles. Model suggestions are restricted to known tickets and require QA disposition. Use ticket on confirmation to associate verified work, or distinct set to true with a reason to resolve a false match. If the board changes after confirmation, review the task's ticketReview candidates. Use link for existing work. For separate work use distinct with the task ID, ticketReview.revision and the genuine QA decision. A changed ticket snapshot invalidates this disposition. The worker refreshes board evidence before submitting a defect. Use risks keyed by role:route for criticality, users, urgency and effort weights from 0 to 10. The worker also considers prior failures, dependency count, security and payment terms and latency. A QA priority override takes precedence.

Use feeds for approved external information. Each item has a name, kind, target and optional dot-separated pointer. GitHub reads recent commits and open issues and pull requests from owner/repository. Slack reads recent history from a channel ID. Figma reads a file key. Use lowercase github, slack, figma or json as kind. The latter reads a selected HTTPS JSON resource without credentials. GitHub reads up to 20 pages each of open issues and commits. Supply an optional ISO date in the GitHub feed's since field to constrain commit history. Slack reads up to ten pages. A pagination ceiling on issues or messages, or selected input above 64,000 sanitized characters, produces a source gap. Narrow the selected inputs if needed. The integrations sample bounded source windows. They cannot establish that all earlier discussions have been searched. Retain primary references and resolve conflicting evidence with QA. Feed and context excerpts are private but can be sent to the configured model. Enable only permitted data sources. Use gapAlerts set to critical to suppress source-only alerts. Role, map and route gaps remain critical.

The history query `never tested` lists routes with no recorded execution. The query `never verified` includes executed failures without any verified pass. Use `expired` for historical verification that is no longer current.

Use `pcqa history --since 2026-01-01T00:00:00Z` to list changes since an instant alongside current observations, confirmed IDs, verification records and contradictions. Use --request with never tested, defects, removed, reintroduced, not tested or last verified to filter. History is scoped to the active environment, origin and role definitions. The cutoff applies to result and verification times as well as scan times. The report command retains full earlier snapshots, attempts and decisions. A build, map or dependent change can make a prior verification historical.

## Adaptive clarification and autonomous planning

The optional model object selects a trusted chat-completions-compatible endpoint with url and name. Use PCQA_MODEL_TOKEN in the runner environment if required. Use only an approved endpoint with JSON object responses. The model receives selected evidence, QA replies and later the confirmed testing scope. It has no tool access. Review source and data handling permissions before enabling it. The application does not issue a design request until confirmation. Only validated plan data enters the runner. A model response cannot authorize actions. The model can be wrong, so keep human review enabled where warranted.

The local conversation checks outstanding questions and common transaction constraints. The model can request further clarification one question at a time. Review the generated summary and source references in the private register. An unresolved expectation blocks dependent work. For authenticated shared operation, configure reviewerKeys with a PEM Ed25519 public key per QA identity. Use `pcqa signing-input --decision confirm --input .local/reply.json` to obtain the exact string. Decode the JSON string and sign its UTF-8 bytes using the reviewer's external signer. Append a base64 signature field to the unchanged reply. The epoch and activation bind decisions to this setup. Do not give the agent private signing keys. Without reviewerKeys the host must authenticate the QA actor. Protect configuration and state against unauthorized local writes.

## Scoped workflow profiles

The following example targets a disposable quote API. Only enable it in a test environment where the exact actions are authorized.

~~~json
{
  "operations": ["quote"],
  "profiles": {
    "quote": {
      "role": "visitor",
      "route": "/quote",
      "permission": "simulation",
      "method": "POST",
      "body": {"amount": "{amount}"},
      "fields": ["amount"]
    }
  }
}
~~~

Include /quote in the role's routes. A confirmed requirement such as “amount accepts integers 2 to 5 inclusive, valid HTTP 200, invalid HTTP 422” generates lower, upper, adjacent invalid and interior values. A profile is always selected by name. The runner does not execute model-provided code or accept model-provided URLs. Use tokenEnv referencing a PCQA_API_ environment variable if needed. Allowed permissions are read, reversible, simulation, test-data, accounts, write and cleanup. Use a configured cleanup profile and authorized cleanup case for disposable data.

For browser mode replace the method and body with steps. Each step supplies action, selector and optional value. Actions include fill, click, select, check, wait and upload of synthetic text. Values can reference approved fields in braces or {run} for a synthetic identifier. Use selector at profile level for a final element and allowWrites for exact path and method pairs on the authorized origin. Test the profile first in isolation. Operation cases may use data and assertion. An assertion has kind and string value. Use status, text, absent, rendered (visible in the current viewport), not-rendered (absence throughout the rendered document, including below the fold), visible or enabled (browser journey selectors), or json with a dot path and a JSON-encoded expected value. A negative outcome is recorded separately from an uncertain write. Do not repeat an unresolved submission.

To inspect a named flow before confirmation, configure discovery entries with role, route, operation and permission matching a profile. Use only discovery-safe operations. The collector records change fingerprints without creating cases. Read-only profiles and previously verified text fixes can trigger retesting. A new unexplained change requires confirmation.

## Notifications and defect updates

Use destinations keyed by local aliases. List authorized QA aliases in channels, and independently authorized contacts in stakeholders. Internal records are always retained. External dispatch records accepted when the provider returns a reference. The internal and assistant inboxes record local delivery. Read the inbox and use delivery with verified independent evidence for an accepted or uncertain notice before using ack with a real reply. Interrupted dispatches become uncertain and require reconciliation. Keep the provider receipt for investigation. A stakeholder question uses `pcqa contact --id CHG-1 --input .local/contact.json` with a channel field. Use authorize-contact with the returned ID and revision when policy requires review. A queued stakeholder request is canceled when the active change or question changes. The cancellation remains visible in the report. Only QA can confirm understanding. Set summaryMinutes for change digests on subsequent inspections. No routine clean-scan message is sent.

| Destination kind | Additional fields | Worker environment |
| --- | --- | --- |
| assistant | Internal host inbox | Host reads the inbox |
| desktop | Local OS notification | Interactive desktop |
| slack | target channel ID | PCQA_SLACK_TOKEN |
| teams | team and target channel ID | PCQA_GRAPH_TOKEN |
| email | target address | PCQA_GRAPH_TOKEN |
| github | target owner/repository | PCQA_GITHUB_TOKEN |
| clickup | target list ID | PCQA_CLICKUP_TOKEN |
| jira | site, target project key and issueType ID | PCQA_JIRA_EMAIL and PCQA_JIRA_TOKEN |

Figma feeds use PCQA_FIGMA_TOKEN. Use least-privilege credentials for the selected account and verify provider receipts. For defects set defectDestination to a GitHub, ClickUp or Jira alias, add submit to operations and optionally update to post subsequent retest evidence as comments. Do not use a ticket-creation destination as a general notification channel unless each notification should create a ticket. External release sign-off or workflow transitions are never inferred.

## Services and deployment signals

Use watches to poll a JSON endpoint with type, url and an optional pointer. Enable each type in schedule.events. A GitHub watch with github set to true accepts only api.github.com. For example monitor commits/main with pointer sha for merge signals or a deployment endpoint with pointer 0.id. For build changes use a stable version field from the test application. The first poll records a reference. Later differences trigger inspections. Polling can miss intermediate revisions. Use event intake with immutable IDs for exact notifications.

Review `pcqa service-plan` before an explicitly authorized `pcqa install`. Supported hosts are Windows Task Scheduler, macOS launchd and Linux user systemd. Set up browser access and credentials for the actual scheduler identity. Windows interactive jobs require a signed-in account. Linux user services use an optional private ~/.config/pcqa/ID.env file and need a persistent user session for continuous operation. Run `pcqa health` after an unattended interval. Check the last real run, gaps and delivery receipts. Use `pcqa uninstall` to remove the local registration.

For a remote Linux host use `pcqa remote-plan --input .local/remote.json` with host (an existing SSH alias) and project (a lowercase slug). Review the tracked automation directory for project-specific material and confirm the exact Git commit. Add commit to the input and run provision with that file only after authorizing the transfer. The host needs pinned SSH trust, a noninteractive identity, Node, npm, Git, tar and user systemd. Provisioning creates a fresh directory, copies tracked runtime sources and builds dependencies. It refuses to overwrite an existing directory. It never transfers local state. Configure credentials, baseline and service on the remote host before relying on it. Use one authoritative worker per project. This does not purchase cloud infrastructure.

## Verification

Run `npm run check` and `npm test`. With a configured Chromium executable or Playwright browser path, set PCQA_TEST_BROWSER=1 and run `node .local/build/automation/tests/pcqa.test.js` after building. These controlled tests use a loopback app and fixture adapter. Verify real application access, provider permissions and scheduler continuity separately for each adopting project.
