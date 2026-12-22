import { execFileSync } from 'node:child_process';
import { requireText, assertNonsecret } from '../shared/store.js';
import { addInput, clean } from './knowledge.js';
import { hash, type Config, type Scan } from './model.js';

export type Destination =
  | { kind: 'slack' | 'email' | 'clickup' | 'github'; target: string }
  | { kind: 'teams'; team: string; target: string }
  | { kind: 'jira'; site: string; target: string; issueType: string }
  | { kind: 'desktop' | 'assistant' };
export type Feed = {
  name: string;
  kind: 'github' | 'slack' | 'figma' | 'json';
  target: string;
  pointer?: string;
  since?: string;
};
export function endpoint(raw: string) {
  const url = new URL(raw);
  if (
    url.username ||
    url.password ||
    url.hash ||
    url.search ||
    !(
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
    )
  )
    throw Error('Use a secure endpoint without credentials.');
  return url;
}
function secret(name: string) {
  const value = process.env['PCQA_' + name];
  requireText(value, 'Provider credential');
  return value;
}
const enc = (value: string) => {
  requireText(value);
  if (['.', '..'].includes(value)) throw Error('Invalid identifier.');
  return encodeURIComponent(value);
};
function repo(value: string) {
  const [owner, name, ...tail] = value.split('/');
  if (!owner || !name || tail.length) throw Error('Use owner/repository.');
  return 'https://api.github.com/repos/' + enc(owner) + '/' + enc(name);
}
const bearer = (name: string) => ({ Authorization: 'Bearer ' + secret(name) });
async function api(url: string, headers: Record<string, string>, body?: unknown) {
  const result = await fetch(url, {
    headers: { ...headers, Accept: 'application/json', 'Content-Type': 'application/json' },
    method: body ? 'POST' : 'GET',
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000),
    redirect: 'error',
  });
  if (!result.ok) throw Error('Provider rejected request ' + result.status);
  return result.status === 202 || result.status === 204
    ? { id: result.headers.get('request-id') }
    : ((await result.json()) as Record<string, any>);
}
export function pointer(data: unknown, path?: string) {
  for (const part of path?.split('.') ?? []) {
    if (!data || typeof data !== 'object' || !Object.hasOwn(data, part))
      throw Error('Missing configured field.');
    data = (data as Record<string, unknown>)[part];
  }
  if (data === undefined || data === null) throw Error('No data returned.');
  return data;
}
export async function signals(c: Config) {
  const signals: Record<string, string> = {};
  for (const w of c.watches ?? []) {
    const url = endpoint(w.url);
    if (w.github && url.hostname !== 'api.github.com') throw Error('Invalid GitHub API host.');
    const data = await api(url.href, w.github ? bearer('GITHUB_TOKEN') : {});
    signals[w.type] = hash(pointer(data, w.pointer));
  }
  return signals;
}
export async function gather(c: Config, scan: Scan, guard: () => void) {
  for (const feed of c.feeds ?? []) {
    guard();
    try {
      let data: unknown;
      if (feed.kind === 'github') {
        const base = repo(feed.target);
        const headers = bearer('GITHUB_TOKEN');
        const issues: Record<string, any>[] = [];
        for (let page = 1; page <= 20; page++) {
          guard();
          const batch = await api(base + '/issues?state=open&per_page=100&page=' + page, headers);
          if (!Array.isArray(batch)) throw Error('Missing issues.');
          issues.push(...batch);
          if (batch.length < 100) break;
          if (page === 20) scan.gaps.push('source:' + feed.name + ' issue limit');
        }
        for (const issue of issues.filter((i) => !i.pull_request))
          scan.tickets!.push({ id: issue.html_url, title: clean(issue.title) });
        if (feed.since && !Number.isFinite(Date.parse(feed.since))) throw Error('Invalid history start.');
        const since = feed.since ? '&since=' + enc(new Date(feed.since).toISOString()) : '';
        const commits: [string, string][] = [];
        for (let page = 1; page <= 20; page++) {
          guard();
          const batch = await api(base + '/commits?per_page=100&page=' + page + since, headers);
          if (!Array.isArray(batch)) throw Error('Missing commits.');
          for (const row of batch) commits.push([row.sha, row.commit.message]);
          if (batch.length < 100) break;
          if (page === 20) scan.gaps.push('source:' + feed.name + ' commit limit');
        }
        data = { issues: issues.map((i) => [i.number, i.title]), commits };
      } else if (feed.kind === 'slack') {
        const response = await api(
          'https://slack.com/api/conversations.history?channel=' + enc(feed.target) + '&limit=15',
          bearer('SLACK_TOKEN'),
        );
        if (!response.ok) throw Error('Slack unavailable.');
        const messages = response.messages.map((m: any) => m.text);
        let next = response;
        for (let page = 1; next.has_more && page < 10; page++) {
          guard();
          const cursor = next.response_metadata?.next_cursor;
          if (!cursor) break;
          next = await api(
            'https://slack.com/api/conversations.history?channel=' +
              enc(feed.target) +
              '&limit=15&cursor=' +
              enc(cursor),
            bearer('SLACK_TOKEN'),
          );
          if (!next.ok) throw Error('Slack unavailable.');
          messages.push(...next.messages.map((m: any) => m.text));
        }
        if (next.has_more) scan.gaps.push('source:' + feed.name + ' message limit');
        data = messages;
      } else if (feed.kind === 'figma')
        data = await api('https://api.figma.com/v1/files/' + enc(feed.target), {
          'X-Figma-Token': secret('FIGMA_TOKEN'),
        });
      else data = await api(endpoint(feed.target).href, {});
      const selected = pointer(data, feed.pointer);
      scan.sources.push(feed.name + ' ' + hash(selected));
      addInput(scan, feed.name, JSON.stringify(selected));
    } catch {
      scan.gaps.push('source:' + feed.name);
    }
  }
}
function desktop(text: string) {
  const opts = { windowsHide: true, timeout: 15000, env: { ...process.env, PCQA_NOTICE: text } };
  if (process.platform === 'win32')
    execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        'Add-Type -AssemblyName System.Windows.Forms; $n=New-Object System.Windows.Forms.NotifyIcon; $n.Icon=[Drawing.SystemIcons]::Information; $n.Visible=$true; $n.ShowBalloonTip(4000,"PCQA",$env:PCQA_NOTICE,[Windows.Forms.ToolTipIcon]::Info); Start-Sleep -Seconds 4; $n.Dispose()',
      ],
      opts,
    );
  else if (process.platform === 'darwin')
    execFileSync(
      'osascript',
      ['-e', 'display notification (system attribute "PCQA_NOTICE") with title "PCQA"'],
      opts,
    );
  else execFileSync('notify-send', ['--', 'PCQA', text], opts);
}
export async function send(d: Destination, text: string, key: string, existing?: string) {
  assertNonsecret(text);
  const title = 'PCQA ' + key.slice(0, 16);
  let ref: unknown;
  switch (d.kind) {
    case 'desktop':
      desktop(text);
      return { reference: 'desktop-dispatch:' + key };
    case 'assistant':
      return { reference: 'assistant-inbox:' + key };
    case 'slack': {
      const result = await api('https://slack.com/api/chat.postMessage', bearer('SLACK_TOKEN'), {
        channel: d.target,
        text,
        mrkdwn: false,
        unfurl_links: false,
        unfurl_media: false,
      });
      if (!result.ok || result.channel !== d.target) throw Error('Slack did not confirm.');
      ref = result.ts;
      break;
    }
    case 'email': {
      const result = await api('https://graph.microsoft.com/v1.0/me/sendMail', bearer('GRAPH_TOKEN'), {
        message: {
          subject: title,
          body: { contentType: 'Text', content: text },
          toRecipients: [{ emailAddress: { address: d.target } }],
        },
      });
      ref = result.id;
      break;
    }
    case 'teams':
      ref = (
        await api(
          'https://graph.microsoft.com/v1.0/teams/' +
            enc(d.team) +
            '/channels/' +
            enc(d.target) +
            '/messages',
          bearer('GRAPH_TOKEN'),
          { body: { contentType: 'text', content: text } },
        )
      ).id;
      break;
    case 'github': {
      const url = repo(d.target) + '/issues';
      const result = await api(
        existing ? url + '/' + enc(existing) + '/comments' : url,
        bearer('GITHUB_TOKEN'),
        existing ? { body: text } : { title, body: text },
      );
      ref = String((existing ? result.id : result.number) ?? '');
      break;
    }
    case 'clickup': {
      const result = await api(
        'https://api.clickup.com/api/v2/' +
          (existing ? 'task/' + enc(existing) + '/comment' : 'list/' + enc(d.target) + '/task'),
        { Authorization: secret('CLICKUP_TOKEN') },
        existing ? { comment_text: text, notify_all: false } : { name: title, description: text },
      );
      ref = String(result.id ?? '');
      break;
    }
    case 'jira': {
      if (!/^[a-z0-9-]+\.atlassian\.net$/.test(d.site)) throw Error('Use an approved Jira cloud site.');
      const doc = {
        version: 1,
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
      };
      const result = await api(
        'https://' + d.site + '/rest/api/3/issue' + (existing ? '/' + enc(existing) + '/comment' : ''),
        {
          Authorization:
            'Basic ' + Buffer.from(secret('JIRA_EMAIL') + ':' + secret('JIRA_TOKEN')).toString('base64'),
        },
        existing
          ? { body: doc }
          : {
              fields: {
                project: { key: d.target },
                issuetype: { id: d.issueType },
                summary: title,
                description: doc,
              },
            },
      );
      ref = result.key ?? result.id;
      break;
    }
  }
  requireText(ref, 'Provider receipt');
  return { reference: ref };
}
