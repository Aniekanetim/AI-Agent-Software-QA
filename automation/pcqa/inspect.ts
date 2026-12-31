import { assertions } from './criteria.js';
import { executionKey, inventory, clean } from './knowledge.js';
import { bound, assertion, expand, rendered, perform, type Profile } from './journey.js';
import { gather } from './integrations.js';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { parse, type DefaultTreeAdapterMap } from 'parse5';
import { chromium, type BrowserContext } from 'playwright';
import { assertNonsecret, digest, privatePath, requireText } from '../shared/store.js';
import {
  allowed,
  policy,
  effect,
  operationActions,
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

function htmlFacts(
  html: string,
  descriptions?: Record<string, string>,
  renderedText: Record<number, string> = {},
  fullText: Record<number, string> = {},
  masked = new Set<number>(),
) {
  const targets: Record<string, { text: string; rendered?: string; full?: string }> = {};
  let index = -1;
  const facts: Record<string, string> = {},
    links: string[] = [],
    counts = new Map<string, number>();
  function visit(node: DefaultTreeAdapterMap['node'], parent = '', hidden = false, ignored = false) {
    if ('tagName' in node) {
      index++;
      ignored ||=
        masked.has(index) || ['script', 'style', 'noscript', 'head', 'template'].includes(node.tagName);
      const attrs = Object.fromEntries(node.attrs.map((a) => [a.name, a.value]));
      if (attrs.href && node.tagName === 'a') links.push(attrs.href);
      hidden ||= 'hidden' in attrs || /display\s*:\s*none|visibility\s*:\s*hidden/i.test(attrs.style ?? '');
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
            'hidden',
            'aria-hidden',
            'inert',
            'required',
            'role',
            'aria-label',
            'placeholder',
            'class',
            'minlength',
            'maxlength',
            'step',
            'multiple',
            'accept',
            'checked',
            'selected',
            'aria-required',
            'aria-disabled',
            'aria-checked',
            'aria-expanded',
            'inputmode',
            'autocomplete',
            'min',
            'max',
            'pattern',
            'readonly',
            'href',
            'action',
            'method',
            'enctype',
            'form',
            'formaction',
            'formmethod',
            'formnovalidate',
            'novalidate',
            'name',
            'list',
            'target',
            'aria-selected',
            'aria-pressed',
            ...(['option', 'button'].includes(tag) ||
            ['radio', 'checkbox', 'submit'].includes(attrs.type ?? '')
              ? ['value']
              : []),
          ].includes(a.name),
        )
        .map((a) => [a.name, a.value])
        .sort();
      if (!ignored)
        targets[parent] = { text: hidden ? '' : text, rendered: renderedText[index], full: fullText[index] };
      if (!ignored && descriptions && text) descriptions[parent] = clean(text);
      if (
        !ignored &&
        (text || attributes.length || ['input', 'button', 'form', 'select', 'textarea'].includes(tag))
      )
        facts[parent] = digest(JSON.stringify([attributes, text]));
    }
    if ('childNodes' in node) node.childNodes.forEach((child) => visit(child, parent, hidden, ignored));
  }
  visit(parse(html));
  return { facts, links, targets };
}

export async function session(
  root: string,
  c: Config,
  role: Role,
  profile?: Profile,
  guard: () => void = () => {},
) {
  if (!c.browser) return;
  const browser = await chromium.launch({ headless: true, executablePath: process.env.PCQA_CHROME });
  try {
    const context = await browser.newContext({
      storageState: role.storage ? privatePath(root, role.storage) : undefined,
      serviceWorkers: 'block',
      acceptDownloads: false,
      permissions: [],
    });
    if (!profile && c.explore !== false)
      await context.addInitScript(() => {
        const observed = new WeakSet<EventTarget>();
        Object.defineProperty(window, '__pcqaInteractive', { value: observed });
        const original = EventTarget.prototype.addEventListener;
        EventTarget.prototype.addEventListener = function (type, listener, options) {
          if (
            (this instanceof Element || this === document || this === window) &&
            /^(click|dblclick|keydown|keyup|pointerup|touchend)$/.test(type)
          )
            observed.add(this);
          return original.call(this, type, listener, options);
        };
      });
    await context.routeWebSocket('**/*', (socket) => socket.close());
    const effects = new Set<string>();
    await context.route('**/*', (route) => {
      const request = route.request(),
        url = new URL(request.url());
      const path = url.pathname + url.search;
      const permitted = profile?.allowWrites?.some((w) => w.path === path && request.method() === w.method);
      if (permitted) {
        // Prevent an accidental double submission inside a single approved journey.
        const fingerprint = digest(JSON.stringify([request.method(), path, request.postData()]));
        if (effects.has(fingerprint) && policy(c).replay !== 'auto') return route.abort();
        effects.add(fingerprint);
        try {
          guard();
        } catch {
          return route.abort();
        }
      }
      const ok =
        url.origin === c.origin &&
        (['GET', 'HEAD'].includes(request.method()) || permitted) &&
        !request.redirectedFrom() &&
        !c.exclude?.some((p) => url.pathname.startsWith(p)) &&
        (!request.isNavigationRequest() ||
          (allowed(c, path) &&
            (role.routes.includes(path) || (c.linksUnder ?? ['/']).some((p) => url.pathname.startsWith(p)))));
      return ok ? route.continue() : route.abort();
    });
    return context;
  } catch (e) {
    await browser.close();
    throw e;
  }
}
export async function observe(
  c: Config,
  role: Role,
  route: string,
  context?: BrowserContext,
  guard: () => void = () => {},
) {
  if (!allowed(c, route)) throw Error('Outside scope.');
  const url = c.origin + route,
    started = Date.now();
  const descriptions: Record<string, string> = {},
    gaps: string[] = [];
  let displayed: string | undefined, allDisplayed: string | undefined;
  const fullText: Record<number, string> = {},
    renderedText: Record<number, string> = {},
    masked = new Set<number>();
  let exploration: Awaited<ReturnType<typeof expand>> | undefined;
  let status: number,
    body: string,
    build: string,
    visual = '',
    type: string;
  if (context) {
    const page = await context.newPage();
    try {
      page.setDefaultTimeout(15000);
      page.on('requestfailed', (req) => {
        if (['fetch', 'xhr', 'script', 'document'].includes(req.resourceType())) gaps.push('resource');
      });
      const response = await page.goto(url, { waitUntil: 'load' });
      if (!response || page.url() !== url) throw Error('Unexpected navigation.');
      status = response.status();
      build = response.headers()[(c.buildHeader ?? 'x-build-id').toLowerCase()] ?? '';
      type = response.headers()['content-type'] ?? '';
      if (role.marker && status < 400) await page.locator(role.marker).first().waitFor({ state: 'visible' });
      const masks = (c.hide ?? []).map((s) => page.locator(s));
      for (const mask of masks) {
        const indices = await mask.evaluateAll((nodes) => {
          const all = Array.from(document.querySelectorAll('*'));
          return nodes.map((n) => all.indexOf(n));
        });
        for (const i of indices) masked.add(i);
      }
      body = type.includes('json') ? await response.text() : await page.content();
      if (!type.includes('json'))
        visual = digest(await page.screenshot({ animations: 'disabled', fullPage: true, mask: masks }));
      if (type.includes('html') && status < 400) {
        displayed = await rendered(page, 'body', false, renderedText);
        allDisplayed = await rendered(page, 'body', true, fullText);
      }
      if (c.explore !== false && type.includes('html') && status < 400) {
        const mapped = (c.discovery ?? [])
          .filter((d) => d.role === role.id && d.route === route)
          .flatMap(
            (d) =>
              c.profiles?.[d.operation]?.steps
                ?.filter((step) => step.action !== 'wait')
                .map((step) => step.selector) ?? [],
          );
        exploration = await expand(page, url, c.maxStates ?? 30, guard, mapped, role.marker);
        if (exploration.incomplete) gaps.push('interactive');
      }
    } finally {
      await page.close();
    }
  } else {
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15000) });
    status = response.status;
    build = response.headers.get(c.buildHeader ?? 'x-build-id') ?? '';
    type = response.headers.get('content-type') ?? '';
    body = await response.text();
    if (
      type.includes('html') &&
      c.explore !== false &&
      /<(script|iframe|canvas|form)\b|\son(click|change)\s*=/i.test(body)
    )
      gaps.push('requires-browser');
    if (role.marker && status < 400 && !body.includes(role.marker)) throw Error('Role marker missing.');
  }
  if ([401, 403].includes(status)) gaps.push('permission');
  else if (status !== 404 && (status < 200 || status >= 300)) throw Error('Inspection unavailable.');
  const elapsed = Date.now() - started;
  const { facts, links, targets } = type.includes('html')
    ? htmlFacts(body, c.evidenceText ? descriptions : undefined, renderedText, fullText, masked)
    : {
        facts: { body: digest(body) } as Record<string, string>,
        links: [],
        targets: {} as Record<string, { text: string; rendered?: string; full?: string }>,
      };
  if (exploration) {
    Object.assign(facts, exploration.states);
    links.push(...exploration.links);
  }
  facts.status = String(status);
  if (visual) facts.visual = visual;
  if (c.slowMs) facts.latency = elapsed > c.slowMs ? 'slow' : 'normal';
  const next = new Set<string>();
  for (const href of links) {
    try {
      const target = new URL(href, url);
      const path = target.pathname + target.search;
      if (
        target.origin !== c.origin ||
        !(c.linksUnder ?? ['/']).some((p) => target.pathname.startsWith(p)) ||
        c.exclude?.some((p) => target.pathname.startsWith(p))
      )
        continue;
      if (target.hash.startsWith('#/')) gaps.push('hash-state');
      if (
        !allowed(c, path) ||
        target.username ||
        target.password ||
        /\/(logout|signout|delete|remove)(\/|$)/i.test(target.pathname)
      ) {
        gaps.push('restricted-link');
        continue;
      }
      next.add(path);
    } catch {
      /* malformed link */
    }
  }
  const observation: Observation = {
    route,
    role: role.id,
    build: build ? digest(build) : '',
    facts,
    descriptions,
    anchors: Object.fromEntries(Object.entries(targets).map(([id, target]) => [id, digest(target.text)])),
    links: [...next].sort(),
    elapsed,
  };
  const text: string[] = [];
  function visible(n: DefaultTreeAdapterMap['node']) {
    if ('tagName' in n && ['script', 'style', 'head', 'template', 'noscript'].includes(n.tagName)) return;
    if (
      'tagName' in n &&
      n.attrs.some(
        (a) =>
          a.name === 'hidden' ||
          (a.name === 'style' && /(display\s*:\s*none|visibility\s*:\s*hidden)/i.test(a.value)),
      )
    )
      return;
    if ('value' in n) text.push(n.value);
    if ('childNodes' in n) n.childNodes.forEach(visible);
  }
  if (type.includes('html')) visible(parse(body));
  return {
    observation,
    targets,
    gaps: [...new Set(gaps)],
    displayed,
    allDisplayed,
    body: type.includes('html') ? text.join(' ').replace(/\s+/g, ' ') : body,
  };
}

export async function journey(
  root: string,
  c: Config,
  p: Profile,
  k: import('./model.js').Check,
  key: string,
  guard: () => void,
) {
  const context = p.steps
    ? await session(
        root,
        c,
        c.roles.find((r) => r.id === p.role)!,
        p,
        guard,
      )
    : undefined;
  try {
    return await perform(c, p, k, key, context, guard);
  } finally {
    await context?.browser()?.close();
  }
}
export async function collect(root: string, state: State, trigger: string, guard: () => void): Promise<Scan> {
  const c = state.config!;
  const scan: Scan = {
    id: randomUUID(),
    at: now(),
    trigger,
    observations: [],
    gaps: [],
    sources: [],
    known: 0,
  };
  await inventory(root, c, scan);
  guard();
  for (const role of c.roles) {
    const routes = new Set([
      ...role.routes,
      ...(scan.expected ?? [])
        .filter((key) => key.startsWith(role.id + ':'))
        .map((key) => key.slice(role.id.length + 1)),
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
          const {
            observation: o,
            body,
            gaps,
            displayed,
            allDisplayed,
            targets,
          } = await observe(c, role, route, context, guard);
          for (const gap of gaps) scan.gaps.push(keyOf(o) + '#' + gap);
          if (gaps.includes('permission')) {
            scan.gaps.push(keyOf(o));
            const old = state.known[keyOf(o)];
            if (old) o.facts = { ...old.facts, status: o.facts.status! };
            scan.observations.push(o);
            continue;
          }
          // Only a previously confirmed, failed assertion can identify a fix candidate.
          for (const task of state.board.filter(
            (t) => t.status === 'defect' && t.execution === executionKey(c),
          )) {
            for (const [i, k] of (task.plan?.cases ?? []).entries()) {
              if (
                keyOf(k) !== keyOf(o) ||
                !task.results.some((r) => r.attempt === task.attempt && r.index === i && !r.passed)
              )
                continue;
              const p = k.operation ? c.profiles?.[k.operation] : undefined;
              let passed = false;
              if (k.operation) {
                if (
                  p?.permission !== 'read' ||
                  !c.operations?.includes(k.operation) ||
                  ['retest', 'execute', 'data', ...(k.regression ? ['regression'] : [])].some(
                    (a) => policy(c)[a] !== 'auto',
                  )
                )
                  continue;
                guard();
                const probe = await journey(root, c, p, k, scan.id + ':probe:' + task.id + ':' + i, guard);
                passed =
                  probe.passed &&
                  bound(k, targets) &&
                  probe.builds.every((b) => b === o.build) &&
                  (!o.build || probe.builds.length > 0);
              } else if (assertions(k).length) {
                if (
                  assertions(k).some((a) => a.kind === 'rendered' || a.kind === 'not-rendered') &&
                  displayed === undefined
                )
                  continue;
                passed = assertion(k, Number(o.facts.status), body, false, displayed, allDisplayed, targets);
              }
              if (passed) (scan.matches ??= []).push(task.id + ':' + i);
            }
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
  if (new Set(scan.observations.map((o) => o.build)).size > 1) scan.gaps.push('scope:mixed builds');
  for (const item of c.discovery ?? []) {
    guard();
    const observation = scan.observations.find((o) => keyOf(o) === keyOf(item));
    const operation = keyOf(item) + '#' + item.operation;
    if (
      !observation ||
      state.inspections?.[operation] ||
      scan.gaps.includes('scope:mixed builds') ||
      Number(observation.facts.status) >= 400
    ) {
      scan.gaps.push(operation);
      continue;
    }
    const key = scan.id + ':' + operation;
    if (operationActions(item.permission).some((action) => policy(c)[action] !== 'auto')) {
      scan.gaps.push(operation);
      continue;
    }
    if (item.permission !== 'read') {
      const approved = edit(root, (s) => {
        const id = effect(c, item);
        if (s.writes?.[id] && policy(c).replay !== 'auto') return false;
        (s.inspections ??= {})[operation] = key;
        (s.writes ??= {})[id] = key;
        return true;
      });
      if (!approved) {
        scan.gaps.push(operation + ' replay');
        continue;
      }
    }
    try {
      guard();
      const p = c.profiles?.[item.operation];
      const result = p
        ? await journey(
            root,
            c,
            p,
            {
              role: item.role,
              route: item.route,
              expected: 'Observation only',
              contains: '',
              operation: item.operation,
            },
            key,
            guard,
          )
        : await adapter(c, 'discover', { ...item, key });
      if (
        p &&
        (result.builds.some((b: string) => b !== observation.build) ||
          (observation.build && !result.builds.length))
      ) {
        scan.gaps.push(operation + ' build mismatch');
        continue;
      }
      if (result.status >= 400) throw Error('Discovery unavailable.');
      requireText(result.reference);
      requireText(result.fingerprint);
      observation.facts['workflow:' + item.operation] = digest(result.fingerprint);
      // Workflow receipts belong to route observations, not the global requirement revision.
      (scan.receipts ??= []).push(result.reference);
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
  await gather(c, scan, guard);
  // Count newly discovered links as part of the expected inventory, even when a ceiling stops traversal.
  scan.expected = [
    ...new Set([
      ...(scan.expected ?? []),
      ...Object.keys(state.known),
      ...scan.observations.flatMap((o) => [keyOf(o), ...o.links.map((link) => o.role + ':' + link)]),
    ]),
  ];
  for (const target of scan.expected)
    if (!scan.observations.some((o) => keyOf(o) === target) && !scan.gaps.includes(target))
      scan.gaps.push(target);
  scan.severity = scan.gaps.length
    ? scan.gaps.some((g) => !g.startsWith('source:'))
      ? 'critical'
      : 'warning'
    : 'clear';
  scan.scope = digest(JSON.stringify([c.environment, c.origin, c.roles]));
  // Never classify a missing workflow response as removal.
  for (const o of scan.observations) {
    for (const [facet, value] of Object.entries(state.known[keyOf(o)]?.facts ?? {})) {
      if (
        (facet.startsWith('workflow:') ||
          (facet.startsWith('interactive:') && scan.gaps.includes(keyOf(o) + '#interactive'))) &&
        !(facet in o.facts)
      )
        o.facts[facet] = value;
    }
  }
  guard();
  return scan;
}
