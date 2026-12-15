import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { caseResult, claimCaseCheckpoint, finishCases, inspectCases, observeCheckpoint, prepareCheckpoint, reconcileCaseRunner, runApprovedCases, startCases, verifyCaseAuthorization, verifyCaseCheckpoint, type CaseDefinition } from '../execution/cases.js';
import { executedCaseTable, plannedCaseTable, renderCaseTable } from '../execution/table.js';
import { recordAssessment, retainRun, verifyAssessment } from '../release/round.js';
import { releaseFixture } from './release-fixture.js';
import { pinned } from '../release/library.js';
import { currentAssessment, verifyHandoffCases } from '../release/handoff.js';
import { preflightLocalData, prepareLocalCase, runLocalCases } from '../data/local.js';
import { boardRoot, findTicket } from '../board/board.js';
import { spawnSync } from 'node:child_process';
import { digest, type Evidence } from '../shared/store.js';
import { execute as executeWebMcp, type Invocation } from '../chrome-devtools/webmcp.js';
import type { Bridge } from '../chrome-devtools/transport.js';
import type { ChromeSettings } from '../chrome-devtools/config.js';

function fixture() {
  const folder = resolve('output/case-execution-fixtures');
  mkdirSync(folder, { recursive: true });
  const root = mkdtempSync(resolve(folder, 'run-'));
  const base = releaseFixture(root, 'QA-001');
  const assignment = { source: 'local', ticketId: 'QA-001' };
  const definition = base.library.checks[0]!.definition;
  const original = base.library.conditions[0]!.basis;
  const current = base.put('current-settings.json', { requirement: 'A saved reporting route governs handoff delivery.' });
  const other = base.put('accepted-other-rule.json', { requirement: 'The reporting list loads independently.' });
  const currentOther = base.put('other-rule.json', { requirement: 'The reporting list loads independently.' });
  const log = base.put('observed.json', { source: 'Synthetic test observation' });
  const checkpoint = [{ id: 'precondition', action: 'Inspect approved starting state', expected: 'Role and state match' },
    { id: 'result', action: 'Perform reviewed action', expected: 'Approved outcome occurs' }];
  const cases: CaseDefinition[] = [
    { id: 'first', flowId: 'route', checkId: 'shared', conditionId: 'route', criteria: ['route-rule'], definition, dependsOn: [], checkpoints: checkpoint },
    { id: 'dependent', flowId: 'route', checkId: 'dependent-check', conditionId: 'route', criteria: ['route-rule'], definition,
      dependsOn: ['first'], checkpoints: checkpoint },
    { id: 'same-flow', flowId: 'route', checkId: 'same-flow-check', conditionId: 'route', criteria: ['route-rule'], definition, dependsOn: [], checkpoints: checkpoint },
    { id: 'independent', flowId: 'list', checkId: 'independent-check', conditionId: 'list', criteria: ['list-rule'], definition,
      dependsOn: [], checkpoints: checkpoint },
  ];
  function authorize(selected = cases, suffix = 'original', accepted = original, liveSource = current, flow = 'Save a route and deliver using that route.') {
    const understanding = base.put(`understanding-${suffix}.json`, { schemaVersion: 1, assignment,
      sources: [{ id: 'route-rule', authority: 'Reviewed reporting rule', accepted, current: liveSource },
        { id: 'list-rule', authority: 'Reviewed listing rule', accepted: other, current: currentOther }],
      flows: [{ id: 'route', featureId: 'reporting', relationshipIds: [], actor: 'Release reviewer', startingState: 'Approved target',
        expectedFlow: flow, criteria: ['route-rule'] },
      { id: 'list', featureId: 'reporting-list', relationshipIds: [], actor: 'Release reviewer', startingState: 'Approved target',
        expectedFlow: 'Read the list', criteria: ['list-rule'] }] });
    const batch = base.put(`batch-${suffix}.json`, { schemaVersion: 1, assignment, target: base.target, understanding, cases: selected });
    const record = { assignment, decision: 'Approved', reviewer: 'Synthetic QA', source: 'Synthetic review', packet: base.round.scope, understanding };
    const scopeReview = base.put(`g1-${suffix}.json`, { ...record, gate: 'G1' });
    const approval = base.put(`g2-${suffix}.json`, { ...record, gate: 'G2', scopeReview, caseBatch: batch });
    return { batch, approval, understanding, scopeReview, record };
  }
  const observation = { source: 'Synthetic case runner', evidence: [log] };
  return { root, base, assignment, cases, authorize, current, observation, definition };
}

test('one reviewed batch runs cases autonomously and holds only dependencies after a clear failure', async () => {
  const f = fixture(), approval = f.authorize();
  startCases(f.root, { ...approval, id: 'batch', target: f.base.targetEvidence });
  const actions: string[] = [];
  const result = await runApprovedCases(f.root, 'batch', {
    target: () => f.base.targetEvidence,
    execute: step => {
      actions.push(`${step.caseId}/${step.checkpoint.id}`);
      return { ...f.observation, outcome: step.caseId === 'first' && step.checkpoint.id === 'result' ? 'deviation' : 'matched' };
    },
  });
  assert.deepEqual(actions, ['first/precondition', 'first/result', 'same-flow/precondition', 'same-flow/result', 'independent/precondition', 'independent/result']);
  assert.equal(result.session.attempts.find(item => item.caseId === 'first')?.status, 'Fail');
  assert.equal(result.session.attempts.find(item => item.caseId === 'independent')?.status, 'Pass');
  assert.equal(inspectCases(f.root, 'batch').attempts.find(item => item.caseId === 'dependent')?.observations.length, 0);
  assert.throws(() => startCases(f.root, { ...approval, id: 'duplicate', target: f.base.targetEvidence }), /existing approved execution/);
});

test('ambiguous flow pauses dependent cases, retains already observed evidence and resumes after revised review', async () => {
  const f = fixture(), approval = f.authorize();
  startCases(f.root, { ...approval, id: 'batch', target: f.base.targetEvidence });
  const result = await runApprovedCases(f.root, 'batch', { target: () => f.base.targetEvidence, execute: step =>
    step.caseId === 'first' && step.checkpoint.id === 'result'
      ? { ...f.observation, outcome: 'needsReview', issue: 'routing-branch', detail: 'Which saved route applies to an archived destination?' }
      : { ...f.observation, outcome: 'matched' } });
  const status = inspectCases(f.root, 'batch');
  assert.deepEqual(status.flowReviews?.[0]?.caseIds, ['first', 'dependent', 'same-flow']);
  assert.equal(status.attempts.find(item => item.caseId === 'independent')?.status, 'Pass');
  assert.throws(() => startCases(f.root, { ...approval, id: 'blind-resume', target: f.base.targetEvidence,
    previous: result.receipt, caseIds: ['same-flow'] }), /revised case or feature understanding/);
  const revised = f.authorize(f.cases, 'clarified', undefined, undefined, 'An archived destination uses the approved replacement route.');
  startCases(f.root, { ...revised, id: 'resumed', target: f.base.targetEvidence, previous: result.receipt, caseIds: ['first', 'dependent', 'same-flow'] });
  const resumed = await runApprovedCases(f.root, 'resumed', { target: () => f.base.targetEvidence, execute: () => ({ ...f.observation, outcome: 'matched' }) });
  assert.deepEqual(resumed.session.attempts.map(item => item.status), ['Pass', 'Pass', 'Pass']);
});

test('changed criteria and interrupted actions cannot advance silently and independent cases can run', async () => {
  const f = fixture(), approval = f.authorize();
  startCases(f.root, { ...approval, id: 'batch', target: f.base.targetEvidence });
  const next = () => prepareCheckpoint(f.root, { id: 'batch', caseId: 'first', target: f.base.targetEvidence });
  assert.equal(next().state, 'ready');
  assert.throws(next, /unresolved action/);
  assert.throws(() => finishCases(f.root, 'batch'), /in-flight checkpoint/);
  observeCheckpoint(f.root, { ...f.observation, id: 'batch', caseId: 'first', checkpoint: 'precondition', outcome: 'matched' });
  assert.equal(next().state, 'ready');
  f.base.put(f.current.path, { requirement: 'Approved replacement expectation' });
  assert.equal(observeCheckpoint(f.root, { ...f.observation, id: 'batch', caseId: 'first', checkpoint: 'result', outcome: 'matched' }).status, 'Partial');
  const result = await runApprovedCases(f.root, 'batch', { target: () => f.base.targetEvidence, execute: () => ({ ...f.observation, outcome: 'matched' }) });
  assert.equal(result.session.attempts.find(item => item.caseId === 'independent')?.status, 'Pass');
  assert.equal(inspectCases(f.root, 'batch').issues[0], 'flow-route');
});

test('an invalid shared prerequisite holds other affected cases across flow boundaries', async () => {
  const f = fixture(), cases = f.cases.map(item => item.id === 'first' || item.id === 'independent'
    ? { ...item, prerequisiteKeys: ['shared-account'] } : item);
  const approval = f.authorize(cases);
  startCases(f.root, { ...approval, id: 'batch', target: f.base.targetEvidence });
  const actions: string[] = [];
  const result = await runApprovedCases(f.root, 'batch', { target: () => f.base.targetEvidence, execute: step => {
    actions.push(`${step.caseId}/${step.checkpoint.id}`);
    return step.caseId === 'first'
      ? { ...f.observation, outcome: 'invalid', prerequisite: 'shared-account' }
      : { ...f.observation, outcome: 'matched' };
  } });
  assert.deepEqual(actions, ['first/precondition', 'same-flow/precondition', 'same-flow/result']);
  assert.equal(result.session.attempts.find(item => item.caseId === 'first')?.status, 'Blocked');
  assert.deepEqual(inspectCases(f.root, 'batch').prerequisiteIssues, [{ key: 'shared-account', issue: 'shared-account', reviewRequired: false }]);
});

test('a reviewed round requires case evidence for verdicts and preserves historical assessment after source drift', async () => {
  const f = fixture(), auth = f.authorize([f.cases[0]!]);
  const round = { ...f.base.round, applicability: f.base.applicability, caseBatches: [auth.batch] };
  const roundRef = f.base.put('case-round.json', round);
  const scope = f.base.scopeRequest('local', round, roundRef, 'case-round');
  const oldG2 = pinned<{ scopeReview: Evidence }>(f.root, scope.approval, 'fixture G2');
  const oldG1 = pinned<object>(f.root, oldG2.scopeReview, 'fixture G1');
  const g1 = f.base.put('case-round-g1.json', { ...oldG1, understanding: auth.understanding });
  const g2 = f.base.put('case-round-g2.json', { ...oldG2, caseBatch: auth.batch, understanding: auth.understanding, scopeReview: g1 });
  const { bindReleaseScope } = await import('../release/scope.js');
  bindReleaseScope(f.root, { ...scope, approval: g2, requireCases: true });
  const aggregate = { ...f.base.run('aggregate', 'Pass'), round: roundRef };
  assert.throws(() => retainRun(f.root, { round: roundRef, run: f.base.put('aggregate.json', aggregate) }), /Aggregate runner output/);
  startCases(f.root, { batch: auth.batch, approval: g2, id: 'cases', target: f.base.targetEvidence });
  const { receipt } = await runApprovedCases(f.root, 'cases', { target: () => f.base.targetEvidence, execute: () => ({ ...f.observation, outcome: 'matched', observedAt: '2026-01-01T00:01:00Z' }) });
  assert.throws(() => caseResult(f.root, receipt, 'first', { target: f.base.target, checkId: 'shared', conditionId: 'route', outcome: 'Fail' }), /no matching/);
  const run = f.base.put('detailed.json', { ...aggregate, id: 'detailed', observations: [{ ...aggregate.observations[0],
    caseExecution: { receipt, caseId: 'first' } }] });
  assert.throws(() => retainRun(f.root, { round: roundRef, run: f.base.put('bad-time-run.json',
    { ...pinned<object>(f.root, run, 'run'), observedAt: '2026-01-01T00:00:30Z' }) }), /observed after/);
  retainRun(f.root, { round: roundRef, run });
  const repeated = f.base.put('reimported.json', { ...pinned<object>(f.root, run, 'run'), id: 'reimported' });
  const { assessment, report } = recordAssessment(f.root, retainRun(f.root, { round: roundRef, run: repeated }));
  assert.equal(report.uniqueCheckExecutions, 1);
  assert.equal(currentAssessment(f.root, assessment, f.assignment).state, 'evidenceReady');
  const decision = { gate: 'G5', decision: 'Approved', reviewer: 'Synthetic QA', source: 'Synthetic G5', packet: f.base.round.scope,
    handoff: { assessment, route: { channel: 'recorded' as const, destination: 'Synthetic QA', recipient: 'Owner', acknowledgementRequired: false },
      targetObservation: f.base.g5Target } };
  assert.throws(() => verifyHandoffCases(f.root, decision), /current reviewed feature understanding/);
  verifyHandoffCases(f.root, { ...decision, handoff: { ...decision.handoff, understandings: [auth.understanding] } });
  f.base.put(f.current.path, { requirement: 'Changed source after execution' });
  assert.equal(verifyAssessment(f.root, assessment).state, 'evidenceReady');
  assert.throws(() => currentAssessment(f.root, assessment, f.assignment), /evidence is missing or changed/);
});

test('local preflight and scripted checkpoints use the current ticket generation and exact G2 approval', async () => {
  const f = fixture(), auth = f.authorize([f.cases[0]!]);
  writeFileSync(resolve(f.root, boardRoot, 'Ready for QA', 'QA-001.md'), '# QA-001: Case execution\n\n| Type | Assignment |\n');
  const ticket = findTicket(f.root, 'QA-001');
  const target = f.base.put('.local/local-target.json', { ...f.base.target, ticketId: ticket.id, generation: ticket.generation,
    observedAt: '2026-01-01T00:00:00Z', source: 'Synthetic build evidence' });
  const g2 = f.base.put('.local/local-g2.json', { ...auth.record, gate: 'G2', scopeReview: auth.scopeReview, caseBatch: auth.batch,
    ticketId: ticket.id, generation: ticket.generation, target: f.base.target,
    dataScope: { schemaVersion: 1, mode: 'none', checks: [{ id: 'shared', conditionIds: ['route'], dataItemIds: [] }] } });
  const request = { ticketId: ticket.id, generation: ticket.generation, target, gates: { G2: g2 }, caseExecution: { id: 'local' } };
  assert.throws(() => verifyCaseAuthorization(f.root, { batch: auth.batch, approval: g2 }, { target: { ...f.base.target, buildId: 'other' } }), /exact case batch/);
  const wrongData = f.base.put('.local/wrong-data.json', {
    ...pinned<object>(f.root, g2, 'G2 fixture'),
    dataScope: { schemaVersion: 1, mode: 'none', checks: [{ id: 'other', conditionIds: ['route'], dataItemIds: [] }] },
  });
  assert.throws(() => preflightLocalData(f.root, { ...request, gates: { G2: wrongData } }), /first.*shared.route/);
  assert.equal(preflightLocalData(f.root, request).cases?.id, 'local');
  assert.throws(() => prepareLocalCase(f.root, { id: 'local', caseId: 'other', target }), /outside the selected execution/);
  const result = await runLocalCases(f.root, 'local', { target: () => target, execute: () => ({ ...f.observation, outcome: 'matched' }) });
  assert.equal(result.session.attempts[0]?.status, 'Pass');
});

test('a runner can invoke only the reserved action after preconditions and source validation', () => {
  const f = fixture(), auth = f.authorize([f.cases[0]!]);
  startCases(f.root, { ...auth, id: 'runner', target: f.base.targetEvidence });
  const request = { id: 'runner', caseId: 'first', target: f.base.targetEvidence };
  const action = { ...request, checkpoint: 'result' };
  const invoke = () => verifyCaseCheckpoint(f.root, action, [f.definition], f.base.target);
  assert.throws(invoke, /Reserve/);
  prepareCheckpoint(f.root, request);
  assert.throws(() => verifyCaseCheckpoint(f.root, { ...request, checkpoint: 'precondition' }, [f.definition], f.base.target), /starting state/);
  observeCheckpoint(f.root, { ...f.observation, ...request, checkpoint: 'precondition', outcome: 'matched' });
  prepareCheckpoint(f.root, request);
  invoke();
  f.base.put(f.current.path, { requirement: 'Changed before invocation' });
  assert.throws(invoke, /evidence is missing or changed/);
});

test('the public product commands reject omitted checkpoints before dispatch', async () => {
  const f = fixture();
  const target = { environment: 'staging', build: 'build-1', baseUrl: 'http://127.0.0.1:12345', source: 'Synthetic' };
  const request = f.base.put('.local/postman-run.json', { id: 'no-checkpoint', target, source: 'Synthetic',
    authorizationReference: 'Synthetic scope', approvedInputs: [f.definition],
    collection: { kind: 'file', reference: f.definition.path, format: 'v2.1' }, timeoutMs: 1000 });
  const cli = resolve('.local/build/automation/cli.js');
  const result = spawnSync(process.execPath, [cli, '--root', f.root, 'postman', 'run', '--input', request.path], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /approved case checkpoint/);
  const bridge = { call: async () => { assert.fail('Product action was dispatched'); } } as unknown as Bridge;
  await assert.rejects(executeWebMcp(f.root, bridge, {} as ChromeSettings, { id: 'no-checkpoint' } as Invocation), /approved case checkpoint/);
});

test('a reserved runner action cannot be substituted or sent twice under different invocation IDs', async () => {
  const f = fixture();
  const checkpoint = { id: 'guarded', caseId: 'first', checkpoint: 'result' };
  const inputDigest = digest('approved invocation');
  const first = f.cases[0]!;
  const auth = f.authorize([{ ...first, checkpoints: [first.checkpoints[0]!, {
    ...first.checkpoints[1]!, runner: { kind: 'postman', inputDigest },
  }] }]);
  startCases(f.root, { ...auth, id: checkpoint.id, target: f.base.targetEvidence });
  const next = { id: checkpoint.id, caseId: 'first', target: f.base.targetEvidence };
  prepareCheckpoint(f.root, next);
  observeCheckpoint(f.root, { ...f.observation, ...checkpoint, checkpoint: 'precondition', outcome: 'matched' });
  prepareCheckpoint(f.root, next);
  const claim = (id: string, inputs = inputDigest) => claimCaseCheckpoint(f.root, checkpoint, [f.definition], f.base.target,
    { kind: 'postman', id, inputDigest: inputs });
  assert.throws(() => claim('different-input', digest('different invocation')), /exact runner and inputs/);
  assert.throws(() => observeCheckpoint(f.root, { ...f.observation, ...checkpoint, outcome: 'matched' }), /recorded runner/);
  claim('original');
  assert.throws(() => claim('retry-with-new-id'), /already has a runner invocation/);
  assert.throws(() => finishCases(f.root, checkpoint.id), /in-flight/);
  observeCheckpoint(f.root, { ...f.observation, ...checkpoint, outcome: 'interrupted' });
  const original = finishCases(f.root, checkpoint.id);
  assert.equal(original.session.attempts[0]?.status, 'Partial');
  assert.equal(original.session.attempts[0]?.observations[1]?.invocation?.id, 'original');
  startCases(f.root, { ...auth, id: 'resumed-runner', target: f.base.targetEvidence, previous: original.receipt });
  const resumed = { id: 'resumed-runner', caseId: 'first', target: f.base.targetEvidence };
  assert.deepEqual(prepareCheckpoint(f.root, resumed), { state: 'Blocked', issue: 'runner-original' });
  const reapproval = f.authorize([{ ...first, checkpoints: [first.checkpoints[0]!, { ...first.checkpoints[1]!, runner: { kind: 'postman', inputDigest } }] }], 'reapproval');
  startCases(f.root, { ...reapproval, id: 'fresh-approval', target: f.base.targetEvidence });
  assert.deepEqual(prepareCheckpoint(f.root, { ...resumed, id: 'fresh-approval' }), { state: 'Blocked', issue: 'runner-original' });
  finishCases(f.root, 'fresh-approval');
  const runnerPath = '.local/postman/runs/original.json';
  const evidence = [f.base.put('independent-state.json', { actionApplied: false, originalRunnerStopped: true })];
  const reconciliation = { ...checkpoint, invocationId: 'original', source: 'Fixture inspection', detail: 'Original runner stopped without applying the action', outcome: 'notApplied' as const, evidence };
  assert.throws(() => reconcileCaseRunner(f.root, reconciliation), /runner may still be active/);
  f.base.put(runnerPath, { state: 'completed', outcome: 'incomplete', caseCheckpoint: checkpoint });
  reconcileCaseRunner(f.root, reconciliation);
  assert.equal(prepareCheckpoint(f.root, resumed).state, 'ready');
  observeCheckpoint(f.root, { ...f.observation, ...resumed, checkpoint: 'precondition', outcome: 'matched' });
  prepareCheckpoint(f.root, resumed);
  const retry = { id: resumed.id, caseId: resumed.caseId, checkpoint: 'result' };
  claimCaseCheckpoint(f.root, retry, [f.definition], f.base.target, { kind: 'postman', id: 'retried', inputDigest });
  const result = { state: 'completed', outcome: 'incomplete', assertions: { total: 0, failed: 0 },
    requests: { total: 1, failed: 0 }, caseCheckpoint: retry };
  const incomplete = f.base.put('.local/postman/runs/retried.json', result);
  assert.throws(() => observeCheckpoint(f.root, { ...f.observation, ...retry, outcome: 'matched', evidence: [incomplete] }),
    /does not establish this checkpoint verdict/);
  const passed = f.base.put(incomplete.path, { ...result, outcome: 'passed', assertions: { total: 1, failed: 0 } });
  assert.throws(() => observeCheckpoint(f.root, { ...f.observation, ...retry, outcome: 'matched' }), /matching Postman result/);
  observeCheckpoint(f.root, { ...f.observation, ...retry, outcome: 'matched', detail: 'Expected fixture state observed', evidence: [passed, evidence[0]!] });
  const { receipt } = finishCases(f.root, resumed.id);
  assert.equal(caseResult(f.root, receipt, 'first', { ...first, target: f.base.target, outcome: 'Pass' }, true).design.id, 'first');
});

test('resuming an interrupted dependent case reuses a valid prerequisite and rechecks starting state', async () => {
  const f = fixture(), auth = f.authorize([f.cases[0]!, f.cases[1]!, f.cases[3]!]);
  startCases(f.root, { ...auth, id: 'original', caseIds: ['first', 'dependent'], target: f.base.targetEvidence });
  const result = await runApprovedCases(f.root, 'original', { target: () => f.base.targetEvidence, execute: step =>
    ({ ...f.observation, outcome: step.caseId === 'dependent' && step.checkpoint.id === 'result' ? 'interrupted' : 'matched' }) });
  assert.deepEqual(result.session.attempts.map(item => item.status), ['Pass', 'Partial']);
  startCases(f.root, { ...auth, id: 'independent-first', target: f.base.targetEvidence, previous: result.receipt, caseIds: ['independent'] });
  const independent = await runApprovedCases(f.root, 'independent-first', { target: () => f.base.targetEvidence,
    execute: () => ({ ...f.observation, outcome: 'matched' }) });
  assert.equal(independent.session.attempts[0]?.status, 'Pass');
  startCases(f.root, { ...auth, id: 'resumed', target: f.base.targetEvidence, previous: independent.receipt, caseIds: ['dependent'] });
  const interrupted = await runApprovedCases(f.root, 'resumed', { target: () => f.base.targetEvidence, execute: step =>
    ({ ...f.observation, outcome: step.checkpoint.id === 'result' ? 'interrupted' : 'matched' }) });
  assert.equal(interrupted.session.attempts[0]?.status, 'Partial');
  startCases(f.root, { ...auth, id: 'resumed-again', target: f.base.targetEvidence, previous: interrupted.receipt, caseIds: ['dependent'] });
  const checkpoints: string[] = [];
  const resumed = await runApprovedCases(f.root, 'resumed-again', { target: () => f.base.targetEvidence, execute: step => {
    checkpoints.push(step.checkpoint.id);
    return { ...f.observation, outcome: 'matched' };
  } });
  assert.deepEqual(checkpoints, ['precondition', 'result']);
  assert.equal(resumed.session.attempts[0]?.status, 'Pass');
  assert.deepEqual(resumed.session.verifiedPrerequisites?.[0]?.receipt, result.receipt);
});

test('a stale carried prerequisite blocks its dependent but does not block unrelated cases', async () => {
  const f = fixture();
  const cases = [{ ...f.cases[0]!, flowId: 'list', criteria: ['list-rule'] }, f.cases[1]!, f.cases[2]!];
  const auth = f.authorize(cases);
  startCases(f.root, { ...auth, id: 'initial', target: f.base.targetEvidence, caseIds: ['first'] });
  const first = await runApprovedCases(f.root, 'initial', { target: () => f.base.targetEvidence,
    execute: () => ({ ...f.observation, outcome: 'matched' }) });
  startCases(f.root, { ...auth, id: 'partial', target: f.base.targetEvidence, previous: first.receipt, caseIds: ['dependent'] });
  const partial = await runApprovedCases(f.root, 'partial', { target: () => f.base.targetEvidence,
    execute: () => ({ ...f.observation, outcome: 'interrupted' }) });
  f.base.put('other-rule.json', { requirement: 'Changed independently of the dependent flow.' });
  startCases(f.root, { ...auth, id: 'retry', target: f.base.targetEvidence, previous: partial.receipt, caseIds: ['dependent', 'same-flow'] });
  const settled = await runApprovedCases(f.root, 'retry', { target: () => f.base.targetEvidence,
    execute: () => ({ ...f.observation, outcome: 'matched' }) });
  assert.equal(settled.session.verifiedPrerequisites, undefined);
  assert.equal(settled.session.attempts.find(item => item.caseId === 'dependent')?.observations.length, 0);
  assert.equal(settled.session.attempts.find(item => item.caseId === 'same-flow')?.status, 'Pass');
});

test('applied runner state survives repeated interruptions and never dispatches twice on resume', () => {
  for (const actual of ['observed', 'reconciled']) {
    const f = fixture(), first = f.cases[0]!, inputDigest = digest('reviewed runner');
    const auth = f.authorize([{ ...first, checkpoints: [first.checkpoints[0]!,
      { ...first.checkpoints[1]!, runner: { kind: 'postman', inputDigest } },
      { id: 'readback', action: 'Observe the resulting state', expected: 'State reflects the applied action' }] }]);
    const scope = { target: f.base.targetEvidence, caseId: 'first' };
    const checkpoint = { id: 'initial', caseId: scope.caseId, checkpoint: 'result' };
    startCases(f.root, { ...auth, id: checkpoint.id, target: scope.target });
    prepareCheckpoint(f.root, { ...scope, id: checkpoint.id });
    observeCheckpoint(f.root, { ...f.observation, ...checkpoint, checkpoint: 'precondition', outcome: 'matched' });
    prepareCheckpoint(f.root, { ...scope, id: checkpoint.id });
    let calls = 0;
    claimCaseCheckpoint(f.root, checkpoint, [f.definition], f.base.target, { kind: 'postman', id: 'applied', inputDigest }, undefined, () => ++calls);
    const tool = f.base.put('.local/postman/runs/applied.json', { state: 'completed', outcome: 'passed', caseCheckpoint: checkpoint,
      assertions: { total: 1, failed: 0 }, requests: { total: 1, failed: 0 } });
    const independent = f.base.put('effect.json', { applicationEffect: 'applied', runner: 'stopped' });
    if (actual === 'observed') {
      observeCheckpoint(f.root, { ...f.observation, ...checkpoint, outcome: 'matched', evidence: [tool, independent], detail: 'Observed applied' });
      prepareCheckpoint(f.root, { ...scope, id: checkpoint.id });
      observeCheckpoint(f.root, { ...f.observation, ...checkpoint, checkpoint: 'readback', outcome: 'interrupted' });
    } else {
      observeCheckpoint(f.root, { ...f.observation, ...checkpoint, outcome: 'interrupted' });
    }
    let receipt = finishCases(f.root, checkpoint.id).receipt;
    if (actual === 'reconciled') reconcileCaseRunner(f.root, { ...checkpoint, invocationId: 'applied', outcome: 'applied', checkpointOutcome: 'matched',
      source: 'Fixture readback', detail: 'Runner stopped and the approved action applied', evidence: [independent] });
    for (const id of ['resume', 'resume-again']) {
      startCases(f.root, { ...auth, id, target: scope.target, previous: receipt });
      prepareCheckpoint(f.root, { ...scope, id });
      observeCheckpoint(f.root, { ...f.observation, id, caseId: scope.caseId, checkpoint: 'precondition', outcome: 'matched' });
      const next = prepareCheckpoint(f.root, { ...scope, id });
      assert.equal(next.state, 'ready');
      if (next.state !== 'ready') assert.fail('Expected resumed readback');
      assert.equal(next.checkpoint.id, 'readback');
      observeCheckpoint(f.root, { ...f.observation, id, caseId: scope.caseId, checkpoint: 'readback',
        outcome: id === 'resume' ? 'interrupted' : 'matched' });
      receipt = finishCases(f.root, id).receipt;
    }
    assert.equal(calls, 1);
    assert.equal(caseResult(f.root, receipt, 'first', { ...first, target: f.base.target, outcome: 'Pass' }, true).design.id, 'first');
  }
});

test('the standard review table shows planned cases as Not run and executed cases with actual results', async () => {
  const f = fixture();
  const steps = [{ id: 'precondition', action: 'Open the saved routes page', expected: 'Signed in as reviewer; one saved route exists' },
    { id: 'submit', action: 'Choose the saved route and select Deliver', expected: 'Delivery uses the saved route' },
    { id: 'confirm', action: 'Open delivery history', expected: 'History shows the route | with its name' }];
  const described: CaseDefinition[] = [
    { ...f.cases[0]!, scenario: 'Deliver a handoff', testCase: 'Saved route is used', testData: 'Route "R-1"\nAccount qa-01', checkpoints: steps },
    { ...f.cases[3]! },
  ];
  const approval = f.authorize(described, 'table');
  const planned = renderCaseTable(plannedCaseTable(f.root, approval.batch));
  const lines = planned.trim().split('\n');
  assert.equal(lines[0], '| Test ID | Scenario | Test case | Preconditions | Steps to reproduce | Test data | Expected result | Actual result | Status |');
  assert.equal(lines.length, 4);
  assert.equal(lines[2], '| first | Deliver a handoff | Saved route is used | Signed in as reviewer; one saved route exists | ' +
    '1. Choose the saved route and select Deliver<br>2. Open delivery history | Route "R-1"<br>Account qa-01 | ' +
    '1. Delivery uses the saved route<br>2. History shows the route \\| with its name | Not run | Not run |');
  assert.match(lines[3]!, /^\| independent \| reporting-list \| independent-check \| Role and state match \| 1\. Perform reviewed action \|  \| Approved outcome occurs \| Not run \| Not run \|$/);

  startCases(f.root, { ...approval, id: 'table', target: f.base.targetEvidence });
  await runApprovedCases(f.root, 'table', { target: () => f.base.targetEvidence, execute: step => step.caseId === 'first'
    ? { ...f.observation, outcome: step.checkpoint.id === 'confirm' ? 'deviation' : 'matched',
      ...(step.checkpoint.id === 'confirm' ? { actual: 'History shows the default route' } : {}) }
    : { ...f.observation, outcome: step.checkpoint.id === 'precondition' ? 'invalid' : 'matched' } });
  const executed = executedCaseTable(f.root, 'table');
  assert.deepEqual(executed.map(row => row.status), ['Fail', 'Blocked']);
  assert.deepEqual(executed[0]!.actual, [`Matched the expected result (evidence: ${f.observation.evidence[0]!.path})`,
    `History shows the default route (evidence: ${f.observation.evidence[0]!.path})`]);
  assert.match(executed[1]!.actual[0]!, /^Precondition: Test conditions were not valid/);
  assert.throws(() => observeCheckpoint(f.root, { ...f.observation, id: 'table', caseId: 'first', checkpoint: 'confirm', outcome: 'matched', actual: ' ' }), /Actual result/);
  const blank = f.authorize([{ ...f.cases[0]!, scenario: '' }], 'blank-scenario');
  assert.throws(() => plannedCaseTable(f.root, blank.batch), /Scenario/);
});
