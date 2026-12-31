import { assertions } from './criteria.js';
import type { Page, BrowserContext, Request } from 'playwright';
import { requestBody, allowed, hash, keyOf, type Check, type Config, type Role } from './model.js';
import { digest, requireText } from '../shared/store.js';

type Step = {
  selector: string;
  action: 'click' | 'fill' | 'select' | 'check' | 'upload' | 'wait';
  value?: string;
};
export type Profile = {
  role: string;
  route: string;
  permission: 'read' | 'test-data' | 'reversible' | 'simulation' | 'cleanup' | 'accounts' | 'write';
  steps?: Step[];
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
  body?: Record<string, string>;
  selector?: string;
  fields?: string[];
  allowWrites?: { path: string; method: string }[];
  tokenEnv?: string;
  responseMarker?: string;
  response?: { method: string; path: string };
};
export function validateProfiles(c: Config) {
  for (const [name, p] of Object.entries(c.profiles ?? {})) {
    requireText(name);
    if (
      !c.roles.some((r) => r.id === p.role && r.routes.includes(p.route)) ||
      !allowed(c, p.route) ||
      !['read', 'test-data', 'reversible', 'simulation', 'cleanup', 'accounts', 'write'].includes(
        p.permission,
      )
    )
      throw Error('Invalid operation scope.');
    if (p.method && !['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(p.method))
      throw Error('Invalid operation method.');
    if (p.permission === 'read' && ((p.method && p.method !== 'GET') || p.allowWrites?.length))
      throw Error('Read permission cannot write.');
    if (p.tokenEnv && !/^PCQA_API_[A-Z0-9_]+$/.test(p.tokenEnv))
      throw Error('Use a PCQA_API_ credential reference.');
    for (const w of p.allowWrites ?? [])
      if (!allowed(c, w.path) || !['POST', 'PUT', 'PATCH', 'DELETE'].includes(w.method))
        throw Error('Invalid write path.');
    if (p.responseMarker !== undefined) requireText(p.responseMarker);
    if (!p.steps && c.browser && c.roles.find((r) => r.id === p.role)?.marker && !p.responseMarker)
      throw Error('Provide an API role response marker before enabling this operation.');
    if (
      p.response &&
      (!p.steps ||
        !allowed(c, p.response.path) ||
        (p.response.method !== 'GET' &&
          !p.allowWrites?.some((w) => w.method === p.response!.method && w.path === p.response!.path)))
    )
      throw Error('Invalid operation response selection.');
    if (p.steps && p.allowWrites?.length && p.response?.method === 'GET')
      throw Error('Bind a writing journey to its write response.');
    if (p.steps && !c.browser) throw Error('Use browser mode for journeys.');
    for (const step of p.steps ?? []) {
      requireText(step.selector);
      if (!['click', 'fill', 'select', 'check', 'upload', 'wait'].includes(step.action))
        throw Error('Invalid journey step.');
    }
  }
  for (const step of c.discovery ?? []) {
    const p = c.profiles?.[step.operation];
    if (p && (p.permission !== step.permission || keyOf(p) !== keyOf(step)))
      throw Error('Discovery scope mismatch.');
  }
}
export async function rendered(
  page: Page,
  selector = 'body',
  full = false,
  elements?: Record<number, string>,
) {
  const scope = page.locator(selector);
  if (!(await scope.isVisible())) return '';
  const result = await scope.evaluate((root, full) => {
    const indexes = new Map(Array.from(document.querySelectorAll('*'), (el, i) => [el, i] as const));
    const texts: Record<number, string> = {};
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const parts: string[] = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || !n.textContent?.trim()) continue;
      const css = getComputedStyle(el);
      if (
        !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) ||
        css.color === 'rgba(0, 0, 0, 0)' ||
        css.fontSize === '0px'
      )
        continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const shown = [...range.getClientRects()].some((rect) => {
        if (!rect.width || !rect.height) return false;
        const x = rect.left + rect.width / 2,
          y = rect.top + rect.height / 2;
        if (full) return true;
        if (x < 0 || x >= innerWidth || y < 0 || y >= innerHeight) return false;
        const hit = document.elementFromPoint(x, y);
        return hit === el || (!!hit && el.contains(hit));
      });
      if (shown) {
        parts.push(n.textContent);
        const i = indexes.get(el)!;
        texts[i] = ((texts[i] ?? '') + ' ' + n.textContent).replace(/\s+/g, ' ').trim();
      }
    }
    return { text: parts.join(' ').replace(/\s+/g, ' ').trim(), texts };
  }, full);
  if (elements) Object.assign(elements, result.texts);
  return result.text;
}
// A positional path is ambiguous when a sibling moves, including a sibling of an ancestor.
// Stable IDs reset the path. Keep only a digest of the surrounding structure.
export function positionKey(anchors: Record<string, string>, facet: string) {
  const peers = new Set<string>();
  for (let path = facet; path; path = path.substring(0, path.lastIndexOf('/'))) {
    const group = path.replace(/:\d+$/, '');
    for (const id of Object.keys(anchors)) {
      if (id !== path && id.replace(/:\d+$/, '') === group) peers.add(id);
    }
  }
  return hash([...peers].map((id) => [id, anchors[id]]));
}
function matchesText(text: string | undefined, a: NonNullable<Check['assertion']>) {
  return (
    text !== undefined &&
    (a.comparison === 'equals'
      ? text.trim().replace(/\s+/g, ' ') === a.value.trim().replace(/\s+/g, ' ')
      : text.includes(a.value))
  );
}
export function bound(k: Check, targets: Record<string, { text: string; rendered?: string; full?: string }>) {
  if (!k.bindings?.length) return true;
  const anchors = Object.fromEntries(
    Object.entries(targets).map(([id, target]) => [id, digest(target.text)]),
  );
  return assertions(k).every((a) => {
    const binding = k.bindings?.find((b) => b.kind === a.kind && b.value === a.value);
    if (!binding) return true;
    if (binding.position !== positionKey(anchors, binding.facet)) return false;
    const target = targets[binding.facet];
    const match = matchesText(
      a.kind === 'text' ? target?.text : a.kind === 'not-rendered' ? target?.full : target?.rendered,
      a,
    );
    return !!target && (a.kind === 'not-rendered' ? !match : match);
  });
}
export function assertion(
  k: Check,
  status: number,
  body: string,
  visible = false,
  displayed?: string,
  allDisplayed?: string,
  targets?: Record<string, { text: string; rendered?: string; full?: string }>,
) {
  const tests = assertions(k);
  if (!tests.length || (!tests.some((a) => a.kind === 'status') && (status < 200 || status >= 300)))
    return false;
  if (targets && !bound(k, targets)) return false;
  return tests.every((a) => {
    if (targets && k.bindings?.some((b) => b.kind === a.kind && b.value === a.value)) return true;
    if (a.kind === 'status') return status === Number(a.value);
    if (a.kind === 'rendered' || a.kind === 'not-rendered') {
      const evidence = a.kind === 'rendered' ? displayed : allDisplayed;
      if (evidence === undefined) throw Error('Incomplete inspection. Browser rendering required.');
      return a.kind === 'rendered' ? matchesText(evidence, a) : !matchesText(evidence, a);
    }
    if (a.kind === 'visible' || a.kind === 'enabled') return visible;
    if (a.kind === 'json') {
      let value;
      try {
        value = JSON.parse(body);
      } catch {
        return false;
      }
      for (const part of a.path!.split('.')) {
        if (value == null || !Object.hasOwn(value, part)) return false;
        value = value[part];
      }
      return JSON.stringify(value) === a.value;
    }
    return a.kind === 'absent' ? !matchesText(body, a) : a.kind === 'text' && matchesText(body, a);
  });
}
export async function perform(
  c: Config,
  p: Profile,
  k: Check,
  key: string,
  context?: BrowserContext,
  guard: () => void = () => {},
) {
  if (keyOf(k) !== keyOf(p) || !allowed(c, p.route)) throw Error('Journey scope mismatch.');
  const data = k.data ?? {};
  if (Object.keys(data).some((name) => !p.fields?.includes(name))) throw Error('Unapproved data field.');
  const interpolate = (text: string) =>
    text.replace(/\{(\w+)\}/g, (_, name: string) => {
      if (name === 'run') return key.slice(0, 12);
      if (typeof data[name] !== 'string') throw Error('Missing test data.');
      return data[name]!;
    });
  const header = (c.buildHeader ?? 'x-build-id').toLowerCase();
  const builds = new Set<string>();
  let allDisplayed: string | undefined, displayed: string | undefined;
  const role = c.roles.find((r) => r.id === p.role)!;
  const requests: Request[] = [];
  const selected = (r: Request) => {
    const url = new URL(r.url());
    if (url.origin !== c.origin) return false;
    const path = url.pathname + url.search;
    return p.response
      ? path === p.response.path && r.method() === p.response.method
      : p.allowWrites?.length
        ? p.allowWrites.some((w) => w.path === path && w.method === r.method())
        : !['GET', 'HEAD'].includes(r.method()) ||
          ['xhr', 'fetch'].includes(r.resourceType()) ||
          (r.isNavigationRequest() && !r.frame().parentFrame());
  };
  let status = 0,
    body = '',
    visible = false;
  guard();
  if (p.steps) {
    if (!context) throw Error('Browser required.');
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    try {
      page.on('response', (res) => {
        if (new URL(res.url()).origin !== c.origin) return;
        const build = res.headers()[header];
        if (build) builds.add(digest(build));
      });
      status = (await page.goto(c.origin + p.route))?.status() ?? 0;
      if (role.marker) await page.locator(role.marker).first().waitFor({ state: 'visible' });
      page.on('request', (r) => {
        if (selected(r)) requests.push(r);
      });
      for (const step of p.steps) {
        guard();
        const el = page.locator(step.selector),
          value = interpolate(step.value ?? '');
        switch (step.action) {
          case 'fill':
            await el.fill(value);
            break;
          case 'select':
            await el.selectOption(value);
            break;
          case 'check':
            await el.check();
            break;
          case 'upload':
            await el.setInputFiles({
              name: 'fixture.txt',
              mimeType: 'text/plain',
              buffer: Buffer.from(value),
            });
            break;
          case 'wait':
            await el.waitFor({ state: 'visible' });
            break;
          case 'click':
            await el.click();
            break;
        }
      }
      if (p.selector) await page.locator(p.selector).waitFor({ state: 'visible' });
      const responseRequired = assertions(k).some((a) => a.kind === 'status' || a.kind === 'json');
      const capture = !!(requests.length || p.response || p.allowWrites?.length || responseRequired);
      if (capture) {
        if (!requests.length)
          await page.waitForRequest(selected, { timeout: 5000 }).catch(() => {
            throw Error('Incomplete inspection. Operation response missing.');
          });
        if (requests.length !== 1) throw Error('Incomplete inspection. Select one operation response.');
        let timeout: ReturnType<typeof setTimeout> | undefined;
        const response = await Promise.race([
          requests[0]!.response(),
          new Promise<never>((_, reject) => {
            timeout = setTimeout(() => reject(Error('Incomplete inspection. Operation timed out.')), 15000);
          }),
        ]).finally(() => clearTimeout(timeout));
        if (!response) throw Error('Incomplete inspection. Operation response missing.');
        status = response.status();
        if (!response.headers()[header] && builds.size)
          throw Error('Application changed. Operation build missing.');
        body = await response.text();
        if (requests.length !== 1) throw Error('Incomplete inspection. Multiple operation responses.');
      }
      displayed = await rendered(page, p.selector);
      if (!capture) body = displayed;
      if (assertions(k).some((a) => a.kind === 'not-rendered'))
        allDisplayed = await rendered(page, 'body', true);
      const control = assertions(k).find((a) => a.kind === 'enabled' || a.kind === 'visible');
      if (control) {
        const element = page.locator(control.value);
        visible =
          (await element.isVisible()) &&
          (await element.evaluate((el) => {
            const r = el.getBoundingClientRect();
            const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return (
              el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
              !!hit &&
              el.contains(hit)
            );
          })) &&
          (control.kind !== 'enabled' || (await element.isEnabled()));
      }
      if (role.marker && !(await page.locator(role.marker).first().isVisible()))
        throw Error('Incomplete inspection. Role marker lost.');
      if (requests.length !== Number(capture))
        throw Error('Incomplete inspection. Multiple operation responses.');
    } finally {
      await page.close();
    }
  } else {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Idempotency-Key': hash(key),
    };
    if (p.tokenEnv) {
      const token = process.env[p.tokenEnv];
      requireText(token);
      headers.Authorization = 'Bearer ' + token;
    }
    const method = p.method ?? 'GET';
    const response = await fetch(c.origin + p.route, {
      method,
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
      body: method === 'GET' ? undefined : JSON.stringify(requestBody(p.body, interpolate)),
    });
    const build = response.headers.get(header);
    if (build) builds.add(digest(build));
    status = response.status;
    body = await response.text();
  }
  const marker = p.responseMarker ?? (!p.steps && !c.browser ? role.marker : undefined);
  if (marker && !body.includes(marker)) throw Error('Incomplete inspection. Operation role marker missing.');
  if (!status) throw Error('Unknown journey result.');
  return {
    passed: assertion(k, status, body, visible, displayed, allDisplayed),
    builds: [...builds],
    status,
    fingerprint: hash([status, body, displayed]),
    reference: 'HTTP ' + status + ' SHA-256 ' + hash([body, displayed]),
  };
}

// Explore reversible controls only. Replay each branch from the starting page with writes blocked.
export async function expand(
  page: Page,
  url: string,
  limit: number,
  guard: () => void,
  mapped: string[] = [],
  marker?: string,
) {
  const delegated = await page.evaluate(() => {
    const handlers = (window as Window & { __pcqaInteractive?: WeakSet<EventTarget> }).__pcqaInteractive;
    return (
      (!!document.scripts.length && (handlers?.has(document) || handlers?.has(window))) ||
      !!document.onclick ||
      !!window.onclick
    );
  });
  const selector =
    '[role=tab],summary,button,[role=button],input[type=button],[onclick]:not(a),[tabindex]:not(a,input,textarea,select,[tabindex="-1"]),[role=menuitem],[role=switch],[role=link]:not(a)' +
    (delegated
      ? ',*:is([id],[class]):not(a,input,script,style):not(:has(*)),[data-action]:not(a),[style*="cursor"]:not(a)'
      : '');
  const navigable = (item: ReturnType<Page['locator']>) =>
    item.evaluate((n) => {
      if (n.closest('form') || n.hasAttribute('form') || n.matches('[type=submit],[type=reset]'))
        return false;
      const label = n.getAttribute('aria-label') || n.textContent || n.getAttribute('value') || '';
      if (
        /\b(delete|remove|send|buy|pay|submit|logout|sign out|save|create|confirm|cancel|transfer)\b/i.test(
          label,
        )
      )
        return false;
      return (
        n.matches('[role=tab],summary,[aria-controls],[aria-haspopup],[aria-expanded]') ||
        /^(open|view|show|more|next|previous|expand|details|menu|close|back)\b/i.test(label.trim())
      );
    });
  const queue: number[][] = [[]],
    seen = new Set<string>(),
    links: string[] = [],
    states: Record<string, string> = {};
  let incomplete = false;
  for (let i = 0; i < queue.length; i++) {
    if (i > limit) {
      incomplete = true;
      break;
    }
    const path = queue[i]!;
    try {
      if (path.length) {
        guard();
        await page.goto(url);
        for (const index of path) {
          guard();
          const target = page.locator(selector).nth(index);
          if (!(await navigable(target))) throw Error('Changed navigation control.');
          await target.click({ timeout: 2000 });
          if (marker && !(await page.locator(marker).first().isVisible())) throw Error('Role marker lost.');
        }
        if (new URL(page.url()).origin !== new URL(url).origin) throw Error('Unexpected origin.');
      }
      // Only explicitly declared journey selectors account for controls we cannot safely probe.
      const covered = async (selector: string, index: number) => {
        const handle = await page.locator(selector).nth(index).elementHandle({ timeout: 1500 });
        if (!handle) return false;
        try {
          for (const step of mapped)
            if (
              await page
                .locator(step)
                .evaluateAll((nodes, current) => nodes.some((node) => node === current), handle)
            )
              return true;
          return false;
        } finally {
          await handle.dispose();
        }
      };
      const controls =
        'iframe,canvas,input:not([type=hidden],[type=button]),select,textarea,[contenteditable=true]';
      // Account for listeners on custom controls without activating unknown operations.
      const untracked = await page.evaluate((selector) => {
        const observed = (window as Window & { __pcqaInteractive?: WeakSet<EventTarget> }).__pcqaInteractive;
        return [...document.querySelectorAll('*')].some(
          (el) =>
            observed?.has(el) &&
            !el.matches(selector + ',a,input,textarea,select') &&
            el.getClientRects().length > 0,
        );
      }, selector);
      if (untracked) incomplete = true;
      const fields = page.locator(controls);
      for (let j = 0; j < (await fields.count()); j++) {
        if ((await fields.nth(j).isVisible()) && !(await covered(controls, j))) incomplete = true;
      }
      const text = await page.locator('body').innerText({ timeout: 3000 });
      const shape = hash([
        page.url(),
        text,
        await page
          .locator(selector)
          .evaluateAll((ns) =>
            ns.map((n) => [n.getAttribute('aria-selected'), n.getAttribute('aria-expanded')]),
          ),
      ]);
      if (seen.has(shape)) continue;
      seen.add(shape);
      if (path.length) states['interactive:' + path.join('.')] = shape;
      links.push(
        ...(await page.locator('a[href]').evaluateAll((ns) => ns.map((n) => (n as HTMLAnchorElement).href))),
      );
      const items = page.locator(selector);
      if (delegated && !(await items.count()) && !path.length) incomplete = true;
      for (let j = 0; j < (await items.count()); j++) {
        const item = items.nth(j);
        if (!(await item.isVisible()) || !(await item.isEnabled())) continue;
        const safe = await navigable(item);
        if (!safe) {
          if (!(await covered(selector, j))) incomplete = true;
          continue;
        }
        if (queue.length <= limit) queue.push([...path, j]);
        else incomplete = true;
      }
    } catch {
      incomplete = true;
    }
  }
  return { states, links, incomplete };
}
