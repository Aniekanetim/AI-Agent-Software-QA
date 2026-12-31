import { validateProfiles } from './journey.js';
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
  'replay',
  'assessment',
  'close',
  'accounts',
  'cleanup',
  'write',
  'update',
  'contact',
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
  queryKeys?: string[];
  explore?: boolean;
  maxStates?: number;
  flow?: { path: string; bindings: Record<string, string[]> };
  context?: string[];
  boardSource?: boolean;
  model?: { url: string; name: string; matchTickets?: boolean };
  stakeholders?: string[];
  evidenceText?: boolean;
  risks?: Record<string, { criticality: number; users: number; urgency: number; effort: number }>;
  profiles?: Record<string, import('./journey.js').Profile>;
  destinations?: Record<string, import('./integrations.js').Destination>;
  defectDestination?: string;
  feeds?: import('./integrations.js').Feed[];
  summaryMinutes?: number;
  watches?: { type: string; url: string; pointer?: string; github?: boolean }[];
  reviewerKeys?: Record<string, string>;
  gapAlerts?: 'all' | 'critical';

  hide?: string[];
  linksUnder?: string[];
  exclude?: string[];
  discovery?: {
    role: string;
    route: string;
    operation: string;
    permission: 'read' | 'reversible' | 'test-data' | 'simulation' | 'cleanup';
  }[];
  checksPerRun?: number;
  workMinutes?: number;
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
      const threshold = ['submit', 'update', 'contact'].includes(action)
        ? 4
        : ['strategy', 'assessment', 'close'].includes(action)
          ? 3
          : 2;
      return [
        action,
        config.overrides?.[action] ?? (action !== 'replay' && level >= threshold ? 'auto' : 'review'),
      ];
    }),
  );
}
export function requestBody(body: Record<string, string> = {}, interpolate: (text: string) => string) {
  return Object.fromEntries(
    Object.entries(body)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([field, value]) => [field, interpolate(value)]),
  );
}
export function effect(c: Config, k: Pick<Check, 'operation' | 'role' | 'route' | 'data'>) {
  const profile = c.profiles?.[k.operation!];
  const interpolate = (value: string) =>
    value.replace(/\{(\w+)\}/g, (match, name) => (name === 'run' ? match : (k.data?.[name] ?? match)));
  const payload = profile?.steps
    ? profile.steps
        .filter((step) => step.action !== 'wait')
        .map(({ action, selector, value }) => [
          action,
          selector,
          ['fill', 'select', 'upload'].includes(action) ? interpolate(value ?? '') : undefined,
        ])
    : profile
      ? requestBody(profile.body, interpolate)
      : requestBody(k.data, (value) => value);
  return hash([
    c.origin,
    c.environment,
    keyOf(k),
    profile?.steps ? 'browser' : profile ? (profile.method ?? 'GET') : k.operation,
    payload,
  ]);
}
export function operationActions(permission: string): Action[] {
  const required: Action[] = permission === 'read' ? [] : ['write'];
  if (permission === 'test-data') required.push('data');
  if (permission === 'accounts' || permission === 'cleanup') required.push(permission);
  return required;
}
export function outstanding(x?: Change) {
  const last = x?.conversation.filter((m) => m.kind === 'question' || m.kind === 'answer').at(-1);
  return last?.kind === 'question' ? last : undefined;
}
export function allowed(c: Config, route: string) {
  const url = new URL(route, c.origin);
  return (
    url.origin === c.origin &&
    route === url.pathname + url.search &&
    [...url.searchParams].every(
      ([k, v]) =>
        (c.queryKeys ?? ['page', 'tab', 'view', 'step', 'q', 'sort', 'filter']).includes(k) &&
        !/token|secret|pass|auth|code|session|key/i.test(k) &&
        /^[a-zA-Z0-9_.-]{1,48}$/.test(v),
    ) &&
    !/[#\\%\s]/.test(route) &&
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
    c.stakeholders,
    c.context,
    c.queryKeys,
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
  for (const n of [
    c.workMinutes,
    c.summaryMinutes,
    c.maxStates,
    c.schedule?.minutes,
    c.maxPages,
    c.slowMs,
    c.reminderMinutes,
  ])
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
  if (!Array.isArray(c.qa) || !Array.isArray(c.roles)) throw Error('Use arrays for roles and QA.');
  if (c.reviewerKeys) for (const name of c.qa) requireText(c.reviewerKeys[name], 'QA public key');
  if (c.explore && !c.browser) throw Error('Interactive discovery requires browser mode.');
  if (c.model) requireText(c.model.name);
  if (c.reviewerKeys && c.qa.some((id) => !c.reviewerKeys![id]?.startsWith('-----BEGIN PUBLIC KEY-----')))
    throw Error('Use a public key in PEM format.');
  for (const risk of Object.values(c.risks ?? {}))
    for (const field of ['criticality', 'users', 'urgency', 'effort'] as const) {
      if (!Number.isInteger(risk[field]) || risk[field] < 0 || risk[field] > 10)
        throw Error('Use risk weights from zero to ten.');
    }
  if (c.operations?.includes('submit') && !c.defectDestination && !c.adapterHash)
    throw Error('Bind defect submission to a destination.');
  if (c.checksPerRun !== undefined && (!Number.isSafeInteger(c.checksPerRun) || c.checksPerRun < 1))
    throw Error('Invalid execution capacity.');
  validateProfiles(c);
  if (new Set(c.watches?.map((w) => w.type)).size !== (c.watches?.length ?? 0))
    throw Error('Use a distinct signal per event type.');
  for (const w of c.watches ?? [])
    if (!c.schedule?.events?.includes(w.type)) throw Error('Enable each watched event.');
  if (c.defectDestination && c.operations?.includes('update') && !c.operations.includes('submit'))
    throw Error('Associate updates with an established defect binding.');
  if (c.model && !c.model.url) throw Error('Configure model URL.');
  if (c.channels?.some((channel) => channel !== 'internal' && !c.destinations?.[channel] && !c.adapterHash))
    throw Error('Bind each channel to a provider or trusted adapter.');
  if (c.stakeholders?.some((channel) => !c.destinations?.[channel]))
    throw Error('Bind each stakeholder to a destination.');
  if (
    c.defectDestination &&
    !['github', 'clickup', 'jira'].includes(c.destinations?.[c.defectDestination]?.kind ?? '')
  )
    throw Error('Select an approved issue tracker.');
  if (c.adapterHash && !/^[a-f0-9]{64}$/.test(c.adapterHash)) throw Error('Invalid adapter digest.');
}
export type Observation = {
  role: string;
  route: string;
  build: string;
  facts: Record<string, string>;
  links: string[];
  anchors?: Record<string, string>;
  descriptions?: Record<string, string>;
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
  receipts?: string[];
  tickets?: { id: string; title: string }[];
  scope?: string;
  inputsKey?: string;
  map?: string;
  graph?: Record<string, string[]>;
  reverse?: Record<string, string[]>;
  expected?: string[];
  inputs?: string[];
  deployment?: string;
  severity?: 'critical' | 'warning' | 'clear';
};
export type Message = {
  at: string;
  kind: string;
  text: string;
  replaces?: number;
  actor?: string;
  source?: string;
};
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
  priorReviews?: { scan: string; summary?: string; revision?: string; conversation: Message[] }[];
  requirements?: string[];
  criteria?: {
    id: string;
    text: string;
    actor?: string;
    action?: string;
    precondition?: string;
    assertion?: Check['assertion'];
    operation?: string;
    disposition?: 'context' | 'boundary' | 'unresolved';
  }[];
  outcomes?: { answer: number; statement: string }[];
  evidence?: string;
  summary?: string;
  revision?: string;
  decision?: Message;
  sources: string[];
  lastReminder?: string;
  detail?: string;
  suggested?: string[];
  analysis?: string;
  missing?: string[];
  modelRevision?: string;
  modelTickets?: string[];
  ticketSnapshot?: string;
  classification?: string;
};
export type Check = {
  // Derived by the planner from the confirmed change, never supplied as authority by a model.
  bindings?: { facet: string; value: string; kind: string; position: string }[];
  assertions?: NonNullable<Check['assertion']>[];
  criteria?: string[];
  role: string;
  route: string;
  expected: string;
  contains?: string;
  operation?: string;
  regression?: boolean;
  assertion?: {
    comparison?: 'equals';
    kind: 'status' | 'json' | 'absent' | 'not-rendered' | 'rendered' | 'enabled' | 'text' | 'visible';
    path?: string;
    value: string;
  };
  technique?: string;
  data?: Record<string, string>;
};
export type Plan = { impact: string; strategy: string; cases: Check[] };
export type Task = {
  id: string;
  change: string;
  priority: number;
  linked?: string;
  operationKey?: string;
  linkedIds?: string[];
  linkLost?: boolean;
  depends: string[];
  status: string;
  approvals: Partial<Record<Action, string>>;
  plan?: Plan;
  execution?: string;
  history: Message[];
  results: Result[];
  attempt: number;
  basis: string;
  pending?: string;
  blocked?: string;
  ticket?: string;

  priorityOverride?: number;
  ticketReview?: { ids: string[]; revision: string };
  distinctTickets?: string;
  investigation?: string;
  verified?: { build: string; at: string; basis: string; scan: string };
  synced?: number;
};
export type Result = {
  at: string;
  attempt: number;
  index: number;
  actual: string;
  passed: boolean;
  scan: string;
  basis?: string;
};
export type Notice = {
  id: string;
  at: string;
  text: string;
  channel: string;
  state: 'queued' | 'sending' | 'accepted' | 'delivered' | 'uncertain' | 'cancelled';
  receipt?: string;
  deliveryEvidence?: string;
  acknowledged?: Message;
  contact?: boolean;
  changeId?: string;
  questionKey?: string;
  confirmation?: string;
  approvedEpoch?: number;
};
export type State = {
  version: 1;
  mode: 'off' | 'active' | 'paused';
  config?: Config;
  epoch: number;
  baseline?: string;
  refreshRequired?: boolean;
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
  pendingEvents?: { type: string; id: string }[];
  inspections?: Record<string, string>;
  writes?: Record<string, string>;
  signals?: Record<string, string>;
  lastDigest?: string;
  reviewIds?: string[];
  unattended?: { pid: number; at: string; run: string; complete: boolean };
  activation?: string;
  deployment?: string;
  lastPoll?: string;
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
export function questionKey(x: Change) {
  return hash([x.id, x.scan, x.conversation.length, outstanding(x)]);
}
export function cancelObsolete(s: State) {
  const current = s.changes.find((x) => x.status === 'open');
  for (const n of s.notices)
    if (
      n.state === 'queued' &&
      (n.changeId || n.contact) &&
      (!current ||
        current.id !== n.changeId ||
        (n.confirmation
          ? n.confirmation !== current.revision
          : !outstanding(current) || n.questionKey !== questionKey(current)))
    ) {
      n.state = 'cancelled';
    }
}
export function notify(s: State, text: string, change?: Change) {
  for (const channel of new Set(['internal', ...(s.config?.channels ?? [])])) {
    s.notices.push({
      id: randomUUID(),
      at: now(),
      text,
      channel,
      ...(change
        ? { changeId: change.id, questionKey: questionKey(change), confirmation: change.revision }
        : {}),
      state: channel === 'internal' ? 'delivered' : 'queued',
    });
  }
}
export const keyOf = (o: Pick<Observation, 'role' | 'route'>) => o.role + ':' + o.route;
export const latest = (s: State) => s.runs.at(-1);

export const message = (kind: string, text: string): Message => ({ kind, text, at: now() });
