import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { parse, type DefaultTreeAdapterMap } from 'parse5';
import { chromium, type BrowserContext } from 'playwright';
import { assertNonsecret, digest, privatePath, requireText } from '../shared/store.js';
import {
  allowed,
  edit,
  keyOf,
  now,
  type Config,
  type Observation,
  type Role,
  type Scan,
  type State,
} from './model.js';

// The adapter must be provisioned by the operator, never by the monitored application.
export async function adapter(c: Config, kind: string, payload: unknown) {
  const file = process.env.PCQA_ADAPTER;
  if (!file || !c.adapterHash || digest(readFileSync(file)) !== c.adapterHash)
    throw Error('Missing or changed trusted PCQA adapter.');
  const host = await import(pathToFileURL(file).href + '?revision=' + c.adapterHash);
  const result = await host.handle({ kind, environment: c.environment, payload: structuredClone(payload) });
  assertNonsecret(result);
  return result;
}

function htmlFacts(html: string) {
  const facts: Record<string, string> = {},
    links: string[] = [],
    counts = new Map<string, number>();
  function visit(node: DefaultTreeAdapterMap['node'], parent = '') {
    if ('tagName' in node) {
      if (['script', 'style', 'noscript', 'head', 'template'].includes(node.tagName)) return;
      const attrs = Object.fromEntries(node.attrs.map((a) => [a.name, a.value]));
      if (attrs.href && node.tagName === 'a') links.push(attrs.href);
      const tag = node.tagName;
      const identity = attrs['data-testid'] || attrs.id || attrs.name;
      const base = identity ? tag + '#' + digest(identity).slice(0, 12) : parent + '/' + tag;
      const n = (counts.get(base) ?? 0) + 1;
      counts.set(base, n);
      parent = base + ':' + n;
      const text = node.childNodes
        .flatMap((child) => ('value' in child ? [child.value] : []))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      const attributes = node.attrs
        .filter((a) =>
          [
            'type',
            'disabled',
            'required',
            'role',
            'aria-label',
            'placeholder',
            'class',
            'min',
            'max',
            'pattern',
            'readonly',
            'href',
          ].includes(a.name),
        )
        .map((a) => [a.name, a.name === 'href' ? a.value.split(/[?#]/)[0] : a.value])
        .sort();
      if (text || attributes.length || ['input', 'button', 'form', 'select', 'textarea'].includes(tag))
        facts[parent] = digest(JSON.stringify([attributes, text]));
    }
    if ('childNodes' in node) node.childNodes.forEach((child) => visit(child, parent));
  }
  visit(parse(html));
  return { facts, links };
}

export async function session(root: string, c: Config, role: Role) {
  if (!c.browser) return;
  const browser = await chromium.launch({ headless: true, executablePath: process.env.PCQA_CHROME });
  try {
    const context = await browser.newContext({
      storageState: role.storage ? privatePath(root, role.storage) : undefined,
      serviceWorkers: 'block',
      acceptDownloads: false,
      permissions: [],
    });
    await context.routeWebSocket('**/*', (socket) => socket.close());
    await context.route('**/*', (route) => {
      const request = route.request(),
        url = new URL(request.url());
      const ok =
        url.origin === c.origin &&
        ['GET', 'HEAD'].includes(request.method()) &&
        !request.redirectedFrom() &&
        !c.exclude?.some((p) => url.pathname.startsWith(p)) &&
        (!request.isNavigationRequest() ||
          (!url.search &&
            (role.routes.includes(url.pathname) || c.linksUnder?.some((p) => url.pathname.startsWith(p)))));
      return ok ? route.continue() : route.abort();
    });
    return context;
  } catch (e) {
    await browser.close();
    throw e;
  }
}
export async function observe(c: Config, role: Role, route: string, context?: BrowserContext) {
  if (!allowed(c, route)) throw Error('Outside scope.');
  const url = c.origin + route,
    started = Date.now();
  let status: number,
    body: string,
    build: string,
    visual = '',
    type: string;
  if (context) {
    const page = await context.newPage();
    try {
      page.setDefaultTimeout(15000);
      const response = await page.goto(url, { waitUntil: 'load' });
      if (!response || page.url() !== url) throw Error('Unexpected navigation.');
      status = response.status();
      build = response.headers()[c.buildHeader ?? 'x-build-id'] ?? '';
      type = response.headers()['content-type'] ?? '';
      if (role.marker && status !== 404) await page.locator(role.marker).first().waitFor({ state: 'visible' });
      for (const selector of c.hide ?? [])
        await page.locator(selector).evaluateAll((nodes) => nodes.forEach((n) => n.remove()));
      body = type.includes('json') ? await response.text() : await page.content();
      if (!type.includes('json'))
        visual = digest(await page.screenshot({ animations: 'disabled', fullPage: true }));
    } finally {
      await page.close();
    }
  } else {
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15000) });
    status = response.status;
    build = response.headers.get(c.buildHeader ?? 'x-build-id') ?? '';
    type = response.headers.get('content-type') ?? '';
    body = await response.text();
    if (role.marker && !body.includes(role.marker)) throw Error('Role marker missing.');
  }
  if (status !== 404 && (status < 200 || status >= 300)) throw Error('Inspection unavailable.');
  const elapsed = Date.now() - started;
  const { facts, links } = type.includes('html')
    ? htmlFacts(body)
    : { facts: { body: digest(body) } as Record<string, string>, links: [] };
  facts.status = String(status);
  if (visual) facts.visual = visual;
  if (c.slowMs) facts.latency = elapsed > c.slowMs ? 'slow' : 'normal';
  const next = new Set<string>();
  for (const href of links) {
    try {
      const target = new URL(href, url);
      if (
        target.origin === c.origin &&
        !target.search &&
        allowed(c, target.pathname) &&
        c.linksUnder?.some((prefix) => target.pathname.startsWith(prefix))
      )
        next.add(target.pathname);
    } catch {
      /* malformed link */
    }
  }
  const observation: Observation = {
    route,
    role: role.id,
    build: build ? digest(build) : '',
    facts,
    links: [...next].sort(),
    elapsed,
  };
  const text: string[] = [];
  function visible(n: DefaultTreeAdapterMap['node']) {
    if ('tagName' in n && ['script', 'style', 'head', 'template', 'noscript'].includes(n.tagName)) return;
    if ('value' in n) text.push(n.value);
    if ('childNodes' in n) n.childNodes.forEach(visible);
  }
  if (type.includes('html')) visible(parse(body));
  return { observation, body: type.includes('html') ? text.join(' ').replace(/\s+/g, ' ') : body };
}

export async function collect(root: string, state: State, trigger: string, guard: () => void): Promise<Scan> {
  const c = state.config!;
  const scan: Scan = { id: randomUUID(), at: now(), trigger, observations: [], gaps: [], sources: [], known: 0 };
  for (const role of c.roles) {
    const routes = new Set([
      ...role.routes,
      ...Object.values(state.known)
        .filter((o) => o.role === role.id)
        .map((o) => o.route),
    ]);
    let context: BrowserContext | undefined;
    try {
      guard();
      context = await session(root, c, role);
      let count = 0;
      for (const route of routes) {
        guard();
        if (++count > (c.maxPages ?? 500)) {
          scan.gaps.push(role.id + ':limit');
          break;
        }
        try {
          const { observation: o, body } = await observe(c, role, route, context);
          // Only a previously confirmed, failed assertion can identify a fix candidate.
          for (const task of state.board.filter((t) => t.status === 'defect')) {
            task.plan?.cases.forEach((k, i) => {
              if (
                keyOf(k) === keyOf(o) &&
                k.contains &&
                !k.operation &&
                body.includes(k.contains) &&
                task.results.some((r) => r.attempt === task.attempt && r.index === i && !r.passed)
              )
                (scan.matches ??= []).push(task.id + ':' + i);
            });
          }
          if (o.facts.status === '404' && !state.known[keyOf(o)]) throw Error('Unverified route.');
          scan.observations.push(o);
          o.links.forEach((link) => routes.add(link));
        } catch {
          scan.gaps.push(role.id + ':' + route);
        }
      }
    } catch {
      scan.gaps.push(role.id + ':session');
    } finally {
      await context?.browser()?.close();
    }
    scan.known += routes.size;
  }
  for (const item of c.discovery ?? []) {
    guard();
    const observation = scan.observations.find((o) => keyOf(o) === keyOf(item));
    const operation = keyOf(item) + '#' + item.operation;
    if (!observation || state.inspections?.[operation]) {
      scan.gaps.push(operation);
      continue;
    }
    const key = scan.id + ':' + operation;
    if (item.permission !== 'read')
      edit(root, (s) => {
        (s.inspections ??= {})[operation] = key;
      });
    try {
      guard();
      const result = await adapter(c, 'discover', { ...item, key });
      requireText(result.reference);
      requireText(result.fingerprint);
      observation.facts['workflow:' + item.operation] = digest(result.fingerprint);
      scan.sources.push(result.reference);
      if (item.permission !== 'read')
        edit(root, (s) => {
          delete s.inspections![operation];
        });
    } catch {
      scan.gaps.push(operation);
    }
  }
  for (const source of c.sources ?? []) {
    guard();
    try {
      const result = await adapter(c, 'source', { source, trigger, observations: scan.observations });
      requireText(result.reference);
      scan.sources.push(source + ' ' + result.reference);
    } catch {
      scan.gaps.push('source:' + source);
    }
  }
  // Never classify a missing workflow response as removal.
  for (const o of scan.observations) {
    for (const [facet, value] of Object.entries(state.known[keyOf(o)]?.facts ?? {})) {
      if (facet.startsWith('workflow:') && !(facet in o.facts)) o.facts[facet] = value;
    }
  }
  guard();
  return scan;
}
