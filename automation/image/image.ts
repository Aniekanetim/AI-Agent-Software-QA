import { recoveryKey, stageEncrypted, unpack } from './encryption.js';
export { generateKey } from './encryption.js';
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync, chmodSync } from 'node:fs';
import { homedir, platform, arch } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { realpathSync } from 'node:fs';
import { digest, load, requireText, revision, save, withLock } from '../shared/store.js';
import { validateRepository } from '../github/github.js';

/**
 * Project image: a private GitHub repository holding the whole project folder as it is,
 * including `.local/`, `.env` files, sign-in state and secrets, so the project can be
 * restored on another machine without onboarding again.
 */

export const schedules = ['1h', '4h', '6h', '12h', '1d', '2d', '7d', 'manual'] as const;
export type Schedule = typeof schedules[number];
export const configPath = '.local/image/config.json';
export const manifestPath = '.local/image/manifest.json';
export const restoredPath = '.local/image/restored.json';
export const gitDirPath = '.local/image-git';
/** Rebuilt on restore instead of copied: platform-specific installs, caches and this image's own Git store. */
export const rebuilt = ['node_modules', gitDirPath, '.local/build', '.local/browsers', '.local/chrome-for-testing',
  '.local/tools/github-cli', '.local/npm-cache', '.local/locks'] as const;
export const githubFileLimit = 100 * 1024 * 1024 - 28;

export interface ImageConfig {
  schemaVersion: 1;
  repository: string;
  remote: string;
  schedule: Schedule;
  hostFiles: string[];
  hostOptIn?: boolean;
  setupAt: string;
}
export interface Manifest {
  schemaVersion: 1;
  packageVersion: string;
  source: { root: string; platform: string; arch: string; node: string };
  projectGit: { remote: string | null; branch: string | null; commit: string } | null;
  hostFiles: { path: string; stored: string }[];
  installed: { browsers: boolean; chromeForTesting: boolean; githubCli: boolean };
  browserChecks: { provider: string; headless: boolean }[];
  skipped: { path: string; bytes: number }[];
  rebuilt: string[];
}
export interface ExecResult { code: number | null; stdout: string; stderr: string }
export type Exec = (command: string, args: string[], options?: { cwd?: string; input?: string }) => ExecResult;
export const exec: Exec = (command, args, options = {}) => {
  const result = spawnSync(command, args, { cwd: options.cwd, input: options.input, encoding: 'utf8', windowsHide: true, maxBuffer: 512 * 1024 * 1024 });
  return { code: result.status, stdout: result.stdout ?? '', stderr: `${result.stderr ?? ''}${result.error ? String(result.error) : ''}` };
};

const posix = (path: string) => path.split(sep).join('/');
function checked(result: ExecResult, what: string) {
  if (result.code !== 0) throw new Error(`${what} failed: ${(result.stderr || result.stdout).trim().slice(0, 600)}`);
  return result.stdout;
}
function git(root: string, args: string[], input?: string) {
  return exec('git', ['--git-dir', resolve(root, gitDirPath), '--work-tree', root, ...args], { cwd: root, input });
}
function prepareGitDir(root: string) {
  const dir = resolve(root, gitDirPath);
  if (!existsSync(resolve(dir, 'HEAD'))) checked(exec('git', ['init', '-q', '--bare', '-b', 'main', dir]), 'Creating the image store');
  for (const [key, value] of [['core.bare', 'false'], ['core.autocrlf', 'false'], ['core.safecrlf', 'false'], ['core.filemode', 'false'],
    ['core.symlinks', 'false'], ['user.name', 'QA project image'], ['user.email', 'qa-project-image@localhost']]) {
    checked(exec('git', ['--git-dir', dir, 'config', key!, value!]), 'Configuring the image store');
  }
  // Store every byte exactly: no line-ending or filter conversion from the project's own attributes.
  mkdirSync(resolve(dir, 'info'), { recursive: true });
  writeFileSync(resolve(dir, 'info', 'attributes'), '* -text -diff -merge -filter\n');
}

export function readConfig(root: string): ImageConfig | null { return load<ImageConfig | null>(root, configPath, () => null).value; }
function requireConfig(root: string) {
  const config = readConfig(root);
  if (!config) throw new Error('Set up the project image first: npm run qa -- image setup --repository owner/name');
  return config;
}
export function validateSchedule(value: string): asserts value is Schedule {
  if (!(schedules as readonly string[]).includes(value)) throw new Error(`Choose one of: ${schedules.join(', ')}.`);
}

/** Walk the project folder, leaving out rebuilt folders, nested Git stores and files GitHub cannot hold. */
export function imageFiles(root: string, limit = githubFileLimit) {
  const files: string[] = [], skipped: Manifest['skipped'] = [];
  const excluded = new Set<string>(rebuilt);
  const walk = (folder: string) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const absolute = resolve(folder, entry.name), path = posix(relative(root, absolute));
      if (entry.name === '.git' || excluded.has(path) || entry.name === 'node_modules') continue;
      const stat = lstatSync(absolute);
      if (stat.isSymbolicLink()) continue;
      if (stat.isDirectory()) walk(absolute);
      else if (stat.isFile()) stat.size > limit ? skipped.push({ path, bytes: stat.size }) : files.push(path);
    }
  };
  walk(root);
  return { files: files.sort(), skipped };
}

function home(path: string) {
  const base = homedir();
  return path.startsWith(base + sep) ? '~/' + posix(relative(base, path)) : posix(path);
}
function fromHome(path: string) { return path.startsWith('~/') ? join(homedir(), path.slice(2)) : path; }

/** Host configuration files outside the project that mention it, such as the Codex MCP server registry. */
export function detectHostFiles(root: string): string[] {
  const candidates = [join(process.env.CODEX_HOME ?? join(homedir(), '.codex'), 'config.toml')];
  const real = realpathSync(root), variants = [real, real.replace(/\\/g, '/'), real.replace(/\\/g, '\\\\')];
  return candidates.filter(file => existsSync(file) && variants.some(v => readFileSync(file, 'utf8').includes(v))).map(home);
}

function projectGit(root: string): Manifest['projectGit'] {
  if (!existsSync(resolve(root, '.git'))) return null;
  const run = (args: string[]) => exec('git', ['-C', root, ...args]);
  const commit = run(['rev-parse', 'HEAD']);
  if (commit.code !== 0) return null;
  const remote = run(['remote', 'get-url', 'origin']), branch = run(['symbolic-ref', '--short', '-q', 'HEAD']);
  return { remote: remote.code === 0 ? remote.stdout.trim() : null, branch: branch.code === 0 ? branch.stdout.trim() || null : null, commit: commit.stdout.trim() };
}

function waitForWriters(root: string, waitMs: number) {
  const folder = resolve(root, '.local/locks'), until = Date.now() + waitMs;
  for (;;) {
    const active = existsSync(folder) ? readdirSync(folder).filter(name => name.endsWith('.lock')) : [];
    if (!active.length) return;
    if (Date.now() >= until) throw new Error('Another project write is still in progress; the snapshot was not taken. Try again shortly.');
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
  }
}

function packageVersion(root: string) {
  try { return String(JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')).version ?? 'unknown'); } catch { return 'unknown'; }
}

function writeManifest(root: string, config: ImageConfig, skipped: Manifest['skipped']) {
  const hostFiles = config.hostFiles.flatMap((path, index) => {
    const absolute = fromHome(path);
    if (!existsSync(absolute)) return [];
    const stored = `.local/image/host/${index}-${absolute.split(/[\\/]/).pop()}`;
    mkdirSync(dirname(resolve(root, stored)), { recursive: true });
    writeFileSync(resolve(root, stored), readFileSync(absolute));
    return [{ path, stored }];
  });
  const reports = resolve(root, '.local/browser-reports');
  const browserChecks = existsSync(reports) ? readdirSync(reports).filter(name => name.endsWith('.json')).flatMap(name => {
    try {
      const report = JSON.parse(readFileSync(resolve(reports, name), 'utf8'));
      return ['library', 'cli', 'mcpServer'].includes(report.provider) ? [{ provider: report.provider as string, headless: report.visibility === 'headless' }] : [];
    } catch { return []; }
  }) : [];
  const manifest: Manifest = {
    schemaVersion: 1, packageVersion: packageVersion(root),
    source: { root: realpathSync(root), platform: platform(), arch: arch(), node: process.version },
    projectGit: projectGit(root), hostFiles,
    installed: { browsers: existsSync(resolve(root, '.local/browsers')), chromeForTesting: existsSync(resolve(root, '.local/chrome-for-testing')),
      githubCli: existsSync(resolve(root, '.local/tools/github-cli')) },
    browserChecks: [...new Map(browserChecks.map(check => [check.provider, check])).values()],
    skipped, rebuilt: [...rebuilt],
  };
  mkdirSync(dirname(resolve(root, manifestPath)), { recursive: true });
  writeFileSync(resolve(root, manifestPath), JSON.stringify(manifest, null, 2) + '\n');
  return manifest;
}

/** Take a snapshot of the whole project and push it to the private image repository. */
export function snapshot(root: string, options: { gh?: Exec; push?: boolean; waitMs?: number; limit?: number; now?: Date } = {}) {
  const config = requireConfig(root);
  const key = recoveryKey(root);
  waitForWriters(root, options.waitMs ?? 60_000);
  return withLock(root, 'project-image', () => {
    prepareGitDir(root);
    if (config.hostFiles.length && !config.hostOptIn) throw new Error('Run image setup again to confirm host configuration access.');
    const { skipped } = imageFiles(root, options.limit);
    const manifest = writeManifest(root, config, skipped);
    const all = imageFiles(root, options.limit).files;
    const hasHead = git(root, ['rev-parse', '-q', '--verify', 'HEAD']).code === 0;
    stageEncrypted(root, resolve(root, gitDirPath), all, key, hasHead);
    const changed = git(root, ['diff', '--cached', '--quiet']).code !== 0 || git(root, ['rev-parse', '-q', '--verify', 'HEAD']).code !== 0;
    const at = (options.now ?? new Date()).toISOString();
    if (changed) checked(git(root, ['commit', '-q', '--allow-empty', '-m', `Snapshot ${at}`]), 'Recording the snapshot');
    const commit = checked(git(root, ['rev-parse', 'HEAD']), 'Reading the snapshot').trim();
    let pushed = false;
    if (options.push !== false) {
      const destination = checked(git(root, ['remote', 'get-url', '--push', '--all', 'origin']), 'Checking the image destination').trim();
      if (destination !== config.remote) throw new Error('The image destination changed. Check the configured repository.');
      if (!isAbsolute(destination)) {
        validateRepository(config.repository);
        if (!options.gh) throw new Error('Verify the private image repository before pushing.');
        const view = JSON.parse(checked(options.gh('gh', ['repo', 'view', config.repository, '--json', 'isPrivate,url']), 'Checking image privacy'));
        if (view.isPrivate !== true || view.url + '.git' !== destination) throw new Error('Expected the configured private image repository. Snapshot not pushed.');
      }
      checked(git(root, ['push', '-q', 'origin', 'HEAD:refs/heads/main']), 'Pushing the snapshot');
      pushed = true;
    }
    return { changed, commit, at, files: all.length, skipped: manifest.skipped, pushed };
  });
}

/** Create or reuse the private repository, then take the first snapshot. */
export function setup(root: string, request: { repository: string; remote?: string; schedule?: Schedule; gh?: Exec; push?: boolean;
  scheduler?: Exec; hostFiles?: string[]; now?: Date }) {
  validateRepository(request.repository);
  recoveryKey(root);
  let remote = request.remote;
  if (!remote) {
    const gh = request.gh;
    if (!gh) throw new Error('A GitHub CLI command is required to create or check the private repository.');
    if (gh('gh', ['repo', 'view', request.repository, '--json', 'name']).code !== 0) {
      checked(gh('gh', ['repo', 'create', request.repository, '--private']), 'Creating the private image repository');
    }
    const view = JSON.parse(checked(gh('gh', ['repo', 'view', request.repository, '--json', 'isPrivate,url']), 'Checking the image repository'));
    if (view.isPrivate !== true) throw new Error(`${request.repository} is not private. The project image holds secrets and is only kept in a private repository.`);
    checked(gh('gh', ['auth', 'setup-git']), 'Connecting Git to the GitHub CLI sign-in');
    remote = `${String(view.url).replace(/\/$/, '')}.git`;
  }
  prepareGitDir(root);
  const dir = resolve(root, gitDirPath);
  exec('git', ['--git-dir', dir, 'remote', 'remove', 'origin']);
  checked(exec('git', ['--git-dir', dir, 'remote', 'add', 'origin', remote]), 'Connecting the image repository');
  const prior = readConfig(root);
  const config: ImageConfig = { schemaVersion: 1, repository: request.repository, remote, schedule: request.schedule ?? prior?.schedule ?? 'manual',
    hostFiles: request.hostFiles ?? [], hostOptIn: Boolean(request.hostFiles?.length), setupAt: (request.now ?? new Date()).toISOString() };
  save(root, configPath, config, revision(root, configPath));
  const first = snapshot(root, { gh: request.gh, push: request.push, now: request.now });
  const scheduled = config.schedule !== 'manual' ? applySchedule(root, config.schedule, request.scheduler) : null;
  return { config, snapshot: first, scheduled };
}

const taskName = (root: string) => `QA project image ${digest(realpathSync(root)).slice(0, 8)}`;
const cronMarker = (root: string) => `# ai-agent-software-qa project image ${digest(realpathSync(root)).slice(0, 8)}`;
const windowsTiming: Record<Exclude<Schedule, 'manual'>, string[]> = {
  '1h': ['/SC', 'HOURLY', '/MO', '1'], '4h': ['/SC', 'HOURLY', '/MO', '4'], '6h': ['/SC', 'HOURLY', '/MO', '6'], '12h': ['/SC', 'HOURLY', '/MO', '12'],
  '1d': ['/SC', 'DAILY', '/MO', '1'], '2d': ['/SC', 'DAILY', '/MO', '2'], '7d': ['/SC', 'WEEKLY', '/MO', '1'],
};
const cronTiming: Record<Exclude<Schedule, 'manual'>, string> = {
  '1h': '0 * * * *', '4h': '0 */4 * * *', '6h': '0 */6 * * *', '12h': '0 */12 * * *', '1d': '0 0 * * *', '2d': '0 0 */2 * *', '7d': '0 0 * * 0',
};
function scriptPath(root: string, os = platform()) { return resolve(root, '.local/image', os === 'win32' ? 'snapshot.cmd' : 'snapshot.sh'); }
function writeScript(root: string, os = platform()) {
  const path = scriptPath(root, os), real = realpathSync(root);
  mkdirSync(dirname(path), { recursive: true });
  if (os === 'win32') writeFileSync(path, `@echo off\r\ncd /d "${real}"\r\ncall npm run qa --silent -- image snapshot --scheduled >> ".local\\image\\scheduled.log" 2>&1\r\n`);
  else { writeFileSync(path, `#!/bin/sh\ncd "${real}" || exit 1\nnpm run qa --silent -- image snapshot --scheduled >> .local/image/scheduled.log 2>&1\n`); chmodSync(path, 0o755); }
  return path;
}

/** The computer's own scheduler commands for one timing choice. */
export function schedulerPlan(root: string, every: Schedule, os = platform(), currentCrontab = '') {
  if (os === 'win32') {
    const name = taskName(root);
    return every === 'manual'
      ? [{ command: 'schtasks', args: ['/Delete', '/F', '/TN', name], optional: true }]
      : [{ command: 'schtasks', args: ['/Create', '/F', '/TN', name, ...windowsTiming[every], '/TR', `"${scriptPath(root, os)}"`], optional: false }];
  }
  const marker = cronMarker(root);
  const kept = currentCrontab.split('\n').filter(line => line.trim() && !line.includes(marker));
  const lines = every === 'manual' ? kept : [...kept, `${cronTiming[every]} "${scriptPath(root, os)}" ${marker}`];
  return [{ command: 'crontab', args: ['-'], input: lines.join('\n') + '\n', optional: false }];
}

/** Create, change or remove the one scheduled snapshot job for this project. */
export function applySchedule(root: string, every: Schedule, run: Exec = exec, os = platform()) {
  validateSchedule(every);
  const config = requireConfig(root);
  if (every !== 'manual') writeScript(root, os);
  const current = os === 'win32' ? '' : run('crontab', ['-l']).stdout;
  for (const step of schedulerPlan(root, every, os, current)) {
    const result = run(step.command, step.args, { input: (step as { input?: string }).input });
    if (result.code !== 0 && !step.optional) checked(result, 'Updating the computer scheduler');
  }
  save(root, configPath, { ...config, schedule: every }, revision(root, configPath));
  return { schedule: every, scheduler: os === 'win32' ? 'Windows Task Scheduler' : 'cron', job: os === 'win32' ? taskName(root) : cronMarker(root) };
}

export function status(root: string) {
  const config = readConfig(root);
  if (!config) return { configured: false as const, next: 'Turn on the project image in Settings → Project image or run image setup.' };
  const last = existsSync(resolve(root, gitDirPath, 'HEAD')) ? git(root, ['log', '-1', '--format=%H%n%s']) : null;
  const [commit, subject] = last?.code === 0 ? last.stdout.trim().split('\n') : [null, null];
  const manifest = existsSync(resolve(root, manifestPath)) ? JSON.parse(readFileSync(resolve(root, manifestPath), 'utf8')) as Manifest : null;
  const restored = existsSync(resolve(root, restoredPath)) ? JSON.parse(readFileSync(resolve(root, restoredPath), 'utf8')) : null;
  return { configured: true as const, repository: config.repository, schedule: config.schedule, lastSnapshot: commit ? { commit, label: subject } : null,
    skipped: manifest?.skipped ?? [], hostFiles: config.hostFiles, restored };
}

export type MachineStep = { id: string; args: string[] };
/** Re-create what lives outside the image: installs, tool checks and browser checks for this machine. */
export function machineSteps(manifest: Manifest): MachineStep[] {
  const source = ['--source', 'Project image restore'];
  return [
    ...(manifest.installed.browsers ? [{ id: 'browsers', args: ['browser', 'install'] }] : []),
    ...(manifest.installed.githubCli ? [{ id: 'githubCli', args: ['github', 'install', ...source] }] : []),
    { id: 'toolScan', args: ['tools', 'scan', ...source] },
    ...manifest.browserChecks.map(check => ({ id: `browserCheck:${check.provider}`, args: ['browser', 'check', '--provider', check.provider, ...(check.headless ? ['--headless'] : [])] })),
  ];
}

/** Restore a cloned image in place: move its Git store aside, verify files, rebuild machine state. */
export function restore(root: string, options: { restoreHost?: boolean; runStep?: (step: MachineStep) => ExecResult; installChrome?: () => ExecResult; scheduler?: Exec; now?: Date } = {}) {
  const clone = resolve(root, '.git'), store = resolve(root, gitDirPath);
  if (existsSync(store)) throw new Error('This project already has an image store; it is either the original or already restored.');
  if (!existsSync(resolve(clone, 'HEAD'))) throw new Error('Run restore inside a fresh clone of the private image repository.');
  unpack(root, clone, recoveryKey(root));
  if (!existsSync(resolve(root, configPath)) || !existsSync(resolve(root, manifestPath))) throw new Error('This folder is not a project image clone.');
  renameSync(clone, store);
  prepareGitDir(root);
  const manifest = JSON.parse(readFileSync(resolve(root, manifestPath), 'utf8')) as Manifest;
  const warnings: string[] = [];
  const newRoot = realpathSync(root);

  if (manifest.projectGit) {
    const run = (args: string[]) => exec('git', ['-C', root, ...args]);
    const { remote, branch, commit } = manifest.projectGit;
    run(['init', '-q']);
    if (remote) {
      run(['remote', 'add', 'origin', remote]);
      if (run(['fetch', '-q', 'origin']).code !== 0) warnings.push(`Could not fetch the project's own repository from ${remote}; its history was not restored.`);
    }
    if (run(['cat-file', '-e', `${commit}^{commit}`]).code === 0) {
      const ref = `refs/heads/${branch ?? 'main'}`;
      run(['update-ref', ref, commit]); run(['symbolic-ref', 'HEAD', ref]); run(['reset', '-q', '--mixed']);
      if (remote && branch) run(['branch', '-q', `--set-upstream-to=origin/${branch}`]);
    } else if (remote) warnings.push(`The project's own commit ${commit} was not found at ${remote}.`);
  }

  const hostFiles = (options.restoreHost ? manifest.hostFiles : []).map(entry => {
    const target = fromHome(entry.path);
    let content = readFileSync(resolve(root, entry.stored), 'utf8');
    for (const [from, to] of [[manifest.source.root, newRoot], [manifest.source.root.replace(/\\/g, '/'), newRoot.replace(/\\/g, '/')],
      [manifest.source.root.replace(/\\/g, '\\\\'), newRoot.replace(/\\/g, '\\\\')]] as const) content = content.split(from).join(to);
    let backup: string | null = null;
    if (existsSync(target) && readFileSync(target, 'utf8') !== content) {
      backup = `${target}.before-image-restore-${(options.now ?? new Date()).toISOString().replace(/[:.]/g, '-')}`;
      renameSync(target, backup);
    }
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
    return { path: entry.path, backup };
  });

  const runStep = options.runStep ?? ((step: MachineStep) => exec(process.execPath, [process.argv[1]!, '--root', root, ...step.args], { cwd: root }));
  const steps = machineSteps(manifest).map(step => {
    const result = runStep(step);
    if (result.code !== 0) warnings.push(`${step.args.join(' ')} did not complete: ${(result.stderr || result.stdout).trim().slice(0, 300)}`);
    return { id: step.id, ok: result.code === 0 };
  });
  if (manifest.installed.chromeForTesting) {
    const result = (options.installChrome ?? (() => exec(process.execPath, [resolve(dirname(process.argv[1]!), 'chrome-devtools/install-fixture-browser.js')], { cwd: root })))();
    steps.push({ id: 'chromeForTesting', ok: result.code === 0 });
    if (result.code !== 0) warnings.push('The pinned Chrome for Testing browser did not reinstall.');
  }

  const config = requireConfig(root);
  let scheduled = null;
  if (config.schedule !== 'manual') {
    try { scheduled = applySchedule(root, config.schedule, options.scheduler); }
    catch (error) { warnings.push(`The snapshot schedule was not re-created: ${(error as Error).message}`); }
  }
  const record = { schemaVersion: 1, restoredAt: (options.now ?? new Date()).toISOString(), from: manifest.source, to: { root: newRoot, platform: platform(), arch: arch() },
    image: checked(git(root, ['rev-parse', 'HEAD']), 'Reading the restored snapshot').trim(), hostFiles, steps, scheduled, warnings };
  mkdirSync(dirname(resolve(root, restoredPath)), { recursive: true });
  writeFileSync(resolve(root, restoredPath), JSON.stringify(record, null, 2) + '\n');
  return record;
}

export function restoredNotice(root: string) {
  if (!existsSync(resolve(root, restoredPath))) return null;
  const record = JSON.parse(readFileSync(resolve(root, restoredPath), 'utf8'));
  requireText(record.restoredAt, 'Restore time');
  return { restoredAt: record.restoredAt as string, from: record.from, warnings: record.warnings as string[],
    next: 'This project was restored from its project image. Onboarding is already complete: continue from the shared progress checkpoint; do not ask onboarding questions again.' };
}
