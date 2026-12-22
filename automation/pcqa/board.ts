import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { boardFiles, boardRoot } from '../board/layout.js';
import { renderCaseTable } from '../execution/table.js';
import { requireText } from '../shared/store.js';
import { verificationBasis, related, priority, matches as matchTickets } from './knowledge.js';
import { boundaryPlan, propose, diagnose } from './reasoning.js';
import { assertion } from './journey.js';
import { send } from './integrations.js';
import { adapter, observe, session, journey } from './inspect.js';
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
  operationActions,
  read,
  type Action,
  type Change,
  type Check,
  type Config,
  type Plan,
  type State,
  type Task,
} from './model.js';
import { evidenceKey, snapshot, token } from './register.js';

export function table(t: Task) {
  if (!t.plan) throw Error('Design still pending.');
  return (
    renderCaseTable(
      t.plan.cases.map((k, i) => {
        const r = t.results.find((r) => r.attempt === t.attempt && r.index === i);
        return {
          testId: t.id + '-' + (i + 1),
          scenario: k.technique ?? (k.regression ? 'Regression' : 'Change'),
          testCase: k.expected,
          preconditions: k.role,
          steps: [k.operation ?? 'Inspect ' + k.route],
          testData: k.route + ' ' + JSON.stringify(k.data ?? {}),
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
  if (
    !x.requirements ||
    x.evidence !== evidenceKey(scan) ||
    scan.gaps.some((g) => /^(board|map|source|context):/.test(g))
  )
    throw Error('Incomplete inspection of linked evidence.');
  const keys = [x.key, ...related(s, x.key), ...(t.plan?.cases.map(keyOf) ?? [])];
  if (scan.gaps.some((g) => keys.some((key) => g.startsWith(key + '#'))))
    throw Error('Incomplete inspection of affected workflow.');
  if (keys.some((key) => !scan.observations.some((o) => keyOf(o) === key)))
    throw Error('Incomplete inspection of affected scope.');
  if (
    keys.some(
      (key) =>
        key !== x.key && s.changes.some((z) => z.key === key && ['open', 'deferred'].includes(z.status)),
    )
  )
    throw Error('Dependent change awaits clarification.');
  return { c, t, x, scan };
}
export function design(s: State, id: string, plan: Plan) {
  const { c, t, x } = ready(s, id);
  if (t.plan) throw Error('Preserve the original design.');
  planningGate(s, t);
  requireText(plan.impact);
  requireText(plan.strategy);
  if (!Array.isArray(plan.cases) || !plan.cases.some((k) => keyOf(k) === x.key && !k.regression))
    throw Error('Cover the confirmed change.');
  const display =
    x.requirements
      ?.map((text) => /\b(?:must|should) (?:display|show) "([^"]+)"/i.exec(text)?.[1])
      .filter(Boolean) ?? [];
  if (
    display.some(
      (value) =>
        !plan.cases.some(
          (k) =>
            !k.regression &&
            keyOf(k) === x.key &&
            k.assertion?.kind === 'rendered' &&
            k.assertion.value === value,
        ),
    )
  )
    throw Error('Agent design required. Confirmed display text needs a rendered assertion.');
  for (const k of plan.cases) {
    requireText(k.expected);
    if (
      typeof k.role !== 'string' ||
      typeof k.route !== 'string' ||
      s.known[keyOf(k)]?.role !== k.role ||
      s.known[keyOf(k)]?.route !== k.route
    )
      throw Error('Invalid case target.');
    if (!s.known[keyOf(k)] || !(keyOf(k) === x.key || related(s, x.key).includes(keyOf(k))))
      throw Error('Outside confirmed scope.');
    if (k.assertion) {
      const a = k.assertion;
      if (!['text', 'status', 'visible', 'enabled', 'rendered', 'json', 'absent'].includes(a.kind))
        throw Error('Unknown assertion.');
      requireText(a.value);
      if (a.kind === 'json') {
        requireText(a.path);
        JSON.parse(a.value);
      }
      if (['visible', 'enabled'].includes(a.kind) && !c.profiles?.[k.operation ?? '']?.steps)
        throw Error('Select an approved browser journey.');
    }
    if (
      /\b(must|should) (show|display)\b/i.test(k.expected) &&
      !['rendered', 'visible', 'enabled'].includes(k.assertion?.kind ?? '')
    )
      throw Error('Agent design required. Use browser evidence for display.');
    if (
      k.assertion?.kind === 'rendered' &&
      (!c.browser || (k.operation && !c.profiles?.[k.operation]?.steps))
    )
      throw Error('Incomplete inspection. Browser rendering required.');
    if (k.operation !== undefined) {
      requireText(k.operation);
      if (!c.operations?.includes(k.operation)) throw Error('Operation not authorized.');
      if (k.operation === 'submit' || k.operation === 'update') throw Error('Reserved operation.');
      const p = c.profiles?.[k.operation];
      if (p && (keyOf(k) !== keyOf(p) || (!k.assertion && !k.contains)))
        throw Error('Bind an assertion to the approved target.');
      if (
        p &&
        Object.keys(k.data ?? {}).some(
          (name) => !p.fields?.includes(name) || typeof k.data![name] !== 'string',
        )
      )
        throw Error('Unexpected input data.');
    } else if (!k.assertion) requireText(k.contains, 'Expected text');
    if (keyOf(k) !== x.key && k.regression !== true) throw Error('Mark regression cases.');
  }
  if (related(s, x.key).some((key) => !plan.cases.some((k) => keyOf(k) === key && k.regression)))
    throw Error('Cover each affected dependency.');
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

function planningGate(s: State, t: Task) {
  for (const a of ['strategy', 'cases', 'data'] as const) gate(s, t, a);
}
async function runCheck(root: string, c: Config, k: Check, key: string, s: State, guard: () => void) {
  if (k.operation !== undefined) {
    if (k.operation === 'submit' || !c.operations?.includes(k.operation)) throw Error('Operation disabled.');
    const p = c.profiles?.[k.operation];
    if (p) {
      if (s.known[keyOf(k)]!.build) {
        const role = c.roles.find((r) => r.id === k.role)!;
        const ctx = await session(root, c, role);
        try {
          const fresh = await observe(c, role, k.route, ctx, guard);
          if (fresh.observation.build !== s.known[keyOf(k)]!.build)
            throw Error('Application changed. Inspect again.');
        } finally {
          await ctx?.browser()?.close();
        }
      }
      const r = await journey(root, c, p, k, key, guard);
      return { passed: r.passed, actual: r.reference };
    }
    const r = await adapter(c, 'execute', { key, check: k });
    if (typeof r.passed !== 'boolean') throw Error('Missing outcome.');
    requireText(r.reference);
    return { passed: r.passed, actual: r.reference };
  }
  const role = c.roles.find((r) => r.id === k.role)!;
  const context = await session(root, c, role);
  try {
    const { body, displayed, observation: o } = await observe(c, role, k.route, context, guard);
    const prior = s.known[keyOf(k)]!;
    const core = (facts: Record<string, string>) =>
      Object.entries(facts).filter(([key]) => !key.startsWith('workflow:'));
    if (o.build !== prior.build || hash(core(o.facts)) !== hash(core(prior.facts)))
      throw Error('Application changed. Inspect again.');
    const passed = assertion(k, Number(o.facts.status), body, false, displayed);
    return {
      passed,
      actual: (passed ? 'Matched' : 'Not matched') + ' response SHA-256 ' + hash([body, displayed]),
    };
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
  const answers = x.requirements ?? [];
  const match = /^(?:the (?:page|screen) )?(?:should|must) (?:display|show|contain) "([^"\n]+)"[.]?$/i.exec(
    answers[0]?.trim() ?? '',
  );
  if (
    !match ||
    !/^(none|no exceptions|all (users|members|roles))[.!]?$/i.test(answers[1]?.trim() ?? '') ||
    answers.length !== 2
  )
    return;
  const { role, route } = s.known[x.key]!;
  const cases: Check[] = [
    {
      role,
      route,
      expected: answers[0]!,
      assertion: { kind: /\bcontain /i.test(answers[0]!) ? 'text' : 'rendered', value: match[1]! },
    },
  ];
  for (const key of related(s, x.key)) {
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

async function advance(root: string, id: string, guard: () => void, capacity: { remaining: number }) {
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
  if (s.runs.at(-1)?.tickets?.length) {
    const candidates = matchTickets([x.key, x.detail, ...(x.requirements ?? [])].join(' '), scan).filter(
      (id) => id !== t.ticket && !x.suggested?.includes(id),
    );
    if (candidates.length) throw Error('Review required for new ticket matches ' + candidates.join(', '));
  }
  if (!t.plan) {
    planningGate(s, t);
    const native = c.model ? await propose(s, x) : (boundaryPlan(s, x) ?? textPlan(s, x));
    if (!native && !c.adapterHash) throw Error('Agent design required.');
    const plan =
      native ??
      (await adapter(c, 'plan', {
        change: { ...x, conversation: undefined, priorReviews: undefined },
        dependencies: related(s, x.key),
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
  if (k && capacity.remaining <= 0) return false;
  const failed = results.some((r) => !r.passed);
  const update =
    !k && !!t.ticket && t.attempt > 1 && t.synced !== t.attempt && !!c.operations?.includes('update');
  const profile = c.profiles?.[k?.operation ?? ''];
  const submit = !k && failed && !!c.operations?.includes('submit') && !t.ticket;
  const key = hash([id, t.attempt, index, t.basis, hash(t.plan)]);
  const checks: Action[] = k
    ? [
        'strategy',
        'cases',
        'data',
        'execute',
        ...(k.operation ? operationActions(profile?.permission ?? 'write') : []),
        ...(k.regression ? ['regression' as const] : []),
        ...(t.attempt > 1 ? ['retest' as const] : []),
      ]
    : [
        'assessment',
        ...(update ? ['update' as const] : []),
        ...(submit ? ['submit' as const] : []),
        ...(failed ? [] : ['close' as const]),
      ];
  guard();
  edit(root, (s) => {
    const { t } = ready(s, id);
    for (const action of checks) gate(s, t, action);
    t.status = 'running';
    delete t.blocked;
    if ((k?.operation && profile?.permission !== 'read') || submit || update) t.pending = key;
    t.history.push(message('begin', key));
  });
  guard();
  if (k) capacity.remaining--;
  const outcome = k ? await runCheck(root, c, k, key, s, guard) : undefined;
  const investigation = !k && failed ? await diagnose(s, t.id) : undefined;
  guard();
  const destination = c.destinations?.[c.defectDestination ?? ''];
  const report = !k
    ? table(t) + '\n' + (investigation ?? 'All executed checks passed. Release decision reserved for QA.')
    : '';
  const response =
    submit || update
      ? destination
        ? await send(destination, report, key, update ? t.ticket : undefined)
        : await adapter(c, update ? 'update' : 'submit', {
            key,
            task: id,
            change: x.id,
            report,
            ticket: t.ticket,
          })
      : undefined;
  if (submit || update) requireText(response?.reference);
  edit(root, (s) => {
    const target = s.board.find((task) => task.id === id)!;
    target.history.push(message('outcome', key));
    delete target.pending;
    if (outcome) target.results.push({ ...outcome, attempt: t.attempt, index, at: now(), scan: scan.id });
    if (submit) target.ticket = response.reference;
    if (update) {
      target.synced = t.attempt;
      target.history.push(message('external-update', response.reference));
    }
    if (investigation) {
      target.investigation = investigation;
      target.history.push(message('investigation', investigation));
    }
    if (target.status !== 'running' || s.epoch !== epoch || s.mode !== 'active') return;
    if (!k) {
      if (!failed)
        target.verified = {
          build: s.known[x.key]!.build,
          at: now(),
          basis: verificationBasis(s, x.key),
          scan: scan.id,
        };
      target.status = failed ? 'defect' : 'closed';
      target.history.push(message('assessment', table(target)));
      notify(s, id + ' ' + target.status + ' — review the recorded assessment.');
    }
  });
  return !!k;
}

export async function work(root: string, guard: () => void) {
  const state = read(root);
  const rank = (t: Task) =>
    t.priorityOverride ??
    priority(
      state,
      state.changes.find((x) => x.id === t.change)!,
    );
  const capacity = { remaining: state.config?.checksPerRun ?? Infinity };
  const remaining = (t: Task) =>
    (t.plan?.cases.length ?? 1) - t.results.filter((r) => r.attempt === t.attempt).length;
  const queue = state.board.sort((a, b) => rank(b) - rank(a) || remaining(a) - remaining(b));
  for (const task of queue) {
    if (task.pending || ['linked', 'closed', 'superseded', 'defect'].includes(task.status)) continue;
    try {
      if (capacity.remaining <= 0 && (!task.plan || remaining(task) > 0)) continue;
      while (await advance(root, task.id, guard, capacity)) guard();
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
