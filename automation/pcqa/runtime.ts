import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync, unlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve, dirname } from 'node:path';
import { verify } from 'node:crypto';
import { hash, read, policy, validate, type State, type Config } from './model.js';
import { requireText } from '../shared/store.js';
import type { Reply } from './register.js';

export function setup(value: Partial<Config>, request = '') {
  const result = structuredClone(value);
  const interval = request.toLowerCase().match(/every (\d+) (minute|hour|day)s?\b/);
  if (interval)
    result.schedule = {
      ...result.schedule,
      minutes: Number(interval[1]) * (interval[2] === 'day' ? 1440 : interval[2] === 'hour' ? 60 : 1),
    };
  const level = request.match(/level ([1-4])/i);
  if (level) result.level = Number(level[1]) as Config['level'];
  const missing = !result.origin
    ? 'What is the authorized test origin?'
    : !result.environment
      ? 'Which environment is this?'
      : !result.roles?.length
        ? 'Which roles, routes and exclusions may be inspected?'
        : !result.qa?.length
          ? 'Who may confirm intent and approve reviews?'
          : !result.schedule
            ? 'What schedule or event triggers should the worker use?'
            : undefined;
  if (missing) return { draft: result, question: missing };
  const c = result as Config;
  validate(c);
  return {
    draft: c,
    permissions: policy(c),
    level: c.level ?? 4,
    review: hash(c),
    question: 'Enable this scope, runner permissions and destinations after reviewing the configuration?',
  };
}
export function signedPayload(s: State, action: string, reply: Reply) {
  const { signature, ...content } = reply;
  return JSON.stringify({ activation: s.activation, epoch: s.epoch, action, content });
}
export function authenticate(s: State, action: string, reply: Reply) {
  if (!s.config?.reviewerKeys) return;
  const key = s.config.reviewerKeys[reply.actor];
  requireText(key);
  requireText(reply.signature, 'QA signature');
  if (!verify(null, Buffer.from(signedPayload(s, action, reply)), key, Buffer.from(reply.signature, 'base64')))
    throw Error('Invalid QA signature.');
  const id = hash(reply.signature);
  if (s.reviewIds?.includes(id)) throw Error('Review already recorded.');
  (s.reviewIds ??= []).push(id);
}

export function servicePlan(root: string, os = process.platform, home = homedir(), node = process.execPath) {
  const id = 'pcqa-' + hash(root).slice(0, 12),
    cli = resolve(root, '.local/build/automation/cli.js');
  if ([root, node].some((item) => /[\r\n"\x00%$`<>;&|]/.test(item.replaceAll('\\', '/'))))
    throw Error('Unsupported service path.');
  const args = [node, cli, 'pcqa', 'tick', '--root', root];
  if (os === 'win32') {
    const name = 'QA-' + id;
    const line = args.map((x) => '"' + x + '"').join(' ');
    if (line.length > 260) throw Error('Use a shorter project path.');
    return {
      id,
      command: 'schtasks.exe',
      install: [['/Create', '/TN', name, '/SC', 'MINUTE', '/MO', '1', '/TR', line, '/IT']],
      remove: [['/Delete', '/TN', name, '/F']],
      check: ['/Query', '/TN', name],
    };
  }
  if (os === 'darwin') {
    const file = resolve(home, 'Library/LaunchAgents', id + '.plist');
    const content =
      '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>Label</key><string>' +
      id +
      '</string><key>ProgramArguments</key><array>' +
      args.map((a) => '<string>' + a + '</string>').join('') +
      '</array><key>StartInterval</key><integer>60</integer><key>RunAtLoad</key><true/></dict></plist>';
    return {
      id,
      file,
      content,
      command: 'launchctl',
      install: [['load', file]],
      remove: [['unload', file]],
      check: ['list', id],
    };
  }
  if (os !== 'linux') throw Error('Use an authorized external supervisor on this host.');
  const file = resolve(home, '.config/systemd/user', id + '.service');
  const content = [
    '[Unit]',
    'Description=Continuous QA ' + id,
    '[Service]',
    'Type=simple',
    'WorkingDirectory=' + root,
    'EnvironmentFile=-' + home + '/.config/pcqa/' + id + '.env',
    'ExecStart=' + args.map((a) => '"' + (a === 'tick' ? 'worker' : a) + '"').join(' '),
    'Restart=on-failure',
    'RestartSec=30',
    '[Install]',
    'WantedBy=default.target',
    '',
  ].join('\n');
  return {
    id,
    file,
    content,
    command: 'systemctl',
    install: [
      ['--user', 'daemon-reload'],
      ['--user', 'enable', '--now', id],
    ],
    remove: [['--user', 'disable', '--now', id]],
    check: ['--user', 'is-active', id],
  };
}
export function service(root: string, mode: string) {
  const plan = servicePlan(root);
  const run = (args: string[]) =>
    execFileSync(plan.command, args, { windowsHide: true, timeout: 30000, stdio: 'pipe' });
  if (mode === 'service-plan') return plan;
  if (mode === 'install') {
    if (read(root).mode !== 'active') throw Error('Enable PCQA first.');
    if (plan.file) {
      mkdirSync(dirname(plan.file), { recursive: true });
      if (!existsSync(plan.file)) writeFileSync(plan.file, plan.content!, { flag: 'wx', mode: 0o600 });
      else if (readFileSync(plan.file, 'utf8') !== plan.content)
        throw Error('Review the existing service definition.');
    }
    plan.install.forEach(run);
  } else if (mode === 'uninstall') {
    if (plan.file && readFileSync(plan.file, 'utf8') !== plan.content)
      throw Error('Refuse to remove a different service.');
    plan.remove.forEach(run);
    if (plan.file) unlinkSync(plan.file);
    return { removed: plan.id };
  }
  run(plan.check);
  const s = read(root);
  return {
    registered: plan.id,
    lastUnattended: s.unattended,
    observedHealthy:
      !!s.unattended?.complete &&
      !s.lease &&
      !!s.heartbeat &&
      Date.now() - Date.parse(s.heartbeat) < 150000 &&
      s.mode === 'active',
  };
}
