import { clarification, criteria, conflict, unresolvedAnswer } from './criteria.js';
import { authenticate } from './runtime.js';
import { inputsKey, operationKey, matches, priority as score, related } from './knowledge.js';
import { effective, gaps, version } from './reasoning.js';
import { requireText } from '../shared/store.js';
import {
  actions,
  active,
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
  if (s.pendingEvents?.some((e) => !config.schedule?.events?.includes(e.type)))
    throw Error('Process outstanding events before removing an event type.');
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
      c.queryKeys,
      c.explore,
      c.flow,
    ]);
  if (s.config) {
    const changed = inputsKey(s.config) !== inputsKey(config);
    if (changed) {
      delete s.candidate;
      s.refreshRequired = true;
    }
    for (const x of s.changes) {
      if (!changed && operationKey(s.config, x) === operationKey(config, x)) continue;
      if (['open', 'deferred'].includes(x.status)) {
        delete x.revision;
        delete x.summary;
        delete x.modelRevision;
      }
    }
  }
  if (s.config && scope(s.config) !== scope(config)) {
    s.refreshRequired = true;
    s.known = {};
    s.events = [];
    s.pendingEvents = [];
    s.signals = {};
    delete s.deployment;
    delete s.unattended;
    s.activation = now();
    delete s.baseline;
    delete s.candidate;
    for (const change of s.changes) if (change.status !== 'dismissed') change.status = 'superseded';
    for (const task of s.board) if (task.status !== 'closed') task.status = 'superseded';
  }
  if (s.config && (s.config.environment !== config.environment || s.config.origin !== config.origin)) {
    for (const notice of s.notices) if (notice.state === 'queued') notice.state = 'uncertain';
  }
  if (
    s.config &&
    hash([s.config.destinations, s.config.defectDestination]) !==
      hash([config.destinations, config.defectDestination])
  ) {
    if (s.board.some((t) => t.ticket && t.status !== 'closed' && t.status !== 'superseded'))
      throw Error('Reconcile active ticket destinations before rerouting.');
    for (const n of s.notices) if (n.state === 'queued') n.state = 'uncertain';
  }
  delete s.unattended;
  if (s.config && hash(s.config.watches ?? []) !== hash(config.watches ?? [])) {
    delete s.signals;
    delete s.lastPoll;
  }
  s.activation ??= now();
  s.config = { ...config, level: config.level ?? 4 };
  s.mode = 'active';
  s.epoch++;
  s.audit.push(message('configure', JSON.stringify(s.config)));
  return policy(config);
}

function ask(x: Change) {
  const answers = x.conversation.filter((m) => m.kind === 'answer');
  if (!answers.length)
    return 'What is the intended behavior of this ' + x.facet + ' change at ' + x.key + '?';
  const missing = gaps(x);
  if (missing.length) return missing[0]!;
  if (answers.length === 1) {
    if (/permission|access|role/i.test(answers[0]!.text))
      return 'Which roles are allowed to use this feature?';
    if (/limit|fee|price/i.test(answers[0]!.text)) return 'What bounds and exceptions apply to this rule?';
    return 'Which rules, restrictions or exceptions apply to this behavior?';
  }
  return 'What else needs clarification for ' + x.key + '?';
}
export function basis(s: State, x: Change) {
  const o = s.known[x.key];
  return hash([
    inputsKey(s.config!),
    operationKey(s.config!, x),
    x.id,
    x.scan,
    x.criteria,
    x.summary,
    x.sources,
    o?.build,
    o?.facts[x.facet],
    x.conversation,
  ]);
}
export function evidenceKey(scan: Scan) {
  return hash([
    scan.inputsKey,
    scan.map,
    scan.sources,
    scan.inputs,
    scan.gaps.filter((g) => /^(source|context|map|board|scope):/.test(g)),
  ]);
}
export function record(s: State, scan: Scan) {
  active(s);
  scan.inputsKey = inputsKey(s.config!);
  delete s.refreshRequired;
  s.runs.push(scan);
  if (scan.gaps.length && (s.config?.gapAlerts !== 'critical' || scan.severity === 'critical'))
    notify(s, 'Incomplete inspection ' + scan.id + ' — ' + scan.gaps.join(', '));
  if (!s.baseline) {
    if (!scan.gaps.length) {
      if (!s.candidate) notify(s, 'Review initial baseline in PCQA.');
      s.candidate = scan.id;
    }
    return;
  }
  const evidence = evidenceKey(scan);
  const missing = scan.gaps.filter((g) => /^(source|context|map|board|scope):/.test(g));
  const initial = (x: Change) =>
    missing.length
      ? 'Supporting information unavailable (' +
        missing.join(', ') +
        '). Which source should be restored before clarification?'
      : ask(x);
  for (const o of scan.observations) {
    const key = keyOf(o),
      old = s.known[key];
    s.known[key] = o;
    const facets = new Set([...Object.keys(old?.facts ?? {}), ...Object.keys(o.facts)]);
    const changed = [...facets].filter((f) => old?.facts[f] !== o.facts[f]);
    const transitions = !old || old.facts.status === '404' || ['401', '403', '404'].includes(o.facts.status!);
    const changes = transitions
      ? changed.filter((f) => f === 'status')
      : changed.filter((f) => f !== 'visual' || changed.length === 1);
    const fixes = new Set<string>();
    const deployed =
      !!old &&
      (old.build !== o.build || (!!scan.deployment && scan.deployment !== s.runs.at(-2)?.deployment));
    // Shared sources without route bindings can affect every requirement.
    for (const x of s.changes.filter(
      (x) => x.key === key && (x.status === 'confirmed' || x.status === 'open' || x.status === 'deferred'),
    )) {
      const original = s.runs.find((r) => r.id === x.scan);
      const previous = x.evidence ?? (original && evidenceKey(original));
      if (previous === evidence) continue;
      if (x.status === 'confirmed') {
        if (!changes.includes(x.facet)) changes.push(x.facet);
        continue;
      }
      (x.priorReviews ??= []).push({
        scan: x.scan,
        summary: x.summary,
        revision: x.revision,
        conversation: x.conversation,
      });
      x.conversation = [];
      x.scan = scan.id;
      x.sources = scan.sources;
      x.evidence = evidence;
      delete x.revision;
      delete x.summary;
      delete x.analysis;
      delete x.modelRevision;
      delete x.criteria;
      delete x.requirements;
      x.conversation.push(
        message(
          'question',
          missing.length ? initial(x) : 'Supporting evidence changed. What is the current requirement?',
        ),
      );
      notify(s, x.id + ' supporting evidence changed. Review the latest sources before confirming.');
    }
    for (const x of s.changes.filter((x) => x.key === key && x.status === 'open' && x.revision)) {
      const candidates = matches([x.key, x.detail, ...effective(x)].join(' '), scan);
      if (
        s.config?.model?.matchTickets === true
          ? x.ticketSnapshot !== hash(scan.tickets)
          : hash(candidates) !== hash(x.suggested ?? [])
      ) {
        delete x.revision;
        delete x.summary;
      }
    }
    if (deployed) {
      for (const x of s.changes.filter((x) => x.key === key && x.status === 'confirmed')) {
        const t = s.board.find(
          (t) => t.change === x.id && !['closed', 'superseded', 'linked'].includes(t.status),
        );
        if (!t || t.pending || changes.includes(x.facet) || changes.includes('status')) continue;
        if (
          t.status === 'defect' &&
          t.plan &&
          t.plan.cases.every((k) => !k.operation || s.config!.profiles?.[k.operation]?.permission === 'read')
        ) {
          t.status = 'retest';
          t.attempt++;
          t.approvals = {};
          t.basis = snapshot(s, x);
          t.history.push(message('deployment-retest', scan.id));
          continue;
        }
        x.status = 'superseded';
        t.status = 'superseded';
        t.history.push(message('deployment-hold', scan.id));
        changes.push(x.facet);
      }
    }
    for (const x of s.changes.filter(
      (x) => x.key === key && !['superseded', 'dismissed'].includes(x.status),
    )) {
      if (
        changes.includes(x.facet) ||
        changes.includes('status') ||
        (x.facet === 'visual' && changed.includes('visual'))
      ) {
        const task = s.board.find((t) => t.change === x.id && t.status !== 'superseded');
        if (
          task?.status === 'defect' &&
          !task.pending &&
          x.evidence === evidence &&
          changes.includes(x.facet) &&
          task.plan?.cases.some(
            (k, i) =>
              keyOf(k) === key &&
              (k.contains || k.assertion || k.assertions?.length) &&
              scan.matches?.includes(task.id + ':' + i),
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
      } else if (deployed && ['open', 'deferred'].includes(x.status)) {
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
        evidence,
        detail: [old?.descriptions?.[facet], o.descriptions?.[facet]].filter(Boolean).join(' → '),
        classification:
          facet === 'status' && ['401', '403'].includes(o.facts.status!)
            ? 'permission changed'
            : deployed && old?.facts[facet] === o.facts[facet]
              ? 'deployment review'
              : o.facts.status === '404' || !(facet in o.facts)
                ? 'removed'
                : old?.facts.status === '404' ||
                    (!old?.facts[facet] && s.changes.some((z) => z.key === key && z.facet === facet))
                  ? 'reintroduced'
                  : old?.facts[facet]
                    ? 'modified'
                    : 'added',
      };
      x.suggested = matches(x.key + ' ' + x.detail, scan);
      x.conversation.push(message('question', initial(x)));
      s.changes.push(x);
      const first = s.changes.find((item) => item.status === 'open');
      notify(
        s,
        first === x
          ? x.id + ' ' + x.conversation[0]!.text
          : x.id + ' detected at ' + x.key + '. Clarification queued.',
        first === x ? x : undefined,
      );
    }
  }
  // An unbound project signal is evidence for triage, not proof of deployment.
  const previous = s.runs
    .slice(0, -1)
    .reverse()
    .find((run) => !run.gaps.some((g) => /^(source|context|map|board|scope):/.test(g)));
  if (!missing.length && previous && evidenceKey(previous) !== evidence) {
    for (const prior of s.changes.filter(
      (z) => z.key === 'project' && ['open', 'deferred'].includes(z.status),
    ))
      prior.status = 'superseded';
    if (!s.changes.some((z) => z.scan === scan.id && z.status !== 'superseded')) {
      const question =
        'Project evidence changed. Which observed role and route does it affect? Reply with the role:route key, defer or dismiss.';
      const item: Change = {
        id: 'CHG-' + (s.changes.length + 1),
        key: 'project',
        facet: 'source',
        scan: scan.id,
        build: '',
        status: 'open',
        conversation: [message('question', question)],
        sources: scan.sources,
        evidence,
        classification: 'source review',
        before: evidenceKey(previous),
        after: evidence,
        detail: 'Project evidence changed without an observed application difference.',
      };
      s.changes.push(item);
      if (s.changes.find((z) => z.status === 'open') === item) notify(s, item.id + ' ' + question, item);
      else notify(s, item.id + ' project evidence review queued.');
    }
  }
  for (const t of s.board) {
    if (t.status === 'linked' && t.linked && !scan.gaps.some((g) => /^(board|source):/.test(g))) {
      const ids =
        t.linkedIds ??
        t.linked
          .split(',')
          .filter((id) => s.runs.some((run) => run.tickets?.some((ticket) => ticket.id === id)));
      const missing = ids.filter((id) => !scan.tickets?.some((ticket) => ticket.id === id));
      if (missing.length) {
        t.status = 'blocked';
        t.linkLost = true;
        t.approvals = {};
        t.ticketReview = { ids: missing, revision: hash([t.id, t.linked, scan.id]) };
        t.history.push(message('link-lost', missing.join(', ')));
        notify(
          s,
          t.id +
            ' linked work no longer eligible: ' +
            missing.join(', ') +
            '. Link a replacement or confirm distinct work.',
        );
      }
    }
    if (t.linkLost || ['closed', 'superseded', 'linked'].includes(t.status)) continue;
    if (t.status === 'defect') {
      const change = s.changes.find((x) => x.id === t.change)!;
      const matched = t.plan?.cases.some((_, i) => scan.matches?.includes(t.id + ':' + i));
      if (
        !t.pending &&
        change.status === 'confirmed' &&
        change.evidence === evidence &&
        matched &&
        t.plan?.cases.every((k) => !k.operation || s.config?.profiles?.[k.operation]?.permission === 'read')
      ) {
        t.status = 'retest';
        t.attempt++;
        t.approvals = {};
        t.basis = snapshot(s, change);
        t.history.push(message('assertion-retest', scan.id));
      }
      continue;
    }
    const x = s.changes.find((x) => x.id === t.change)!;
    if (
      t.basis !== snapshot(s, x) &&
      x.status === 'confirmed' &&
      !t.pending &&
      x.evidence === evidence &&
      scan.observations.some((o) => keyOf(o) === x.key) &&
      s.known[x.key]?.facts[x.facet] === x.after
    ) {
      // Never carry passes from another application snapshot into a resumed attempt.
      t.attempt++;
      t.approvals = {};
      t.basis = snapshot(s, x);
      t.status = 'retest';
      t.history.push(message('snapshot-invalidated', scan.id));
    }
    if (t.basis !== snapshot(s, x)) {
      if (t.status !== 'blocked') notify(s, t.id + ' dependent evidence changed. Reopen understanding.');
      t.status = 'blocked';
      t.blocked = 'Changed evidence. Review the affected scope before resuming.';
      t.approvals = {};
    }
  }
}
export function snapshot(s: State, x: Change) {
  return hash([
    x.revision,
    latest(s)?.map,
    latest(s)?.deployment,
    ...[x.key, ...related(s, x.key)].map((k) => [k, s.known[k]?.build, s.known[k]?.facts]),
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
    ['assessment', 'submit', 'close', 'replay'].includes(action) ? t.results : undefined,
    action === 'replay' ? s.writes : undefined,
  ]);
}

export type Reply = {
  signature?: string;
  actor: string;
  source: string;
  text: string;
  id?: string;
  revision?: string;
  action?: Action;
  priority?: number;
  ticket?: string;
  distinct?: boolean;
  replaces?: number;
  depends?: string[];
};
export function respond(s: State, kind: string, r: Reply) {
  const c = active(s);
  requireText(r.source);
  requireText(r.text);
  requireText(r.actor);
  if (!c.qa.includes(r.actor)) throw Error('Only configured QA may respond.');
  authenticate(s, kind, r);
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
  if (kind === 'authorize-contact') {
    const notice = s.notices.find((n) => n.id === r.id && n.contact && n.state === 'queued');
    if (
      !notice ||
      policy(c).contact !== 'review' ||
      r.revision !== hash([s.epoch, notice.channel, notice.text])
    )
      throw Error('Review recipient and content.');
    notice.approvedEpoch = s.epoch;
    return;
  }
  if (kind === 'delivery') {
    const notice = s.notices.find((n) => n.id === r.id);
    if (!notice || !['uncertain', 'accepted'].includes(notice.state))
      throw Error('Select a dispatched or uncertain delivery.');
    notice.state = 'delivered';
    notice.deliveryEvidence = r.source;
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
    if (kind === 'distinct' && t.ticketReview && r.revision === t.ticketReview.revision && !t.pending) {
      if (t.linkLost) {
        delete t.linkLost;
        delete t.linked;
        delete t.linkedIds;
        delete t.blocked;
        t.status = 'backlog';
      }
      t.distinctTickets = r.revision;
      t.history.push({ ...receipt, text: t.ticketReview.ids.join(', ') + ' - ' + receipt.text });
      delete t.ticketReview;
      return;
    }
    if (kind === 'link' && r.ticket && !t.pending && !['closed', 'superseded'].includes(t.status)) {
      if (!latest(s)?.tickets?.some((item) => item.id === r.ticket))
        throw Error('Select an existing open ticket from the latest scan.');
      requireText(r.ticket);
      t.linked = r.ticket;
      t.linkedIds = [r.ticket];
      delete t.linkLost;
      delete t.ticketReview;
      delete t.blocked;
      t.status = 'linked';
      t.history.push(receipt);
      return;
    }
    if (kind === 'priority' && Number.isFinite(r.priority)) {
      t.priorityOverride = t.priority = r.priority!;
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
    if (x.status !== 'confirmed') throw Error('Only reopen a confirmed change.');
    if (x.decision) x.conversation.push(x.decision);
    const old = s.board.find((t) => t.change === x.id && t.status !== 'superseded');
    if (old?.pending) throw Error('Reconcile pending operation first.');
    if (old) old.status = 'superseded';
    x.status = 'open';
    delete x.criteria;
    delete x.requirements;
    delete x.revision;
    delete x.summary;
    delete x.decision;
    x.conversation.push(receipt, message('question', ask(x)));
    return;
  }
  if (x.status === 'confirmed') throw Error('Reopen before correcting a confirmation.');
  if (kind === 'defer' || kind === 'resume-change') {
    if ((kind === 'defer') !== (x.status === 'open')) throw Error('Invalid clarification transition.');
    x.status = kind === 'defer' ? 'deferred' : 'open';
    x.conversation.push(receipt);
    delete x.summary;
    delete x.revision;
    return;
  }
  if (x.status !== 'open') throw Error('Resume this deferred conversation.');
  if (s.changes.find((item) => item.status === 'open') !== x && kind !== 'dismiss')
    throw Error('Finish or defer the current clarification first.');
  if (x.key === 'project' && kind === 'answer') {
    const scan = latest(s)!;
    const target = scan.observations.find((o) => keyOf(o) === r.text.trim());
    if (
      !target ||
      x.evidence !== evidenceKey(scan) ||
      scan.gaps.some((g) => g.startsWith(keyOf(target) + '#'))
    )
      throw Error('Choose an observed role:route from the current complete inspection.');
    x.key = keyOf(target);
    x.build = target.build;
    x.scan = scan.id;
    x.conversation[0]!.kind = 'scope-question';
    receipt.kind = 'scope-answer';
    x.conversation.push(receipt, message('question', ask(x)));
    notify(s, x.id + ' ' + x.conversation.at(-1)!.text, x);
    return;
  }
  if (kind === 'answer' && x.revision && unresolvedAnswer(x)) {
    // This reply replaces the unresolved answer without adding a competing criterion.
    x.conversation.push(message('clarification', clarification(x)!));
    receipt.kind = kind = 'correct';
    receipt.replaces = unresolvedAnswer(x);
  }
  if (kind === 'answer' || kind === 'correct') {
    if (
      kind === 'answer' &&
      x.conversation.filter((m) => m.kind === 'answer').length >=
        x.conversation.filter((m) => m.kind === 'question').length
    )
      throw Error('Ask the next question first.');
    if (kind === 'correct' && r.replaces !== undefined && receipt.replaces === undefined)
      receipt.replaces = r.replaces;
    const pendingConflict = conflict(effective(x));
    if (pendingConflict && kind === 'answer' && x.conversation.at(-1)?.text === pendingConflict)
      throw Error('Use correct with the answer number in replaces to resolve this conflict.');
    x.conversation.push(receipt);
    if (
      kind === 'correct' &&
      pendingConflict &&
      x.conversation.at(-2)?.text === pendingConflict &&
      !conflict(effective(x))
    ) {
      const prompt = x.conversation.at(-2)!;
      prompt.kind = 'resolved-conflict';
    }
    effective(x);
    delete x.criteria;
    delete x.requirements;
    delete x.summary;
    delete x.revision;
    if (x.conversation.filter((m) => m.kind === 'answer').length === 1 && kind === 'answer') {
      const question = ask(x);
      x.conversation.push(message('question', question));
      notify(s, x.id + ' ' + question, x);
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
    s.refreshRequired ||
    !['confirm', 'no-test'].includes(kind) ||
    !x.revision ||
    !x.requirements ||
    x.evidence !== evidenceKey(latest(s)!) ||
    latest(s)!.gaps.some((g) => /^(source|context|map|board|scope):/.test(g)) ||
    x.revision !== r.revision ||
    basis(s, x) !== x.revision ||
    !latest(s)?.observations.some((o) => keyOf(o) === x.key)
  )
    throw Error('Explicit QA confirmation of the current understanding is required.');
  if (kind === 'confirm' && !r.ticket && clarification(x)) throw Error(clarification(x));
  const currentMatches = matches([x.key, x.detail, ...x.requirements].join(' '), latest(s)!);
  if (kind === 'confirm' && currentMatches.some((id) => !x.suggested?.includes(id)))
    throw Error('New matching ticket. Refresh the summary before confirming.');
  if (
    kind === 'confirm' &&
    r.ticket !== undefined &&
    !latest(s)?.tickets?.some((item) => item.id === r.ticket)
  )
    throw Error('Provide a verified ticket identity.');
  if (kind === 'confirm' && x.suggested?.length && !r.ticket && r.distinct !== true)
    throw Error('Resolve ticket matches before creating duplicate work.');
  x.status = 'confirmed';
  x.decision = receipt;
  if (kind === 'no-test') return;

  if (r.ticket !== undefined) requireText(r.ticket);
  const depends = r.depends ?? [];
  if (depends.some((id) => !s.board.some((t) => t.id === id))) throw Error('Unknown dependency.');
  const priority = score(s, x);
  s.board.push({
    id: 'PCQA-' + (s.board.length + 1),
    change: x.id,
    priority,
    linked: r.ticket,
    linkedIds: r.ticket ? [r.ticket] : undefined,
    operationKey: operationKey(s.config!, x),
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
  if (!x || s.changes.find((item) => item.status === 'open') !== x)
    throw Error('Select the current open change.');
  if (s.refreshRequired) throw Error('Inspect changed configuration before clarification.');
  if (x.key === 'project') throw Error('Choose an observed role:route before clarification.');
  const count = (kind: string) => x.conversation.filter((m) => m.kind === kind).length;
  if (count('answer') !== count('question')) throw Error('Wait for the outstanding answer.');
  if (question) {
    requireText(question);
    if (question.split('?').length !== 2 || !question.endsWith('?')) throw Error('Ask one question.');
    x.conversation.push(message('question', question));
    delete x.summary;
    delete x.revision;
    notify(s, x.id + ' ' + question, x);
    return;
  }
  if (count('answer') < 2) throw Error('Clarify intent and constraints first.');
  const unresolved = gaps(x);
  if (unresolved.length) throw Error('Resolve remaining information: ' + unresolved[0]);
  if (s.config!.model && (x.modelRevision !== version(x) || x.missing?.length))
    throw Error('Resolve the outstanding reasoning review.');
  if (latest(s)!.gaps.some((g) => /^(source|context|map|board|scope):/.test(g)))
    throw Error('Restore missing evidence before confirmation.');
  x.requirements = effective(x);
  x.criteria = criteria(x.id, x.requirements, s.config!.model ? x.outcomes : undefined, s.known[x.key]!.role);
  for (const rule of x.criteria) {
    if (rule.operation) {
      const p = s.config!.profiles?.[rule.operation];
      if (!p || !s.config!.operations?.includes(rule.operation) || keyOf(p) !== x.key) {
        delete rule.assertion;
        rule.disposition = 'unresolved';
      }
    }
  }
  x.evidence = evidenceKey(latest(s)!);
  x.suggested = [
    ...new Set([
      ...matches([x.key, x.detail, ...x.requirements].join(' '), latest(s)!),
      ...(s.config?.model?.matchTickets === true ? (x.modelTickets ?? []) : []),
    ]),
  ];
  x.summary = [
    'Observed ' + x.classification + ': ' + (x.detail || x.facet),
    'Intent: ' + (x.analysis ?? x.requirements[0]),
    ...x.criteria.map(
      (rule) =>
        rule.id +
        ' - ' +
        [rule.actor, rule.precondition, rule.text].filter(Boolean).join(' / ') +
        ' → ' +
        (rule.assertion ? JSON.stringify(rule.assertion) : rule.disposition),
    ),
    'Possible ticket matches: ' + (x.suggested?.join(', ') || 'none'),
    x.key + ' ' + x.facet + ' scan ' + x.scan + ' build ' + s.known[x.key]!.build,
    ...x.sources,
  ].join('\n');
  x.revision = basis(s, x);
  return {
    understanding: x.summary,
    possibleTickets: x.suggested,
    revision: x.revision,
    question:
      clarification(x) ?? 'Is this accurate and complete enough to begin impact analysis and test design?',
  };
}
