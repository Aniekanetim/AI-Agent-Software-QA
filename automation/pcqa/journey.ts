import type { Page, BrowserContext } from 'playwright';
import { allowed, hash, keyOf, type Check, type Config, type Role } from './model.js';
import { requireText } from '../shared/store.js';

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
      !['read', 'test-data', 'reversible', 'simulation', 'cleanup', 'accounts', 'write'].includes(p.permission)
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
export function assertion(k: Check, status: number, body: string, visible = false) {
  const a = k.assertion;
  if (!a) return status < 400 && body.includes(k.contains!);
  if (a.kind === 'status') return status === Number(a.value);
  if (a.kind === 'visible') return status < 400 && visible;
  if (a.kind === 'json') {
    let value = JSON.parse(body);
    for (const part of a.path!.split('.')) {
      if (!value || !Object.hasOwn(value, part)) return false;
      value = value[part];
    }
    return JSON.stringify(value) === a.value;
  }
  return (
    status < 400 && (a.kind === 'absent' ? !body.includes(a.value) : a.kind === 'text' && body.includes(a.value))
  );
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
  let status = 0,
    body = '',
    visible = false;
  guard();
  if (p.steps) {
    if (!context) throw Error('Browser required.');
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    try {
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
            await el.setInputFiles({ name: 'fixture.txt', mimeType: 'text/plain', buffer: Buffer.from(value) });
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
      body = await page.locator(p.selector ?? 'body').innerText();
      if (k.assertion?.kind === 'visible') visible = await page.locator(k.assertion.value).isVisible();
    } finally {
      await page.close();
    }
  } else {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', 'Idempotency-Key': hash(key) };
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
              Object.fromEntries(Object.entries(p.body ?? {}).map(([name, value]) => [name, interpolate(value)])),
            ),
    });
    status = response.status;
    body = await response.text();
  }
  if (!status) throw Error('Unknown journey result.');
  return {
    passed: assertion(k, status, body, visible),
    status,
    fingerprint: hash([status, body]),
    reference: 'HTTP ' + status + ' SHA-256 ' + hash(body),
  };
}

// Explore reversible controls only. Replay each branch from the starting page with writes blocked.
export async function expand(page: Page, url: string, limit: number, guard: () => void) {
  const selector = '[role=tab],summary,button[aria-controls],button[aria-haspopup],[role=button][aria-expanded]';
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
          await page.locator(selector).nth(index).click({ timeout: 2000 });
        }
        if (new URL(page.url()).origin !== new URL(url).origin) throw Error('Unexpected origin.');
      }
      const text = await page.locator('body').innerText({ timeout: 3000 });
      const shape = hash([
        page.url(),
        text,
        await page
          .locator(selector)
          .evaluateAll((ns) => ns.map((n) => [n.getAttribute('aria-selected'), n.getAttribute('aria-expanded')])),
      ]);
      if (seen.has(shape)) continue;
      seen.add(shape);
      if (path.length) states['interactive:' + path.join('.')] = shape;
      links.push(
        ...(await page.locator('a[href]').evaluateAll((ns) => ns.map((n) => (n as HTMLAnchorElement).href))),
      );
      const items = page.locator(selector);
      for (let j = 0; j < (await items.count()); j++) {
        const item = items.nth(j);
        if (!(await item.isVisible()) || !(await item.isEnabled())) continue;
        if (await item.evaluate((n) => n.matches('button[type=submit],button:not([type])') && !!n.closest('form')))
          continue;
        if (queue.length <= limit) queue.push([...path, j]);
        else incomplete = true;
      }
    } catch {
      incomplete = true;
    }
  }
  return { states, links, incomplete };
}
