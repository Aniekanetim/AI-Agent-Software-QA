import { readFileSync, existsSync } from 'node:fs';
import { validateFlowMap, type FlowMapSnapshot } from '../flow-map/flow-map.js';
import { boardFiles, boardRoot } from '../board/layout.js';
import { activeSource } from '../task-source/config.js';
import { readBoard } from '../task-source/provider.js';
import { assertNonsecret, contained, readInput } from '../shared/store.js';
import {
  allowed,
  hash,
  keyOf,
  latest,
  type Plan,
  type Config,
  type State,
  type Scan,
  type Change,
} from './model.js';

export function clean(value: string, limit = 800) {
  const text = value
    .replace(/\s+/g, ' ')
    .replace(/\b(?:token|password|key|secret|session|cookie|authorization)\s*[:=]\s*[^ ]+/gi, '[redacted]')
    .replace(/\S+@\S+\.\S+/g, '[email]')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[identifier]')
    .slice(0, limit);
  assertNonsecret(text);
  return text;
}
export function addInput(scan: Scan, source: string, value: string) {
  const text = clean(value, 64001);
  if (text.length > 64000) scan.gaps.push('source:' + source + ' (provide a narrower selection)');
  scan.inputs!.push(text.slice(0, 64000));
}
export const eligibleTicket = (status: string) => !['Canceled', 'Tested-Ok'].includes(status);
export async function inventory(root: string, c: Config, scan: Scan) {
  const keys = new Set(c.roles.flatMap((r) => r.routes.map((route) => r.id + ':' + route)));
  scan.graph = {};
  scan.reverse = {};
  scan.tickets = [];
  scan.inputs = [];
  if (c.flow)
    try {
      const map = readInput<FlowMapSnapshot>(root, c.flow.path);
      const assessment = validateFlowMap(root, map);
      scan.map = hash(map);
      if (assessment.status === 'needsReview') scan.gaps.push('map:review');
      const bindings = c.flow.bindings;
      for (const f of map.features.filter((f) => f.state === 'active')) {
        const mapped = bindings[f.id] ?? [];
        if (!mapped.length) scan.gaps.push('unmapped:' + f.id);
        for (const key of mapped) {
          const i = key.indexOf(':');
          if (!c.roles.some((r) => r.id === key.slice(0, i)) || !allowed(c, key.slice(i + 1)))
            throw Error('Unbound route');
          keys.add(key);
        }
        scan.sources.push('Feature ' + f.id + ' ' + clean(f.name) + ' ' + mapped.join(', '));
      }
      // Only inventory relationships here. Compute affected scope after confirmation.
      for (const edge of map.relationships.filter((e) => e.state !== 'retired'))
        for (const a of bindings[edge.from] ?? [])
          for (const b of bindings[edge.to] ?? []) {
            (scan.graph[a] ??= []).push(b);
            (scan.reverse[b] ??= []).push(a);
          }
    } catch {
      scan.gaps.push('map:invalid');
    }
  for (const key of new Set(
    Object.entries(c.dependencies ?? {}).flatMap(([source, targets]) => [source, ...targets]),
  )) {
    if (keys.has(key)) continue;
    const i = key.indexOf(':'),
      route = key.slice(i + 1);
    if (
      i > 0 &&
      c.roles.some((r) => r.id === key.slice(0, i)) &&
      route.startsWith('/') &&
      !route.startsWith('//') &&
      allowed(c, route) &&
      (c.linksUnder ?? ['/']).some((prefix) => route.split('?')[0]!.startsWith(prefix))
    )
      keys.add(key);
    else scan.gaps.push('dependency:' + key);
  }
  scan.expected = [...keys];
  for (const file of c.context ?? [])
    try {
      if (
        !/^(Project Context|Product Discovery\/Project Context|QA Process Context|Application Flow Map)\/.+\.md$/i.test(
          file,
        )
      )
        throw Error('Select context Markdown.');
      const text = readFileSync(contained(root, file), 'utf8');
      scan.sources.push(file + ' ' + hash(text));
      addInput(scan, file, text);
    } catch {
      scan.gaps.push('context:' + file);
    }
  if (existsSync(contained(root, boardRoot)))
    try {
      for (const f of boardFiles(root))
        if (eligibleTicket(f.status)) scan.tickets.push({ id: f.id, title: clean(f.text.split('\n')[0]!) });
    } catch {
      scan.gaps.push('board:local');
    }
  if (c.boardSource)
    try {
      const choice = activeSource(root).value.choice;
      if (choice.kind !== 'live') throw Error('Select a live board.');
      const result = await readBoard(choice.board);
      for (const t of result.tickets.filter((t) => !t.closed))
        scan.tickets.push({ id: t.url, title: clean(t.title) });
    } catch {
      scan.gaps.push('board:live');
    }
}
export function related(s: State, key: string) {
  const seen = new Set<string>();
  for (const graph of [latest(s)?.graph ?? {}, latest(s)?.reverse ?? {}]) {
    const queue = new Set([key]);
    for (const current of queue)
      for (const item of [...(graph[current] ?? []), ...(s.config?.dependencies?.[current] ?? [])]) {
        queue.add(item);
        seen.add(item);
      }
  }
  seen.delete(key);
  return [...seen].sort();
}
export function matches(text: string, scan: Scan) {
  const roots: Record<string, string> = {
    withdrawal: 'withdraw',
    withdrawals: 'withdraw',
    cashout: 'withdraw',
    payout: 'withdraw',
    signin: 'login',
    authentication: 'login',
    refunds: 'refund',
    reimbursement: 'refund',
    checkout: 'payment',
    payments: 'payment',
    customers: 'customer',
    balances: 'balance',
  };
  const tokens = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .replace(/\b(sign in|log in)\b/g, 'login')
        .replace(/\bcash out\b/g, 'cashout')
        .match(/[a-z0-9]{4,}/g)
        ?.map((w) => (Object.hasOwn(roots, w) ? roots[w]! : w.replace(/s$/, '')))

        ?.filter(
          (w) =>
            ![
              'that',
              'this',
              'from',
              'with',
              'should',
              'page',
              'button',
              'user',
              'allow',
              'customer',
              'must',
              'what',
              'change',
              'show',
              'have',
              'when',
            ].includes(w),
        ),
    );
  const words = tokens(text);
  return (scan.tickets ?? [])
    .filter((ticket) => {
      const title = tokens(ticket.title);
      const common = [...title].filter((w) => words.has(w)).length;
      return text.split(/[\s,;]+/).includes(ticket.id) || (common >= 2 && common >= title.size * 0.5);
    })
    .map((t) => t.id);
}
export function priority(s: State, x: Change) {
  const weights = s.config?.risks?.[x.key],
    summary = x.summary ?? '';
  const previous = s.board.filter(
    (t) =>
      t.results.some((r) => !r.passed && inScope(s, r.scan)) &&
      s.changes.some((z) => z.id === t.change && z.key === x.key),
  ).length;
  return Math.max(
    1,
    Math.min(
      100,
      (x.after === '404' ? 45 : 12) +
        related(s, x.key).length * 4 +
        previous * 4 +
        (/permission|security|auth|payment|money|balance|financial|withdraw/i.test(summary) ? 22 : 0) +
        (/urgent|critical|release blocker/i.test(summary) ? 15 : 0) +
        (s.known[x.key]?.facts.latency === 'slow' ? 8 : 0) +
        (weights ? weights.criticality * 2 + weights.users + weights.urgency * 2 - weights.effort : 0),
    ),
  );
}
export function inputsKey(c: Config) {
  return hash([
    c.origin,
    c.environment,
    c.roles,
    c.dependencies,
    c.sources,
    c.context,
    c.model,
    c.feeds,
    c.boardSource,
    c.maxPages,
    c.maxStates,
    c.evidenceText,
    c.flow,
    c.discovery?.map((d) => [d, c.profiles?.[d.operation]]),
    c.watches,
  ]);
}
export function operationKey(c: Config, x: Change) {
  return hash(
    x.criteria
      ?.filter((r) => r.operation)
      .map((r) => [r.operation, c.operations?.includes(r.operation!), c.profiles?.[r.operation!]]) ?? [],
  );
}
function scopeKey(s: State) {
  const c = s.config;
  return c ? hash([c.environment, c.origin, c.roles]) : '';
}
function inScope(s: State, scan: string) {
  const scope = scopeKey(s);
  return s.runs.some((r) => r.id === scan && r.scope === scope);
}
export function executionKey(c: Config) {
  return hash([
    'am-at',
    inputsKey(c),
    c.origin,
    c.environment,
    c.roles,
    c.browser,
    c.buildHeader,
    c.dependencies,
    c.operations,
    c.profiles,
    c.adapterHash,
    c.discovery,
    c.hide,
    c.linksUnder,
    c.exclude,
    c.queryKeys,
    c.explore,
    c.flow,
  ]);
}
export function verificationBasis(s: State, key: string, plan: Plan) {
  return hash([
    executionKey(s.config!),
    plan,
    s.known[key]?.build,
    s.known[key]?.facts,
    latest(s)?.deployment,
    latest(s)?.map,
    related(s, key).map((k) => [k, s.known[k]?.facts, s.known[k]?.build]),
  ]);
}
export function currentVerification(s: State, id: string, seen = new Set<string>()): boolean {
  if (seen.has(id)) return false;
  const t = s.board.find((t) => t.id === id);
  const x = s.changes.find((x) => x.id === t?.change);
  if (!t?.verified || !t.plan || t.status !== 'closed' || x?.status !== 'confirmed' || !s.known[x.key])
    return false;
  const obs = latest(s);
  const basis = verificationBasis(s, x.key, t.plan);
  const results = t.results.filter((r) => r.attempt === t.attempt);
  return (
    !s.refreshRequired &&
    !!obs &&
    inScope(s, t.verified.scan) &&
    !obs.gaps.some((g) => g.startsWith('scope:')) &&
    t.verified.build === s.known[x.key]!.build &&
    t.verified.basis === basis &&
    t.plan.cases.every((_, i) => results.some((r) => r.index === i && r.passed && r.basis === basis)) &&
    [x.key, ...related(s, x.key)].every(
      (k) => obs?.observations.some((o) => keyOf(o) === k) && !obs.gaps.some((g) => g.startsWith(k + '#')),
    ) &&
    t.depends.every((parent) => currentVerification(s, parent, new Set([...seen, id])))
  );
}
export function history(s: State, since?: string) {
  const cutoff = since ? Date.parse(since) : 0;
  if (!Number.isFinite(cutoff)) throw Error('Supply an ISO time.');
  const scope = scopeKey(s);
  const scoped = s.runs.filter((r) => r.scope === scope);
  const scans = new Set(scoped.map((r) => r.id));
  const runs = scoped.filter((r) => Date.parse(r.at) >= cutoff);
  const recent = new Set(runs.map((r) => r.id));
  const changes = s.changes
    .filter((x) => recent.has(x.scan))
    .map((x) => ({
      id: x.id,
      key: x.key,
      kind: x.classification,
      status: x.status,
      scan: x.scan,
      decision: x.decision?.kind,
    }));
  const inventory = Object.values(s.known).map((o) => {
    const key = keyOf(o),
      current = s.changes.filter((x) => recent.has(x.scan) && x.key === key && x.status !== 'superseded');
    const verification = s.board
      .filter(
        (t) =>
          t.verified &&
          scans.has(t.verified.scan) &&
          Date.parse(t.verified.at) >= cutoff &&
          s.changes.some((x) => x.id === t.change && x.key === key),
      )
      .map((t) => ({
        id: t.id,
        ...t.verified!,
        current: currentVerification(s, t.id),
      }));
    verification.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    return {
      key,
      observed: runs.some((r) => r.observations.some((item) => keyOf(item) === key)) ? o.build : undefined,
      unresolved: current.filter((x) => ['open', 'deferred'].includes(x.status)).map((x) => x.id),
      confirmed: current.filter((x) => x.status === 'confirmed').map((x) => x.id),
      verification,
      neverTested: !s.board.some((t) =>
        t.results.some((r) => {
          const k = t.plan?.cases[r.index];
          return k && keyOf(k) === key && scans.has(r.scan) && Date.parse(r.at) >= cutoff;
        }),
      ),
      neverVerified: !verification.length,
      expired: verification.filter((v) => !v.current).map((v) => v.id),
      awaitingRetest: s.board
        .filter(
          (t) =>
            t.attempt > 1 &&
            !['closed', 'superseded', 'linked'].includes(t.status) &&
            current.some((x) => x.id === t.change),
        )
        .map((t) => t.id),
      contradictions: s.board
        .filter((t) => t.status === 'defect' && current.some((x) => x.id === t.change))
        .map((t) => t.id),
    };
  });
  return {
    changes,
    inventory,
    unverified: changes.filter(
      (x) =>
        x.status !== 'superseded' &&
        !s.board.some(
          (t) =>
            t.change === x.id &&
            inventory.some((o) => o.verification.some((v) => v.id === t.id && v.current)),
        ) &&
        x.decision !== 'no-test' &&
        x.status !== 'dismissed',
    ),
    inspections: runs.length,
    incomplete: runs.filter((r) => r.gaps.length).map((r) => r.id),
  };
}
