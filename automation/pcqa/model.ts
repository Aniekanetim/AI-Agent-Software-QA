import { randomUUID } from 'node:crypto';
import { digest, load, requireText, save, withLock } from '../shared/store.js';

export const path = '.local/pcqa/state.json';
export const hash = (data: unknown) => digest(JSON.stringify(data));
export const now = () => new Date().toISOString();
export const actions = [
  'strategy',
  'cases',
  'data',
  'execute',
  'regression',
  'submit',
  'retest',
  'assessment',
  'close',
] as const;
export type Action = (typeof actions)[number];
export type Role = { id: string; storage?: string; marker?: string; routes: string[] };
export type Config = {
  environment: string;
  origin: string;
  roles: Role[];
  qa: string[];
  level?: 1 | 2 | 3 | 4;
  overrides?: Partial<Record<Action, 'auto' | 'review' | 'deny'>>;
  browser?: boolean;
  hide?: string[];
  linksUnder?: string[];
  exclude?: string[];
  discovery?: {
    role: string;
    route: string;
    operation: string;
    permission: 'read' | 'reversible' | 'test-data' | 'simulation' | 'cleanup';
  }[];
  maxPages?: number;
  slowMs?: number;
  buildHeader?: string;
  schedule?: { minutes?: number; slots?: string[]; timezone?: string; events?: string[] };
  reminderMinutes?: number;
  channels?: string[];
  sources?: string[];
  operations?: string[];
  adapterHash?: string;
  dependencies?: Record<string, string[]>;
};
export function policy(config: Config) {
  const level = config.level ?? 4;
  return Object.fromEntries(
    actions.map((action) => {
      const threshold = action === 'submit' ? 4 : ['strategy', 'assessment', 'close'].includes(action) ? 3 : 2;
      return [action, config.overrides?.[action] ?? (level >= threshold ? 'auto' : 'review')];
    }),
  );
}
export function allowed(c: Config, route: string) {
  const url = new URL(route, c.origin);
  return (
    url.origin === c.origin &&
    route === url.pathname &&
    !/[?#\\%\s]/.test(route) &&
    !route.startsWith('//') &&
    !c.exclude?.some((prefix) => route.startsWith(prefix))
  );
}
export function validate(c: Config) {
  requireText(c.environment);
  const url = new URL(c.origin);
  if (
    url.origin !== c.origin ||
    !(
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    )
  )
    throw Error('Use an HTTPS origin or loopback HTTP.');
  if (![1, 2, 3, 4].includes(c.level ?? 4) || !c.roles.length || !c.qa.length)
    throw Error('Select roles, QA identities and a valid level.');
  for (const id of c.qa) requireText(id);
  if (new Set(c.roles.map((r) => r.id)).size !== c.roles.length) throw Error('Duplicate role.');
  for (const role of c.roles) {
    if (!/^[\w-]+$/.test(role.id) || !role.routes.length || role.routes.some((route) => !allowed(c, route)))
      throw Error('Invalid role or route.');
    if (role.marker !== undefined) requireText(role.marker);
    if (role.storage && (!c.browser || !role.marker || !role.storage.startsWith('.local/')))
      throw Error('Authenticated roles require private browser state and a role marker.');
  }
  for (const [key, value] of Object.entries(c.overrides ?? {}))
    if (!actions.includes(key as Action) || !['auto', 'review', 'deny'].includes(value))
      throw Error('Invalid permission override.');
  for (const group of [
    c.sources,
    c.operations,
    c.channels,
    c.linksUnder,
    c.exclude,
    c.hide,
    c.schedule?.slots,
    c.schedule?.events,
  ]) {
    if (group !== undefined && !Array.isArray(group)) throw Error('Expected a list.');
    group?.forEach((item) => requireText(item));
  }
  for (const prefix of c.linksUnder ?? [])
    if (!allowed(c, prefix) || !prefix.endsWith('/')) throw Error('Use an authorized directory prefix.');
  for (const n of [c.schedule?.minutes, c.maxPages, c.slowMs, c.reminderMinutes])
    if (n !== undefined && (!Number.isSafeInteger(n) || n < 1)) throw Error('Use positive integer limits.');
  if (c.schedule?.slots?.some((s) => !/^(Sun|Mon|Tue|Wed|Thu|Fri|Sat) ([01]\d|2[0-3]):[0-5]\d$/.test(s)))
    throw Error('Use Mon 09:30 format.');
  new Intl.DateTimeFormat('en', { timeZone: c.schedule?.timezone ?? 'UTC' });
  for (const item of c.discovery ?? []) {
    if (
      !c.roles.some((r) => r.id === item.role && r.routes.includes(item.route)) ||
      !['read', 'reversible', 'test-data', 'simulation', 'cleanup'].includes(item.permission)
    )
      throw Error('Invalid discovery permission.');
    requireText(item.operation);
  }
  for (const [key, related] of Object.entries(c.dependencies ?? {})) {
    if (!Array.isArray(related) || related.some((k) => typeof k !== 'string' || k === key))
      throw Error('Invalid dependency list.');
  }
  if (c.adapterHash && !/^[a-f0-9]{64}$/.test(c.adapterHash)) throw Error('Invalid adapter digest.');
}
export type Observation = {
  role: string;
  route: string;
  build: string;
  facts: Record<string, string>;
  links: string[];
  elapsed: number;
};
export type Scan = {
  id: string;
  at: string;
  trigger: string;
  observations: Observation[];
  gaps: string[];
  sources: string[];
  known: number;
  matches?: string[];
};
export type Message = { at: string; kind: string; text: string; actor?: string; source?: string };
export type Change = {
  id: string;
  key: string;
  facet: string;
  before?: string;
  after?: string;
  scan: string;
  build: string;
  status: 'open' | 'deferred' | 'confirmed' | 'superseded' | 'dismissed';
  conversation: Message[];
  summary?: string;
  revision?: string;
  decision?: Message;
  sources: string[];
  lastReminder?: string;
};
export type Check = {
  role: string;
  route: string;
  expected: string;
  contains?: string;
  operation?: string;
  regression?: boolean;
};
export type Plan = { impact: string; strategy: string; cases: Check[] };
export type Task = {
  id: string;
  change: string;
  priority: number;
  linked?: string;
  depends: string[];
  status: string;
  approvals: Partial<Record<Action, string>>;
  plan?: Plan;
  history: Message[];
  results: Result[];
  attempt: number;
  basis: string;
  pending?: string;
  blocked?: string;
  ticket?: string;
  run?: string;
};
export type Result = { at: string; attempt: number; index: number; actual: string; passed: boolean; scan: string };
export type Notice = {
  id: string;
  at: string;
  text: string;
  channel: string;
  state: 'queued' | 'sending' | 'delivered' | 'uncertain';
  receipt?: string;
  acknowledged?: Message;
};
export type State = {
  version: 1;
  mode: 'off' | 'active' | 'paused';
  config?: Config;
  epoch: number;
  baseline?: string;
  candidate?: string;
  runs: Scan[];
  changes: Change[];
  board: Task[];
  notices: Notice[];
  audit: Message[];
  known: Record<string, Observation>;
  lease?: { id: string; pid: number; at: string };
  heartbeat?: string;
  events: string[];
  inspections?: Record<string, string>;
};
export const empty = (): State => ({
  version: 1,
  mode: 'off',
  epoch: 0,
  runs: [],
  changes: [],
  board: [],
  notices: [],
  audit: [],
  known: {},
  events: [],
});
export const read = (root: string) => load(root, path, empty).value;
export function edit<T>(root: string, fn: (state: State) => T) {
  return withLock(root, 'pcqa', () => {
    const record = load(root, path, empty);
    const value = fn(record.value);
    save(root, path, record.value, record.revision);
    return value;
  });
}
export function active(s: State) {
  if (!s.config || s.mode !== 'active') throw Error('PCQA is off or paused.');
  return s.config;
}
export function notify(s: State, text: string) {
  for (const channel of new Set(['internal', ...(s.config?.channels ?? [])])) {
    s.notices.push({
      id: randomUUID(),
      at: now(),
      text,
      channel,
      state: channel === 'internal' ? 'delivered' : 'queued',
    });
  }
}
export const keyOf = (o: Pick<Observation, 'role' | 'route'>) => o.role + ':' + o.route;
export const latest = (s: State) => s.runs.at(-1);
export const evidence = (s: State, x: Change) =>
  s.runs.find((r) => r.id === x.scan)!.observations.find((o) => keyOf(o) === x.key)!;
export const message = (kind: string, text: string): Message => ({ kind, text, at: now() });
