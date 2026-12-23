import { describe, expect, it } from 'vitest';
import { CHECK_IDS, reportFor, runChecks } from './checks';
import type { CheckId, Facts } from './checks';

const fine: Facts = { online: true, canSave: true, account: 'ok', sound: 'running', secure: true, instruments: 'ready', assistant: 'connected' };
const one = (facts: Partial<Facts>, id: CheckId) => runChecks({ ...fine, ...facts }).find((r) => r.id === id);

describe('runChecks', () => {
  it('is all clear when everything works', () => {
    expect(runChecks(fine).map((r) => [r.id, r.status])).toEqual(CHECK_IDS.map((id) => [id, 'ok']));
  });

  it.each([
    ['offline', { online: false }, 'internet', 'warn', /keep writing/, undefined],
    ['storage refused', { canSave: false }, 'saving', 'fail', /could be lost/, 'save-file'],
    ['signed out', { account: 'signed-out' }, 'account', 'fail', /signed out/, 'sign-in'],
    ['our server down', { account: 'unreachable' }, 'account', 'fail', /our end/, undefined],
    ['sound held back', { sound: 'blocked' }, 'sound', 'warn', /holding sound back/, 'try-sound'],
    ['no sound at all', { sound: 'none' }, 'sound', 'fail', /cannot play/, undefined],
    ['sounds not downloaded', { instruments: 'failed' }, 'instruments', 'warn', /press Play/, undefined],
    ['plain http', { instruments: 'failed', secure: false }, 'instruments', 'warn', /https/, undefined],
    ['never connected', { assistant: 'not-connected' }, 'assistant', 'warn', /without it/, 'connect-assistant'],
    ['half connected', { assistant: 'waiting' }, 'assistant', 'warn', /not finished/, 'connect-assistant'],
  ] as const)('%s: says so plainly, with the way out', (_name, facts, id, status, words, fix) => {
    const r = one(facts, id)!;
    expect([r.status, r.fix?.id]).toEqual([status, fix]);
    expect(r.message).toMatch(words);
    // plain English: no codes or developer words
    expect(r.message).not.toMatch(/error|exception|\b\d{3}\b|localStorage|websocket/i);
  });

  it('leaves out what does not apply, and blames the connection rather than our server when offline', () => {
    expect(runChecks({ ...fine, account: undefined, assistant: 'other' } as unknown as Facts).map((r) => r.id)).toEqual(['internet', 'saving', 'sound', 'instruments']);
    expect(one({ online: false, account: 'unreachable' }, 'account')).toBeUndefined();
  });

  it('reports only which checks passed', () => {
    expect(reportFor(runChecks({ ...fine, canSave: false }), '1').checks[1]).toEqual({ id: 'saving', status: 'fail' });
  });
});
