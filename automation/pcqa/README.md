# Proactive Continuous QA

PCQA watches a **test environment**. It records changes independently of assigned tickets. A new clone has no target, permissions, schedule or project data. To see that default, run `npm run qa -- pcqa status`. Enabling monitoring selects Level 4 unless you choose another level. Only QA can confirm intended behavior or authorize a release.

## Set up a project

In onboarding or Settings → Proactive Continuous QA, tell the agent which environment, roles, routes, exclusions, time zone, notification destinations and runner to use. Review the effective permissions before enabling. The agent translates natural language instructions into the commands below. All input files must be private project-relative JSON under .local/. Protect this folder with OS access controls. State is local to one working copy in .local/pcqa/state.json. Use one authoritative worker and keep backups protected.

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

## Inspection coverage

Each scan visits every configured route for every role and all previously discovered routes, including newly linked paths under authorized directory prefixes. Configure the full inventory, including unlinked pages and API paths. Use HTTPS except on loopback. The default HTTP mode reads GET responses. For client-rendered apps set browser to true, install Chromium and set PLAYWRIGHT_BROWSERS_PATH to the project's absolute .local/browsers directory before starting Node, or supply PCQA_CHROME pointing to a compatible executable.

For an authenticated browser role add storage referencing a private Playwright storage-state file and marker containing a visible role-specific CSS selector. Recheck expiration and permissions. In HTTP mode marker is a required response substring. Use hide for volatile CSS selectors in browser mode, slowMs for a latency threshold, buildHeader for the response build header and maxPages for a per-role ceiling (default 500). The browser records a screenshot digest and structural and content fingerprints. Raw page bodies, screenshots and cookies are not written to the register. Review actual pages when explaining differences. Use sanitized paths without identifiers or secrets.

A scan cannot infer hidden workflows, query-dependent states, permission rules or all business behavior from links. Same-origin GET and HEAD are the built-in browser operations. Redirects, WebSockets and writes are blocked. Scope to a test deployment where these reads are safe. External resources, login redirects and client-side transitions may require a dedicated adapter. Declare specialized discovery steps individually. The runner reports failed routes, missing sources and inspection ceilings as gaps. A failed read retains the previous observation. Successful unchanged scans add history without a routine notification. Pending reminders and task outcomes have separate notifications.

## Clarify one change at a time

1. Run `pcqa status` and `pcqa change --id CHG-1` using the same npm prefix. Gather supporting references, explain the observation, then ask the current question. Do not propose scenarios, impacts or tests yet.
2. Use `pcqa answer --input .local/reply.json` once per real QA reply. After the intent and rules questions, use `pcqa question --id CHG-1 --input .local/question.json` with a single question field for each unresolved point. Ask about acceptance criteria, dependencies, errors and exceptions as relevant. Use correct, defer or resume-change with a reply to preserve progress. Deferred work does not hold up independent work.
3. Run `pcqa summary --id CHG-1`. Present the entire understanding, including corrections and references. Ask QA if it is complete and accurate. Add the returned revision to the genuine decision reply. Use confirm to create an independent task, or no-test with the reason when testing is unnecessary. Use dismiss for documented noise. Reopen a confirmed change before revising its intent.
4. When confirming, include ticket for already covered work or depends for prerequisite PCQA task IDs. Review matching local tickets and connected boards before execution. A local ticket containing the exact change ID followed by @ and the originating scan ID is linked automatically. Use link with a task ID and ticket for other verified matches. Linked tasks defer to the existing workflow. Use priority with a task ID and numeric priority to override the order.
5. Trigger a scan after confirmation or let the next scheduled scan process the queue. Review `pcqa task --id PCQA-1` for history, result evidence and the standard case table. No command in this pipeline grants release sign-off.

## Test planning and autonomy

The built-in planner handles a narrow, explicit text requirement. For example, QA says 'The page should display "Welcome back".' and 'No exceptions'. It checks the returned content for the confirmed literal and reuses verified text cases for declared dependencies. This checks content presence, not visual placement. Do not paraphrase an ambiguous reply to force a match. For other requirements, the trusted agent prepares a plan after confirmation through the planner adapter or `pcqa plan --id PCQA-1 --input .local/plan.json`. Without a planner the task waits for agent design.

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

Override individual actions with auto, review or deny. Keys are strategy, cases, data, execute, regression, submit, retest, assessment and close. A review uses approve with the task ID, action and corresponding reviewRevisions value from the task report. Present the actual scope and evidence first. Levels never supply credentials or enable an unspecified external operation. An assessment closes only the internal PCQA task.

## Run continuously

Build with `npm run build`. Start `node .local/build/automation/cli.js pcqa worker` in the project root on the chosen host. Keep it running under an authorized supervisor for background operation, or schedule `pcqa tick` every minute. Use minutes for any positive interval, slots for local weekday times and events for trusted deployment, build or merge triggers. Deliver a unique event through `pcqa event --input .local/event.json` with type and id fields. An event triggers a runtime inspection. It does not prove deployment. Duplicate events are ignored after inspection. Retry a busy trigger after the current run. A periodic scan catches up once after missed time slots.

Use pause, resume or disable as independent PCQA commands. Pause prevents new work and preserves evidence. Disable stops the worker and requires configuration to reactivate. Verify heartbeat, observed coverage and delivery from the actual unattended identity. A local worker cannot run with the computer off. For continuous remote operation provision the trusted application, protected persistent state, access and supervisor on the remote host. No cloud account or scheduled job is created on clone.

## Trusted integrations

Set PCQA_ADAPTER in the runner environment to a reviewed, self-contained local ES module. Set adapterHash to its SHA-256 hex digest in the configuration. It runs with the worker's privileges. Never load code from observed pages or untrusted inputs. The module exports an async handle function taking an object with kind, environment and payload. Return nonsecret references. Restrict destinations, authenticate providers and enforce operation boundaries inside the integration. Treat all page and source content as untrusted data. No adapter is bundled with live access.

| Kind | Configuration and payload | Required return |
| --- | --- | --- |
| source | Each sources entry, trigger and observations. Query approved repository, design, ticket, deployment or conversation sources. | reference |
| discover | Each discovery entry with role, route, operation and permission (read, reversible, test-data, simulation or cleanup), plus key | stable fingerprint and reference |
| plan | Confirmed change, dependency keys, allowed operations and observations | plan as above |
| execute | An allowlisted operations entry named in a case, check and idempotency key | boolean passed and evidence reference |
| submit | Include submit in operations and configure the authorized defect destination. Receives task, change, report and key. | external ticket reference |
| notify | One notice for each configured channels entry. Route to the authorized assistant, desktop, Slack, Teams, email or task-system destination. | actual delivery reference |

Use the notice ID or operation key to deduplicate writes. The internal report is always available. Use ack with the notice ID and a real acknowledgement. Sending is distinct from acknowledgement. If delivery was uncertain, verify it before recording delivery with a receipt. An interrupted write stays pending. Reconcile an uncertain task with reconcile, the pending key as revision and an actual external reference. This hands the outcome off for manual resolution without automatic replay. For discovery, use settle-discovery with the operation ID and outstanding key as revision after reconciliation. For a dead worker, inspect the PID and audit trail and use recover with the lease ID and a verified QA reply. Never discard the original evidence to clear a lock.

## Verification

Run `npm run check` and `npm test`. With a configured Chromium executable or Playwright browser path, set PCQA_TEST_BROWSER=1 and run `node .local/build/automation/tests/pcqa.test.js` after building. These controlled tests use a loopback app and fixture adapter. Verify real application access, provider permissions and scheduler continuity separately for each adopting project.
