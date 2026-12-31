import { assertions, trace } from './criteria.js';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { boardFiles, boardRoot } from '../board/layout.js';
import { renderCaseTable } from '../execution/table.js';
import { digest, requireText } from '../shared/store.js';
import {
  inventory,
  operationKey,
  currentVerification,
  eligibleTicket,
  executionKey,
  verificationBasis,
  related,
  priority,
  matches as matchTickets,
} from './knowledge.js';
import { ticketReview, boundaryPlan, propose, diagnose } from './reasoning.js';
import { bound, positionKey, assertion } from './journey.js';
import { gather, send } from './integrations.js';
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
  effect,
  operationActions,
  read,
  type Action,
  type Change,
  type Check,
  type Config,
  type Plan,
  type Scan,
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
    s.refreshRequired ||
    (x.criteria?.some((r) => r.operation) && t.operationKey !== operationKey(c, x)) ||
    (t.plan && t.execution !== executionKey(c)) ||
    t.basis !== snapshot(s, x)
  )
    throw Error('Current change confirmation required.');
  if (t.linkLost) throw Error('Review required for missing linked work. Link or confirm distinct.');
  if (t.pending || ['linked', 'superseded', 'closed', 'defect'].includes(t.status))
    throw Error('Task unavailable.');
  if (t.depends.some((id) => !currentVerification(s, id))) throw Error('Dependency pending.');
  const scan = latest(s)!;
  if (
    !x.requirements ||
    x.evidence !== evidenceKey(scan) ||
    scan.gaps.some((g) => /^(board|map|source|context|scope):/.test(g))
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
  trace(x, plan, boundaryPlan(s, x));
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
    const tests = assertions(k);
    if (!k.regression) {
      delete k.bindings;
      // Bind to what QA reviewed, even when planning starts several scans later.
      const anchors =
        s.runs.find((run) => run.id === x.scan)?.observations.find((o) => keyOf(o) === x.key)?.anchors ?? {};
      const content =
        x.criteria?.filter(
          (rule) =>
            rule.assertion &&
            (['text', 'rendered'].includes(rule.assertion.kind) ||
              (rule.assertion.kind === 'not-rendered' && rule.assertion.comparison)),
        ) ?? [];
      if (
        anchors[x.facet] &&
        (!k.operation ||
          (c.profiles?.[k.operation]?.permission === 'read' && !c.profiles[k.operation]!.steps))
      ) {
        for (const [i, rule] of content.entries()) {
          if (!k.criteria?.includes(rule.id)) continue;
          const { kind, value } = rule.assertion!;
          const candidates = Object.keys(anchors).filter((id) => anchors[id] === digest(value));
          const facet = i > 0 && candidates.length === 1 ? candidates[0]! : x.facet;
          (k.bindings ??= []).push({ facet, value, kind, position: positionKey(anchors, facet) });
        }
      }
    }
    if (
      !Array.isArray(tests) ||
      !tests.length ||
      [k.assertions, k.assertion, k.contains].filter((v) => v !== undefined).length !== 1 ||
      tests.filter((a) => ['visible', 'enabled'].includes(a.kind)).length > 1 ||
      tests.filter((a) => a.kind === 'status').length > 1
    )
      throw Error('Supply one unambiguous assertion list.');
    for (const a of tests) {
      if (a.kind === 'status' && !/^[1-5]\d{2}$/.test(a.value)) throw Error('Invalid HTTP status.');
      if (
        !['text', 'status', 'visible', 'enabled', 'rendered', 'not-rendered', 'json', 'absent'].includes(
          a.kind,
        )
      )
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
      !tests.some((a) => ['rendered', 'visible', 'enabled'].includes(a.kind))
    )
      throw Error('Agent design required. Use browser evidence for display.');
    if (
      tests.some((a) => a.kind === 'rendered' || a.kind === 'not-rendered') &&
      (!c.browser || (k.operation && !c.profiles?.[k.operation]?.steps))
    )
      throw Error('Incomplete inspection. Browser rendering required.');
    if (k.operation !== undefined) {
      requireText(k.operation);
      if (!c.operations?.includes(k.operation)) throw Error('Operation not authorized.');
      if (k.operation === 'submit' || k.operation === 'update') throw Error('Reserved operation.');
      const p = c.profiles?.[k.operation];
      if (p && keyOf(k) !== keyOf(p)) throw Error('Bind an assertion to the approved target.');
      if (
        p &&
        Object.keys(k.data ?? {}).some(
          (name) => !p.fields?.includes(name) || typeof k.data![name] !== 'string',
        )
      )
        throw Error('Unexpected input data.');
    }
    if (keyOf(k) !== x.key && k.regression !== true) throw Error('Mark regression cases.');
  }
  if (related(s, x.key).some((key) => !plan.cases.some((k) => keyOf(k) === key && k.regression)))
    throw Error('Cover each affected dependency.');
  t.plan = plan;
  t.execution = executionKey(c);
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
      const verify = async (after: boolean) => {
        const role = c.roles.find((r) => r.id === k.role)!;
        const ctx = await session(root, c, role);
        try {
          const fresh = await observe(c, role, k.route, ctx, guard);
          const previous = s.known[keyOf(k)]!;
          const same = Object.entries(previous.facts).every(
            ([name, value]) => name.startsWith('workflow:') || fresh.observation.facts[name] === value,
          );
          if (
            fresh.gaps.length ||
            ((!after || p.permission === 'read') && !same) ||
            fresh.observation.build !== previous.build
          )
            throw Error('Application changed. Inspect again.');
          return bound(k, fresh.targets);
        } finally {
          await ctx?.browser()?.close();
        }
      };
      await verify(false);
      const r = await journey(root, c, p, k, key, guard);
      const build = s.known[keyOf(k)]!.build;
      if (r.builds.some((b) => b !== build) || (build && !r.builds.length)) {
        edit(root, (state) => {
          const task = state.board.find((t) => t.pending === key);
          task?.history.push(
            message(
              'operation-build-mismatch',
              JSON.stringify({ expected: build, observed: r.builds, reference: r.reference }),
            ),
          );
        });
        throw Error('Application changed. Operation build mismatch.');
      }
      guard();
      const matched = await verify(true);
      return {
        passed: r.passed && matched,
        actual: r.reference + (matched ? '' : ' — changed component did not match'),
      };
    }
    const r = await adapter(c, 'execute', { key, check: k });
    if (typeof r.passed !== 'boolean') throw Error('Missing outcome.');
    requireText(r.reference);
    return { passed: r.passed, actual: r.reference };
  }
  const role = c.roles.find((r) => r.id === k.role)!;
  const context = await session(root, c, role);
  try {
    const {
      body,
      displayed,
      allDisplayed,
      targets,
      observation: o,
    } = await observe(c, role, k.route, context, guard);
    const prior = s.known[keyOf(k)]!;
    const core = (facts: Record<string, string>) =>
      Object.entries(facts).filter(([key]) => !key.startsWith('workflow:'));
    if (o.build !== prior.build || hash(core(o.facts)) !== hash(core(prior.facts)))
      throw Error('Application changed. Inspect again.');
    const passed = assertion(k, Number(o.facts.status), body, false, displayed, allDisplayed, targets);
    return {
      passed,
      actual:
        (passed ? 'Matched' : 'Not matched') + ' response SHA-256 ' + hash([body, displayed, allDisplayed]),
    };
  } finally {
    await context?.browser()?.close();
  }
}

function availableTickets(root: string, x: Change) {
  return existsSync(resolve(root, boardRoot))
    ? boardFiles(root)
        .filter(
          (file) =>
            eligibleTicket(file.status) &&
            ['Ready for QA', 'Retest'].includes(file.status) &&
            file.text.split(/[^a-zA-Z0-9_@-]+/).includes(x.id + '@' + x.scan),
        )
        .map((f) => f.id)
    : [];
}

// Derive simple text checks only from an explicit, confirmed requirement.
// More complex intent belongs to the trusted planning host, never to an inferred baseline.
function textPlan(s: State, x: Change): Plan | undefined {
  const rules = x.criteria?.filter((r) => r.assertion) ?? [];
  if (!rules.length || x.criteria?.some((r) => !r.assertion && r.disposition !== 'context')) return;
  const operations = new Set(rules.map((r) => r.operation));
  const { role, route } = s.known[x.key]!;
  const cases: Check[] = [...operations].map((operation) => {
    const group = rules.filter((rule) => rule.operation === operation);
    return {
      role,
      route,
      operation,
      expected: [...new Set(group.map((r) => r.text))].join('; '),
      criteria: group.map((r) => r.id),
      ...(group.length === 1
        ? { assertion: group[0]!.assertion }
        : { assertions: group.map((r) => r.assertion!) }),
    };
  });
  for (const key of related(s, x.key)) {
    for (const t of s.board.filter(
      (t) =>
        currentVerification(s, t.id) && s.changes.some((z) => z.id === t.change && z.status === 'confirmed'),
    )) {
      for (const k of t.plan?.cases ?? [])
        if (keyOf(k) === key && !k.operation && !k.regression)
          cases.push({ ...k, criteria: undefined, regression: true });
    }
    if (!cases.some((k) => keyOf(k) === key)) return;
  }
  return {
    impact: x.key + ' and configured dependencies',
    strategy: 'Check the confirmed outcome and the verified dependent expectations.',
    cases,
  };
}

async function reconcileCandidates(
  root: string,
  c: Config,
  x: Change,
  t: Task,
  scan: Scan,
  guard: () => void,
) {
  const tickets = scan.tickets ?? [];
  const revision = hash([t.id, t.basis, tickets]);
  if (!tickets.length || revision === t.distinctTickets) return;
  const terms = matchTickets([x.key, x.detail, ...(x.requirements ?? [])].join(' '), scan);
  const changed = c.model?.matchTickets === true && x.ticketSnapshot !== hash(tickets);
  const semantic = changed ? await ticketReview(c, x, tickets) : [];
  guard();
  const ids = [...new Set([...terms, ...semantic])].filter(
    (id) => id !== t.ticket && !x.suggested?.includes(id),
  );
  if (ids.length) {
    edit(root, (state) => {
      ready(state, t.id).t.ticketReview = { ids, revision };
    });
    throw Error('Review required for new ticket matches ' + ids.join(', '));
  }
  if (changed || t.ticketReview)
    edit(root, (state) => {
      const current = ready(state, t.id);
      delete current.t.ticketReview;
      current.x.ticketSnapshot = hash(tickets);
    });
}

async function advance(root: string, id: string, guard: () => void, capacity: { remaining: number }) {
  guard();
  const s = read(root),
    epoch = s.epoch;
  const { t, c, x, scan } = ready(s, id);
  // A pending design can predate an upgrade. Validate it again before using its results.
  if (t.plan) trace(x, t.plan, boundaryPlan(s, x));
  const matches = availableTickets(root, x);
  if (matches.length) {
    edit(root, (s) => {
      const { t } = ready(s, id);
      t.status = 'linked';
      t.linked = matches.join(',');
      t.linkedIds = matches;
    });
    return false;
  }
  await reconcileCandidates(root, c, x, t, scan, guard);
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
  const evidenceBasis = verificationBasis(s, x.key, t.plan);
  if (results.some((r, i) => r.index !== i || r.basis !== evidenceBasis))
    throw Error('Application changed. Restart this attempt.');
  const index = results.length,
    k = t.plan.cases[index];
  if (k && capacity.remaining <= 0) return false;
  const failed = results.some((r) => !r.passed);
  const update =
    !k && !!t.ticket && t.attempt > 1 && t.synced !== t.attempt && !!c.operations?.includes('update');
  const profile = c.profiles?.[k?.operation ?? ''];
  const write = k?.operation && profile?.permission !== 'read' ? effect(c, k) : undefined;
  const repeatedWrite =
    write && (s.writes?.[write] || t.results.some((r) => r.index === index && r.attempt < t.attempt));
  const submit = !k && failed && !!c.operations?.includes('submit') && !t.ticket;
  if (submit) {
    // Board contents may change during the execution of a long plan.
    const fresh: Scan = { ...scan, gaps: [], sources: [], tickets: [], inputs: [] };
    await inventory(root, c, fresh);
    await gather({ ...c, feeds: c.feeds?.filter((f) => f.kind === 'github') }, fresh, guard);
    guard();
    if (fresh.gaps.length) throw Error('Incomplete inspection before defect submission.');
    await reconcileCandidates(root, c, x, t, fresh, guard);
  }
  const key = hash([id, t.attempt, index, t.basis, hash(t.plan)]);
  const checks: Action[] = k
    ? [
        'strategy',
        'cases',
        'data',
        'execute',
        ...(k.operation ? operationActions(profile?.permission ?? 'write') : []),
        ...(repeatedWrite ? ['replay' as const] : []),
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
    if (write) {
      (s.writes ??= {})[write] = key;
      delete t.approvals.replay;
    }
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
    if (outcome)
      target.results.push({
        ...outcome,
        basis: evidenceBasis,
        attempt: t.attempt,
        index,
        at: now(),
        scan: scan.id,
      });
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
      if (
        !target.plan ||
        target.plan.cases.length !== results.length ||
        verificationBasis(s, x.key, target.plan) !== evidenceBasis ||
        target.depends.some((id) => !currentVerification(s, id))
      )
        throw Error('Application changed. Recheck evidence.');
      if (!failed)
        target.verified = {
          build: s.known[x.key]!.build,
          at: now(),
          basis: verificationBasis(s, x.key, target.plan),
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
  const deadline = Date.now() + (state.config?.workMinutes ?? Infinity) * 60000;
  const capacity = { remaining: state.config?.checksPerRun ?? Infinity };
  const remaining = (t: Task) =>
    (t.plan?.cases.length ?? 1) - t.results.filter((r) => r.attempt === t.attempt).length;
  // A high priority dependent lends its priority to its prerequisite.
  const ranks = new Map(state.board.map((t) => [t.id, rank(t)]));
  for (const task of [...state.board].reverse()) {
    if (['linked', 'closed', 'superseded', 'defect'].includes(task.status)) continue;
    for (const dep of task.depends) ranks.set(dep, Math.max(ranks.get(dep) ?? 0, ranks.get(task.id)!));
  }
  const queue = state.board.sort(
    (a, b) => ranks.get(b.id)! - ranks.get(a.id)! || remaining(a) - remaining(b),
  );
  const ordered: Task[] = [];
  const seen = new Set<string>();
  const enqueue = (task: Task) => {
    if (seen.has(task.id)) return;
    seen.add(task.id);
    for (const id of task.depends) {
      const prerequisite = state.board.find((t) => t.id === id);
      if (prerequisite) enqueue(prerequisite);
    }
    ordered.push(task);
  };
  queue.forEach(enqueue);
  for (const task of ordered) {
    if (Date.now() >= deadline) break;
    if (task.pending || ['linked', 'closed', 'superseded', 'defect'].includes(task.status)) continue;
    try {
      if (capacity.remaining <= 0 && (!task.plan || remaining(task) > 0)) continue;
      while (Date.now() < deadline && (await advance(root, task.id, guard, capacity))) guard();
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
