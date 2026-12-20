import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { requireText } from '../shared/store.js';
import {
  actions,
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
    heartbeat: s.heartbeat,
    lease: s.lease,
    due: due(s),
    baseline: s.baseline,
    candidate: s.candidate,
    latest: last && {
      at: last.at,
      trigger: last.trigger,
      inspected: last.observations.length,
      known: last.known,
      gaps: last.gaps,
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
    currentQuestion: s.changes.find(x=>x.status==='open')?.conversation.at(-1)?.kind==='question'?
      s.changes.find(x=>x.status==='open')?.conversation.at(-1)?.text:undefined,
    unread: s.notices.filter((n) => !n.acknowledged).length,
  };
}
async function deliver(root: string, guard: () => void) {
  for (const item of read(root).notices.filter((n) => n.state === 'queued')) {
    guard();
    const c = active(read(root));
    if (!c.channels?.includes(item.channel) || !c.adapterHash) continue;
    edit(root, (s) => {
      s.notices.find((n) => n.id === item.id)!.state = 'sending';
    });
    try {
      const response = await adapter(c, 'notify', item);
      requireText(response.reference);
      edit(root, (s) => {
        const n = s.notices.find((n) => n.id === item.id)!;
        n.receipt = response.reference;
        n.state = 'delivered';
      });
    } catch {
      edit(root, (s) => {
        s.notices.find((n) => n.id === item.id)!.state = 'uncertain';
      });
    }
  }
}
export async function run(root: string, trigger = 'manual', eventId?: string) {
  const id = randomUUID();
  const epoch = edit(root, (s) => {
    const c = active(s);
    if (eventId !== undefined) {
      requireText(eventId);
      if (!c.schedule?.events?.includes(trigger)) throw Error('Event not enabled.');
      if (s.events.includes(trigger + ':' + eventId)) return;
    }
    if (s.lease) throw Error('Inspection already running. Retry this trigger after completion.');
    s.lease = { id, at: now(), pid: process.pid };
    s.heartbeat = now();
    return s.epoch;
  });
  if (epoch === undefined) return { duplicate: true };
  const guard = () => {
    const s = read(root);
    if (s.mode !== 'active' || s.epoch !== epoch || s.lease?.id !== id)
      throw Error('PCQA stopped or configuration changed.');
  };
  try {
    const scan = await collect(root, read(root), trigger, guard);
    edit(root, (s) => {
      guard();
      record(s, scan);
      if (eventId !== undefined) s.events.push(trigger + ':' + eventId);
      const minutes = s.config!.reminderMinutes;
      if (minutes)
        for (const x of s.changes.filter((x) => x.status === 'open')) {
          if (Date.now() - Date.parse(x.lastReminder ?? x.conversation.at(-1)!.at) >= minutes * 60000) {
            notify(s, 'Clarification pending for ' + x.id);
            x.lastReminder = now();
          }
        }
    });
    if (read(root).baseline) await work(root, guard);
    await deliver(root, guard);
  } catch (e) {
    edit(root, (s) => {
      s.audit.push(message('interrupted', id));
      if (s.mode === 'active') notify(s, 'Interrupted PCQA run ' + id);
    });
    throw e;
  } finally {
    edit(root, (s) => {
      if (s.lease?.id === id) delete s.lease;
      s.heartbeat = now();
    });
  }
  return status(read(root));
}
export async function worker(root: string, once = false) {
  do {
    const s = read(root);
    if (s.mode === 'off') break;
    if (!s.lease && due(s)) {
      try {
        await run(root, 'scheduled');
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
export async function command(root: string, action: string, input: () => unknown, options: Map<string, string>) {
  const id = options.get('id') ?? '';
  const s = read(root);
  switch (action) {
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
    case 'configure':
      return edit(root, (s) => configure(s, input() as Config));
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
          'settle-discovery',
        ].includes(action)
      )
        throw Error('Unknown PCQA command.');
      const reply = input() as Reply;
      return edit(root, (s) => {
        const before=s.changes.find(x=>x.status==='open');
        respond(s, action, reply);
        const current=s.changes.find(x=>x.status==='open');
        if(before!==current && current)notify(s,current.id+' '+(current.conversation.filter(m=>m.kind==='question').at(-1)?.text??'Resume clarification.'));
        return status(s);
      });
    }
  }
}
