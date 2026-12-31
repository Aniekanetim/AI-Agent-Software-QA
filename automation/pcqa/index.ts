import { clarification } from './criteria.js';
import { remotePlan, provision } from './remote.js';
import { setup, service, authenticate, signedPayload } from './runtime.js';
import { history } from './knowledge.js';
import { version, understand, gaps } from './reasoning.js';
import { signals, send } from './integrations.js';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { requireText } from '../shared/store.js';
import {
  hash,
  actions,
  outstanding,
  questionKey,
  cancelObsolete,
  active,
  edit,
  latest,
  message,
  notify,
  now,
  policy,
  read,
  type Config,
  type Plan,
  type State,
} from './model.js';
import { clarify, configure, record, respond, token, type Reply } from './register.js';
import { adapter, collect } from './inspect.js';
import { design, table, work } from './board.js';

export function due(s: State, date = new Date()) {
  const schedule = s.config?.schedule;
  if (!schedule || s.mode !== 'active') return false;
  const last = Date.parse(latest(s)?.at ?? '1970-01-01');
  if (schedule.minutes && date.getTime() - last >= schedule.minutes * 60000) return true;
  const format = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: schedule.timezone ?? 'UTC',
  });
  if (!schedule.slots?.length) return false;
  const minute = Math.floor(date.getTime() / 60000);
  // Catch up once after downtime without replaying each missed slot.
  const start = last ? Math.max(minute - 7 * 1440, Math.floor(last / 60000) + 1) : minute;
  for (let m = minute; m >= start; m--)
    if (schedule.slots.includes(format.format(new Date(m * 60000)).replace(',', ''))) return true;
  return false;
}
export function status(s: State) {
  const last = latest(s);
  return {
    mode: s.mode,
    level: s.config?.level,
    permissions: s.config && policy(s.config),
    epoch: s.epoch,
    activation: s.activation,
    unattended: s.unattended,
    heartbeat: s.heartbeat,
    lease: s.lease,
    pendingEvents: s.pendingEvents,
    due: due(s),
    baseline: s.baseline,
    candidate: s.candidate,
    latest: last && {
      at: last.at,
      trigger: last.trigger,
      inspected: last.observations.length,
      known: last.known,
      gaps: last.gaps,
      severity: last.severity,
      expected: last.expected,
    },
    changes: s.changes.map((x) => ({ id: x.id, key: x.key, facet: x.facet, status: x.status })),
    tasks: s.board.map((t) => ({
      id: t.id,
      change: t.change,
      status: t.status,
      priority: t.priority,
      blocked: t.blocked,
      pending: t.pending,
    })),
    currentQuestion:
      outstanding(s.changes.find((x) => x.status === 'open'))?.text ??
      clarification(s.changes.find((x) => x.status === 'open' && x.revision)),
    unread: s.notices.filter((n) => !n.acknowledged && n.state !== 'cancelled').length,
  };
}
async function reviewIntent(root: string, guard: () => void) {
  const state = read(root);
  const x = state.changes.find((z) => z.status === 'open');
  if (
    !x ||
    latest(state)?.gaps.some((g) => /^(source|context|map|board|scope):/.test(g)) ||
    x.revision ||
    x.conversation.filter((m) => m.kind === 'question').length !==
      x.conversation.filter((m) => m.kind === 'answer').length
  )
    return;
  const v = version(x);
  const result = state.config!.model ? await understand(state, x) : undefined;
  guard();
  edit(root, (s) => {
    const current = s.changes.find((z) => z.status === 'open');
    if (!current || version(current) !== v) return;
    if (result) Object.assign(current, result);
    const missing = gaps(current)[0] ?? result?.missing[0];
    if (missing) {
      if (current.conversation.some((m) => m.kind === 'question' && m.text === missing)) {
        const warning =
          'QA clarification is unresolved for ' + x.id + '. Request a correction or supporting evidence.';
        if (!s.notices.some((n) => n.text === warning)) notify(s, warning);
        return;
      }
      clarify(s, x.id, missing);
      return;
    }
    const summary = clarify(s, x.id);
    if (summary)
      notify(s, x.id + ' understanding ready. Read the private summary. ' + summary.question, current);
  });
}
async function deliver(root: string, guard: () => void) {
  // The run lease excludes other senders. An interrupted dispatch must be reconciled, never replayed.
  edit(root, (s) => {
    cancelObsolete(s);
    for (const n of s.notices) if (n.state === 'sending') n.state = 'uncertain';
  });
  for (const item of read(root).notices.filter((n) => n.state === 'queued')) {
    guard();
    const c = active(read(root));
    const dest = c.destinations?.[item.channel];
    if (item.contact) {
      if (
        !c.stakeholders?.includes(item.channel) ||
        policy(c).contact === 'deny' ||
        (policy(c).contact === 'review' && item.approvedEpoch !== read(root).epoch)
      )
        continue;
    } else if (!c.channels?.includes(item.channel)) continue;
    if (!dest && !c.adapterHash) continue;
    if (
      !edit(root, (s) => {
        cancelObsolete(s);
        const notice = s.notices.find((n) => n.id === item.id);
        if (notice?.state !== 'queued') return false;
        notice.state = 'sending';
        return true;
      })
    )
      continue;
    try {
      const response = dest ? await send(dest, item.text, item.id) : await adapter(c, 'notify', item);
      requireText(response.reference);
      edit(root, (s) => {
        const n = s.notices.find((n) => n.id === item.id)!;
        n.receipt = response.reference;
        n.state = dest?.kind === 'assistant' ? 'delivered' : 'accepted';
      });
    } catch {
      edit(root, (s) => {
        s.notices.find((n) => n.id === item.id)!.state = 'uncertain';
      });
    }
  }
}
export async function run(root: string, trigger = 'manual', eventId?: string, unattended = false) {
  const id = randomUUID();
  let initialQueue = '';
  const epoch = edit(root, (s) => {
    const c = active(s);
    if (eventId !== undefined) {
      requireText(eventId);
      if (!c.schedule?.events?.includes(trigger)) throw Error('Event not enabled.');
      if (s.events.includes(trigger + ':' + eventId)) return;
    }
    if (s.lease && eventId) {
      if (!s.pendingEvents?.some((x) => x.type === trigger && x.id === eventId))
        (s.pendingEvents ??= []).push({ type: trigger, id: eventId });
      return 'queued';
    }
    if (s.lease) throw Error('Inspection already running. Retry this trigger after completion.');
    const pending = s.pendingEvents?.[0];
    if (pending && (eventId !== pending.id || trigger !== pending.type))
      throw Error('Process queued deployment events first.');
    initialQueue = hash(s.pendingEvents ?? []);
    s.lease = { id, at: now(), pid: process.pid };
    s.heartbeat = now();
    return s.epoch;
  });
  if (epoch === undefined) return { duplicate: true };
  if (epoch === 'queued') return { queued: true };

  const guard = () => {
    const s = read(root);
    if (
      s.mode !== 'active' ||
      s.epoch !== epoch ||
      s.lease?.id !== id ||
      hash(s.pendingEvents ?? []) !== initialQueue
    )
      throw Error('PCQA stopped or configuration changed.');
  };
  try {
    const scan = await collect(root, read(root), trigger, guard);
    edit(root, (s) => {
      guard();
      if (eventId && (trigger === 'deployment' || trigger === 'build'))
        s.deployment = hash([trigger, eventId]);
      scan.deployment = s.deployment;
      record(s, scan);

      if (
        s.config!.summaryMinutes &&
        Date.now() - Date.parse(s.lastDigest ?? s.activation ?? scan.at) >= s.config!.summaryMinutes * 60000
      ) {
        const report = history(s, s.lastDigest ?? s.activation);
        if (report.changes.length)
          notify(
            s,
            'Change summary ' + report.changes.map((x) => x.id + ' ' + x.kind + ' ' + x.status).join(', '),
          );
        s.lastDigest = now();
      }
      if (eventId !== undefined) s.events.push(trigger + ':' + eventId);
      const minutes = s.config!.reminderMinutes;
      if (minutes)
        for (const x of s.changes.filter((x) => x.status === 'open')) {
          if (Date.now() - Date.parse(x.lastReminder ?? x.conversation.at(-1)!.at) >= minutes * 60000) {
            notify(s, 'Clarification pending for ' + x.id, x);
            x.lastReminder = now();
          }
        }
    });
    try {
      await reviewIntent(root, guard);
    } catch {
      guard();
      edit(root, (s) => notify(s, 'Understanding needs review. Verify model access and source evidence.'));
    }
    if (read(root).baseline) await work(root, guard);
    await deliver(root, guard);
    guard();
    if (unattended)
      edit(root, (state) => {
        state.unattended = {
          pid: process.pid,
          at: now(),
          run: scan.id,
          complete: !scan.gaps.length && !state.notices.some((n) => n.state === 'uncertain'),
        };
      });
  } catch (e) {
    edit(root, (s) => {
      s.audit.push(message('interrupted', id));
      if (s.mode === 'active') notify(s, 'Interrupted PCQA run ' + id);
    });
    throw e;
  } finally {
    edit(root, (s) => {
      if (s.lease?.id === id) delete s.lease;
      if (eventId && s.events.includes(trigger + ':' + eventId))
        s.pendingEvents = s.pendingEvents?.filter((e) => e.type !== trigger || e.id !== eventId);
      s.heartbeat = now();
    });
  }
  return status(read(root));
}
export async function worker(root: string, once = false) {
  do {
    const s = read(root);
    if (s.mode === 'off') break;
    const queued = s.pendingEvents?.[0];
    if (!s.lease && s.mode === 'active' && queued) {
      try {
        await run(root, queued.type, queued.id, true);
      } catch (error) {
        if (once) throw error;
        await delay(15000);
      }
      if (once) break;
      continue;
    }
    if (
      !s.lease &&
      s.mode === 'active' &&
      s.config?.watches?.length &&
      (!s.lastPoll || Date.now() - Date.parse(s.lastPoll) > 55000)
    ) {
      try {
        const fresh = await signals(s.config);
        for (const [type, value] of Object.entries(fresh)) {
          if (s.signals?.[type] && s.signals[type] !== value)
            await run(root, type, hash([type, value, s.signals[type], s.lastPoll]), true);
        }
        edit(root, (state) => {
          if (state.epoch === s.epoch) {
            state.signals = fresh;
            state.lastPoll = now();
          }
        });
      } catch {
        edit(root, (state) => {
          delete state.unattended;
          state.lastPoll = now();
          notify(state, 'Event feed unavailable. Verify the worker identity and subscription.');
        });
      }
    }
    if (!s.lease && due(read(root))) {
      try {
        await run(root, 'scheduled', undefined, true);
      } catch (error) {
        if (once) throw error;
        await delay(45000);
      }
    } else if (!s.heartbeat || Date.now() - Date.parse(s.heartbeat) > 60000)
      edit(root, (s) => {
        s.heartbeat = now();
      });
    if (!once) await delay(15000);
  } while (!once);
  return status(read(root));
}
export async function command(
  root: string,
  action: string,
  input: () => unknown,
  options: Map<string, string>,
) {
  const id = options.get('id') ?? '';
  const s = read(root);
  switch (action) {
    case 'provision':
      return provision(root, input() as Parameters<typeof provision>[1]);
    case 'remote-plan': {
      const data = input() as { host: string; project: string };
      return remotePlan(data.host, data.project);
    }
    case 'review-config':
      return setup(s.config ?? {});
    case 'setup':
      return setup(options.has('input') ? (input() as Config) : (s.config ?? {}), options.get('request'));
    case 'history': {
      const result = history(s, options.get('since'));
      const query = (options.get('request') ?? '').toLowerCase();
      if (/expired/.test(query)) return result.inventory.filter((o) => o.expired.length);
      if (/awaiting retest/.test(query)) return result.inventory.filter((o) => o.awaitingRetest.length);
      if (/never tested/.test(query)) return result.inventory.filter((o) => o.neverTested);
      if (/never verified/.test(query)) return result.inventory.filter((o) => o.neverVerified);
      if (/contradict|failing|defect/.test(query))
        return result.inventory.filter((o) => o.contradictions.length);
      if (/reintroduced|removed/.test(query))
        return result.changes.filter((x) => x.kind && query.includes(x.kind));
      if (/unverified|not tested|untested/.test(query)) return result.unverified;
      if (/last verified|last passed/.test(query))
        return result.inventory
          .filter((o) => o.verification.length)
          .map((o) => ({ key: o.key, last: o.verification.at(-1) }));
      return result;
    }
    case 'install':
    case 'uninstall':
    case 'service-plan':
    case 'health':
      return service(root, action);
    case 'signing-input':
      return signedPayload(s, options.get('decision') ?? '', input() as Reply);
    case 'contact': {
      const { channel } = input() as { channel: string };
      return edit(root, (s) => {
        const config = active(s),
          x = s.changes.find((x) => x.status === 'open');
        const prompt = x?.revision && clarification(x);
        const question = outstanding(x) ?? (prompt ? { kind: 'question', text: prompt } : undefined);
        if (
          !x ||
          x.id !== id ||
          question?.kind !== 'question' ||
          !config.stakeholders?.includes(channel) ||
          policy(config).contact === 'deny'
        )
          throw Error('Contact outside authorized scope.');
        const text = x.id + ' ' + question.text;
        if (s.notices.some((n) => n.contact && n.channel === channel && n.questionKey === questionKey(x)))
          throw Error('Already requested.');
        const entry = {
          id: randomUUID(),
          text,
          at: now(),
          contact: true,
          changeId: x.id,
          confirmation: x.revision,
          questionKey: questionKey(x),
          channel,
          state: 'queued' as const,
        };
        s.notices.push(entry);
        return { ...entry, revision: hash([s.epoch, channel, text]) };
      });
    }
    case 'inbox':
      return s.notices.filter((n) => !n.acknowledged && n.state !== 'cancelled');
    case 'status':
      return status(s);
    case 'report':
      return s;
    case 'change':
      return s.changes.find((x) => x.id === id) ?? null;
    case 'task': {
      const t = s.board.find((t) => t.id === id);
      if (!t) throw Error('Unknown task.');
      return {
        ...t,
        table: t.plan ? table(t) : undefined,
        reviewRevisions: Object.fromEntries(actions.map((a) => [a, token(s, t, a)])),
      };
    }
    case 'configure': {
      const config = input() as Config;
      if (options.has('review') && options.get('review') !== hash(config))
        throw Error('Configuration changed since preview.');
      return edit(root, (s) => configure(s, config));
    }
    case 'pause':
    case 'resume':
    case 'disable':
      return edit(root, (s) => {
        if (!s.config || s.mode === 'off' || (action === 'resume' && s.mode !== 'paused'))
          throw Error('Configure PCQA first.');
        s.mode = action === 'pause' ? 'paused' : action === 'resume' ? 'active' : 'off';
        s.epoch++;
        s.audit.push(message(action, s.mode));
        return status(s);
      });
    case 'scan':
      return run(root);
    case 'event': {
      const { type, id } = input() as { type: string; id: string };
      requireText(type);
      requireText(id);
      return run(root, type, id);
    }
    case 'tick':
    case 'worker':
      return worker(root, action === 'tick');
    case 'summary':
      if (s.config?.model) {
        if (s.changes.find((x) => x.status === 'open')?.id !== id) throw Error('Select current change.');
        await reviewIntent(root, () => {
          if (read(root).epoch !== s.epoch) throw Error('Configuration changed.');
        });
        const x = read(root).changes.find((x) => x.id === id)!;
        return {
          understanding: x.summary,
          revision: x.revision,
          question: x.revision ? (clarification(x) ?? 'Confirm this understanding?') : outstanding(x)?.text,
        };
      }
      return edit(root, (s) => clarify(s, id));
    case 'question':
      return (
        edit(root, (s) =>
          clarify(s, id, action === 'question' ? (input() as { question: string }).question : undefined),
        ) ?? { recorded: true }
      );
    case 'plan':
      return edit(root, (s) => design(s, id, input() as Plan));
    case 'recover': {
      const r = input() as Reply;
      return edit(root, (s) => {
        if (!s.config?.qa.includes(r.actor) || !s.lease || s.lease.id !== r.id)
          throw Error('Verify lease and QA actor.');
        authenticate(s, 'recover', r);
        requireText(r.source);
        requireText(r.text);
        try {
          process.kill(s.lease.pid, 0);
          throw Error('Worker still alive.');
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== 'ESRCH') throw e;
        }
        delete s.lease;
        for (const n of s.notices) if (n.state === 'sending') n.state = 'uncertain';
        s.audit.push({ ...message('recover', r.text), actor: r.actor, source: r.source });
        return status(s);
      });
    }
    default: {
      if (
        ![
          'authorize-contact',
          'baseline',
          'answer',
          'correct',
          'reopen',
          'defer',
          'resume-change',
          'dismiss',
          'confirm',
          'no-test',
          'priority',
          'approve',
          'ack',
          'reconcile',
          'delivery',
          'link',
          'distinct',
          'settle-discovery',
        ].includes(action)
      )
        throw Error('Unknown PCQA command.');
      const reply = input() as Reply;
      const result = edit(root, (s) => {
        const before = s.changes.find((x) => x.status === 'open');
        respond(s, action, reply);
        cancelObsolete(s);
        const current = s.changes.find((x) => x.status === 'open');
        if (before !== current && current)
          notify(s, current.id + ' ' + (outstanding(current)?.text ?? 'Resume clarification.'), current);
        return status(s);
      });
      if (['answer', 'correct'].includes(action)) {
        await reviewIntent(root, () => {
          if (read(root).epoch !== s.epoch) throw Error('Configuration changed.');
        });
        return status(read(root));
      }
      return result;
    }
  }
}
