import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import * as image from '../image/image.js';
import { areas } from '../settings/menu.js';

const git = (cwd: string, ...args: string[]) => {
  const result = spawnSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@localhost', ...args], { cwd, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
};
function put(root: string, path: string, content: string | Buffer) {
  mkdirSync(resolve(root, path, '..'), { recursive: true });
  writeFileSync(resolve(root, path), content);
}
function fixture(t: import('node:test').TestContext) {
  const folder = resolve('output/project-image-fixtures');
  mkdirSync(folder, { recursive: true });
  const base = mkdtempSync(resolve(folder, 'run-'));
  const root = resolve(base, 'project'), remote = resolve(base, 'image.git'), own = resolve(base, 'own.git');
  mkdirSync(root);
  const original = process.env.QA_IMAGE_KEY_FILE;
  t.after(() => {
    if (original === undefined) delete process.env.QA_IMAGE_KEY_FILE;
    else process.env.QA_IMAGE_KEY_FILE = original;
  });
  process.env.QA_IMAGE_KEY_FILE = resolve(base, 'recovery.key');
  image.generateKey(root);
  git(base, 'init', '-q', '--bare', '-b', 'main', remote);
  git(base, 'init', '-q', '--bare', '-b', 'main', own);
  put(root, 'package.json', '{"name":"fixture","version":"9.9.9"}\n');
  put(root, '.gitignore', '.local/\n**/.env\nnode_modules/\n');
  put(root, '.gitattributes', '* text=auto eol=lf\n');
  put(root, 'docs/notes.md', 'line one\r\nline two\r\n');
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'remote', 'add', 'origin', own);
  git(root, 'add', '.');
  git(root, 'commit', '-q', '-m', 'Own project history');
  git(root, 'push', '-q', 'origin', 'main');
  put(root, 'docs/notes.md', 'line one\r\nchanged but not committed\r\n');
  put(root, '.env', 'API_TOKEN=secret-value\n');
  put(root, '.local/onboarding-state.json', '{"schemaVersion":1,"stage":"handoff"}\n');
  put(root, '.local/.auth/storage-state.json', '{"cookies":[{"name":"session","value":"abc"}]}\n');
  put(root, 'node_modules/pkg/index.js', 'module.exports = 1;\n');
  put(root, '.local/browsers/chromium/chrome.bin', 'binary');
  put(root, '.local/browser-reports/cli-interactive.json', '{"provider":"cli","visibility":"headless"}\n');
  return { base, root, remote, own };
}

test('a project image snapshots everything, keeps the project repo untouched and restores byte for byte', t => {
  const f = fixture(t);
  const hostFile = resolve(f.base, 'host/config.toml');
  put(f.base, 'host/config.toml', `[mcp_servers.qa]\ncwd = "${realpathSync(f.root).replace(/\\/g, '/')}"\n`);
  const ownHead = git(f.root, 'rev-parse', 'HEAD'), ownStatus = git(f.root, 'status', '--porcelain');

  const first = image.setup(f.root, { repository: 'owner/project-image', remote: f.remote, hostFiles: [hostFile.replace(/\\/g, '/')] });
  assert.equal(first.config.schedule, 'manual');
  assert.equal(first.snapshot.changed, true);
  assert.equal(first.snapshot.pushed, true);
  assert.equal(git(f.root, 'rev-parse', 'HEAD'), ownHead);
  assert.equal(git(f.root, 'status', '--porcelain'), ownStatus, 'the project repository is not changed by a snapshot');

  const stored = git(f.base, '--git-dir', f.remote, 'ls-tree', '-r', '--name-only', 'main').split('\n');
  assert(stored.includes('catalog.bin'));
  for (const name of stored) {
    assert.match(name, /^(catalog\.bin|[a-f0-9]{64})$/);
    const data = git(f.base, '--git-dir', f.remote, 'show', 'main:' + name);
    assert.doesNotMatch(data, /secret-value|storage-state|API_TOKEN|config.toml/);
  }

  assert.equal(image.snapshot(f.root).changed, false, 'an unchanged project makes no new snapshot');
  put(f.root, 'large.bin', Buffer.alloc(2048));
  rmSync(resolve(f.root, '.local/.auth/storage-state.json'));
  put(f.root, '.local/.auth/storage-state.json', '{"cookies":[{"name":"session","value":"def"}]}\n');
  put(f.root, 'gone.txt', 'temporary');
  image.snapshot(f.root, { limit: 1800 });
  rmSync(resolve(f.root, 'gone.txt'));
  const latest = image.snapshot(f.root, { limit: 1800 });
  assert.deepEqual(latest.skipped, [{ path: 'large.bin', bytes: 2048 }]);
  const names = git(f.base, '--git-dir', f.remote, 'ls-tree', '-r', '--name-only', 'main').split('\n');
  assert(!names.includes('gone.txt') && !names.includes('large.bin'));

  const target = resolve(f.base, 'restored');
  git(f.base, '-c', 'core.autocrlf=true', 'clone', '--no-checkout', '-q', f.remote, target);
  const key = readFileSync(process.env.QA_IMAGE_KEY_FILE!);
  writeFileSync(process.env.QA_IMAGE_KEY_FILE!, Buffer.alloc(32));
  assert.throws(() => image.restore(target), /authentication failed/);
  assert(!existsSync(resolve(target, '.env')));
  writeFileSync(process.env.QA_IMAGE_KEY_FILE!, key);
  const steps: string[][] = [];
  const result = image.restore(target, { restoreHost: true, runStep: step => { steps.push(step.args); return { code: 0, stdout: '', stderr: '' }; } });
  assert.deepEqual(result.warnings, []);
  for (const path of ['.env', '.local/onboarding-state.json', '.local/.auth/storage-state.json', 'docs/notes.md', 'package.json'])
    assert.deepEqual(readFileSync(resolve(target, path)), readFileSync(resolve(f.root, path)), `${path} is restored byte for byte`);
  assert(!existsSync(resolve(target, 'node_modules')) && !existsSync(resolve(target, 'large.bin')));
  assert.equal(git(target, 'rev-parse', 'HEAD'), ownHead, 'the project repository history is restored');
  assert.equal(git(target, 'status', '--porcelain', '--untracked-files=no'), 'M docs/notes.md');
  assert.deepEqual(steps, [['browser', 'install'], ['tools', 'scan', '--source', 'Project image restore'], ['browser', 'check', '--provider', 'cli', '--headless']]);
  assert.match(readFileSync(hostFile, 'utf8'), new RegExp(realpathSync(target).replace(/\\/g, '/').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert(result.hostFiles[0]!.backup && existsSync(result.hostFiles[0]!.backup), 'a differing host file is kept as a backup');
  assert.match(image.restoredNotice(target)!.next, /Onboarding is already complete/);
  assert.equal(image.status(target).configured, true);
  assert.throws(() => image.restore(target), /already has an image store/);
});

test('snapshot timing maps each choice to the computer scheduler', t => {
  const f = fixture(t);
  image.setup(f.root, { repository: 'owner/timing', remote: f.remote, push: false, hostFiles: [] });
  const win = (every: image.Schedule) => image.schedulerPlan(f.root, every, 'win32')[0]!;
  assert.deepEqual(win('4h').args.slice(4, 8), ['/SC', 'HOURLY', '/MO', '4']);
  assert.deepEqual(win('2d').args.slice(4, 8), ['/SC', 'DAILY', '/MO', '2']);
  assert.deepEqual(win('7d').args.slice(4, 8), ['/SC', 'WEEKLY', '/MO', '1']);
  assert.equal(win('manual').args[0], '/Delete');
  const cron = (every: image.Schedule, current = '') => (image.schedulerPlan(f.root, every, 'linux', current)[0] as { input: string }).input;
  const twelve = cron('12h', '15 3 * * * /usr/bin/other-job\n');
  assert.match(twelve, /^15 3 \* \* \* \/usr\/bin\/other-job\n0 \*\/12 \* \* \* ".*snapshot\.sh" # ai-agent-software-qa project image [0-9a-f]{8}\n$/);
  assert.equal(cron('1h', twelve).match(/project image/g)?.length, 1, 'changing the timing replaces the job');
  assert.equal(cron('manual', twelve), '15 3 * * * /usr/bin/other-job\n');
  for (const [every, expected] of [['1h', '0 * * * *'], ['6h', '0 */6 * * *'], ['1d', '0 0 * * *'], ['2d', '0 0 */2 * *'], ['7d', '0 0 * * 0']] as const)
    assert(cron(every).startsWith(expected + ' '));
  assert.throws(() => image.validateSchedule('3h'), /Choose one of: 1h, 4h, 6h, 12h, 1d, 2d, 7d, manual/);
  const calls: string[] = [];
  const applied = image.applySchedule(f.root, '6h', (command, args) => { calls.push([command, ...args].join(' ')); return { code: 0, stdout: '', stderr: '' }; }, 'win32');
  assert.equal(applied.schedule, '6h');
  assert.equal(image.readConfig(f.root)!.schedule, '6h');
  assert.match(calls[0]!, /^schtasks \/Create \/F \/TN QA project image [0-9a-f]{8} \/SC HOURLY \/MO 6 \/TR /);
});

test('image setup creates a private repository and refuses a public one', t => {
  const f = fixture(t), calls: string[] = [];
  const gh = (isPrivate: boolean, exists: boolean): image.Exec => (_command, args) => {
    calls.push(args.join(' '));
    if (args[0] === 'repo' && args[1] === 'view' && args[3] === '--json' && args[4] === 'name') return { code: exists ? 0 : 1, stdout: '', stderr: '' };
    if (args[1] === 'view') return { code: 0, stdout: JSON.stringify({ isPrivate, url: 'https://github.com/owner/image' }), stderr: '' };
    return { code: 0, stdout: '', stderr: '' };
  };
  assert.throws(() => image.setup(f.root, { repository: 'owner/image', gh: gh(false, true), push: false, hostFiles: [] }), /not private/);
  const result = image.setup(f.root, { repository: 'owner/image', gh: gh(true, false), push: false, hostFiles: [] });
  assert(calls.includes('repo create owner/image --private'));
  assert(calls.includes('auth setup-git'));
  assert.equal(result.config.remote, 'https://github.com/owner/image.git');
  assert.deepEqual(result.config.hostFiles, []);
  assert.throws(() => image.snapshot(f.root, { gh: gh(false, true) }), /private image repository/);
  assert.throws(() => image.setup(f.root, { repository: 'not a repo', gh: gh(true, true) }), /owner\/repository/);
  assert(areas.some(area => area.id === 'projectImage' && area.label === 'Project image'));
});

test('image rejects missing or in-project keys and tampered ciphertext', t => {
  const f = fixture(t);
  const key = process.env.QA_IMAGE_KEY_FILE!;
  const setup = () => image.setup(f.root, { repository: 'owner/image', remote: f.remote });
  process.env.QA_IMAGE_KEY_FILE = resolve(f.root, 'unsafe.key');
  assert.throws(() => image.generateKey(f.root), /outside the project/);
  assert.throws(setup, /Missing recovery key/);
  assert(!existsSync(resolve(f.root, image.gitDirPath)));
  process.env.QA_IMAGE_KEY_FILE = key;
  assert.throws(() => image.generateKey(f.root), /EEXIST/);
  setup();
  const edit = resolve(f.base, 'edit');
  git(f.base, 'clone', '-q', f.remote, edit);
  const object = git(edit, 'ls-files').split('\n').find(name => /^[a-f0-9]{64}$/.test(name))!;
  put(edit, object, 'modified');
  git(edit, 'commit', '-am', 'Modified ciphertext');
  const target = resolve(f.base, 'tampered');
  git(f.base, 'clone', '--no-checkout', '-q', edit, target);
  assert.throws(() => image.restore(target), /integrity check failed/);
  assert(!existsSync(resolve(target, '.env')));
  assert(!existsSync(resolve(target, image.configPath)));
});
