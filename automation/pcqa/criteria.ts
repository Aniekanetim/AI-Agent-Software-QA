import { keyOf, type Change, type Check, type Plan } from './model.js';

type Assertion = NonNullable<Check['assertion']>;
export function assertions(k: Check): Assertion[] {
  if (k.assertions !== undefined) return k.assertions;
  if (k.assertion) return [k.assertion];
  return k.contains === undefined ? [] : [{ kind: 'text', value: k.contains }];
}

// Normalize the action separately from the literal. Keep the original answer for review.
function literal(value: string) {
  return value
    .trim()
    .replace(/[.!?]$/, '')
    .replace(/^["'“]|["'”]$/g, '')
    .trim();
}
function visibility(text: string) {
  const active =
    /^(.*?)\b(?:must|should|can|cannot|may|shall|will)\s+(?:(not|never|no longer)\s+)?(?:see|view|access)\s+(.+)$/i.exec(
      text,
    );
  const passive =
    /^(.+?)\s+(?:must|should|shall|will)\s+be\s+(hidden from|visible to|shown to|inaccessible to)\s+(.+)$/i.exec(
      text,
    );
  if (active)
    return {
      actor: active[1]!,
      negative: !!active[2] || /\bcannot\b/i.test(active[0]),
      value: literal(active[3]!),
    };
  if (passive)
    return {
      actor: literal(passive[3]!),
      negative: /hidden|inaccessible/i.test(passive[2]!),
      value: literal(passive[1]!),
    };
}
function parse(text: string, role?: string): Assertion[] {
  const status = /^(?:must|should) return HTTP (\d{3})[.]?$/i.exec(text);
  if (status) return [{ kind: 'status', value: status[1]! }];
  const json = /^([\w.]+) must equal JSON (.+)$/i.exec(text);
  if (json) {
    try {
      return [{ kind: 'json', path: json[1], value: JSON.stringify(JSON.parse(json[2]!)) }];
    } catch {
      return [];
    }
  }
  // Access permissions require an authorization outcome, not a display check.
  if (/\baccess\b|\binaccessible to\b/i.test(text) && visibility(text)) return [];
  const visual = visibility(text);
  if (visual && role) {
    const actor = visual.actor.trim().toLowerCase().replace(/^the /, '').replace(/s$/, '');
    if (actor && !['everyone', 'all user', 'all role', role.toLowerCase().replace(/s$/, '')].includes(actor))
      return [];
  }
  if (visual && (!visual.value || /\b(?:and|unless|except|if|when|but|or)\b/i.test(visual.value))) return [];
  if (visual) return [{ kind: visual.negative ? 'not-rendered' : 'rendered', value: visual.value }];
  const command =
    /^(?:(?:the )?(?:page|screen|status|message|response|it|application|app) )?(?:(?:must|should|shall|will) )?(?:(not|never) )?(contain|include|display|show|say|read|change to)\s+(.+)$/i.exec(
      text,
    );
  const appear = /^(.+?) (?:must|should) (?:appear|be displayed)$/i.exec(text);
  if (!command && !appear) return [];
  const raw = command?.[3] ?? appear![1]!;
  const value = literal(raw);
  if (/^"[^"]+"[.!?]?$/.test(raw) === false && raw.includes('"')) return [];
  if (!value || (!raw.startsWith('"') && /\b(?:and|unless|except|if|when|but|or)\b/i.test(value))) return [];
  const content = /^(contain|include)$/i.test(command?.[2] ?? '');
  return [
    { kind: command?.[1] ? (content ? 'absent' : 'not-rendered') : content ? 'text' : 'rendered', value },
  ];
}
export function criteria(id: string, answers: string[], outcomes: Change['outcomes'] = [], role?: string) {
  const rules: NonNullable<Change['criteria']> = [];
  for (const [index, answer] of answers.entries()) {
    const number = index + 1,
      prefix = id + '-R' + number;
    const text = answer.trim();
    const boundary =
      /^[a-zA-Z]\w* accepts integers \d+ to \d+ inclusive, valid HTTP \d{3}, invalid HTTP \d{3}[.]?$/i.test(
        text,
      );
    if (boundary) {
      rules.push({ id: prefix, text, disposition: 'boundary' });
      continue;
    }
    const parts = text.split(/\s*;\s*|\s+and\s+(?=(?:must|should)\s)/i);
    let statements = parts;
    if (parts.some((part) => !parse(part, role).length)) {
      const normalized = outcomes.filter((o) => o.answer === number).map((o) => o.statement);
      if (normalized.length)
        statements = [...parts.filter((part) => parse(part, role).length), ...normalized];
    }
    const parsed = statements.map((part) => parse(part, role));
    if (parsed.every((list) => list.length)) {
      parsed.flat().forEach((assertion, j) => rules.push({ id: prefix + '.' + (j + 1), text, assertion }));
    } else {
      const context =
        index > 0 &&
        /^(none|no exceptions|no additional requirements|all (users|members|roles)|everyone)[.!]?$/i.test(
          text,
        );
      rules.push({
        id: prefix,
        text,
        disposition: context ? 'context' : 'unresolved',
      });
    }
  }
  return rules;
}

export function clarification(x?: Change) {
  const rule = x?.criteria?.find((r) => r.disposition === 'unresolved');
  if (rule)
    return (
      'What observable outcome should answer ' +
      rule.id.split('-R').at(-1) +
      ' produce? Use correct with replaces to clarify it.'
    );
}

export function conflict(answers: string[]) {
  const scalar = new Map<string, string>();
  const facts = new Map<string, { index: number; negative: boolean }>();
  for (const [i, answer] of answers.entries()) {
    const visual = visibility(answer);
    if (visual) {
      const normalize = (v: string) =>
        v
          .toLowerCase()
          .replace(/^(the|a|an)\s+/, '')
          .trim();
      const key = normalize(visual.actor.trim()).replace(/s$/, '') + ':' + normalize(visual.value);
      const prior = facts.get(key);
      if (prior && prior.negative !== visual.negative)
        return (
          'Answers ' +
          prior.index +
          ' and ' +
          (i + 1) +
          ' conflict. Who should be able to see ' +
          visual.value +
          '?'
        );
      facts.set(key, { index: i + 1, negative: visual.negative });
    }
    const contract = /^(\w+) accepts integers (\d+) to (\d+) inclusive/i.exec(answer);
    const fixed = /^([\w.]+) must equal JSON (.+)$/i.exec(answer);
    if (contract || fixed) {
      const key = (contract ?? fixed)![1]!.toLowerCase();
      const value = contract ? contract.slice(2).join(':') : fixed![2]!;
      if (
        (contract && Number(contract[2]) > Number(contract[3])) ||
        (scalar.has(key) && scalar.get(key) !== value)
      )
        return (
          'Conflicting values for ' + key + '. Which answer should be replaced using correct and replaces?'
        );
      scalar.set(key, value);
    }
    for (const part of answer.toLowerCase().split(/[.;\n]|\s+(?:but|and)\s+/)) {
      const m = /^(.*?)\b(must|should|can|cannot|may|shall|will)\s+(?:(not|never)\s+)?(.+)$/.exec(
        part.trim(),
      );
      if (!m) continue;
      const key = (m[1] + m[4]!).replace(/["']/g, '').replace(/\s+/g, ' ').trim();
      const negative = !!m[3] || m[2] === 'cannot';
      const prior = facts.get(key);
      if (prior && prior.negative !== negative)
        return (
          'Answers ' +
          prior.index +
          ' and ' +
          (i + 1) +
          ' conflict. Which answer should be replaced using correct and replaces?'
        );
      facts.set(key, { index: i + 1, negative });
    }
  }
}

// A plan supplied by an adapter, a model or the CLI passes the same contract check.
export function trace(x: Change, plan: Plan, numeric?: Plan) {
  const rules = x.criteria ?? criteria(x.id, x.requirements ?? []);
  const direct = plan.cases.filter((k) => !k.regression && keyOf(k) === x.key);
  const fail = () => {
    throw Error('Agent design required. Cover each confirmed criterion with the correct assertion.');
  };
  for (const k of plan.cases) {
    if (
      k.criteria &&
      (!Array.isArray(k.criteria) || k.criteria.some((id) => !rules.some((r) => r.id === id)))
    )
      fail();
    if (k.criteria?.length && !direct.includes(k)) fail();
  }
  for (const rule of rules) {
    const a = rule.assertion;
    const covers = (k: Check) => {
      if (!a) return true;
      return assertions(k).some(
        (test) => test.kind === a.kind && test.value === a.value && test.path === a.path,
      );
    };
    if (direct.some((k) => k.criteria?.includes(rule.id) && !covers(k))) fail();
    // Contextual answers are provenance, never automatically counted as executable assertions.
    if (!a) {
      if (rule.disposition !== 'context' && !(numeric && rule.disposition === 'boundary')) fail();
      continue;
    }
    const applicable = direct.filter(covers);
    if (!applicable.length) fail();
    for (const k of applicable) k.criteria = [...new Set([...(k.criteria ?? []), rule.id])];
  }
  // An agent cannot reinterpret an unexpected error as success just by adding a status check.
  for (const k of direct) {
    const tests = assertions(k);
    if (
      tests.some((a) => a.kind !== 'status') &&
      tests.some(
        (a) =>
          a.kind === 'status' &&
          !/^2/.test(a.value) &&
          !rules.some((r) => r.assertion?.kind === 'status' && r.assertion.value === a.value),
      )
    )
      fail();
  }
  const responseRules = rules.filter((r) => r.assertion && ['status', 'json'].includes(r.assertion.kind));
  if (responseRules.length > 1 && !direct.some((k) => responseRules.every((r) => k.criteria?.includes(r.id))))
    fail();
  if (numeric)
    for (const expected of numeric.cases) {
      const actual = direct.find(
        (k) =>
          k.operation === expected.operation &&
          JSON.stringify(k.data) === JSON.stringify(expected.data) &&
          assertions(k).some((a) => a.kind === 'status' && a.value === expected.assertion?.value),
      );
      if (!actual) fail();
      else actual.criteria = [...new Set([...(actual.criteria ?? []), rules[0]!.id])];
    }
}
