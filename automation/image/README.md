# Project image

A project image keeps the whole QA project in the user's own private GitHub repository, exactly as it is, like a disk image of a PC. If the computer breaks, or work moves to another machine, the user restores the image and continues where they left off. Onboarding does not run again and nothing is set up from scratch.

## What the image holds

Everything in the project folder, as it is, with nothing encrypted or left out:

- the visible records: both context stores, tickets, evidence, QA process records, the application map and shared progress;
- the hidden `.local/` state: onboarding progress and answers, every setting and preference, tool choices, approvals, execution and run records;
- `.env` files, passwords, tokens and browser sign-in sessions;
- the workflow version the project runs on;
- copies of host configuration files outside the project that mention it, such as the Codex MCP server registry (`~/.codex/config.toml`).

The image uses its own Git store at `.local/image-git`, separate from any Git repository the project already has. Snapshots never change the project's own repository, and secrets never go to its remote. When the project folder is itself a Git checkout, the image records that repository's remote, branch and commit, so restore can bring its history back.

These are rebuilt on restore instead of copied, because they are built for one operating system or are caches:

| Rebuilt | How |
| --- | --- |
| `node_modules` | `npm ci` from the pinned lockfile |
| `.local/browsers`, `.local/chrome-for-testing`, `.local/tools/github-cli` | Reinstalled at the exact pinned versions |
| `.local/build`, `.local/npm-cache`, `.local/locks` | Recreated by the build and normal use |

GitHub rejects single files over 100 MB. Any other file that large is listed under `skipped` in `.local/image/manifest.json` and reported by the snapshot.

## Turn it on

During onboarding (step 5) or in **Settings → Project image**, choose a private repository and how often the image updates:

```shell
npm run qa -- image setup --repository owner/my-project-image --every 1d
```

Setup uses the project's GitHub CLI sign-in. It creates the repository as private if it does not exist, refuses a repository that is not private, and takes the first snapshot.

## Snapshot timing

| Choice | `--every` |
| --- | --- |
| Every hour | `1h` |
| Every 4 hours | `4h` |
| Every 6 hours | `6h` |
| Every 12 hours | `12h` |
| Daily | `1d` |
| Every 2 days | `2d` |
| Weekly | `7d` |
| On demand only | `manual` |

```shell
npm run qa -- image schedule --every 4h
npm run qa -- image snapshot
npm run qa -- image status
```

Timed snapshots run on the computer's own scheduler (Task Scheduler on Windows, cron on Linux and macOS), so they continue while the agent app is closed, as long as the computer is on. Changing the timing replaces the one scheduled job for this project; `manual` removes it. `image snapshot` works whatever schedule is chosen. A snapshot waits for in-progress project writes to finish, is a dated commit, and is skipped when nothing changed. Scheduled runs log to `.local/image/scheduled.log`.

## Restore on another machine

Install Git and Node.js 22.12+, then:

```shell
git clone https://github.com/owner/my-project-image.git my-project
cd my-project
npm ci --ignore-scripts --cache .local/npm-cache
npm run qa -- image restore
```

Restore:

1. writes every file back from the image byte for byte, including `.local/` and the secrets;
2. brings back the project's own Git history at its recorded branch and commit, with uncommitted changes as they were;
3. writes the host configuration files back with the new folder path (a differing existing file is kept as a `.before-image-restore-*` backup);
4. reinstalls the pinned browsers and CLIs that the project had, re-runs the tool scan and the browser checks it had on record, and re-creates the snapshot schedule;
5. records `.local/image/restored.json`. `onboarding start` and `onboarding status` then report the restore and that onboarding is already complete.

Snapshots continue from the new machine to the same repository. The image can be restored on any number of machines; the copies are independent and up to the user to manage.
