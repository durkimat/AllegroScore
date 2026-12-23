/**
 * "Check my setup": what commonly goes wrong, each said in plain English with what it means and one thing to do. The checking is a pure function of a few facts,
 * so that every problem has a test which breaks that fact on purpose.
 */
export interface Facts {
  online: boolean;
  /** Whether this browser will keep work (private windows and full storage will not). */
  canSave: boolean;
  /** Only on the hosted site: how it answered just now. */
  account?: 'ok' | 'signed-out' | 'unreachable';
  sound: 'running' | 'blocked' | 'none';
  /** https or this computer: browsers allow the sampled instruments nowhere else. */
  secure: boolean;
  instruments: 'off' | 'none' | 'loading' | 'ready' | 'failed' | 'missing';
  /** Which assistant Prof uses, and for the composer's own Claude, how the link stands. */
  assistant: 'other' | 'connected' | 'waiting' | 'not-connected';
}

export type CheckId = 'internet' | 'saving' | 'account' | 'sound' | 'instruments' | 'assistant';
export type CheckStatus = 'ok' | 'warn' | 'fail';
export type FixId = 'sign-in' | 'save-file' | 'try-sound' | 'connect-assistant';

export interface CheckResult {
  id: CheckId;
  status: CheckStatus;
  title: string;
  /** What happened, and what it means for you. */
  message: string;
  fix?: { id: FixId; label: string };
}

export const CHECK_IDS: CheckId[] = ['internet', 'saving', 'account', 'sound', 'instruments', 'assistant'];

export function runChecks(f: Facts): CheckResult[] {
  const out: CheckResult[] = [];
  const add = (id: CheckId, status: CheckStatus, title: string, message: string, fix?: CheckResult['fix']) => out.push({ id, status, title, message, ...(fix ? { fix } : {}) });

  if (f.online) add('internet', 'ok', 'Internet', 'You are online.');
  else add('internet', 'warn', 'Internet', 'You are offline. You can keep writing; your assistant will be back when your connection is.');

  if (f.canSave) add('saving', 'ok', 'Saving your work', 'This browser is keeping your work as you go.');
  else add('saving', 'fail', 'Saving your work', 'This browser will not keep your work, so it could be lost when you close the page. This happens in private windows and when the browser is full. Save a copy to a file now.', { id: 'save-file', label: 'Save a copy now' });

  if (f.account === 'ok') add('account', 'ok', 'Your account', 'You are signed in.');
  else if (f.account === 'signed-out') add('account', 'fail', 'Your account', 'You have been signed out. Your music is still on this computer.', { id: 'sign-in', label: 'Sign in again' });
  else if (f.account === 'unreachable' && f.online) add('account', 'fail', 'Your account', 'AllegroScore is not answering. The fault is probably at our end. Your music is safe on this computer; try again in a few minutes.');

  if (f.sound === 'running') add('sound', 'ok', 'Sound', 'Sound is switched on. If you hear nothing, check the volume on this computer.');
  else if (f.sound === 'blocked') add('sound', 'warn', 'Sound', 'The browser is holding sound back until you ask for it.', { id: 'try-sound', label: 'Turn sound on' });
  else add('sound', 'fail', 'Sound', 'This browser cannot play sound. Try an up to date Chrome, Edge, Firefox or Safari.');

  if (f.instruments === 'ready') add('instruments', 'ok', 'Instrument sounds', 'The sampled instruments are ready.');
  else if (f.instruments === 'loading') add('instruments', 'ok', 'Instrument sounds', 'The instrument sounds are still downloading. Simpler ones play until they arrive.');
  else if (f.instruments === 'none') add('instruments', 'ok', 'Instrument sounds', 'They download the first time you press Play.');
  else if (f.instruments === 'off') add('instruments', 'ok', 'Instrument sounds', 'You have chosen the simple built-in sounds. Settings, under Sound, changes this.');
  else if (!f.secure) add('instruments', 'warn', 'Instrument sounds', 'This address is not a secure one, so the browser only allows the simple sounds. Use an address that starts with https.');
  else if (f.instruments === 'failed') add('instruments', 'warn', 'Instrument sounds', 'The instrument sounds did not download, so simpler ones are playing. Check your connection, then press Play to try again.');
  else add('instruments', 'warn', 'Instrument sounds', 'This copy of AllegroScore has no sampled instruments, so simpler sounds play.');

  if (f.assistant === 'connected') add('assistant', 'ok', 'Your assistant', 'Claude is connected.');
  else if (f.assistant === 'waiting') add('assistant', 'warn', 'Your assistant', 'Claude has not finished connecting. Open the connection settings to see the next step.', { id: 'connect-assistant', label: 'Show me' });
  else if (f.assistant === 'not-connected') add('assistant', 'warn', 'Your assistant', 'Claude is not connected. You can write, play and check music without it.', { id: 'connect-assistant', label: 'Connect' });

  return out;
}

/** Everything a report to us holds: which checks passed, and nothing typed or written by anyone. */
export interface Report {
  version: string;
  checks: { id: CheckId; status: CheckStatus }[];
}

export const reportFor = (results: CheckResult[], version: string): Report => ({ version, checks: results.map(({ id, status }) => ({ id, status })) });
