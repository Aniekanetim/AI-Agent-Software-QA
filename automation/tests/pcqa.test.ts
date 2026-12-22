import './pcqa-acceptance.test.js';
import './pcqa-remediation.test.js';
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { digest } from '../shared/store.js';
import { command, due, run, worker } from '../pcqa/index.js';
import { active, edit, empty, read, policy, type Config, type Plan } from '../pcqa/model.js';
import { clarify, configure, respond, token } from '../pcqa/register.js';
import { design, table } from '../pcqa/board.js';

const reply = { actor: 'QA', source: 'review/01', text: 'Reviewed' };
async function fixture(t: TestContext, browser = false) {
  const root = mkdtempSync(resolve(tmpdir(), 'pcqa-'));
  const pages: Record<string, string> = {
    '/': '<a href="/app/help">Help</a><h1>Welcome</h1>',
    '/app/help': '<p>Help</p>',
    '/staff': '<button aria-controls="panel">Review</button><div id="panel"></div>',
  };
  const server = createServer((req, res) => {
    const page = pages[req.url!];
    res.writeHead(page ? 200 : 503, { 'Content-Type': 'text/html' });
    res.end(page);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw Error('Fixture');
  const config: Config = {
    origin: 'http://127.0.0.1:' + address.port,
    environment: 'fixture',
    qa: ['QA'],
    browser,
    roles: [
      { id: 'member', routes: ['/'] },
      { id: 'staff', routes: ['/staff'] },
    ],
    linksUnder: ['/app/'],
    schedule: { minutes: 30, events: ['deployment'] },
  };
  const invoke = (action: string, input: unknown = {}, id = '') =>
    command(root, action, () => input, new Map([['id', id]]));
  const review = (action: string, id: string, text = 'Confirmed', extra = {}) =>
    invoke(action, { ...reply, id, text, ...extra });
  await invoke('configure', config);
  await worker(root, true);
  const candidate = read(root).candidate!;
  assert.ok(candidate);
  assert.equal(read(root).runs[0]!.observations.length, 3);
  await review('baseline', candidate);
  return { root, config, pages, invoke, review };
}
const plan: Plan = {
  impact: 'Member heading',
  strategy: 'Verify copy',
  cases: [{ role: 'member', route: '/', expected: 'Welcome back', contains: 'Welcome back' }],
};
async function confirm(f: Awaited<ReturnType<typeof fixture>>, id = 'CHG-1') {
  await f.review('answer', id, 'Must contain Welcome back');
  await f.review('answer', id, 'All members');
  await f.invoke('summary', {}, id);
  await f.review('confirm', id, 'Correct', {
    revision: read(f.root).changes.find((x) => x.id === id)!.revision,
  });
}

test('PCQA is inert by default, requires scoped configuration and retains all four presets', () => {
  const s = empty();
  assert.throws(() => active(s));
  const config: Config = {
    origin: 'https://example.invalid',
    environment: 'qa',
    qa: ['owner'],
    roles: [{ id: 'guest', routes: ['/'] }],
  };
  assert.throws(() => configure(s, { ...config, origin: 'https://example.invalid/?token=1' }));
  assert.throws(() => configure(s, { ...config, roles: [{ id: 'x', routes: ['//example.invalid'] }] }));
  assert.throws(() => configure(s, { ...config, overrides: { release: 'auto' } as Config['overrides'] }));
  assert.equal(configure(s, config).submit, 'auto');
  assert.equal(policy({ ...config, level: 3 }).submit, 'review');
  assert.equal(policy({ ...config, level: 2 }).assessment, 'review');
  assert.equal(policy({ ...config, level: 1 }).execute, 'review');
  assert.equal(policy({ ...config, overrides: { execute: 'deny' } }).execute, 'deny');
  s.config!.schedule = { slots: ['Mon 09:30'], timezone: 'UTC' };
  assert(due(s, new Date('2026-12-21T09:30:00Z')));
});

test('full inventory, silent repeats, event deduplication, gap retention, pause and disable', async (t) => {
  const f = await fixture(t),
    { root, pages, invoke } = f;
  const n = read(root).notices.length;
  await run(root, 'deployment', 'release1');
  assert.deepEqual(await run(root, 'deployment', 'release1'), { duplicate: true });
  assert.equal(read(root).notices.length, n);
  assert.equal(read(root).runs.length, 2);
  delete pages['/staff'];
  await run(root);
  assert.deepEqual(read(root).runs.at(-1)?.gaps, ['staff:/staff']);
  assert.equal(read(root).changes.length, 0);
  assert(read(root).known['staff:/staff']);
  await invoke('pause');
  await assert.rejects(run(root), /paused/);
  await invoke('resume');
  await invoke('disable');
  await assert.rejects(run(root));
  await assert.rejects(invoke('resume'));
});

test('no draft before confirmation, separate conversations, stale decisions, controlled execution', async (t) => {
  const f = await fixture(t),
    { root, pages, invoke, review } = f;
  pages['/'] = pages['/']!.replace('Welcome', 'Welcome back');
  pages['/staff'] = '<button>Updated</button>';
  await run(root);
  const s = read(root);
  assert.equal(s.changes.length, 2);
  assert.equal(s.board.length, 0);
  assert.throws(() => design(s, 'PCQA-1', plan));
  assert.throws(() => clarify(s, 'CHG-1'));
  assert.throws(() => respond(s, 'confirm', { ...reply, id: 'CHG-1' }));
  await review('defer', 'CHG-2');
  await review('answer', 'CHG-1', 'Must contain Welcome back');
  await review('answer', 'CHG-1', 'Members only');
  await invoke('summary', {}, 'CHG-1');
  const revision = read(root).changes[0]!.revision;
  await assert.rejects(review('confirm', 'CHG-1', 'OK', { actor: 'agent', revision }));
  await review('correct', 'CHG-1', 'All members');
  await assert.rejects(review('confirm', 'CHG-1', 'OK', { revision }));
  await invoke('summary', {}, 'CHG-1');
  await review('confirm', 'CHG-1', 'Ready', { revision: read(root).changes[0]!.revision });
  await invoke('plan', plan, 'PCQA-1');
  await invoke('configure', { ...f.config, overrides: { execute: 'review' } });
  await run(root);
  const pending = read(root);
  assert.equal(pending.board[0]!.results.length, 0);
  await review('approve', 'PCQA-1', 'Execute', {
    action: 'execute',
    revision: token(pending, pending.board[0]!, 'execute'),
  });
  await run(root);
  const done = read(root);
  assert.equal(done.board[0]!.status, 'closed');
  assert.match(table(done.board[0]!), /Pass/);
  assert.equal(done.changes[1]!.status, 'deferred');
  await review('resume-change', 'CHG-2');
  await review('dismiss', 'CHG-2', 'Expected noise');
  assert.equal(read(root).board.length, 1);
});

test('configured host performs planning, sources, delivery, regression, submission and verified fix retest', async (t) => {
  const f = await fixture(t),
    { root, pages, invoke } = f;
  const code =
    "export function handle({kind,payload}) { if(kind==='plan')return " +
    JSON.stringify({
      ...plan,
      cases: [
        ...plan.cases,
        { role: 'staff', route: '/staff', expected: 'Review', contains: 'Review', regression: true },
      ],
    }) +
    ";return {reference:kind+'-receipt'}; }";
  const old = process.env.PCQA_ADAPTER;
  t.after(() => {
    if (old === undefined) delete process.env.PCQA_ADAPTER;
    else process.env.PCQA_ADAPTER = old;
  });
  process.env.PCQA_ADAPTER = resolve(root, 'host.mjs');
  writeFileSync(process.env.PCQA_ADAPTER, code);
  await invoke('configure', {
    ...f.config,
    adapterHash: digest(code),
    sources: ['design'],
    channels: ['team'],
    operations: ['submit'],
    dependencies: { 'member:/': ['staff:/staff'] },
  });
  pages['/'] = pages['/']!.replace('Welcome', 'Hello');
  await run(root);
  assert.deepEqual(read(root).changes[0]!.sources, ['design source-receipt']);
  await confirm(f);
  await run(root);
  const first = read(root);
  assert.equal(first.board[0]!.status, 'defect');
  assert.equal(first.board[0]!.ticket, 'submit-receipt');
  assert(first.notices.some((n) => n.receipt === 'notify-receipt' && n.state === 'accepted'));
  pages['/'] = pages['/']!.replace('Hello', 'Welcome back');
  await run(root);
  const last = read(root);
  assert.equal(last.changes.length, 1);
  assert.equal(last.board[0]!.status, 'closed');
  assert.equal(last.board[0]!.results.length, 4);
  assert.equal(last.board[0]!.attempt, 2);
});

test('changed scope invalidates work, uncertain writes do not retry', async (t) => {
  const f = await fixture(t);
  f.pages['/'] = f.pages['/']!.replace('Welcome', 'Hello');
  await run(f.root);
  await confirm(f);
  await f.invoke('configure', { ...f.config, operations: ['fixture'] });
  await f.invoke('plan', { ...plan, cases: [{ ...plan.cases[0], operation: 'fixture' }] }, 'PCQA-1');
  await run(f.root);
  const pending = read(f.root).board[0]!;
  assert.ok(pending.pending);
  await run(f.root);
  assert.deepEqual(read(f.root).board[0], pending);
  await f.review('reconcile', 'PCQA-1', 'Reviewed manually', { revision: pending.pending });
  await f.invoke('configure', { ...f.config, environment: 'other' });
  assert.equal(read(f.root).baseline, undefined);
  assert.equal(read(f.root).board[0]!.status, 'superseded');
  edit(f.root, (s) => {
    s.lease = { id: 'busy', pid: process.pid, at: new Date().toISOString() };
  });
  await assert.rejects(run(f.root), /already running/);
});
test('built-in confirmed requirement design and deployment invalidation', async (t) => {
  const f = await fixture(t);
  const change = (label: string) => {
    f.pages['/'] = '<a href="/app/help">Help</a><h1>' + label + '</h1>';
  };
  change('Hello');
  await run(f.root);
  await f.review('answer', 'CHG-1', 'Must contain "Hello"');
  await f.review('answer', 'CHG-1', 'No exceptions');
  await f.invoke('summary', {}, 'CHG-1');
  const revision = read(f.root).changes[0]!.revision;
  await f.review('confirm', 'CHG-1', 'Correct', { revision });
  assert.equal(read(f.root).board[0]!.plan, undefined);
  await run(f.root);
  assert.equal(read(f.root).board[0]!.status, 'closed');
  change('Hi');
  await run(f.root);
  await f.review('answer', 'CHG-2', 'Must show "Hi"');
  await f.review('answer', 'CHG-2', 'None');
  await f.invoke('summary', {}, 'CHG-2');
  const stale = read(f.root).changes[1]!.revision;
  change('Greetings');
  await run(f.root);
  await assert.rejects(f.review('confirm', 'CHG-2', 'OK', { revision: stale }));
  assert.equal(read(f.root).board.length, 1);
  assert.equal(read(f.root).changes[2]!.status, 'open');
});

if (process.env.PCQA_TEST_BROWSER === '1')
  test('Chromium inspects rendered content and authorized links', async (t) => {
    const f = await fixture(t, true);
    f.pages['/'] = f.pages['/']!.replace('Welcome', 'Hello');
    await run(f.root);
    assert.equal(read(f.root).changes.length, 1);
    assert(read(f.root).known['member:/']!.facts.visual);
  });
