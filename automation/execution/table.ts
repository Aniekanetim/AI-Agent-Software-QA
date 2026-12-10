import { inspectCases, readCaseBatch, type CaseDefinition, type CheckpointObservation } from './cases.js';
import type { Evidence } from '../shared/store.js';

/** Columns of the standard review table defined in QA/Quality assurance/test-case-table.md. */
export const caseTableColumns = ['Test ID', 'Scenario', 'Test case', 'Preconditions', 'Steps to reproduce', 'Test data',
  'Expected result', 'Actual result', 'Status'] as const;

export interface CaseTableRow {
  testId: string;
  scenario: string;
  testCase: string;
  preconditions: string;
  steps: string[];
  testData: string;
  expected: string[];
  actual: string[];
  status: 'Not run' | 'In progress' | 'Pass' | 'Fail' | 'Partial' | 'Blocked';
}

type Observed = Pick<CheckpointObservation, 'outcome' | 'actual' | 'evidence'> & { checkpoint: string };
type Design = ReturnType<typeof readCaseBatch>;

const outcomeText: Record<CheckpointObservation['outcome'], string> = {
  matched: 'Matched the expected result',
  deviation: 'Did not match the expected result',
  invalid: 'Test conditions were not valid',
  needsReview: 'Needs review before a verdict',
  interrupted: 'Interrupted before an outcome was observed',
};

function describe(observation: Observed | undefined) {
  if (!observation) return 'Not run';
  const text = observation.actual?.trim() || outcomeText[observation.outcome];
  const evidence = observation.evidence?.map(ref => ref.path).filter(Boolean) ?? [];
  return evidence.length ? `${text} (evidence: ${evidence.join(', ')})` : text;
}

function row(design: Design, item: CaseDefinition, observations: Observed[] = [], status?: CaseTableRow['status']): CaseTableRow {
  const [precondition, ...steps] = item.checkpoints;
  const byCheckpoint = new Map(observations.map(entry => [entry.checkpoint, entry]));
  const flow = design.flows.get(item.flowId);
  const preconditionObserved = byCheckpoint.get(precondition!.id);
  const actual = preconditionObserved && preconditionObserved.outcome !== 'matched'
    ? [`Precondition: ${describe(preconditionObserved)}`]
    : steps.map(step => describe(byCheckpoint.get(step.id)));
  return {
    testId: item.id,
    scenario: item.scenario ?? flow?.featureId ?? '',
    testCase: item.testCase ?? item.checkId,
    preconditions: precondition!.expected,
    steps: steps.map(step => step.action),
    testData: item.testData ?? '',
    expected: steps.map(step => step.expected),
    actual: actual.every(text => text === 'Not run') ? ['Not run'] : actual,
    status: status ?? 'Not run',
  };
}

/** Planned cases from a reviewed batch; every Actual result is Not run. */
export function plannedCaseTable(root: string, batch: Evidence): CaseTableRow[] {
  const design = readCaseBatch(root, batch);
  return [...design.cases.values()].map(item => row(design, item));
}

/** Cases of an execution with what each checkpoint actually observed. */
export function executedCaseTable(root: string, id: string): CaseTableRow[] {
  const session = inspectCases(root, id);
  const design = readCaseBatch(root, session.batch);
  return session.cases.map(caseId => {
    const attempt = session.attempts.find(entry => entry.caseId === caseId);
    const status: CaseTableRow['status'] = attempt?.status ?? (attempt ? 'In progress' : 'Not run');
    return row(design, design.cases.get(caseId)!, attempt?.observations ?? [], status);
  });
}

const cell = (value: string) => value.replace(/\r?\n/g, '<br>').replace(/\|/g, '\\|').trim();
const numbered = (values: string[]) => values.length === 1 ? cell(values[0]!) : values.map((value, i) => `${i + 1}. ${cell(value)}`).join('<br>');

/** Render rows as the standard Markdown review table. */
export function renderCaseTable(rows: CaseTableRow[]) {
  const lines = [`| ${caseTableColumns.join(' | ')} |`, `| ${caseTableColumns.map(() => '---').join(' | ')} |`];
  for (const entry of rows) {
    lines.push(`| ${[cell(entry.testId), cell(entry.scenario), cell(entry.testCase), cell(entry.preconditions),
      entry.steps.map((step, i) => `${i + 1}. ${cell(step)}`).join('<br>'), cell(entry.testData), numbered(entry.expected),
      numbered(entry.actual), entry.status].join(' | ')} |`);
  }
  return lines.join('\n') + '\n';
}
