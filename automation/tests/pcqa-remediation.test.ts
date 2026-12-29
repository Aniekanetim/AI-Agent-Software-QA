import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { generateKeyPairSync, sign } from 'node:crypto';
import { evidence } from '../shared/store.js';
import { history, related, matches } from '../pcqa/knowledge.js';
import { command, run, worker, status } from '../pcqa/index.js';
import { configure, respond } from '../pcqa/register.js';
import { empty, policy, read, validate, type Config } from '../pcqa/model.js';
import { remotePlan } from '../pcqa/remote.js';
import { servicePlan, setup, signedPayload } from '../pcqa/runtime.js';
import { send } from '../pcqa/integrations.js';

async function site(t: TestContext) {
  const root = mkdtempSync(resolve(tmpdir(), 'qa-v2-'));
  const fixture = {
    title: 'Original',
    hidden: false,
    action: 'Open',
    build: 'A',
    watch: '1',
    post: [] as number[],
    model: [] as string[],
    roleMissing: false,
  };
  const server = createServer(async (req, res) => {
    res.setHeader('x-build-id', fixture.build);
    res.setHeader('Content-Type', 'application/json');
    let raw = '';
    for await (const chunk of req) raw += chunk;
    if (req.url === '/signal') return res.end(JSON.stringify({ version: fixture.watch }));
    if (req.url === '/docs') return res.end(JSON.stringify({ requirement: 'Account catalog' }));
    if (req.url === '/model') {
      const instruction = JSON.parse(raw).messages[0].content as string;
      fixture.model.push(instruction);
      const answer = instruction.includes('Analyze direct')
        ? {
            impact: 'Heading',
            strategy: 'Check the title',
            cases: [
              {
                role: 'guest',
                route: '/',
                expected: 'Heading',
                assertions: [
                  { kind: 'text', value: 'Revised' },
                  { kind: 'text', value: 'English' },
                ],
              },
            ],
          }
        : {
            ticketIds: ['QA-5', 'invented'],
            outcomes: [
              { answer: 1, statement: 'Must contain Revised' },
              ...(JSON.parse(JSON.parse(raw).messages[1].content).answers?.[2] === 'English'
                ? [{ answer: 3, statement: 'Must contain "English"' }]
                : []),
            ],
            summary: 'The catalog must use the revised title.',
            missing: fixture.model.length === 1 ? ['Which locale applies?'] : [],
          };
      return res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(answer) } }] }));
    }
    if (req.url === '/quote' && req.method === 'POST') {
      const n = Number(JSON.parse(raw).amount);
      fixture.post.push(n);
      res.statusCode = n < 2 || n > 5 ? 422 : 200;
      return res.end('{}');
    }
    if (req.url === '/quote') return res.end(JSON.stringify({ title: fixture.title }));
    if (req.url === '/denied' && fixture.roleMissing) {
      res.statusCode = 403;
      return res.end('{}');
    }
    res.setHeader('Content-Type', 'text/html');
    if (req.url === '/')
      return res.end(
        '<p>English</p><h1>' +
          fixture.title +
          '</h1><a href="/more">More</a><a href="/tab?view=settings">Options</a>',
      );
    if (req.url === '/display')
      return res.end('<p' + (fixture.hidden ? ' hidden' : '') + '>' + fixture.title + '</p>');
    if (req.url === '/button')
      return res.end(
        '<button onclick="openView()">' +
          fixture.action +
          '</button><script>function openView(){document.body.textContent=' +
          JSON.stringify(fixture.title) +
          '}</script>',
      );
    if (req.url === '/ui')
      return res.end(
        '<button role="tab" onclick="document.querySelector(\'main\').hidden=false">Select</button><main hidden><a href="/inside">Detail</a></main>',
      );
    return res.end('<p>Content</p>');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const a = server.address();
  if (!a || typeof a === 'string') throw Error('Fixture');
  const origin = 'http://127.0.0.1:' + a.port;
  const config: Config = {
    environment: 'isolated',
    origin,
    roles: [{ id: 'guest', routes: ['/'] }],
    qa: ['owner'],
    schedule: { minutes: 60, events: ['build'] },
    evidenceText: true,
  };
  const invoke = (action: string, value: unknown = {}, id = '') =>
    command(root, action, () => value, new Map([['id', id]]));
  const reply = (action: string, id: string, text: string, extra = {}) =>
    invoke(action, { id, actor: 'owner', text, source: 'fixture-response', ...extra });
  async function baseline(c: Config = config) {
    await invoke('configure', c);
    await worker(root, true);
    const candidate = read(root).candidate;
    assert.ok(candidate, JSON.stringify(read(root).runs.at(-1)?.gaps));
    await reply('baseline', candidate, 'Reviewed');
  }
  async function confirm(first = 'Must contain "Revised"', second = 'No exceptions') {
    const id = read(root).changes.find((x) => x.status === 'open')!.id;
    await reply('answer', id, first);
    await reply('answer', id, second);
    const revision = read(root).changes.find((x) => x.id === id)!.revision;
    assert.ok(revision);
    await reply('confirm', id, 'Agreed', { revision });
  }
  return { root, origin, fixture, config, invoke, reply, baseline, confirm };
}

test('A, E, H: scheduled detection without assigned work, query coverage, confirmation, defect and silent fix', async (t) => {
  const f = await site(t);
  assert.equal(read(f.root).mode, 'off');
  await f.baseline();
  const first = read(f.root);
  assert.deepEqual(Object.keys(first.known), ['guest:/', 'guest:/more', 'guest:/tab?view=settings']);
  assert.equal(first.config?.level, 4);
  f.fixture.title = 'Incorrect';
  const { edit } = await import('../pcqa/model.js');
  edit(f.root, (s) => {
    s.runs[0]!.at = new Date(Date.now() - 61 * 60000).toISOString();
  });
  await worker(f.root, true);
  assert.equal(read(f.root).runs.at(-1)!.trigger, 'scheduled');
  const found = read(f.root);
  assert.equal(found.board.length, 0);
  assert.equal(found.changes[0]!.detail, 'Original → Incorrect');
  await f.confirm();
  await run(f.root);
  const failed = read(f.root);
  assert.equal(failed.board[0]!.status, 'defect');
  assert.match(failed.board[0]!.investigation!, /expected/);
  assert.equal(history(failed).inventory[0]!.contradictions.length, 1);
  f.fixture.title = 'Revised';
  await run(f.root);
  const done = read(f.root);
  assert.equal(done.board[0]!.status, 'closed');
  assert.equal(done.board[0]!.results.length, 2);
  assert.equal(history(done).inventory[0]!.verification[0]!.current, true);
  await run(f.root);
  assert.equal(read(f.root).notices.length, done.notices.length);
});

test('C: new build with identical page invalidates unexecuted work, retains the decision', async (t) => {
  const f = await site(t);
  await f.baseline();
  f.fixture.title = 'Revised';
  await run(f.root);
  await f.confirm();
  f.fixture.build = 'B';
  await run(f.root);
  const s = read(f.root);
  assert.equal(s.board[0]!.status, 'superseded');
  assert.equal(s.board[0]!.results.length, 0);
  assert.equal(s.changes[1]!.classification, 'deployment review');
  assert.equal(s.changes[0]!.decision?.kind, 'confirm');
  await assert.rejects(f.invoke('plan', {}, 'PCQA-1'), /confirmation/);
});

test('A, B: context and map inventory account for unlinked routes and gaps', async (t) => {
  const f = await site(t);
  mkdirSync(resolve(f.root, 'Project Context'));
  const doc = 'Project Context/guide.md';
  writeFileSync(resolve(f.root, doc), 'Catalog and account details.');
  mkdirSync(resolve(f.root, '.local'));
  const ref = evidence(f.root, doc);
  const map = {
    schemaVersion: 1,
    mapId: 'fixture',
    revision: '1',
    targetBuild: 'A',
    sourceRecords: [ref],
    features: ['A', 'B'].map((id) => ({
      id,
      name: 'Example ' + id,
      kind: 'feature',
      state: 'active',
      references: [ref],
      testLinkIds: [],
      gaps: [],
    })),
    relationships: [
      {
        id: 'AB',
        from: 'A',
        to: 'B',
        type: 'navigation',
        state: 'active',
        transfer: 'Navigation',
        applicability: 'Guest',
        recovery: 'Back',
        intended: { state: 'accepted', references: [ref] },
        observed: {
          state: 'observed',
          evidence: [ref],
          environment: 'isolated',
          build: 'A',
          observedAt: new Date().toISOString(),
        },
        inference: null,
        discrepancy: null,
        gaps: [],
        refreshWhen: 'Build',
        testLinkIds: [],
      },
    ],
    testLinks: [],
  };
  writeFileSync(resolve(f.root, '.local/map.json'), JSON.stringify(map));
  await f.baseline({
    ...f.config,
    context: [doc],
    flow: { path: '.local/map.json', bindings: { A: ['guest:/'], B: ['guest:/denied'] } },
  });
  assert.deepEqual(related(read(f.root), 'guest:/'), ['guest:/denied']);
  f.fixture.roleMissing = true;
  await run(f.root);
  const scan = read(f.root).runs.at(-1)!;
  assert(scan.gaps.includes('guest:/denied'));
  assert.equal(scan.severity, 'critical');
  assert.equal(scan.inputs![0], 'Catalog and account details.');
});

test('B, C: model clarification precedes the separately gated planner and output checker', async (t) => {
  const f = await site(t);
  await f.baseline({
    ...f.config,
    model: { url: f.origin + '/model', name: 'fixture' },
    feeds: [{ name: 'guide', kind: 'json', target: f.origin + '/docs' }],
  });
  f.fixture.title = 'Revised';
  await run(f.root);
  const answer = (text: string) => f.reply('answer', 'CHG-1', text);
  await answer('Rename the catalog');
  await answer('Everyone');
  assert.equal(read(f.root).changes[0]!.conversation.at(-1)?.text, 'Which locale applies?');
  assert.equal(read(f.root).board.length, 0);
  await answer('English');
  const change = read(f.root).changes[0]!;
  assert.match(change.summary!, /catalog must/);
  assert(f.fixture.model.every((x) => !x.includes('Analyze direct')));
  await f.reply('confirm', change.id, 'Confirmed', { revision: change.revision });
  await run(f.root);
  assert.equal(read(f.root).board[0]!.status, 'closed');
  assert(f.fixture.model.at(-1)!.includes('Analyze direct'));
});

test('C, G: boundary cases execute only with approved operation, data and write permissions', async (t) => {
  const f = await site(t);
  const profile = {
    role: 'guest',
    route: '/quote',
    permission: 'simulation' as const,
    method: 'POST' as const,
    fields: ['amount'],
    body: { amount: '{amount}' },
  };
  const c: Config = {
    ...f.config,
    roles: [{ id: 'guest', routes: ['/quote'] }],
    operations: ['quote'],
    profiles: { quote: profile },
    overrides: { write: 'deny' },
  };
  await f.baseline(c);
  f.fixture.title = 'Revised';
  await run(f.root);
  await f.confirm(
    'amount accepts integers 2 to 5 inclusive, valid HTTP 200, invalid HTTP 422',
    'No exceptions',
  );
  await run(f.root);
  assert.equal(f.fixture.post.length, 0);
  assert.equal(read(f.root).board[0]!.blocked, 'Denied write');
  await f.invoke('configure', { ...c, overrides: {} });
  await run(f.root);
  assert.deepEqual(f.fixture.post, [1, 2, 3, 5, 6]);
  assert.equal(read(f.root).board[0]!.status, 'closed');
});

test('F: monitored build change triggers inspection without manual event delivery', async (t) => {
  const f = await site(t);
  await f.baseline({
    ...f.config,
    watches: [{ type: 'build', url: f.origin + '/signal', pointer: 'version' }],
  });
  f.fixture.watch = '2';
  f.fixture.title = 'Updated';
  const { edit } = await import('../pcqa/model.js');
  edit(f.root, (s) => {
    delete s.lastPoll;
  });
  await worker(f.root, true);
  assert.equal(read(f.root).runs.at(-1)!.trigger, 'build');
  assert.equal(read(f.root).changes.length, 1);
});

test('D: candidate matching and native provider receipts use controlled transports', async (t) => {
  const f = await site(t);
  const scan = {
    ...read(f.root).runs[0],
    id: 'test',
    trigger: 'test',
    at: 'test',
    observations: [],
    gaps: [],
    known: 0,
    sources: [],
    tickets: [{ id: 'QA-2', title: 'Allow withdrawal wallet balances' }],
  };
  assert.deepEqual(matches('Users may withdraw wallet balances', scan), ['QA-2']);
  const urls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    urls.push(url);
    return Response.json({ ok: true, channel: 'C', ts: '1', id: '123', number: 9, key: 'Q-1' });
  });
  for (const name of [
    'GRAPH_TOKEN',
    'CLICKUP_TOKEN',
    'GITHUB_TOKEN',
    'JIRA_TOKEN',
    'JIRA_EMAIL',
    'SLACK_TOKEN',
  ]) {
    const key = 'PCQA_' + name,
      old = process.env[key];
    process.env[key] = 'fixture';
    t.after(() => {
      if (old === undefined) delete process.env[key];
      else process.env[key] = old;
    });
  }
  for (const kind of ['slack', 'teams', 'email', 'github', 'clickup', 'jira'] as const) {
    const result = await send(
      {
        kind,
        target: kind === 'github' ? 'org/repo' : 'C',
        site: 'fixture.atlassian.net',
        issueType: '1',
        team: 'team',
      },
      'Test',
      'fixture',
    );
    assert(result.reference);
  }
  await send({ kind: 'github', target: 'org/repo' }, 'Retested', 'test', '9');
  assert(urls.at(-1)!.endsWith('/issues/9/comments'));
  assert.equal(urls.length, 7);
});

test('G: signed reviewer evidence rejects replay, forged identity and unauthorized commands', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const c: Config = {
    environment: 'test',
    origin: 'https://example.invalid',
    roles: [{ id: 'visitor', routes: ['/'] }],
    qa: ['QA'],
    reviewerKeys: { QA: publicKey.export({ type: 'spki', format: 'pem' }).toString() },
  };
  const state = empty();
  configure(state, c);
  state.candidate = 'first';
  state.runs.push({
    id: 'first',
    at: 'fixture',
    known: 0,
    trigger: 'manual',
    observations: [],
    sources: [],
    gaps: [],
  });
  const r = { actor: 'QA', source: 'review', id: 'first', text: 'Accepted' };
  assert.throws(() => respond(state, 'baseline', r), /signature/);
  const signature = sign(null, Buffer.from(signedPayload(state, 'baseline', r)), privateKey).toString(
    'base64',
  );
  respond(state, 'baseline', { ...r, signature });
  assert.throws(() => respond(state, 'baseline', { ...r, signature }), /already recorded/);
  assert.equal(policy(c).submit, 'auto');
  assert.throws(() => validate({ ...c, roles: [{ id: 'a', routes: ['/x?token=sensitive'] }] }));
  assert.equal(setup(c, 'every 4 hours at level 3').draft.schedule?.minutes, 240);
  assert.throws(() => remotePlan('-bad', 'test'));
  assert.throws(() => remotePlan('host', '../test'));
  assert(remotePlan('qa-host', 'test').args.includes('StrictHostKeyChecking=yes'));
  for (const os of ['win32', 'linux', 'darwin'] as const)
    assert(servicePlan('/app', os, '/home', '/bin/node').install.length);
});
if (process.env.PCQA_TEST_BROWSER === '1')
  test('A: rendered interactive controls and configured browser actions', async (t) => {
    const f = await site(t);
    await f.baseline({
      ...f.config,
      browser: true,
      explore: true,
      roles: [{ id: 'guest', routes: ['/ui'] }],
      profiles: {
        open: {
          role: 'guest',
          route: '/ui',
          permission: 'read',
          steps: [{ selector: '[role=tab]', action: 'click' }],
          selector: 'main',
        },
      },
      discovery: [{ role: 'guest', route: '/ui', permission: 'read', operation: 'open' }],
    });
    const obs = read(f.root).known['guest:/ui']!;
    assert(obs.facts['interactive:0']);
    assert(obs.facts['workflow:open']);
    assert(read(f.root).known['guest:/inside']);
  });
test('B, D, G: scoped contact, priority, no-test, related tickets and audited QA decisions', async (t) => {
  const f = await site(t);
  await f.baseline({
    ...f.config,
    stakeholders: ['team'],
    destinations: { team: { kind: 'assistant' } },
    overrides: { contact: 'review' },
  });
  f.fixture.title = 'Updated';
  await run(f.root);
  const change = read(f.root).changes[0]!;
  const contact = (await f.invoke('contact', { channel: 'team' }, change.id)) as {
    id: string;
    revision: string;
  };
  await run(f.root);
  assert.equal(read(f.root).notices.find((n) => n.id === contact.id)?.state, 'queued');
  await f.reply('authorize-contact', contact.id, 'Approved', { revision: contact.revision });
  await run(f.root);
  assert.equal(read(f.root).notices.find((n) => n.id === contact.id)?.state, 'delivered');
  await f.reply('answer', change.id, 'Copy update');
  await f.reply('answer', change.id, 'No additional requirements');
  await f.reply('no-test', change.id, 'Corrected punctuation only', {
    revision: read(f.root).changes[0]!.revision,
  });
  assert.equal(read(f.root).board.length, 0);
  assert.equal(read(f.root).changes[0]!.decision?.source, 'fixture-response');
  f.fixture.title = 'Changed';
  await run(f.root);
  await f.confirm();
  await f.reply('priority', 'PCQA-1', 'Release blocker', { priority: 99 });
  assert.equal(read(f.root).board[0]!.priorityOverride, 99);
  await assert.rejects(
    f.reply('link', 'PCQA-1', 'Missing ticket', { ticket: 'QA-10' }),
    /existing open ticket/,
  );
  const { edit } = await import('../pcqa/model.js');
  edit(f.root, (s) => {
    s.runs.at(-1)!.tickets = [{ id: 'QA-10', title: 'Already in QA' }];
  });
  await f.reply('link', 'PCQA-1', 'Already in QA', { ticket: 'QA-10' });
  await run(f.root);
  assert.equal(read(f.root).board[0]!.results.length, 0);
});

test('F: concurrent build events are durable and coalesced', async (t) => {
  const f = await site(t);
  await f.baseline();
  const { edit } = await import('../pcqa/model.js');
  edit(f.root, (s) => {
    s.lease = { id: 'held', pid: process.pid, at: new Date().toISOString() };
  });
  await run(f.root, 'build', 'B');
  await run(f.root, 'build', 'B');
  assert.equal(read(f.root).pendingEvents?.length, 1);
  edit(f.root, (s) => {
    delete s.lease;
  });
  await worker(f.root, true);
  assert.deepEqual(read(f.root).pendingEvents, []);
  assert(read(f.root).events.includes('build:B'));
});

test('G: transaction clarification does not advance on missing intent or exceptions', async (t) => {
  const f = await site(t);
  await f.baseline();
  f.fixture.title = 'Withdrawals';
  await run(f.root);
  await f.reply('answer', 'CHG-1', 'Allow withdrawals');
  await f.reply('answer', 'CHG-1', 'Verified customers only');
  assert.equal(read(f.root).changes[0]!.revision, undefined);
  await assert.rejects(f.invoke('summary', {}, 'CHG-1'), /outstanding answer/);
  await f.reply(
    'answer',
    'CHG-1',
    'Daily limits apply, no fees, insufficient balance is rejected with an error and successful transfers produce a receipt',
  );
  assert.ok(read(f.root).changes[0]!.revision);
  assert.equal(read(f.root).board.length, 0);
});

function quoteConfig(c: Config): Config {
  return {
    ...c,
    roles: [{ id: 'guest', routes: ['/quote'] }],
    operations: ['quote'],
    profiles: {
      quote: {
        role: 'guest',
        route: '/quote',
        permission: 'simulation',
        method: 'POST',
        fields: ['amount'],
        body: { amount: '{amount}' },
      },
    },
  };
}

test('I, O: only the latest corrected contract reaches planning and the worker respects the check budget', async (t) => {
  const f = await site(t);
  await f.baseline({ ...quoteConfig(f.config), checksPerRun: 2 });
  f.fixture.title = 'Changed';
  await run(f.root);
  const rule = (range: string) =>
    'amount accepts integers ' + range + ' inclusive, valid HTTP 200, invalid HTTP 422';
  await f.reply('answer', 'CHG-1', rule('2 to 5'));
  await f.reply('answer', 'CHG-1', 'No exceptions');
  await f.reply('correct', 'CHG-1', rule('4 to 6'), { replaces: 1 });
  await f.reply('correct', 'CHG-1', 'Correction: ' + rule('10 to 20'));
  const x = read(f.root).changes[0]!;
  assert.deepEqual(x.requirements, [rule('10 to 20'), 'No exceptions']);
  assert.doesNotMatch(x.summary!, /2 to 5|4 to 6/);
  assert.equal(read(f.root).board.length, 0);
  await f.reply('confirm', x.id, 'Corrected', { revision: x.revision });
  await run(f.root);
  assert.deepEqual(f.fixture.post, [9, 10]);
  await run(f.root);
  await run(f.root);
  assert.deepEqual(f.fixture.post, [9, 10, 15, 20, 21]);
  assert.equal(read(f.root).board[0]!.status, 'defect');
});

test('I, M: resume restores the outstanding question, then changed context invalidates consent', async (t) => {
  const f = await site(t);
  mkdirSync(resolve(f.root, 'Project Context'));
  const doc = 'Project Context/rules.md';
  writeFileSync(resolve(f.root, doc), 'Guests can view the heading');
  await f.baseline({ ...f.config, context: [doc] });
  f.fixture.title = 'Revised';
  await run(f.root);
  const question = status(read(f.root)).currentQuestion;
  assert.ok(question);
  await f.reply('defer', 'CHG-1', 'Later');
  await f.reply('resume-change', 'CHG-1', 'Continue');
  await run(f.root);
  assert.equal(status(read(f.root)).currentQuestion, question);
  await f.reply('answer', 'CHG-1', 'Must contain "Revised"');
  await f.reply('answer', 'CHG-1', 'No exceptions');
  const revision = read(f.root).changes[0]!.revision;
  assert.ok(revision);
  writeFileSync(resolve(f.root, doc), 'Guests must not see this heading');
  await run(f.root);
  assert.match(status(read(f.root)).currentQuestion!, /evidence changed/);
  await assert.rejects(f.reply('confirm', 'CHG-1', 'OK', { revision }), /confirmation/);
  assert.equal(read(f.root).changes[0]!.priorReviews![0]!.revision, revision);
  await f.reply('answer', 'CHG-1', 'Guests have no access');
  await f.reply('answer', 'CHG-1', 'No exceptions');
  assert.deepEqual(read(f.root).changes[0]!.requirements, ['Guests have no access', 'No exceptions']);
  assert.equal(read(f.root).board.length, 0);
});

test('K: denied discovery data produces a coverage gap without issuing the request', async (t) => {
  const f = await site(t);
  const c = quoteConfig(f.config);
  c.profiles!.quote!.permission = 'test-data';
  c.profiles!.quote!.body = { amount: '3' };
  c.discovery = [{ role: 'guest', route: '/quote', operation: 'quote', permission: 'test-data' }];
  await f.invoke('configure', { ...c, overrides: { data: 'deny' } });
  await run(f.root);
  assert.deepEqual(f.fixture.post, []);
  assert.deepEqual(read(f.root).runs[0]!.gaps, ['guest:/quote#quote']);
  assert.equal(read(f.root).candidate, undefined);
});

for (const action of ['strategy', 'cases', 'data'] as const)
  test('K: deny ' + action + ' before any plan is drafted', async (t) => {
    const f = await site(t);
    await f.baseline({ ...f.config, overrides: { [action]: 'deny' } });
    f.fixture.title = 'Revised';
    await run(f.root);
    await f.confirm();
    await run(f.root);
    const task = read(f.root).board[0]!;
    assert.equal(task.plan, undefined);
    assert.equal(task.blocked, 'Denied ' + action);
    assert.equal(task.results.length, 0);
  });

test('J: HTTP alone cannot establish a display requirement', async (t) => {
  const f = await site(t);
  await f.baseline();
  f.fixture.title = 'Revised';
  await run(f.root);
  await f.confirm('Must display "Revised"');
  await run(f.root);
  assert.match(read(f.root).board[0]!.blocked!, /Browser rendering/);
  assert.equal(read(f.root).board[0]!.verified, undefined);
});

test('N: expired verification is returned as unverified and retains its original evidence', async (t) => {
  const f = await site(t);
  await f.baseline();
  f.fixture.title = 'Revised';
  await run(f.root);
  await f.confirm();
  await run(f.root);
  assert.equal(history(read(f.root)).unverified.length, 0);
  f.fixture.build = 'B';
  await run(f.root);
  const h = history(read(f.root));
  assert.equal(h.inventory[0]!.verification[0]!.current, false);
  assert.deepEqual(h.inventory[0]!.expired, ['PCQA-1']);
  assert.deepEqual(
    h.unverified.map((x) => x.id),
    ['CHG-1'],
  );
});

test('O: related titles and provider acceptance require human disposition', async (t) => {
  const f = await site(t);
  const { edit } = await import('../pcqa/model.js');
  await f.baseline();
  const scan = read(f.root).runs[0]!;
  scan.tickets = [{ id: 'QA-1', title: 'Allow customers to withdraw wallet balances' }];
  assert.deepEqual(matches('New withdrawal button on wallet dashboard', scan), ['QA-1']);
  edit(f.root, (s) => {
    s.notices[0]!.state = 'accepted';
  });
  const id = read(f.root).notices[0]!.id;
  await assert.rejects(f.reply('ack', id, 'Received'), /delivery/);
  await f.reply('delivery', id, 'Verified receipt');
  await f.reply('ack', id, 'Read');
  assert.ok(read(f.root).notices[0]!.acknowledged);
});

if (process.env.PCQA_TEST_BROWSER === '1') {
  test('J, N, P: hidden text fails in Chrome and a visible fix is independently retested', async (t) => {
    const f = await site(t);
    await f.baseline({ ...f.config, browser: true, roles: [{ id: 'guest', routes: ['/display'] }] });
    f.fixture.title = 'Approved';
    f.fixture.hidden = true;
    await run(f.root);
    await f.confirm('Must display "Approved"');
    await run(f.root);
    const task = read(f.root).board[0]!;
    assert.equal(task.status, 'defect');
    assert.equal(task.results[0]!.passed, false);
    f.fixture.hidden = false;
    await run(f.root);
    const done = read(f.root).board[0]!;
    assert.equal(done.status, 'closed');
    assert.deepEqual(
      done.results.map((r) => r.passed),
      [false, true],
    );
  });
  test('L: observe ordinary scripted navigation and report unapproved controls', async (t) => {
    const f = await site(t);
    await f.baseline({ ...f.config, browser: true, roles: [{ id: 'guest', routes: ['/button'] }] });
    f.fixture.title = 'Changed';
    await run(f.root);
    assert.ok(read(f.root).changes.some((x) => x.facet === 'interactive:0'));
    f.fixture.action = 'Delete';
    await run(f.root);
    assert.ok(read(f.root).runs.at(-1)!.gaps.includes('guest:/button#interactive'));
  });
}

test('I: changed evidence supersedes confirmed work before planning', async (t) => {
  const f = await site(t);
  mkdirSync(resolve(f.root, 'Project Context'));
  const doc = 'Project Context/decision.md';
  writeFileSync(resolve(f.root, doc), 'Revised');
  await f.baseline({ ...f.config, context: [doc] });
  f.fixture.title = 'Revised';
  await run(f.root);
  await f.confirm();
  writeFileSync(resolve(f.root, doc), 'Original');
  await run(f.root);
  const s = read(f.root);
  assert.equal(s.board[0]!.status, 'superseded');
  assert.equal(s.board[0]!.plan, undefined);
  assert.equal(s.changes[1]!.status, 'open');
});

test('L: static inspection reports dynamic pages outside HTTP coverage', async (t) => {
  const f = await site(t);
  await f.invoke('configure', { ...f.config, roles: [{ id: 'guest', routes: ['/button'] }] });
  await run(f.root);
  assert.deepEqual(read(f.root).runs[0]!.gaps, ['guest:/button#requires-browser']);
  assert.equal(read(f.root).candidate, undefined);
});

test('O: interrupted dispatch requires reconciliation and never retries automatically', async (t) => {
  const f = await site(t);
  const { edit } = await import('../pcqa/model.js');
  await f.baseline();
  edit(f.root, (s) => {
    s.notices[0]!.state = 'sending';
  });
  await run(f.root);
  assert.equal(read(f.root).notices[0]!.state, 'uncertain');
});

test('O: opt-in model ticket suggestions must exist on the selected board and require disposition', async (t) => {
  const f = await site(t);
  await f.baseline({ ...f.config, model: { url: f.origin + '/model', name: 'fixture', matchTickets: true } });
  f.fixture.title = 'Revised';
  await run(f.root);
  const { edit } = await import('../pcqa/model.js');
  edit(f.root, (s) => {
    s.runs.at(-1)!.tickets = [{ id: 'QA-5', title: 'Restyle product index' }];
  });
  for (const answer of ['Rename catalog', 'Everyone', 'English']) await f.reply('answer', 'CHG-1', answer);
  const x = read(f.root).changes[0]!;
  assert.deepEqual(x.suggested, ['QA-5']);
  await assert.rejects(f.reply('confirm', x.id, 'OK', { revision: x.revision }), /ticket matches/);
  await f.reply('confirm', x.id, 'Existing ticket', { revision: x.revision, ticket: 'QA-5' });
  assert.equal(read(f.root).board[0]!.status, 'linked');
});
