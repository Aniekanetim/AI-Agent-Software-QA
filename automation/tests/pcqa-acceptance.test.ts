// Black-box release scenarios. Expectations come from the fixture, not internal planner helpers.
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtempSync, mkdirSync, writeFileSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { command } from '../pcqa/index.js';
import type { State, Config, Check } from '../pcqa/model.js';
import { statuses, boardRoot } from '../board/layout.js';

const target = { role: 'guest', route: '/' };
const check = (contains: string): Check => ({ ...target, expected: contains, contains });
async function app(t: TestContext, options: Partial<Config> = {}, initial = '<p>Original</p>') {
  const root = mkdtempSync(resolve(tmpdir(), 'pcqa-acceptance-'));
  const fixture = {
    page: initial,
    other: '<p>Unchanged</p>',
    version: 'one',
    posts: 0,
    reviews: 0,
    getStatus: 200,
    postStatus: 200,
    postBody: '',
    postBuild: '',
  };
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
    if (req.url === '/data') {
      res.statusCode = 500;
      return res.end('Approved');
    }
    if (req.method === 'GET') res.statusCode = fixture.getStatus;
    if (req.method === 'POST') {
      fixture.posts++;
      res.statusCode = fixture.postStatus;
      if (fixture.postBuild) res.setHeader('x-build-id', fixture.postBuild);
      if (fixture.postBody) return res.end(fixture.postBody);
    }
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
  await f.confirm('Must contain New and must contain Approved');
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
  // The approved label is a separate page check after creation.
  await f.confirm('Must contain Approved');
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

test('Y: an unknown second outcome cannot disappear during confirmation', async (t) => {
  const f = await app(t);
  await f.change();
  await f.reply('answer', 'Must contain Approved');
  await f.reply('answer', 'A receipt is emailed within one minute');
  const x = (await f.report()).changes[0]!;
  assert.match(x.summary!, /unresolved/);
  await assert.rejects(f.reply('confirm', 'Ready', { revision: x.revision }), /answer 2/);
  assert.equal((await f.report()).board.length, 0);
  await f.reply('correct', 'Must contain Receipt', { replaces: 2 });
  await f.reply('confirm', 'Ready', { revision: (await f.report()).changes[0]!.revision });
  await assert.rejects(f.plan(check('Approved')), /criterion/);
  await f.scan();
  assert.equal((await f.task()).status, 'defect');
});
test('Y: passive denial conflicts with active permission', async (t) => {
  const f = await app(t);
  await f.change();
  await f.reply('answer', 'Guests can see the balance');
  await f.reply('answer', 'The balance must be hidden from guests');
  const x = (await f.report()).changes[0]!;
  assert.match(x.conversation.at(-1)!.text, /conflict/i);
  assert.equal(x.revision, undefined);
});
const operationConfig: Partial<Config> = {
  operations: ['create'],
  profiles: { create: { ...target, permission: 'test-data', method: 'POST', body: { item: 'sample' } } },
};
const paid: NonNullable<Check['assertion']> = { kind: 'json', path: 'order.paid', value: 'true' };
const create = { ...target, operation: 'create', expected: 'Payment recorded' };
for (const code of [500, 422, 201]) {
  test('Z: one response must satisfy payment and HTTP contract ' + code, async (t) => {
    const f = await app(t, operationConfig);
    await f.change();
    f.fixture.postBody = '{"order":{"paid":true}}';
    f.fixture.postStatus = code;
    const explicit = code !== 500;
    await f.confirm('order.paid must equal JSON true' + (explicit ? '; Must return HTTP ' + code : ''));
    const status = { kind: 'status' as const, value: String(code) };
    if (!explicit) await assert.rejects(f.plan({ ...create, assertions: [paid, status] }), /criterion/);
    if (explicit)
      await assert.rejects(
        f.plan({ ...create, assertion: status }, { ...create, assertion: paid }),
        /criterion/,
      );
    await f.plan({ ...create, assertions: explicit ? [status, paid] : [paid] });
    await f.scan();
    assert.equal((await f.task()).status, explicit ? 'closed' : 'defect');
    assert.equal(f.fixture.posts, 1);
  });
}
test('AA: mismatched operation build holds a write for reconciliation', async (t) => {
  const f = await app(t, operationConfig);
  await f.change();
  await f.confirm('Must return HTTP 200');
  await f.plan({ ...create, assertion: { kind: 'status', value: '200' } });
  f.fixture.postBuild = 'other';
  await f.scan();
  await f.scan();
  assert.ok((await f.task()).pending);
  assert.ok((await f.task()).history.some((item) => item.kind === 'operation-build-mismatch'));
  assert.equal((await f.task()).results.length, 0);
  assert.equal(f.fixture.posts, 1);
});
test('AA: changing a profile between cases invalidates the design', async (t) => {
  const f = await app(t, { ...operationConfig, checksPerRun: 1 });
  await f.change();
  await f.confirm();
  await f.plan(check('Approved'), { ...create, assertion: { kind: 'status', value: '200' } });
  await f.scan();
  assert.equal((await f.task()).results.length, 1);
  await f.invoke('configure', {
    ...f.config,
    profiles: { create: { ...f.config.profiles!.create!, body: { item: 'replacement' } } },
  });
  await f.scan();
  assert.equal(f.fixture.posts, 0);
  assert.equal((await f.task()).status, 'blocked');
  assert.equal((await f.task()).verified, undefined);
});
test('AB: include unlinked dependencies in inventory and report excluded ones', async (t) => {
  const f = await app(t, { dependencies: { 'guest:/': ['guest:/other'] } });
  assert.ok((await f.report()).known['guest:/other']);
  f.fixture.other = '<p>Changed</p>';
  await f.scan();
  assert.ok((await f.report()).changes.some((x) => x.key === 'guest:/other'));
  await f.invoke('configure', { ...f.config, exclude: ['/other'] });
  await f.scan();
  const scan = (await f.report()).runs.at(-1)!;
  assert.ok(scan.gaps.includes('dependency:guest:/other'));
  assert.ok(!scan.observations.some((o) => o.route === '/other'));
});
test('AC: canceled references cannot take ownership of a fresh task', async (t) => {
  const f = await app(t);
  await f.change();
  await f.confirm();
  const x = (await f.report()).changes[0]!;
  for (const status of statuses) mkdirSync(resolve(f.root, boardRoot, status), { recursive: true });
  writeFileSync(resolve(f.root, boardRoot, 'Canceled', 'issue.md'), '# QA-12: ' + x.id + '@' + x.scan);
  await f.scan();
  assert.equal((await f.task()).status, 'closed');
  assert.equal((await f.task()).linked, undefined);
});
test('AC: confirmation retires its queued summary before external delivery', async (t) => {
  const f = await app(t, { channels: ['team'], destinations: { team: { kind: 'assistant' } } });
  await f.change();
  await f.confirm();
  await f.scan();
  const n = (await f.report()).notices.find(
    (n) => n.channel === 'team' && n.text.includes('understanding ready'),
  );
  assert.equal(n?.state, 'cancelled');
  assert.equal(n?.receipt, undefined);
});
if (process.env.PCQA_TEST_BROWSER === '1') {
  test('AB: delegated Details control reveals changed content', async (t) => {
    const page = (label: string) =>
      '<div id="details">Details</div><script>document.addEventListener("click",e=>{if(e.target.id==="details")document.body.innerText="' +
      label +
      '"})</script>';
    const f = await app(t, { browser: true }, page('Old'));
    await f.change(page('New'));
    assert.ok((await f.report()).changes.some((x) => x.facet === 'interactive:0'));
  });
  test('Z: below-fold text disproves a prohibition', async (t) => {
    const f = await app(t, { browser: true });
    await f.change('<p style="margin-top:2500px">Approved</p>');
    await f.confirm('Guests must never see "Approved"');
    await f.scan();
    assert.equal((await f.task()).status, 'defect');
  });
}

test('AD: operation changes expire verified evidence without erasing history', async (t) => {
  const f = await app(t, operationConfig);
  await f.change();
  await f.confirm('Must return HTTP 200');
  await f.plan({ ...create, assertion: { kind: 'status', value: '200' } });
  await f.scan();
  assert.equal((await f.task()).status, 'closed');
  const history = async () =>
    (await f.invoke('history')) as { inventory: { verification: { current: boolean }[] }[] };
  assert.equal((await history()).inventory[0]!.verification[0]!.current, true);
  await f.invoke('configure', {
    ...f.config,
    profiles: { create: { ...f.config.profiles!.create!, body: { item: 'other' } } },
  });
  assert.equal((await history()).inventory[0]!.verification[0]!.current, false);
  assert.equal((await f.task()).results.length, 1);
});

test('AE: conflicting statuses block consent until individually corrected', async (t) => {
  const f = await app(t);
  await f.change();
  await f.reply('answer', 'Must return HTTP 201');
  await f.reply('answer', 'Must return HTTP 400');
  const change = (await f.report()).changes[0]!;
  assert.equal(change.revision, undefined);
  assert.match(change.conversation.at(-1)!.text, /Conflicting HTTP/);
  await f.reply('correct', 'No exceptions', { replaces: 2 });
  assert.ok((await f.report()).changes[0]!.revision);
});
test('AE: conditional intent is a real question, and its answer binds an authorized state', async (t) => {
  const f = await app(t, {
    stakeholders: ['team'],
    destinations: { team: { kind: 'assistant' } },
    operations: ['expired'],
    profiles: { expired: { ...target, method: 'GET', permission: 'read' } },
  });
  await f.change();
  await f.reply('answer', 'Guests must never see Approved after expiry');
  await f.reply('answer', 'No exceptions');
  await assert.rejects(
    f.reply('confirm', 'OK', { revision: (await f.report()).changes[0]!.revision }),
    /answer 1/,
  );
  assert.equal((await f.report()).board.length, 0);
  await f.invoke('contact', { channel: 'team' }, 'CHG-1');
  await f.reply('answer', 'Using expired, Must not contain Approved');
  const x = (await f.report()).changes[0]!;
  assert.equal(x.criteria![0]!.operation, 'expired');
  assert.equal((await f.report()).notices.find((n) => n.contact)?.state, 'cancelled');
  await f.reply('confirm', 'OK', { revision: x.revision });
  await assert.rejects(
    f.plan({ ...target, expected: 'Absent', assertion: { kind: 'absent', value: 'Approved' } }),
    /criterion/,
  );
  await f.scan();
  assert.equal((await f.task()).status, 'defect');
});
const created: Check = { ...create, assertion: { kind: 'status', value: '201' } };
test('AF: a POST and unrelated GET cannot satisfy a compound response', async (t) => {
  const f = await app(t, operationConfig);
  await f.change();
  f.fixture.postStatus = 201;
  f.fixture.postBody = 'Rejected';
  await f.confirm('Must return HTTP 201; Must contain Approved');
  await assert.rejects(f.plan(created, check('Approved')), /criterion/);
  assert.equal(f.fixture.posts, 0);
  await f.plan({ ...create, assertions: [created.assertion!, { kind: 'text', value: 'Approved' }] });
  await f.scan();
  assert.equal((await f.task()).status, 'defect');
  assert.equal(f.fixture.posts, 1);
});
test('AF, AK: a footer cannot fix a failing paragraph, and failed means tested', async (t) => {
  const f = await app(t);
  await f.change('<p>Rejected</p>');
  await f.confirm();
  await f.scan();
  await f.change('<p>Rejected</p><footer>Approved</footer>');
  const task = await f.task();
  assert.equal(task.status, 'defect');
  assert.equal(task.attempt, 1);
  const query = (request: string) =>
    command(f.root, 'history', () => ({}), new Map([['request', request]])) as Promise<unknown[]>;
  assert.equal((await query('never tested')).length, 0);
  assert.equal((await query('never verified')).length, 1);
  await f.change('<p>Approved</p><footer>Approved</footer>');
  assert.equal((await f.task()).status, 'closed');
});
test('AH: identical effects at different indices require replay permission', async (t) => {
  const f = await app(t, { ...operationConfig, overrides: { replay: 'deny' } });
  await f.change();
  await f.confirm('Must return HTTP 201');
  f.fixture.postStatus = 201;
  await f.plan(created, { ...created });
  await f.scan();
  await f.scan();
  assert.equal(f.fixture.posts, 1);
  assert.match((await f.task()).blocked!, /Denied replay/);
});
const discovery: Config['discovery'] = [{ ...target, operation: 'create', permission: 'test-data' }];
test('AH: recurring discovery respects explicit denial as well as opt-in', async (t) => {
  const f = await app(t, { ...operationConfig, discovery, overrides: { replay: 'deny' } });
  await f.scan();
  await f.scan();
  assert.equal(f.fixture.posts, 1);
  assert.ok((await f.report()).runs.at(-1)!.gaps.some((g) => g.includes('replay')));
  await f.invoke('configure', { ...f.config, overrides: { replay: 'auto' } });
  await f.scan();
  assert.equal(f.fixture.posts, 2);
});
test('AI: project-only evidence gets triage before any route is assumed', async (t) => {
  const f = await app(t);
  mkdirSync(resolve(f.root, 'Project Context'));
  const filename = 'Project Context/policy.md';
  writeFileSync(resolve(f.root, filename), 'First');
  await f.invoke('configure', { ...f.config, context: [filename] });
  await f.scan();
  writeFileSync(resolve(f.root, filename), 'Revised');
  await f.scan();
  await f.scan();
  const open = (await f.report()).changes.filter((x) => x.status === 'open');
  assert.equal(open.length, 1);
  assert.equal(open[0]!.key, 'project');
  await assert.rejects(f.reply('answer', 'guest:/missing', {}, open[0]!.id), /observed/);
  await f.reply('answer', 'guest:/', {}, open[0]!.id);
  assert.equal((await f.report()).board.length, 0);
  await f.confirm('Must contain Original', {}, open[0]!.id);
  await f.scan();
  assert.equal((await f.task()).status, 'closed');
});
test('AI: changed field validation and lost permissions are explicit discoveries', async (t) => {
  const f = await app(t, {}, '<input maxlength="8">');
  await f.change('<input maxlength="3">');
  assert.equal((await f.report()).changes.length, 1);
  f.fixture.getStatus = 403;
  await f.scan();
  const r = await f.report();
  assert.ok(r.changes.some((x) => x.classification === 'permission changed' && x.after === '403'));
  assert.ok(r.runs.at(-1)!.gaps.includes('guest:/#permission'));
});
test('AJ: workflow response from a different build cannot establish a baseline', async (t) => {
  const f = await app(t);
  f.fixture.postBuild = 'different';
  await f.invoke('configure', { ...f.config, ...operationConfig, discovery });
  await f.scan();
  const r = await f.report();
  assert.equal(r.candidate, undefined);
  assert.equal(r.baseline, undefined);
  assert.ok(r.runs.at(-1)!.gaps.some((g) => g.includes('build mismatch')));
  assert.equal(r.runs.at(-1)!.observations[0]!.facts['workflow:create'], undefined);
});
test('AJ: the API operation must independently establish its role', async (t) => {
  const f = await app(
    t,
    { ...operationConfig, roles: [{ routes: ['/'], id: 'guest', marker: 'guest session' }] },
    '<p>guest session</p>',
  );
  await f.change('<p>guest session changed</p>');
  f.fixture.postBody = 'admin session only';
  f.fixture.postStatus = 201;
  await f.confirm('Must return HTTP 201');
  await f.plan(created);
  await f.scan();
  await f.scan();
  assert.equal(f.fixture.posts, 1);
  assert.ok((await f.task()).pending);
  assert.equal((await f.task()).verified, undefined);
});
test('AK: an unknown ticket and a longer reference cannot suppress a task', async (t) => {
  const f = await app(t);
  await f.change();
  await assert.rejects(f.confirm(undefined, { ticket: 'QA-9999' }), /verified ticket/);
  const x = (await f.report()).changes[0]!;
  await f.reply('confirm', 'Proceed', { revision: x.revision });
  for (const status of statuses) mkdirSync(resolve(f.root, boardRoot, status), { recursive: true });
  writeFileSync(
    resolve(f.root, boardRoot, statuses[0], 'issue.md'),
    '# QA-12: Other work\nOTHER-' + x.id + '@' + x.scan + '-old',
  );
  await f.scan();
  assert.equal((await f.task()).status, 'closed');
});
if (process.env.PCQA_TEST_BROWSER === '1') {
  test('AG: monitoring exclusions never erase prohibited content from evidence', async (t) => {
    const f = await app(t, { browser: true, hide: ['.volatile'] });
    await f.change('<p>Updated</p><p class="volatile">Restricted</p>');
    await f.confirm('Guests must never see Restricted');
    await f.scan();
    assert.equal((await f.task()).status, 'defect');
  });
  test('AG: a failed Save cannot use document status even with a successful banner', async (t) => {
    const f = await app(t, {
      browser: true,
      explore: false,
      operations: ['save'],
      profiles: {
        save: {
          ...target,
          permission: 'test-data',
          steps: [
            { action: 'click', selector: 'button' },
            { action: 'wait', selector: '#done' },
          ],
          allowWrites: [{ path: '/', method: 'POST' }],
        },
      },
    });
    await f.change(
      "<button onclick=\"fetch('/',{method:'POST'}).then(()=>document.body.innerHTML='<p id=done>Approved</p>')\">Save</button>",
    );
    f.fixture.postStatus = 500;
    await f.confirm('Must return HTTP 200; Must display Approved');
    await f.plan({
      ...target,
      operation: 'save',
      expected: 'Save must display Approved',
      assertions: [
        { kind: 'status', value: '200' },
        { kind: 'rendered', value: 'Approved' },
      ],
    });
    await f.scan();
    const task = await f.task();
    assert.equal(f.fixture.posts, 1);
    assert.equal(task.status, 'defect');
    assert.match(task.results[0]!.actual, /HTTP 500/);
  });
  test('AI: delegated navigation beside a recognized button remains observable', async (t) => {
    const page = (v: string) =>
      '<button onclick="void 0">Details</button><div class="more">More</div><script>document.addEventListener("click",e=>{if(e.target.matches(".more"))document.body.innerText="' +
      v +
      '"})</script>';
    const f = await app(t, { browser: true }, page('old'));
    await f.change(page('new'));
    assert.ok((await f.report()).changes.some((x) => x.facet === 'interactive:1'));
  });
}

test('AJ: denied access suspends discovery writes', async (t) => {
  const f = await app(t, { ...operationConfig, discovery, overrides: { replay: 'auto' } });
  f.fixture.getStatus = 403;
  await f.scan();
  assert.equal(f.fixture.posts, 1);
  assert.ok((await f.report()).runs.at(-1)!.gaps.includes('guest:/#permission'));
});
if (process.env.PCQA_TEST_BROWSER === '1')
  test('AH: one click cannot submit the same payload twice when replay is denied', async (t) => {
    const f = await app(t, {
      browser: true,
      explore: false,
      overrides: { replay: 'deny' },
      operations: ['save'],
      profiles: {
        save: {
          ...target,
          permission: 'test-data',
          steps: [
            { action: 'click', selector: 'button' },
            { action: 'wait', selector: '#done' },
          ],
          allowWrites: [{ path: '/', method: 'POST' }],
        },
      },
    });
    await f.change(
      "<button onclick=\"Promise.allSettled([1,2].map(()=>fetch('/',{method:'POST',body:'abc'}))).then(()=>this.id='done')\">Save</button>",
    );
    await f.confirm('Using save, Must return HTTP 200');
    await f.scan();
    assert.equal(f.fixture.posts, 1);
    assert.ok((await f.task()).pending);
    assert.equal((await f.task()).verified, undefined);
  });

test('AE, AF: distinct named actions allow different statuses with separate payloads', async (t) => {
  const f = await app(t, {
    operations: ['readTitle', 'create'],
    profiles: { ...operationConfig.profiles, readTitle: { ...target, permission: 'read', method: 'GET' } },
  });
  await f.change();
  f.fixture.postStatus = 201;
  f.fixture.postBody = 'Created';
  await f.reply('answer', 'Using readTitle, Must return HTTP 200; Must contain Approved');
  await f.reply('answer', 'Using create, Must return HTTP 201; Must contain Created');
  await f.reply('confirm', 'Reviewed separately', { revision: (await f.report()).changes[0]!.revision });
  await f.scan();
  const task = await f.task();
  assert.equal(task.status, 'closed');
  assert.equal(f.fixture.posts, 1);
  assert.deepEqual(
    task.plan!.cases.map((k) => k.operation),
    ['readTitle', 'create'],
  );
  assert.deepEqual(
    task.results.map((r) => r.passed),
    [true, true],
  );
});

test('AM: a session condition requires clarification before design', async (t) => {
  const f = await app(t);
  await f.change();
  await f.reply('answer', 'Guests must never see Approved in expired sessions');
  await f.reply('answer', 'No exceptions');
  const x = (await f.report()).changes[0]!;
  assert.equal(x.criteria![0]!.disposition, 'unresolved');
  await assert.rejects(f.reply('confirm', 'OK', { revision: x.revision }), /answer 1/);
  assert.equal((await f.report()).board.length, 0);
});
test('AN: an unrelated second label cannot repair a compound defect', async (t) => {
  const f = await app(t, {}, '<h1>Old</h1><p>Wrong</p>');
  await f.change('<h1>Approved</h1><p>Wrong</p>');
  await f.confirm('Must contain Approved and must contain Paid');
  await f.scan();
  assert.equal((await f.task()).status, 'defect');
  await f.change(f.fixture.page + '<footer>Paid</footer>');
  assert.equal((await f.task()).status, 'defect');
});
test('AN: inserting a sibling cannot substitute for a rejected paragraph', async (t) => {
  const f = await app(t);
  await f.change('<p>Rejected</p>');
  await f.confirm();
  await f.scan();
  assert.equal((await f.task()).status, 'defect');
  await f.change('<p>Approved</p><p>Rejected</p>');
  assert.equal((await f.task()).verified, undefined);
  assert.ok((await f.report()).changes.some((x) => x.status === 'open'));
});
test('AP: unused case data cannot bypass replay denial for identical empty POST bodies', async (t) => {
  const f = await app(t, {
    ...operationConfig,
    profiles: { create: { ...target, method: 'POST', permission: 'test-data', fields: ['unused'] } },
    overrides: { replay: 'deny' },
  });
  await f.change();
  await f.confirm('Must return HTTP 201');
  f.fixture.postStatus = 201;
  await f.plan(...['a', 'b'].map((unused) => ({ ...created, data: { unused } })));
  await f.scan();
  await f.scan();
  assert.equal(f.fixture.posts, 1);
  assert.match((await f.task()).blocked!, /Denied replay/);
});
test('AQ: an operation changed after consent cannot run before a fresh review', async (t) => {
  const f = await app(t, operationConfig);
  await f.change();
  await f.confirm('Using create, Must return HTTP 200');
  await f.invoke('configure', {
    ...f.config,
    profiles: { create: { ...f.config.profiles!.create!, body: { item: 'changed' } } },
  });
  await f.scan();
  assert.equal(f.fixture.posts, 0);
  assert.match((await f.task()).blocked!, /confirmation/);
});
test('AQ: require a new scan for changed baseline inputs and pending summaries', async (t) => {
  const f = await app(t);
  await f.change();
  await f.reply('answer', 'Must contain Approved');
  await f.reply('answer', 'No exceptions');
  const revision = (await f.report()).changes[0]!.revision;
  assert.ok(revision);
  await f.invoke('configure', { ...f.config, context: ['Project Context/new.md'] });
  await assert.rejects(f.reply('confirm', 'Yes', { revision }), /confirmation/);
  const other = { ...f.config, environment: 'other' };
  await f.invoke('configure', other);
  await f.scan();
  const candidate = (await f.report()).candidate!;
  assert.ok(candidate);
  await f.invoke('configure', { ...other, dependencies: { 'guest:/': ['guest:/other'] } });
  await assert.rejects(f.reply('baseline', 'Yes', {}, candidate), /baseline/);
});
test('AR: option values and query associations change even with identical labels and destination sets', async (t) => {
  const page = (v: string, a: number, b: number) =>
    '<select><option value="' +
    v +
    '">Approve</option></select><a href="/?tab=' +
    a +
    '">First</a><a href="/?tab=' +
    b +
    '">Second</a>';
  const f = await app(t, { explore: false }, page('reject', 1, 2));
  await f.change(page('approve', 2, 1));
  const facets = (await f.report()).changes.map((x) => x.facet);
  assert.ok(facets.some((id) => id.includes('/option:')));
  assert.equal(facets.filter((id) => id.includes('/a:')).length, 2);
});
test('AR: recovering access reveals simultaneous content changes', async (t) => {
  const f = await app(t);
  f.fixture.getStatus = 403;
  await f.scan();
  f.fixture.getStatus = 200;
  await f.change();
  const r = await f.report();
  const changed = r.changes.filter((x) => x.scan === r.runs.at(-1)!.id);
  assert.ok(changed.some((x) => x.facet === 'status'));
  assert.ok(changed.some((x) => x.facet.endsWith('/p:1')));
});
test('AS: canceled linked work needs a fresh disposition', async (t) => {
  const f = await app(t);
  await f.change();
  await f.confirm();
  const x = (await f.report()).changes[0]!;
  for (const status of statuses) mkdirSync(resolve(f.root, boardRoot, status), { recursive: true });
  const file = resolve(f.root, boardRoot, 'Ready for QA', 'ticket.md');
  writeFileSync(file, '# QA-81: Check\n' + x.id + '@' + x.scan);
  await f.scan();
  assert.equal((await f.task()).status, 'linked');
  renameSync(file, resolve(f.root, boardRoot, 'Canceled', 'ticket.md'));
  await f.scan();
  await f.scan();
  const task = await f.task();
  assert.equal(task.status, 'blocked');
  assert.equal(task.results.length, 0);
  await f.reply('distinct', 'Proceed independently', { revision: task.ticketReview!.revision }, task.id);
  await f.scan();
  assert.equal((await f.task()).status, 'closed');
});
test('AS: current verification expires immediately and history respects time and environment', async (t) => {
  const f = await app(t);
  await f.change();
  await f.confirm();
  await f.scan();
  const query = (request: string, since = '') =>
    command(
      f.root,
      'history',
      () => ({}),
      new Map([
        ['request', request],
        ['since', since],
      ]),
    ) as Promise<{ last: { current: boolean } }[]>;
  assert.equal((await query('last verified'))[0]!.last.current, true);
  assert.deepEqual(await query('last verified', '2100-01-01T00:00:00Z'), []);
  await f.invoke('configure', { ...f.config, context: ['Project Context/new.md'] });
  assert.equal((await query('last verified'))[0]!.last.current, false);
  await f.invoke('configure', { ...f.config, environment: 'other' });
  await f.scan();
  await f.reply('baseline', 'Reviewed', {}, (await f.report()).candidate!);
  assert.equal((await query('never tested')).length, 1);
  assert.equal((await query('never verified')).length, 1);
});
if (process.env.PCQA_TEST_BROWSER === '1') {
  test('AM: an exact status rejects a longer phrase and passes after correction', async (t) => {
    const f = await app(t, { browser: true });
    await f.change('<p>Not Approved</p>');
    await f.confirm('The status must read "Approved"');
    await assert.rejects(
      f.plan({ ...target, expected: 'Approved', assertion: { kind: 'rendered', value: 'Approved' } }),
      /criterion/,
    );
    await f.scan();
    assert.equal((await f.task()).status, 'defect');
    await f.change();
    assert.equal((await f.task()).status, 'closed');
  });
  test('AO: failed fetch cannot inherit the initial document status', async (t) => {
    const f = await app(t, {
      browser: true,
      explore: false,
      operations: ['lookup'],
      profiles: {
        lookup: {
          ...target,
          permission: 'read',
          steps: [
            { action: 'click', selector: '#go' },
            { action: 'wait', selector: '#done' },
          ],
        },
      },
    });
    await f.change(
      '<button id="go" onclick="fetch(\'/data\').then(()=>document.body.innerHTML=\'<p id=done>Approved</p>\')">Load</button>',
    );
    await f.confirm('Using lookup, Must return HTTP 200; Must display Approved');
    await f.scan();
    assert.equal((await f.task()).status, 'defect');
  });
  test('AO: losing the role marker during a journey blocks verification', async (t) => {
    const f = await app(
      t,
      {
        browser: true,
        explore: false,
        roles: [{ id: 'guest', marker: '#guest', routes: ['/'] }],
        operations: ['details'],
        profiles: {
          details: { ...target, permission: 'read', steps: [{ action: 'click', selector: '#guest' }] },
        },
      },
      '<p id="guest">Guest</p>',
    );
    await f.change(
      '<button id="guest" onclick="document.body.innerHTML=\'<p id=admin>Approved</p>\'">Details</button>',
    );
    await f.confirm('Using details, Must display Approved');
    await f.scan();
    assert.equal((await f.task()).verified, undefined);
    assert.match((await f.task()).blocked!, /role marker/i);
  });
  test('AR: delegated section next to a button exposes changed content', async (t) => {
    const page = (v: string) =>
      '<button onclick="void 0">Details</button><section class="item">More</section><script>document.addEventListener("click",e=>{if(e.target.matches(".item"))document.body.innerText="' +
      v +
      '"})</script>';
    const f = await app(t, { browser: true }, page('First'));
    await f.change(page('Second'));
    assert.ok((await f.report()).changes.some((x) => x.facet.startsWith('interactive:')));
  });
}

test('AN: inserting a parent does not make the original nested failure pass', async (t) => {
  const f = await app(t, {}, '<section><p>Old</p></section>');
  await f.change('<section><p>Rejected</p></section>');
  await f.confirm();
  await f.scan();
  assert.equal((await f.task()).status, 'defect');
  await f.change('<section><p>Approved</p></section><section><p>Rejected</p></section>');
  assert.equal((await f.task()).verified, undefined);
  assert.ok((await f.report()).changes.some((x) => x.status === 'open'));
});
test('AN: a stable component can pass a real fix despite insertion of unrelated siblings', async (t) => {
  const f = await app(t, {}, '<p id="status">Old</p>');
  await f.change('<p id="status">Rejected</p>');
  await f.confirm();
  await f.scan();
  assert.equal((await f.task()).status, 'defect');
  await f.change('<p>Other</p><p id="status">Approved</p>');
  assert.equal((await f.task()).status, 'closed');
});
