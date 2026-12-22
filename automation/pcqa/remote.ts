import { execFileSync } from 'node:child_process';
import { requireText } from '../shared/store.js';

// Provision an isolated worker on an operator-selected Linux host. No local state,
// configuration, credentials, user context or browser profiles are transferred.
export function remotePlan(host: string, project: string) {
  requireText(host);
  requireText(project);
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,100}$/.test(host) || !/^[a-z][a-z0-9-]{0,47}$/.test(project))
    throw Error('Use an SSH host alias and a lowercase project slug.');
  const folder = 'pcqa-' + project;
  const shell = [
    'set -eu',
    'umask 077',
    'command -v node >/dev/null',
    'command -v npm >/dev/null',
    'command -v git >/dev/null',
    'systemctl --user show-environment >/dev/null',
    'cd "$HOME"',
    'mkdir ' + folder,
    'cd ' + folder,
    'tar -xf -',
    'npm ci --ignore-scripts --no-audit --no-fund',
    'npm run build',
    'node .local/build/automation/cli.js pcqa status',
  ].join(' && ');
  return {
    folder,
    command: 'ssh',
    args: ['-T', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', host, shell],
    archive: [
      'archive',
      '--format=tar',
      'HEAD',
      'package.json',
      'package-lock.json',
      'tsconfig.json',
      '.gitignore',
      'automation',
    ],
  };
}
export function provision(root: string, input: { host: string; project: string; commit: string }) {
  const plan = remotePlan(input.host, input.project);
  const git = (args: string[]) =>
    execFileSync('git', args, { cwd: root, windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  if (git(['rev-parse', 'HEAD']).toString().trim() !== input.commit)
    throw Error('Review the exact committed worker revision before provisioning.');
  const stream = git(plan.archive);
  const result = execFileSync(plan.command, plan.args, {
    windowsHide: true,
    input: stream,
    timeout: 600000,
    encoding: 'utf8',
  });
  if (!result.includes('"mode": "off"')) throw Error('Verify the remote installation and initial state.');
  return {
    host: input.host,
    folder: plan.folder,
    commit: input.commit,
    provisioned: true,
    active: false,
    next: 'Configure the target and account access on the remote machine. Verify the baseline, then run pcqa install there.',
  };
}
