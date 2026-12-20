import { readFileSync, existsSync } from 'node:fs';
import { validateFlowMap, type FlowMapSnapshot } from '../flow-map/flow-map.js';
import { boardFiles, boardRoot } from '../board/layout.js';
import { activeSource } from '../task-source/config.js';
import { readBoard } from '../task-source/provider.js';
import { assertNonsecret, contained, readInput } from '../shared/store.js';
import { allowed, hash, keyOf, latest, type Config, type State, type Scan, type Change } from './model.js';

export function clean(value: string) {
  const text = value
    .replace(/\s+/g, ' ')
    .replace(/\b(?:token|password|key|secret|session|cookie|authorization)\s*[:=]\s*[^ ]+/gi, '[redacted]')
    .replace(/\S+@\S+\.\S+/g, '[email]')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[identifier]')
    .slice(0, 800);
  assertNonsecret(text);
  return text;
}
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
      scan.inputs.push(clean(text));
    } catch {
      scan.gaps.push('context:' + file);
    }
  if (existsSync(contained(root, boardRoot)))
    try {
      for (const f of boardFiles(root))
        if (!['Canceled', 'Tested-Ok'].includes(f.status))
          scan.tickets.push({ id: f.id, title: clean(f.text.split('\n')[0]!) });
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
  const tokens = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .match(/[a-z0-9]{4,}/g)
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
              'users',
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
      return common >= 2 && common >= title.size * 0.5;
    })
    .map((t) => t.id);
}
export function priority(s: State, x: Change) {
  const weights = s.config?.risks?.[x.key],
    summary = x.summary ?? '';
  const previous = s.board.filter(
    (t) => t.results.some((r) => !r.passed) && s.changes.some((z) => z.id === t.change && z.key === x.key),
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
export function history(s: State, since?: string) {
  const cutoff = since ? Date.parse(since) : 0;
  if (!Number.isFinite(cutoff)) throw Error('Supply an ISO time.');
  const runs = s.runs.filter((r) => Date.parse(r.at) >= cutoff);
  const changes = s.changes
    .filter((x) => runs.some((r) => r.id === x.scan))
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
      current = s.changes.filter((x) => x.key === key && x.status !== 'superseded');
    const verification = s.board
      .filter((t) => t.verified && s.changes.some((x) => x.id === t.change && x.key === key))
      .map((t) => ({
        id: t.id,
        ...t.verified,
        current:
          t.verified!.build === o.build &&
          t.verified!.basis ===
            hash([
              o.facts,
              latest(s)?.deployment,
              latest(s)?.map,
              related(s, key).map((k) => s.known[k]?.facts),
            ]) &&
          current.some((x) => x.id === t.change && x.status === 'confirmed'),
      }));
    return {
      key,
      observed: o.build,
      unresolved: current.filter((x) => ['open', 'deferred'].includes(x.status)).map((x) => x.id),
      confirmed: current.filter((x) => x.status === 'confirmed').map((x) => x.id),
      verification,
      neverVerified: !verification.length,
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
        !s.board.some((t) => t.change === x.id && t.verified) &&
        x.decision !== 'no-test' &&
        x.status !== 'dismissed',
    ),
    inspections: runs.length,
    incomplete: runs.filter((r) => r.gaps.length).map((r) => r.id),
  };
}
