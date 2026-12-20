# Encrypted project images

A project image lets you recover local QA progress, uncommitted files, settings, .env files and sign-in state. Treat recovery as access to the entire project. Anyone with both the key and the image can read those files. Recheck access and session validity after recovery.

## Protect the key

From a trusted project checkout, generate a random 32-byte key once.

~~~shell
npm run qa -- image keygen
~~~

The command prints the file location only. The default is ~/.qa-image-keys/recovery.key. Restrict access to your OS account, including the Windows file permissions. Keep a separate secure recovery copy in a password manager or offline vault. Never paste the key into chat or commit it. Losing it makes recovery impossible. For separate projects or trust boundaries, set QA_IMAGE_KEY_FILE to a different absolute path outside the project before key generation. Use the same setting for every command and the scheduler account. A missing or wrong key stops the operation.

## What Git receives

Files and the catalog containing their names are encrypted locally using AES-256-GCM with random nonces. Each file is authenticated against its path. Only encrypted objects and the encrypted catalog enter the image index. Git history still reveals timing, sizes and which objects changed. A valid older snapshot can be replayed. Verify the expected commit through a trusted record before recovery.

The snapshot skips Git stores, symbolic links, dependencies, build and tool caches, locks and files over the GitHub limit including encryption overhead. Check image status for oversized files. Use --include-host during setup only after reviewing the detected Codex configuration. This can include unrelated accounts. A local copy is kept in .local/image/host, so protect that directory too.

**Earlier plaintext images** require a new empty private repository and a fresh local image store. Stop scheduled jobs first. Preserve any needed recovery copy securely, move the old .local/image-git outside the project, rotate exposed credentials, invalidate sessions and address old repository history and clones. Encrypting a later snapshot cannot retract previous commits.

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

## Restore from a trusted checkout

Use a trusted copy of the QA application with dependencies installed. Place the original key outside both projects. Clone the private image without checking files out. Run recovery from the trusted application, using the HTTPS URL created by setup.

~~~shell
git clone --no-checkout https://github.com/owner/my-project-image.git ../recovered
git -C ../recovered rev-parse HEAD
npm run qa -- image restore --target ../recovered
cd ../recovered
npm ci --ignore-scripts --cache .local/npm-cache
npm run qa -- image status
~~~

Check the displayed commit before running restore. Restore verifies the encrypted catalog and objects, reconstructs project files, reconnects project history when available, runs tool checks and attempts to reinstate scheduled jobs. Review any warnings and verify the scheduler can find the key and GitHub CLI. The optional --restore-host flag also writes captured host settings to their original destinations and backs up differing files. Leave it off unless you trust and need those settings. Protect the recovered directory as plaintext. Resume from the recorded checkpoint after verifying access.
