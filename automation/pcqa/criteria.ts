import { keyOf, type Change, type Check, type Plan } from './model.js';

// Only parse explicit contracts. Free prose remains in the QA-reviewed requirements.
export function criteria(id: string, answers: string[]) {
  return answers.flatMap<NonNullable<Change['criteria']>[number]>((text, i) => {
    const assertions: NonNullable<Check['assertion']>[] = [];
    for (const m of text.matchAll(
      /\b(?:must|should)\s+(?:(not|never)\s+)?(display|show|contain|include)\s+"([^"]+)"/gi,
    )) {
      const content = /contain|include/i.test(m[2]!);
      assertions.push({
        kind: m[1] ? (content ? 'absent' : 'not-rendered') : content ? 'text' : 'rendered',
        value: m[3]!,
      });
    }
    const status = /^(?:must|should) return HTTP (\d{3})[.]?$/i.exec(text);
    if (status) assertions.push({ kind: 'status', value: status[1]! });
    const json = /^([\w.]+) must equal JSON (.+)$/i.exec(text);
    if (json) assertions.push({ kind: 'json', path: json[1], value: JSON.stringify(JSON.parse(json[2]!)) });
    const prefix = id + '-R' + (i + 1);
    return assertions.length
      ? assertions.map((assertion, j) => ({ id: prefix + '.' + (j + 1), text, assertion }))
      : [{ id: prefix, text, assertion: undefined }];
  });
}

export function conflict(answers: string[]) {
  const scalar = new Map<string, string>();
  const facts = new Map<string, { index: number; negative: boolean }>();
  for (const [i, answer] of answers.entries()) {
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
      const test = k.assertion ?? { kind: 'text', value: k.contains };
      return (
        test.kind === a.kind && test.value === a.value && ('path' in test ? test.path : undefined) === a.path
      );
    };
    if (direct.some((k) => k.criteria?.includes(rule.id) && !covers(k))) fail();
    // Contextual answers are provenance, never automatically counted as executable assertions.
    if (!a) continue;
    const applicable = direct.filter(covers);
    if (!applicable.length) fail();
    for (const k of applicable) k.criteria = [...new Set([...(k.criteria ?? []), rule.id])];
  }
  if (numeric)
    for (const expected of numeric.cases) {
      const actual = direct.find(
        (k) =>
          k.operation === expected.operation &&
          JSON.stringify(k.data) === JSON.stringify(expected.data) &&
          k.assertion?.kind === 'status' &&
          k.assertion.value === expected.assertion?.value,
      );
      if (!actual) fail();
      else actual.criteria = [...new Set([...(actual.criteria ?? []), rules[0]!.id])];
    }
}
