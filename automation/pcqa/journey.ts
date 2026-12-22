import { assertions } from './criteria.js';
import type { Page, BrowserContext } from 'playwright';
import { allowed, hash, keyOf, type Check, type Config, type Role } from './model.js';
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
export async function rendered(page: Page, selector = 'body', full = false) {
  const scope = page.locator(selector);
  if (!(await scope.isVisible())) return '';
  return scope.evaluate((root, full) => {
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
      if (shown) parts.push(n.textContent);
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  }, full);
}
export function assertion(
  k: Check,
  status: number,
  body: string,
  visible = false,
  displayed?: string,
  allDisplayed?: string,
) {
  const tests = assertions(k);
  if (!tests.length || (!tests.some((a) => a.kind === 'status') && (status < 200 || status >= 300)))
    return false;
  return tests.every((a) => {
    if (a.kind === 'status') return status === Number(a.value);
    if (a.kind === 'rendered' || a.kind === 'not-rendered') {
      const evidence = a.kind === 'rendered' ? displayed : allDisplayed;
      if (evidence === undefined) throw Error('Incomplete inspection. Browser rendering required.');
      return a.kind === 'rendered' ? evidence.includes(a.value) : !evidence.includes(a.value);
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
    return a.kind === 'absent' ? !body.includes(a.value) : a.kind === 'text' && body.includes(a.value);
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
  let allDisplayed: string | undefined;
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
        if (res.request().isNavigationRequest() && res.frame() === page.mainFrame()) status = res.status();
      });
      status = (await page.goto(c.origin + p.route))?.status() ?? 0;
      const role = c.roles.find((r) => r.id === p.role)!;
      if (role.marker) await page.locator(role.marker).first().waitFor({ state: 'visible' });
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
      body = await rendered(page, p.selector);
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
      body:
        method === 'GET'
          ? undefined
          : JSON.stringify(
              Object.fromEntries(
                Object.entries(p.body ?? {}).map(([name, value]) => [name, interpolate(value)]),
              ),
            ),
    });
    const build = response.headers.get(header);
    if (build) builds.add(digest(build));
    status = response.status;
    body = await response.text();
  }
  if (!status) throw Error('Unknown journey result.');
  return {
    passed: assertion(k, status, body, visible, p.steps ? body : undefined, allDisplayed),
    builds: [...builds],
    status,
    fingerprint: hash([status, body]),
    reference: 'HTTP ' + status + ' SHA-256 ' + hash(body),
  };
}

// Explore reversible controls only. Replay each branch from the starting page with writes blocked.
export async function expand(
  page: Page,
  url: string,
  limit: number,
  guard: () => void,
  mapped: string[] = [],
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
      ? ',div[id]:not(:has(*)),span[id]:not(:has(*)),[data-action]:not(a),[style*="cursor"]:not(a)'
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
