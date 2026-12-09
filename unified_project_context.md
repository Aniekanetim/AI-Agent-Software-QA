# Shared project progress

This file holds the adopting project's current operational state: what is active, what was decided, what is blocking and what happens next. The agent may maintain it. Package release and validation history lives in [package notes](docs/package-notes.md), not here.

**Project:** not configured. **Current checkpoint:** setup. **QA/discovery execution:** not started. **Human project decisions:** none recorded. **Schedules:** not configured for this project.

## Purpose and ownership

Record the supplied product goal, learning/testing objective and actual owner/reviewer/contact roles. The [root context](Project%20Context/README.md) is human-maintained; the [discovery context](Product%20Discovery/Project%20Context/README.md) is agent-maintained. Link their sources without duplicating requirements or inferring owner agreement.

## Current work

No live QA assignment or discovery request exists. [The QA board](QA%20task%20management%20Board/README.md) supplies testing work; [discovery requests](Product%20Discovery/README.md) supply learning work.

When work materially changes, record:

- the active ticket/request ID and link, owner and pipeline checkpoint;
- human source revisions and discovery entry versions;
- the served application identity (Unknown when undisclosed);
- the next action and any waiting reason.

Keep pipeline authorizations distinct.

## Decisions and evidence

None recorded. Link dated decisions/reviews and execution records when they actually exist. Distinguish AI execution, human review method, decision and authorized next work. Copying this package does not transfer any other project's approvals, results or readiness.

## Blockers and next action

Complete [guided onboarding](Onboarding/README.md) through [SETUP.md](SETUP.md): establish initial context (provide, discover or combined), actual tool/access/mailbox choices and operating preferences. No adopting-project preparation has occurred in this master. Tasks later determine testing coverage.

Keep questions on their original onboarding decision, discovery request or QA ticket; cross-link rather than repeat them. Missing intent blocks dependent judgments, not independent authorized observation.

## Project capability state

Record only what has actually been configured in this project, with links to the canonical records. Each area below is unconfigured in the master.

| Area | Record here once configured |
| --- | --- |
| [QA Process Context](QA%20Process%20Context/README.md) | Canonical strategy/coverage/data/regression records, accountable owners, applicable revisions and affected gaps |
| [Application Flow Map](Application%20Flow%20Map/README.md) | Map/source revisions, relevant feature/relationship IDs and original gaps; considered connections are not exercised coverage |
| [Tools](automation/tools/README.md) and [test data](QA%20Process%20Context/Test%20Data%20Management/preparation-policy.md) | Actual tool constraints, data-preparation authority, identity history and failed attempts |
| [Chrome DevTools and WebMCP](automation/chrome-devtools/README.md) | Exact source/build/context/connection references and any uncertain invocation history |
| [Company context](automation/company-context/README.md) | Selected channels, actual access verification and refresh arrangements |
| [Board lifecycle](automation/board/README.md) and [blocker attention](automation/attention/README.md) | Live decisions, notifier/recipient configuration and any active schedule |

Changes to scope, source or build require impact review of the affected records, not fabricated current coverage or restarted onboarding.

## Continuity after interruption or transfer

Read the complete active request/ticket, actual responses/decisions and linked evidence before resuming. Confirm both contexts' relevant versions, served identity and current-machine access; undisclosed build identity remains Unknown. Respect claims, preserve observations and restart only affected work with a stated reason. Optional assistant notes never replace shared records.
