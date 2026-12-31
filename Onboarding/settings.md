# Settings

Say **Open settings** at any point. The agent shows current values and these areas:

1. Project and environments
2. Project context and discovery
3. GitHub repositories and PR triggers
4. Review responsibilities and execution policies
5. Email providers, accounts and mailboxes
6. OTP and verification preferences
7. Tool constraints and browser visibility
8. Check-in schedule
9. Reporting and evidence preferences
10. API tools and Postman
11. Close settings
12. Task source
13. Test data and datasets
14. Company context
15. Project image
16. [Proactive Continuous QA](../automation/pcqa/README.md)

**Company context → Slack** shows the actual workspace/account, selected channels, history/read gaps, freshness and directory capabilities. Use [guarded company configuration](../automation/company-context/README.md) to add/remove channels or reconnect. Generic JSON saves cannot replace source settings. Preserve Back, Cancel, Close and unrelated onboarding answers. A channel selection is distinct from actual membership/read access; completed external membership changes remain recorded if an edit is canceled.

Direct requests such as “Keep browser sessions visible,” “Use Postman for this collection” or “Check every hour” also work. Distinguish a task-specific instruction from a project constraint; ask only when its scope is materially unclear. Reuse the clear instruction, show the affected current value and consequence, and ask only for a genuinely missing decision. A request to change cadence authorizes its relevant scheduler change; retain any existing required concrete briefing and inspect the actual saved schedule afterwards.

Choose **Back** to return to the area list, **Cancel this edit** to discard an uncommitted edit, or **Close settings** to leave settings. Completed saves remain. The agent preserves the interrupted onboarding question and pause state. A pending interrupted save must be recovered before navigation that would lose it.

The agent uses `settings open`, `choose`, `edit`, `present`, `save`, `cancel`, `back` and `close`. Mailbox changes use the guarded email selection procedure rather than raw JSON replacement. After recovering a saved settings answer, `settings present` clears its completed focus without asking it again.

## Task source

Show the active source and its board, queue mappings and permitted actions. Use [task source inspection, preview and save](../automation/task-source/README.md) for changes. Back, Cancel this edit and Close settings leave the active source in effect. A failed connection leaves other settings accessible. The project can switch after its active claims and pending operations are reconciled.

## Release handoff

**Reporting and evidence preferences** can save the release handoff recipient, delivery route, and acknowledgement requirement. The agent can also establish those details for a specific release. Every parent release uses the same G5 evidence and delivery checks. [Release handoff setup](../automation/release/README.md#route-a-reviewed-handoff)

## Optional notification recovery

Reporting and evidence preferences also offers optional [blocker reminders](../automation/attention/README.md). Its dedicated save path preserves completed onboarding. If that preference file becomes unreadable during an edit, the agent explains the issue and still offers Back, Cancel this edit and Close settings. Leaving retains the original data and a recovery reference; it does not pretend the notification answer was saved or canceled. Other settings and independent authorized QA remain available.

After actual data recovery, resume the original pending notification question using its retained identity and sources. Inspect earlier prompt/reply references before asking again. Historical recovery notes are not new mandatory onboarding decisions. Do not reset the preference store or replace another pending question to clear the menu.

The [global mailbox policy](../automation/email/mailbox-policy.md) supplies the standard fresh-account/retest behavior. New aliases have a maximum 10-character email local part; preserve existing longer aliases for their recorded accounts. Show the selected physical inbox, alias-support source, read scope and saved account references when editing email preferences. Apply recipient-policy changes through guarded selection, retain original account aliases and recheck affected attempts. A changed inbox is not permission to redirect an existing account's verification email.

Use [shared discovery](../automation/tools/README.md) to inspect/reuse the selected tool before proposing setup. API tools and Postman controls local/cloud mode, selected resources, credential source and reporting; it does not select a testing category. Changing the Postman account, region or credential source requires a matching identity/resource check. Adding a resource reopens its access check. Recheck before asking for sign-in; changed settings alone do not prove authentication is missing. A harness change reopens affected verification while retaining prior answers.

Preferences describe desired behavior. Capability records describe what actually works. A new browser needs a matching rehearsal and application sign-in; a new mailbox needs identity/content checks; a new schedule needs an actual scheduler result. Preserve unrelated settings and reopen only affected preparation. [Command contract](../automation/onboarding/README.md)

## Process-record changes

Use the existing review-responsibilities/execution-policies setting for proposed changes to the testing approach. Link canonical [QA process records](../QA%20Process%20Context/README.md) and their applicable revisions; do not store competing strategies in settings. Preserve unrelated preferences. A settings save is not approval of changed tests or evidence that affected coverage was rerun.

## Map-related changes

Use existing project/context and review-policy settings for actual source or responsibility changes. Link canonical [map records](../Application%20Flow%20Map/README.md); do not maintain another graph in settings. Reopen affected preparation only. A saved preference or accepted observation capture is not test execution approval.

## Agent tool choice and data initiative

Choose **Test data and datasets** or ask **What test data is available?** to see manual and guided dataset entries together. If you have a source, give the agent its path or storage reference and intended use. It prepares a [guided intake preview](../automation/data/intake.md) for review. If data will arrive later, close Settings and continue onboarding or task planning.

Use [task selection](../automation/tools/task-selection.md) to set actual constraints in `.local/tool-policy.json`; never require a preferred tool as an onboarding condition. Historical browser settings/replies remain available. Changing an optional tool does not invalidate unrelated task capabilities. Project readiness lists capability gaps separately; it is not permission to run an unverified task.

Maintain preparation limits and responsibilities in the canonical [data policy/plan](../QA%20Process%20Context/Test%20Data%20Management/README.md), referenced from existing review/project settings rather than another copy. The agent generates routine synthetic inputs and establishes authorized state; clarify only material missing limits, intent or dependencies. Preserve actual scope, identity reuse, retention and cleanup decisions.

## Project image

**Project image** shows the private repository, snapshot timing, last snapshot and any skipped files (`image status`). Change the timing with `image schedule --every <1h|4h|6h|12h|1d|2d|7d|manual>`, which also updates the computer's scheduler; take one now with **Snapshot now** (`image snapshot`). Turn it on with `image setup`. See [project image](../automation/image/README.md). Generic JSON saves cannot change the schedule.

## Chrome DevTools settings

The browser/tool-constraints area also accepts `.local/chrome-devtools-settings.json`. [The integration guide](../automation/chrome-devtools/README.md) defines explicit connection, visibility, origin and privacy settings. Show current values, preserve unrelated settings and prior replies, and reverify only affected tools/access/operation checkpoints. Saving this file neither connects the harness nor changes an existing browser server. Native-host mode reuses a separately verified connection.

The browser area shows **Standard** as the default and the saved mode of a configured launcher. To opt in to **Strict**, select it explicitly and supply the approved network origins. Use [target access status](../automation/browser/target-access.md) to see whether a legacy setup needs a project-owned Standard launcher. Reuse the saved URL and verify the active browser after the change.
