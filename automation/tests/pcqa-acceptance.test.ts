// Black-box release scenarios. Expectations come from the fixture, not internal planner helpers.
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { command } from '../pcqa/index.js';
import type { State, Config, Check } from '../pcqa/model.js';
import { statuses, boardRoot } from '../board/layout.js';

const target = { role: 'guest', route: '/' };
const check = (contains: string): Check => ({ ...target, expected: contains, contains });
async function app(t: TestContext, options: Partial<Config> = {}, initial = '<p>Original</p>') {
  const root = mkdtempSync(resolve(tmpdir(), 'pcqa-acceptance-'));
  const fixture = { page: initial, other: '<p>Unchanged</p>', version: 'one', posts: 0, reviews: 0 };
  const server = createServer(async (req, res) => {
    res.setHeader('x-build-id', fixture.version);
    if (req.url === '/model') {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const messages = JSON.parse(raw).messages;
      const planning = messages[0].content.includes('Analyze direct');
      const ids = JSON.parse(messages[1].content).tickets?.map((item: { id: string }) => item.id) ?? [];
      if (ids.length) fixture.reviews++;
      const answer = planning
        ? { impact: 'heading', strategy: 'content', cases: [check('Approved')] }
        : { summary: 'Approved label', missing: [], ticketIds: ids };
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(answer) } }] }));
    }
    if (req.method === 'POST') fixture.posts++;
    res.setHeader('content-type', 'text/html');
    return res.end(req.url === '/' ? fixture.page : fixture.other);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw Error('Fixture server unavailable');
  const origin = 'http://127.0.0.1:' + address.port;
  const config: Config = {
    origin,
    environment: 'qa',
    qa: ['owner'],
    roles: [{ id: 'guest', routes: ['/'] }],
    ...options,
  };
  if (config.model) config.model.url = origin + '/model';
  const invoke = (action: string, input: unknown = {}, id = '') =>
    command(root, action, () => input, new Map([['id', id]]));
  const report = async () => (await invoke('report')) as State;
  const reply = (action: string, text: string, extra = {}, id = 'CHG-1') =>
    invoke(action, { id, text, actor: 'owner', source: 'acceptance', ...extra });
  const scan = () => invoke('scan');
  const change = async (page = '<p>Approved</p>') => {
    fixture.page = page;
    await scan();
  };
  const confirm = async (first = 'Must contain "Approved"', extra = {}, id = 'CHG-1') => {
    await reply('answer', first, {}, id);
    await reply('answer', 'No exceptions', {}, id);
    const x = (await report()).changes.find((x) => x.id === id)!;
    assert.ok(x.revision);
    await reply('confirm', 'Confirmed', { revision: x.revision, ...extra }, id);
  };
  const plan = (...cases: Check[]) =>
    invoke('plan', { impact: 'copy', strategy: 'Check labels', cases }, 'PCQA-1');
  const task = async () => (await report()).board[0]!;
  assert.equal((await report()).mode, 'off');
  await invoke('configure', config);
  await scan();
  const candidate = (await report()).candidate;
  assert.ok(candidate, JSON.stringify((await report()).runs[0]?.gaps));
  await reply('baseline', 'Confirmed baseline', {}, candidate);
  return { root, fixture, config, invoke, report, scan, change, reply, confirm, plan, task };
}

test('Q: mutually exclusive rules need an explicit correction before planning', async (t) => {
  const f = await app(t);
  await f.change();
  await f.reply('answer', 'Guests must see Approved');
  await f.reply('answer', 'Guests must never see Approved');
  const x = (await f.report()).changes[0]!;
  assert.match(x.conversation.at(-1)!.text, /conflict/i);
  assert.equal(x.revision, undefined);
  await assert.rejects(f.reply('confirm', 'OK', { revision: 'old' }));
  assert.equal((await f.report()).board.length, 0);
  await f.reply('correct', 'No exceptions', { replaces: 2 });
  assert.ok((await f.report()).changes[0]!.revision);
});

test('Q: manual plans cannot turn a wrong label into the test oracle', async (t) => {
  const f = await app(t);
  await f.change('<p>Wrong</p>');
  await f.confirm();
  await assert.rejects(f.plan(check('Wrong')), /criterion/);
  assert.equal((await f.task()).plan, undefined);
  await f.scan();
  assert.equal((await f.task()).status, 'defect');
  assert.ok((await f.task()).plan!.cases[0]!.criteria?.includes('CHG-1-R1.1'));
});

test('S: split attempts must recheck a changed label before closing a heading', async (t) => {
  const f = await app(t, { checksPerRun: 1 }, '<h1>Old</h1><p>Approved</p>');
  await f.change('<h1>New</h1><p>Approved</p>');
  await f.confirm('Heading New and label Approved');
  await f.plan(check('Approved'), check('New'));
  await f.scan();
  await f.change('<h1>New</h1><p>Rejected</p>');
  await f.scan();
  const task = await f.task();
  assert.equal(task.status, 'defect');
  assert.equal(task.verified, undefined);
  assert.ok(task.results.some((r) => r.attempt === task.attempt && r.index === 0 && !r.passed));
  assert.ok(task.results.some((r) => r.attempt !== task.attempt && r.passed));
});

test('S: an expired task cannot satisfy a dependency on a newer deployment', async (t) => {
  const f = await app(t, { roles: [{ id: 'guest', routes: ['/', '/other'] }] });
  await f.change();
  await f.confirm();
  await f.scan();
  assert.equal((await f.task()).status, 'closed');
  f.fixture.version = 'two';
  f.fixture.other = '<p>Dependent</p>';
  await f.scan();
  await f.confirm('Must contain "Dependent"', { depends: ['PCQA-1'] }, 'CHG-2');
  await f.scan();
  const child = (await f.report()).board[1]!;
  assert.match(child.blocked!, /Dependency/);
  assert.equal(child.results.length, 0);
});

test('T: unavailable selected evidence is disclosed before asking about intent', async (t) => {
  const f = await app(t);
  await f.invoke('configure', { ...f.config, context: ['Project Context/rules.md'] });
  await f.change();
  assert.match((await f.report()).changes[0]!.conversation[0]!.text, /rules.md/);
  assert.equal((await f.report()).board.length, 0);
});

test('U: retest an authorized GET profile on a same-build fix', async (t) => {
  const f = await app(t, {
    operations: ['title'],
    profiles: { title: { ...target, method: 'GET', permission: 'read' } },
  });
  await f.change('<p>Wrong</p>');
  await f.confirm();
  await f.plan({ ...check('Approved'), operation: 'title' });
  await f.scan();
  assert.equal((await f.task()).status, 'defect');
  await f.change();
  assert.equal((await f.task()).status, 'closed');
  assert.deepEqual(
    (await f.task()).results.map((r) => r.passed),
    [false, true],
  );
});

test('U: a successful data creation is never silently repeated on a presentation fix', async (t) => {
  const f = await app(t, {
    operations: ['create'],
    profiles: { create: { ...target, permission: 'test-data', method: 'POST', body: { item: 'sample' } } },
  });
  await f.change('<p>Wrong</p>');
  await f.confirm('Create an item and check the label');
  await f.plan(
    { ...target, operation: 'create', expected: 'Created', assertion: { kind: 'status', value: '200' } },
    check('Approved'),
  );
  await f.scan();
  assert.equal((await f.task()).status, 'defect');
  await f.change();
  assert.equal(f.fixture.posts, 1);
  assert.match((await f.task()).blocked!, /replay/);
});

test('V: resolving a question cancels its undelivered stakeholder request', async (t) => {
  const f = await app(t, { stakeholders: ['team'], destinations: { team: { kind: 'assistant' } } });
  await f.change();
  await f.invoke('contact', { channel: 'team' }, 'CHG-1');
  await f.confirm();
  await f.scan();
  const n = (await f.report()).notices.find((n) => n.contact)!;
  assert.equal(n.state, 'cancelled');
  assert.equal(n.receipt, undefined);
});

test('W: a semantically related ticket arriving after confirmation blocks duplicate execution', async (t) => {
  const f = await app(t, { model: { url: '', name: 'fixture', matchTickets: true } });
  await f.change();
  await f.confirm();
  for (const status of statuses) mkdirSync(resolve(f.root, boardRoot, status), { recursive: true });
  writeFileSync(resolve(f.root, boardRoot, statuses[0], 'issue.md'), '# QA-12: Positive decision label');
  await f.scan();
  assert.equal(f.fixture.reviews, 1);
  assert.match((await f.task()).blocked!, /QA-12/);
  assert.equal((await f.task()).results.length, 0);
  await assert.rejects(f.reply('distinct', 'Stale decision', { revision: 'old' }, 'PCQA-1'));
  await f.reply(
    'distinct',
    'Unrelated product',
    { revision: (await f.task()).ticketReview!.revision },
    'PCQA-1',
  );
  await f.scan();
  assert.equal((await f.task()).status, 'closed');
});

if (process.env.PCQA_TEST_BROWSER === '1') {
  test('R: a transparent ancestor prevents visible verification until corrected', async (t) => {
    const f = await app(t, { browser: true }, '<div style="opacity:0"><p>Old</p></div>');
    await f.change('<div style="opacity:0"><p>Approved</p></div>');
    await f.confirm('Must display "Approved"');
    await f.scan();
    assert.equal((await f.task()).status, 'defect');
    await f.change('<div><p>Approved</p></div>');
    assert.equal((await f.task()).status, 'closed');
  });
  test('T: inventory a focusable JavaScript control and detect its changed outcome', async (t) => {
    const page = (value: string) =>
      '<div tabindex="0" id="open">Details</div><script>document.getElementById("open").addEventListener("click",()=>document.body.innerText="' +
      value +
      '")</script>';
    const f = await app(t, { browser: true }, page('old'));
    await f.change(page('new'));
    assert.ok((await f.report()).changes.some((x) => x.facet === 'interactive:0'));
  });
}

test('S, X: dependent regression carries its own expectation across a fresh confirmation', async (t) => {
  const f = await app(t, {
    roles: [{ id: 'guest', routes: ['/', '/other'] }],
    dependencies: { 'guest:/other': ['guest:/'] },
  });
  await f.change();
  await f.confirm();
  await f.scan();
  f.fixture.other = '<p>Dependent</p>';
  await f.scan();
  await f.confirm('Must contain "Dependent"', { depends: ['PCQA-1'] }, 'CHG-2');
  await f.scan();
  const task = (await f.report()).board[1]!;
  assert.equal(task.status, 'closed');
  assert.equal(task.plan!.cases.length, 2);
  assert.equal(task.plan!.cases[1]!.regression, true);
  assert.equal(task.plan!.cases[1]!.criteria, undefined);
  assert.deepEqual(
    task.results.map((r) => r.passed),
    [true, true],
  );
});

test('Q: structured JSON business outcomes reject unrelated status-only checks', async (t) => {
  const f = await app(t);
  await f.change();
  await f.confirm('order.paid must equal JSON true');
  await assert.rejects(
    f.plan({ ...target, expected: 'Responded', assertion: { kind: 'status', value: '200' } }),
    /criterion/,
  );
  assert.equal((await f.task()).plan, undefined);
});
