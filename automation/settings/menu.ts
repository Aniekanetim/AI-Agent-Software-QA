import { existsSync, readFileSync } from 'node:fs';
import { contained, load, save, revision, requireText, withLock, assertNonsecret } from '../shared/store.js';
import { commitReply, queueQuestions, journalPath, type Reply } from '../onboarding/conversation.js';
import { readState, writeState, type Stage } from '../onboarding/state.js';
import * as attention from '../attention/preferences.js';
import { browserAccessStatus } from '../browser/access.js';
import { chromeNetworkMode, settingsPath, type ChromeSettings } from '../chrome-devtools/config.js';
import { dataStatus } from '../data/intake.js';

import { activeSource, sourcePath } from '../task-source/config.js';
import * as company from '../company-context/config.js';
import { status as companyStatus, settingsPath as companySettingsPath } from '../company-context/store.js';
import { pendingCatalogs } from '../company-context/catalog.js';
import { refreshSchedule } from '../company-context/schedule.js';

const existingAreas = [
  { id: 'project', label: 'Project and environments', files: ['.local/project.json'], stage: 'project' },
  { id: 'context', label: 'Project context and discovery', files: ['.local/context-settings.json'], stage: 'understanding' },
  { id: 'github', label: 'GitHub repositories and PR triggers', files: ['.local/github-settings.json'], stage: 'tools' },
  { id: 'review', label: 'Review responsibilities and execution policies', files: ['.local/review-settings.json'], stage: 'operation' },
  { id: 'email', label: 'Email providers, accounts and mailboxes', files: ['.local/email-connections.json'], stage: 'email' },
  { id: 'verification', label: 'OTP and verification preferences', files: ['.local/verification-settings.json'], stage: 'email' },
  { id: 'browser', label: 'Tool constraints, browser visibility and Chrome DevTools', files: ['.local/tool-policy.json', '.local/browser-preferences.json', settingsPath], stage: 'tools' },
  { id: 'schedule', label: 'Check-in schedule', files: ['.local/operation-preferences.json'], stage: 'operation' },
  { id: 'reporting', label: 'Reporting and evidence preferences', files: ['.local/reporting-settings.json', attention.preferencesPath], stage: 'operation' },
  { id: 'postman', label: 'API tools and Postman', files: ['.local/postman-settings.json'], stage: 'tools' },
] as const;
const taskSource = { id: 'taskSource', label: 'Task source', files: [sourcePath], stage: 'operation' } as const;
const testData = { id: 'testData', label: 'Test data and datasets', files: [], stage: 'operation' } as const;
const companyContext = { id: 'companyContext', label: 'Company context', files: [companySettingsPath], stage: 'understanding' } as const;
import { read as pcqaState } from '../pcqa/model.js';
import {setup as pcqaSetup} from '../pcqa/runtime.js';
import { status as pcqaStatus } from '../pcqa/index.js';
const pcqa = { id: 'pcqa', label: 'Proactive Continuous QA', files: [], stage: 'operation' } as const;
const projectImage = { id: 'projectImage', label: 'Project image', files: ['.local/image/config.json'], stage: 'operation' } as const;
export const areas = [...existingAreas, taskSource, testData, companyContext, projectImage, pcqa] as const;
const menuChoices = [...existingAreas, { id: 'close', label: 'Close settings' }, taskSource, testData, companyContext, projectImage, pcqa] as const;
interface NotificationRecovery { questionId: string; preferencesPath: string; preferencesRevision: string | null; recordedAt: string; action: 'leftWithoutUpdatingNotificationEdit' }
interface Menu { schemaVersion: 1; open: boolean; area: string | null; questionId: string | null; source: string | null; questionKind?: 'attention' | 'companyContext'; notificationRecoveryHistory?: NotificationRecovery[]; companyRecoveryHistory?: { questionId: string; recordedAt: string }[] }
const path = '.local/settings-menu.json';
export function menuState(root: string) { return load<Menu>(root, path, () => ({ schemaVersion: 1, open: false, area: null, questionId: null, source: null })); }
function notificationQuestion(root: string, id: string) {
  try {
    const question = attention.editQuestion(root);
    if (!question || question.id !== id || !['queued', 'presenting', 'asked', 'answered', 'canceled'].includes(question.status) || !Array.isArray(question.references) || !question.references.every(ref => typeof ref === 'string' && ref.trim()) || !(question.expectedRevision === null || typeof question.expectedRevision === 'string')) throw new Error('Reconcile the original notification edit.');
    requireText(question.prompt); requireText(question.source); assertNonsecret(question);
    return { question, issue: null };
  } catch { return { question: null, issue: 'The notification edit needs reconciliation. You can use Back, Cancel this edit or Close settings; its existing data will be preserved.' }; }
}
function retainNotificationRecovery(root: string, menu: Menu) {
  if (!menu.questionId) return;
  let captured: string | null = null;
  try { captured = revision(root, attention.preferencesPath); } catch { /* The original file may also be inaccessible; never replace it. */ }
  const history = menu.notificationRecoveryHistory ??= [];
  if (!history.some(item => item.questionId === menu.questionId && item.preferencesRevision === captured)) history.push({ questionId: menu.questionId, preferencesPath: attention.preferencesPath, preferencesRevision: captured, recordedAt: new Date().toISOString(), action: 'leftWithoutUpdatingNotificationEdit' });
}
export function showMenu(root: string) {
  const menu = menuState(root).value, area = areas.find(a => a.id === menu.area);
  const current = area ? area.files.map(file => {
    if (file === sourcePath) {
      try { return { path: file, value: activeSource(root).value }; }
      catch { return { path: file, value: 'Task source settings need reconciliation. Other settings remain available.' }; }
    }
    if (file === attention.preferencesPath) { try { const value = attention.settings(root).value ?? 'Not configured'; assertNonsecret(value); return { path: file, value }; } catch { return { path: file, value: 'Notification preferences need reconciliation; other settings remain available.' }; } }
    try {
      const target = contained(root, file);
      const value: unknown = existsSync(target) ? JSON.parse(readFileSync(target, 'utf8')) : 'Not configured';
      assertNonsecret(value);
      return { path: file, value };
    } catch {
      return { path: file, value: 'This setting needs review. Use Back to choose another area or Close settings to return to your work.' };
    }
  }) : [];
  assertNonsecret(current);
  const chrome = current.find(item => item.path === settingsPath)?.value as ChromeSettings | undefined;
  const notification = menu.questionId && menu.questionKind === 'attention' ? notificationQuestion(root, menu.questionId) : null;
  const companyQuestion = (() => {
    if (menu.questionKind !== 'companyContext' || !menu.questionId) return null;
    try { const question = company.editQuestion(root).value; if (!question || question.id !== menu.questionId) throw new Error(); return { question, issue: null }; }
    catch { return { question: null, issue: 'The company-context edit needs recovery. Back and Close remain available; the original data is preserved.' }; }
  })();
  return { action: menu.open ? (area ? 'editArea' : 'chooseArea') : 'closed', area: area?.label ?? null,
    choices: area ? ['Back', 'Cancel this edit', 'Close settings'] : menuChoices.map(({ id, label }) => ({ id, label })),
    current,
    ...(menu.open && area?.id === 'pcqa' ? { pcqa: pcqaStatus(pcqaState(root)),guidedSetup:pcqaSetup(pcqaState(root).config??{}), actions: ['Configure PCQA', 'Pause', 'Resume', 'Disable', 'Inspect now', 'Review changes'] } : {}),
    ...(menu.open && area?.id === 'testData' ? { testData: dataStatus(root) } : {}),
    ...(menu.open && area?.id === 'companyContext' ? { companyContext: { provider: 'slack', ...companyStatus(root) }, pendingCatalogs: (() => { try { return pendingCatalogs(root); } catch { return { issue: 'Inspect retained catalogs; Back and Close remain available.' }; } })(), companySchedule: (() => { try { return refreshSchedule(root); } catch { return { issue: 'The refresh schedule needs reconciliation; other Settings remain available.' }; } })(), actions: ['Inspect Slack connection', 'Add or remove channels', 'Refresh catalog/history', 'Inspect unfinished catalogs', 'Directory access', 'Freshness and schedule', 'Disconnect'] } : {}),
    ...(menu.open && area?.id === 'browser' ? {
      browserAccess: browserAccessStatus(root),
      browserNetworking: {
        newLaunchDefault: 'standard',
        configuredMode: chrome?.connection && chrome.connection.mode !== 'host' ? chromeNetworkMode(chrome) : null,
        preferredMode: chrome?.connection?.mode === 'launch' && chrome.networkMode === 'strict' ? 'strict' : 'standard',
        instruction: 'Keep Standard to allow sign-in redirects. Select Strict to restrict browser traffic to approved origins. Reload the connection after changing the mode.',
      },
    } : {}),
    question: menu.questionId ? companyQuestion ? companyQuestion.question : notification ? notification.question : readState(root).value.questions.find(q => q.id === menu.questionId) : null,
    questionIssue: companyQuestion?.issue ?? notification?.issue ?? null,
    companyRecoveryHistory: menu.companyRecoveryHistory ?? [],
    notificationRecoveryHistory: menu.notificationRecoveryHistory ?? [],
    instruction: menu.open && area?.id === 'testData'
      ? 'Show the dataset status and next step. To add data, use the source and intended use to prepare a guided intake preview.'
      : 'Show the available choices and current values in the conversation.' };
}
export function openMenu(root: string, source: string) {
  requireText(source, 'Actual settings request');
  withLock(root, 'conversation', () => { const current = menuState(root); if (current.value.open) return; current.value.open = true; current.value.source = source; save(root, path, current.value, current.revision); });
  return showMenu(root);
}
export function chooseArea(root: string, selection: string) {
  const area = menuChoices.find((a, i) => a.id === selection || a.label === selection || String(i + 1) === selection);
  if (!area) throw new Error('Choose an actual settings area.');
  if (area.id === 'close') { closeMenu(root); return showMenu(root); }
  withLock(root, 'conversation', () => {
    const current = menuState(root); if (!current.value.open) throw new Error('Open settings only from an actual user request.');
    if (current.value.questionId) throw new Error('Finish, clarify or cancel the current edit first.');
    current.value.area = area.id; save(root, path, current.value, current.revision);
  }); return showMenu(root);
}
export function startEdit(root: string, input: { id: string; prompt: string; file: string; pointer?: string; source: string }) {
  const current = menuState(root), area = areas.find(a => a.id === current.value.area);
  if (current.value.open && area?.id === 'testData') throw new Error('Share the source and intended use, then prepare a guided data intake preview.');
  if (!current.value.open || !area || current.value.questionId || !(area.files as readonly string[]).includes(input.file)) throw new Error('Bind the edit to the selected area and its canonical destination.');
  requireText(input.source);
  if (area.id === 'companyContext') {
    company.beginEdit(root, input); current.value.questionKind = 'companyContext'; current.value.questionId = input.id;
    save(root, path, current.value, current.revision); return showMenu(root);
  }
  if (area.id === 'taskSource') throw new Error('Use task-source inspect, preview and save for this area.');
  if (area.id === 'email') throw new Error('Use email account discovery and the guarded mailbox-selection procedure; do not overwrite connection JSON.');
  if (input.file === attention.preferencesPath) {
    if (input.pointer) throw new Error('Save the merged notification preferences through their isolated optional-settings path.');
    attention.beginEdit(root, input); current.value.questionKind = 'attention'; current.value.questionId = input.id;
    save(root, path, current.value, current.revision); return showMenu(root);
  }
  queueQuestions(root, [{ id: input.id, stage: area.stage as Stage, path: input.file, pointer: input.pointer, prompt: input.prompt, required: false }]);
  current.value.questionId = input.id; save(root, path, current.value, current.revision); return showMenu(root);
}
export function saveEdit(root: string, reply: Reply) {
  const current = menuState(root);
  if (!current.value.open || !current.value.questionId || current.value.questionKind || !reply.answers.some(a => a.id === current.value.questionId)) throw new Error('Use the dedicated integration save procedure for the active edit.');
  commitReply(root, reply); current.value.questionId = null; save(root, path, current.value, current.revision); return showMenu(root);
}
export function presentEdit(root: string) {
  const pending = menuState(root);
  if (pending.value.questionKind === 'companyContext') {
    try {
      const question = company.editQuestion(root).value;
      if (!question || question.id !== pending.value.questionId) return showMenu(root);
      if (['answered', 'canceled'].includes(question.status)) { pending.value.questionId = null; delete pending.value.questionKind; save(root, path, pending.value, pending.revision); }
      else if (question.status === 'queued') company.markEdit(root, 'presenting');
    } catch { /* Preserve an unreadable optional edit and allow leaving. */ }
    return showMenu(root);
  }
  if (pending.value.questionKind === 'attention') {
    if (!pending.value.open || !pending.value.questionId) throw new Error('Select the current notification preference question.');
    const { question: q } = notificationQuestion(root, pending.value.questionId);
    if (!q) return showMenu(root);
    if (['answered', 'canceled'].includes(q.status)) { pending.value.questionId = null; delete pending.value.questionKind; save(root, path, pending.value, pending.revision); }
    else if (q.status === 'queued') attention.markEdit(root, 'presenting', undefined, q.id);
    return showMenu(root);
  }
  withLock(root, 'conversation', () => {
    const menu = menuState(root), state = readState(root);
    const question = state.value.questions.find(q => q.id === menu.value.questionId);
    if (!menu.value.open || !question) throw new Error('Select an area and register its missing decision first.');
    if (question.status === 'answered') { menu.value.questionId = null; save(root, path, menu.value, menu.revision); }
    else if (question.status === 'queued') { question.status = 'presenting'; writeState(root, state.value, state.revision); }
  });
  return showMenu(root);
}
export function cancelEdit(root: string, back = false) {
  withLock(root, 'conversation', () => {
    if (existsSync(contained(root, journalPath))) throw new Error('Recover or reconcile the pending save before navigation.');
    const current = menuState(root);
    if (current.value.questionKind === 'companyContext') {
      try { const question = company.editQuestion(root).value; if (question && !['answered', 'canceled'].includes(question.status)) company.markEdit(root, 'canceled'); }
      catch { (current.value.companyRecoveryHistory ??= []).push({ questionId: current.value.questionId!, recordedAt: new Date().toISOString() }); }
      current.value.questionId = null; delete current.value.questionKind; if (back) current.value.area = null;
      save(root, path, current.value, current.revision); return;
    }
    if (current.value.questionKind === 'attention') {
      const { question: q } = current.value.questionId ? notificationQuestion(root, current.value.questionId) : { question: null };
      if (!q) retainNotificationRecovery(root, current.value);
      else if (!['answered', 'canceled'].includes(q.status)) {
        try { attention.markEdit(root, 'canceled', undefined, q.id); }
        catch { retainNotificationRecovery(root, current.value); }
      }
      current.value.questionId = null; delete current.value.questionKind; if (back) current.value.area = null;
      save(root, path, current.value, current.revision); return;
    }
    if (current.value.questionId) {
      const state = readState(root);
      const q = state.value.questions.find(q => q.id === current.value.questionId);
      if (q && q.status !== 'answered') { q.status = 'canceled'; writeState(root, state.value, state.revision); }
    }
    current.value.questionId = null; if (back) current.value.area = null; save(root, path, current.value, current.revision);
  }); return showMenu(root);
}
export function saveAttentionEdit(root: string, request: Parameters<typeof attention.savePreferences>[1]) {
  const menu = menuState(root);
  if (!menu.value.open || menu.value.questionKind !== 'attention' || menu.value.questionId !== request.questionId) throw new Error('Answer the selected notification preference question.');
  attention.savePreferences(root, request);
  menu.value.questionId = null; delete menu.value.questionKind; save(root, path, menu.value, menu.revision); return showMenu(root);
}
export function saveCompanyEdit(root: string, request: Parameters<typeof company.answerEdit>[1]) {
  const menu = menuState(root);
  if (!menu.value.open || menu.value.questionKind !== 'companyContext' || menu.value.questionId !== company.editQuestion(root).value?.id) throw new Error('Answer the selected company-context question.');
  company.answerEdit(root, request); menu.value.questionId = null; delete menu.value.questionKind;
  save(root, path, menu.value, menu.revision); return showMenu(root);
}
export function recoverCompanyEdit(root: string, id: string) {
  const current = menuState(root), question = company.editQuestion(root).value;
  if (!current.value.open || current.value.area !== 'companyContext' || current.value.questionId || !question || question.id !== id || !current.value.companyRecoveryHistory?.some(item => item.questionId === id)) throw new Error('Reopen Company context and recover the actual original edit without replacing another question.');
  current.value.questionId = id; current.value.questionKind = 'companyContext'; save(root, path, current.value, current.revision); return showMenu(root);
}
export function closeMenu(root: string) {
  cancelEdit(root, true);
  withLock(root, 'conversation', () => { const current = menuState(root); current.value.open = false; save(root, path, current.value, current.revision); });
  // No onboarding resume, schedule edit or undo of completed saves occurs here.
}
