import { requireText } from '../shared/store.js';
import {
  actions,
  active,
  evidence,
  hash,
  keyOf,
  latest,
  message,
  notify,
  now,
  policy,
  validate,
  type Action,
  type Change,
  type Config,
  type Message,
  type Scan,
  type State,
  type Task,
} from './model.js';

export function configure(s: State, config: Config) {
  validate(config);
  const scope = (c: Config) =>
    hash([
      c.environment,
      c.origin,
      c.roles,
      c.linksUnder,
      c.exclude,
      c.browser,
      c.hide,
      c.slowMs,
      c.buildHeader,
      c.discovery,
    ]);
  if (s.config && scope(s.config) !== scope(config)) {
    s.known = {};
    s.events = [];
    delete s.baseline;
    delete s.candidate;
    for (const change of s.changes) if (change.status !== 'dismissed') change.status = 'superseded';
    for (const task of s.board) if (task.status !== 'closed') task.status = 'superseded';
  }
  if (s.config && (s.config.environment !== config.environment || s.config.origin !== config.origin)) {
    for (const notice of s.notices) if (notice.state === 'queued') notice.state = 'uncertain';
  }
  s.config = { ...config, level: config.level ?? 4 };
  s.mode = 'active';
  s.epoch++;
  s.audit.push(message('configure', JSON.stringify(s.config)));
  return policy(config);
}

function ask(x: Change) {
  const answers = x.conversation.filter((m) => m.kind === 'answer');
  if (!answers.length) return 'What is the intended behavior of this ' + x.facet + ' change at ' + x.key + '?';
  if (answers.length === 1) {
    if (/permission|access|role/i.test(answers[0]!.text)) return 'Which roles are allowed to use this feature?';
    if (/limit|fee|price/i.test(answers[0]!.text)) return 'What bounds and exceptions apply to this rule?';
    return 'Which rules, restrictions or exceptions apply to this behavior?';
  }
  return 'What else needs clarification for ' + x.key + '?';
}
export function basis(s: State, x: Change) {
  const o = s.known[x.key];
  return hash([x.id, x.scan, x.summary, x.sources, o?.build, o?.facts[x.facet], x.conversation]);
}
export function record(s: State, scan: Scan) {
  active(s);
  s.runs.push(scan);
  if (scan.gaps.length) notify(s, 'Incomplete inspection ' + scan.id + ' — ' + scan.gaps.join(', '));
  if (!s.baseline) {
    if (!scan.gaps.length) {
      if (!s.candidate) notify(s, 'Review initial baseline in PCQA.');
      s.candidate = scan.id;
    }
    return;
  }
  for (const o of scan.observations) {
    const key = keyOf(o),
      old = s.known[key];
    s.known[key] = o;
    const facets = new Set([...Object.keys(old?.facts ?? {}), ...Object.keys(o.facts)]);
    const changed = [...facets].filter((f) => old?.facts[f] !== o.facts[f]);
    const transitions = !old || old.facts.status === '404' || o.facts.status === '404';
    const changes = transitions
      ? changed.filter((f) => f === 'status')
      : changed.filter((f) => f !== 'visual' || changed.length === 1);
    const fixes = new Set<string>();
    for (const x of s.changes.filter((x) => x.key === key && !['superseded', 'dismissed'].includes(x.status))) {
      if (
        changes.includes(x.facet) ||
        changes.includes('status') ||
        (x.facet === 'visual' && changed.includes('visual'))
      ) {
        const task = s.board.find((t) => t.change === x.id && t.status !== 'superseded');
        if (
          task?.status === 'defect' &&
          !task.pending &&
          x.facet !== 'visual' &&
          changes.length === 1 &&
          x.facet === changes[0] &&
          task.plan?.cases.some(
            (k, i) => keyOf(k) === key && k.contains && scan.matches?.includes(task.id + ':' + i),
          )
        ) {
          task.status = 'retest';
          task.attempt++;
          task.approvals = {};
          task.basis = snapshot(s, x);
          task.history.push(message('fix-candidate', scan.id));
          fixes.add(x.facet);
          continue;
        }
        x.status = 'superseded';
        if (task && task.status !== 'closed') task.status = 'superseded';
      } else if (o.build !== old?.build && ['open', 'deferred'].includes(x.status)) {
        x.build = o.build;
        x.scan = scan.id;
        x.sources = scan.sources;
        delete x.revision;
        delete x.summary;
      }
    }
    for (const facet of changes) {
      if (fixes.has(facet)) continue;
      const x: Change = {
        id: 'CHG-' + (s.changes.length + 1),
        key,
        facet,
        before: old?.facts[facet],
        after: o.facts[facet],
        scan: scan.id,
        build: o.build,
        status: 'open',
        conversation: [],
        sources: scan.sources,
      };
      x.conversation.push(message('question', ask(x)));
      s.changes.push(x);
      const first=s.changes.find(item=>item.status==='open');
      notify(s, first===x? x.id + ' ' + x.conversation[0]!.text : x.id+' detected at '+x.key+'. Clarification queued.');
    }
  }
  for (const t of s.board) {
    if (['closed', 'superseded', 'linked', 'defect'].includes(t.status)) continue;
    const x = s.changes.find((x) => x.id === t.change)!;
    if (t.basis !== snapshot(s, x)) {
      t.status = 'blocked';
      t.blocked = 'Changed evidence. Review the affected scope before resuming.';
      t.approvals = {};
    }
  }
}
export function snapshot(s: State, x: Change) {
  return hash([
    x.revision,
    ...[x.key, ...(s.config?.dependencies?.[x.key] ?? [])].map((k) =>
      k === x.key ? s.known[k]?.facts[x.facet] : s.known[k]?.facts,
    ),
  ]);
}
export function token(s: State, t: Task, action: Action) {
  return hash([
    s.epoch,
    t.id,
    action,
    t.basis,
    t.attempt,
    t.plan,
    ['assessment', 'submit', 'close'].includes(action) ? t.results : undefined,
  ]);
}

export type Reply = {
  actor: string;
  source: string;
  text: string;
  id?: string;
  revision?: string;
  action?: Action;
  priority?: number;
  ticket?: string;
  depends?: string[];
};
export function respond(s: State, kind: string, r: Reply) {
  const c = active(s);
  requireText(r.source);
  requireText(r.text);
  requireText(r.actor);
  if (!c.qa.includes(r.actor)) throw Error('Only configured QA may respond.');
  const receipt: Message = { ...message(kind, r.text), actor: r.actor, source: r.source };
  s.audit.push({ ...receipt, text: (r.id ?? '') + ' ' + r.text });
  if (kind === 'baseline') {
    if (s.baseline || !s.candidate || s.candidate !== r.id || latest(s)?.id !== r.id)
      throw Error('Review the latest complete baseline.');
    for (const o of latest(s)!.observations) s.known[keyOf(o)] = o;
    s.baseline = s.candidate;
    delete s.candidate;
    return;
  }
  if (kind === 'settle-discovery' && !s.lease && r.id && r.revision && s.inspections?.[r.id] === r.revision) {
    delete s.inspections[r.id];
    return;
  }
  if (kind === 'delivery') {
    const notice = s.notices.find((n) => n.id === r.id);
    if (!notice || notice.state !== 'uncertain') throw Error('Select an uncertain delivery.');
    notice.state = 'delivered';
    notice.receipt = r.source;
    return;
  }
  if (kind === 'ack') {
    const n = s.notices.find((n) => n.id === r.id);
    if (!n || n.state !== 'delivered') throw Error('Verify delivery first.');
    n.acknowledged = receipt;
    return;
  }
  const t = s.board.find((t) => t.id === r.id);
  if (t) {
    if (kind === 'link' && r.ticket && !t.pending && t.status !== 'superseded') {
      requireText(r.ticket);
      t.linked = r.ticket;
      t.status = 'linked';
      t.history.push(receipt);
      return;
    }
    if (kind === 'priority' && Number.isFinite(r.priority)) {
      t.priority = r.priority!;
      t.history.push(receipt);
      return;
    }
    if (
      kind === 'approve' &&
      r.action &&
      actions.includes(r.action) &&
      policy(c)[r.action] === 'review' &&
      r.revision === token(s, t, r.action)
    ) {
      t.approvals[r.action] = r.revision;
      t.history.push(receipt);
      return;
    }
    if (kind === 'reconcile' && !s.lease && t.pending && r.revision === t.pending) {
      t.history.push(receipt);
      delete t.pending;
      t.status = 'linked';
      t.linked = r.source;
      t.blocked = 'Reconciled by QA. No automatic retry.';
      return;
    }
    throw Error('Invalid task decision or stale approval.');
  }
  const x = s.changes.find((x) => x.id === r.id);
  if (!x || !['open', 'deferred', 'confirmed'].includes(x.status)) throw Error('Select a current change.');
  if (kind === 'reopen') {
    if(x.status!=='confirmed')throw Error('Only reopen a confirmed change.');
    if(x.decision)x.conversation.push(x.decision);
    const old = s.board.find((t) => t.change === x.id && t.status !== 'superseded');
    if (old?.pending) throw Error('Reconcile pending operation first.');
    if (old) old.status = 'superseded';
    x.status = 'open';
    delete x.revision;
    delete x.summary;
    delete x.decision;
    x.conversation.push(receipt, message('question', ask(x)));
    return;
  }
  if (x.status === 'confirmed') throw Error('Reopen before correcting a confirmation.');
  if (kind === 'defer' || kind === 'resume-change') {
    if((kind==='defer')!==(x.status==='open'))throw Error('Invalid clarification transition.');
    x.status = kind === 'defer' ? 'deferred' : 'open';
    x.conversation.push(receipt);
    delete x.summary;
    delete x.revision;
    return;
  }
  if (x.status !== 'open') throw Error('Resume this deferred conversation.');
  if(s.changes.find(item=>item.status==='open')!==x && kind!=='dismiss')throw Error('Finish or defer the current clarification first.');
  if (kind === 'answer' || kind === 'correct') {
    if (
      kind === 'answer' &&
      x.conversation.filter((m) => m.kind === 'answer').length >=
        x.conversation.filter((m) => m.kind === 'question').length
    )
      throw Error('Ask the next question first.');
    x.conversation.push(receipt);
    delete x.summary;
    delete x.revision;
    if (x.conversation.filter((m) => m.kind === 'answer').length === 1 && kind === 'answer') {
      const question = ask(x);
      x.conversation.push(message('question', question));
      notify(s, x.id + ' ' + question);
    }
    return;
  }
  if (kind === 'dismiss') {
    x.status = 'dismissed';
    x.decision = receipt;
    x.conversation.push(receipt);
    return;
  }
  if (
    !['confirm', 'no-test'].includes(kind) ||
    !x.revision ||
    x.revision !== r.revision ||
    basis(s, x) !== x.revision ||
    !latest(s)?.observations.some((o) => keyOf(o) === x.key)
  )
    throw Error('Explicit QA confirmation of the current understanding is required.');
  x.status = 'confirmed';
  x.decision = receipt;
  if (kind === 'no-test') return;
  const o = evidence(s, x);
  if (r.ticket !== undefined) requireText(r.ticket);
  const depends = r.depends ?? [];
  if (depends.some((id) => !s.board.some((t) => t.id === id))) throw Error('Unknown dependency.');
  const priority = Math.min(
    100,
    (x.after === '404' ? 80 : 30) +
      (c.dependencies?.[x.key]?.length ?? 0) * 5 +
      (o.facts.latency === 'slow' ? 10 : 0) +
      (/auth|access|security|payment|money|balance|urgent|critical|withdraw|permission/i.test(x.summary ?? '')
        ? 35
        : 0) +
      s.board.filter(
        (t) => t.results.some((r) => !r.passed) && s.changes.find((z) => z.id === t.change)?.key === x.key,
      ).length *
        5,
  );
  s.board.push({
    id: 'PCQA-' + (s.board.length + 1),
    change: x.id,
    priority,
    linked: r.ticket,
    depends,
    status: r.ticket ? 'linked' : 'backlog',
    approvals: {},
    attempt: 1,
    results: [],
    history: [receipt],
    basis: snapshot(s, x),
  });
}
export function clarify(s: State, id: string, question?: string) {
  active(s);
  const x = s.changes.find((x) => x.id === id && x.status === 'open');
  if (!x || s.changes.find(item=>item.status==='open')!==x) throw Error('Select the current open change.');
  const count = (kind: string) => x.conversation.filter((m) => m.kind === kind).length;
  if (count('answer') !== count('question')) throw Error('Wait for the outstanding answer.');
  if (question) {
    requireText(question);
    if (question.split('?').length !== 2 || !question.endsWith('?')) throw Error('Ask one question.');
    x.conversation.push(message('question', question));
    delete x.summary;
    delete x.revision;
    notify(s, x.id + ' ' + question);
    return;
  }
  if (count('answer') < 2) throw Error('Clarify intent and constraints first.');
  x.summary = [
    x.key + ' ' + x.facet + ' scan ' + x.scan + ' build ' + s.known[x.key]!.build,
    ...x.conversation.map((m) => m.kind + ' — ' + m.text),
    ...x.sources,
  ].join('\n');
  x.revision = basis(s, x);
  return {
    understanding: x.summary,
    revision: x.revision,
    question: 'Is this accurate and complete enough to begin impact analysis and test design?',
  };
}
