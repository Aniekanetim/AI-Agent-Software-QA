import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { boardFiles, boardRoot } from '../board/layout.js';
import { renderCaseTable } from '../execution/table.js';
import { requireText } from '../shared/store.js';
import { adapter, observe, session } from './inspect.js';
import {
  active,
  edit,
  hash,
  keyOf,
  latest,
  message,
  notify,
  now,
  policy,
  read,
  type Action,
  type Change,
  type Check,
  type Config,
  type Plan,
  type State,
  type Task,
} from './model.js';
import { snapshot, token } from './register.js';

export function table(t: Task) {
  if (!t.plan) throw Error('Design still pending.');
  return (
    renderCaseTable(
      t.plan.cases.map((k, i) => {
        const r = t.results.find((r) => r.attempt === t.attempt && r.index === i);
        return {
          testId: t.id + '-' + (i + 1),
          scenario: k.regression ? 'Regression' : 'Change',
          testCase: k.expected,
          preconditions: k.role,
          steps: [k.operation ?? 'Inspect ' + k.route],
          testData: k.route,
          expected: [k.expected],
          actual: r ? [r.actual] : [],
          status: r ? (r.passed ? 'Pass' : 'Fail') : 'Not run',
        };
      }),
    ) +
    '\nWhy these cases — ' +
    t.plan.strategy
  );
}
function ready(s: State, id: string) {
  const c = active(s),
    t = s.board.find((t) => t.id === id),
    x = s.changes.find((x) => x.id === t?.change);
  if (
    !t ||
    !x ||
    x.status !== 'confirmed' ||
    x.decision?.kind !== 'confirm' ||
    !x.revision ||
    !s.baseline ||
    t.basis !== snapshot(s, x)
  )
    throw Error('Current change confirmation required.');
  if (t.pending || ['linked', 'superseded', 'closed', 'defect'].includes(t.status))
    throw Error('Task unavailable.');
  if (t.depends.some((id) => !s.board.some((t) => t.id === id && t.status === 'closed')))
    throw Error('Dependency pending.');
  const scan = latest(s)!;
  const keys = [x.key, ...(c.dependencies?.[x.key] ?? []), ...(t.plan?.cases.map(keyOf) ?? [])];
  if (scan.gaps.some((g) => keys.some((key) => g.startsWith(key + '#'))))
    throw Error('Incomplete inspection of affected workflow.');
  if (keys.some((key) => !scan.observations.some((o) => keyOf(o) === key)))
    throw Error('Incomplete inspection of affected scope.');
  if (
    keys.some(
      (key) => key !== x.key && s.changes.some((z) => z.key === key && ['open', 'deferred'].includes(z.status)),
    )
  )
    throw Error('Dependent change awaits clarification.');
  return { c, t, x, scan };
}
export function design(s: State, id: string, plan: Plan) {
  const { c, t, x } = ready(s, id);
  if (t.plan) throw Error('Preserve the original design.');
  requireText(plan.impact);
  requireText(plan.strategy);
  if (!Array.isArray(plan.cases) || !plan.cases.some((k) => keyOf(k) === x.key && !k.regression))
    throw Error('Cover the confirmed change.');
  for (const k of plan.cases) {
    requireText(k.expected);
    if (
      typeof k.role !== 'string' ||
      typeof k.route !== 'string' ||
      s.known[keyOf(k)]?.role !== k.role ||
      s.known[keyOf(k)]?.route !== k.route
    )
      throw Error('Invalid case target.');
    if (!s.known[keyOf(k)] || !(keyOf(k) === x.key || c.dependencies?.[x.key]?.includes(keyOf(k))))
      throw Error('Outside confirmed scope.');
    if (k.operation !== undefined) {
      requireText(k.operation);
      if (!c.operations?.includes(k.operation)) throw Error('Operation not authorized.');
    } else requireText(k.contains, 'Expected text');
    if (keyOf(k) !== x.key && k.regression !== true) throw Error('Mark regression cases.');
  }
  t.plan = plan;
  t.status = 'ready';
  delete t.blocked;
  t.history.push(message('design', hash(plan)));
  return table(t);
}

function gate(s: State, t: Task, action: Action) {
  const permission = policy(active(s))[action];
  if (permission === 'deny') throw Error('Denied ' + action);
  if (permission === 'review' && t.approvals[action] !== token(s, t, action))
    throw Error('Review required for ' + action);
}

async function runCheck(root: string, c: Config, k: Check, key: string, s: State) {
  if (k.operation !== undefined) {
    if (k.operation==='submit'||!c.operations?.includes(k.operation)) throw Error('Operation disabled.');
    const r = await adapter(c, 'execute', { key, check: k });
    if (typeof r.passed !== 'boolean') throw Error('Missing outcome.');
    requireText(r.reference);
    return { passed: r.passed, actual: r.reference };
  }
  const role = c.roles.find((r) => r.id === k.role)!;
  const context = await session(root, c, role);
  try {
    const { body, observation: o } = await observe(c, role, k.route, context);
    const prior = s.known[keyOf(k)]!;
    const core = (facts: Record<string, string>) =>
      Object.entries(facts).filter(([key]) => !key.startsWith('workflow:'));
    if (o.build !== prior.build || hash(core(o.facts)) !== hash(core(prior.facts)))
      throw Error('Application changed. Inspect again.');
    const passed = o.facts.status !== '404' && body.includes(k.contains!);
    return { passed, actual: (passed ? 'Matched' : 'Not matched') + ' response SHA-256 ' + hash(body) };
  } finally {
    await context?.browser()?.close();
  }
}

function availableTickets(root: string, x: Change) {
  return existsSync(resolve(root, boardRoot))
    ? boardFiles(root)
        .filter((file) => file.text.includes(x.id + '@' + x.scan))
        .map((f) => f.id)
    : [];
}

// Derive simple text checks only from an explicit, confirmed requirement.
// More complex intent belongs to the trusted planning host, never to an inferred baseline.
function textPlan(s: State, x: Change): Plan | undefined {
  const answers = x.conversation.filter((m) => m.kind === 'answer' || m.kind === 'correct');
  if (answers.some((m) => m.kind === 'correct')) return;
  const match = /^(?:the (?:page|screen) )?(?:should|must) (?:display|show|contain) "([^"\n]+)"[.]?$/i.exec(
    answers[0]?.text.trim() ?? '',
  );
  if (
    !match ||
    !/^(none|no exceptions|all (users|members|roles))[.!]?$/i.test(answers[1]?.text.trim() ?? '') ||
    answers.length !== 2
  )
    return;
  const { role, route } = s.known[x.key]!;
  const cases: Check[] = [{ role, route, expected: answers[0]!.text, contains: match[1]! }];
  for (const key of s.config?.dependencies?.[x.key] ?? []) {
    for (const t of s.board.filter(
      (t) => t.status === 'closed' && s.changes.some((z) => z.id === t.change && z.status === 'confirmed'),
    )) {
      for (const k of t.plan?.cases ?? [])
        if (keyOf(k) === key && !k.operation && !k.regression) cases.push({ ...k, regression: true });
    }
    if (!cases.some((k) => keyOf(k) === key)) return;
  }
  return {
    impact: x.key + ' and configured dependencies',
    strategy: 'Check the confirmed text and previously verified dependent text requirements.',
    cases,
  };
}

async function advance(root: string, id: string, guard: () => void) {
  guard();
  const s = read(root),
    epoch = s.epoch;
  const { t, c, x, scan } = ready(s, id);
  const matches = availableTickets(root, x);
  if (matches.length) {
    edit(root, (s) => {
      const { t } = ready(s, id);
      t.status = 'linked';
      t.linked = matches.join(',');
    });
    return false;
  }
  if (!t.plan) {
    const native = textPlan(s, x);
    if (!native && !c.adapterHash) throw Error('Agent design required.');
    const plan =
      native ??
      (await adapter(c, 'plan', {
        change: x,
        dependencies: c.dependencies?.[x.key] ?? [],
        operations: c.operations ?? [],
        observations: scan.observations,
      }));
    guard();
    edit(root, (s) => design(s, id, plan));
    return true;
  }
  const results = t.results.filter((r) => r.attempt === t.attempt);
  const index = results.length,
    k = t.plan.cases[index];
  const failed = results.some((r) => !r.passed);
  const submit = !k && failed && !!c.operations?.includes('submit') && !t.ticket;
  const key = hash([id, t.attempt, index, t.basis, hash(t.plan)]);
  const checks: Action[] = k
    ? [
        'strategy',
        'cases',
        'data',
        'execute',
        ...(k.regression ? ['regression' as const] : []),
        ...(t.attempt > 1 ? ['retest' as const] : []),
      ]
    : ['assessment', ...(submit ? ['submit' as const] : []), ...(failed ? [] : ['close' as const])];
  guard();
  edit(root, (s) => {
    const { t } = ready(s, id);
    for (const action of checks) gate(s, t, action);
    t.status = 'running';
    delete t.blocked;
    if (k?.operation || submit) t.pending = key;
    t.history.push(message('begin', key));
  });
  guard();
  const outcome = k ? await runCheck(root, c, k, key, s) : undefined;
  const response = submit
    ? await adapter(c, 'submit', { key, task: id, change: x.id, report: table(t) })
    : undefined;
  if (submit) requireText(response?.reference);
  edit(root, (s) => {
    const target = s.board.find((task) => task.id === id)!;
    target.history.push(message('outcome', key));
    delete target.pending;
    if (outcome) target.results.push({ ...outcome, attempt: t.attempt, index, at: now(), scan: scan.id });
    if (submit) target.ticket = response.reference;
    if (target.status !== 'running' || s.epoch !== epoch || s.mode !== 'active') return;
    if (!k) {
      target.status = failed ? 'defect' : 'closed';
      target.history.push(message('assessment', table(target)));
      notify(s, id + ' ' + target.status + ' — review the recorded assessment.');
    }
  });
  return !!k;
}

export async function work(root: string, guard: () => void) {
  const queue = read(root).board.sort((a, b) => b.priority - a.priority);
  for (const task of queue) {
    if (task.pending || ['linked', 'closed', 'superseded', 'defect'].includes(task.status)) continue;
    try {
      while (await advance(root, task.id, guard)) guard();
    } catch (error) {
      guard();
      edit(root, (s) => {
        const t = s.board.find((t) => t.id === task.id)!;
        if (['superseded', 'closed', 'linked'].includes(t.status)) return;
        const detail = error instanceof Error ? error.message : '';
        const reason = t.pending
          ? 'Uncertain external outcome. Reconcile before continuing.'
          : /^(Review required for |Denied |Dependency pending|Agent design required|Application changed|Incomplete inspection|Dependent change|Current change confirmation)/.test(
                detail,
              )
            ? detail
            : 'Execution unavailable. Inspect the trusted runner.';
        if (t.blocked !== reason) {
          t.status = 'blocked';
          t.blocked = reason;
          t.history.push(message('blocked', reason));
          notify(s, t.id + ' ' + reason);
        }
      });
    }
  }
}
