import { describe, expect, it } from 'vitest';
import { ScoreSession } from '@allegroscore/mcp/score-session';
import { loadSession, saveSession } from './session-store';
import type { Store } from './session-store';

const memory = (): Store => {
  const kept = new Map<string, unknown>();
  return { get: async <T>(k: string) => kept.get(k) as T | undefined, put: async (e) => void Object.entries(e).forEach(([k, v]) => kept.set(k, v)) };
};

describe('keeping the score between Claude requests', () => {
  it('brings back the score, undo and options, without reusing note identities', async () => {
    const store = memory();
    const before = new ScoreSession();
    before.create({ parts: ['soprano', 'alto'], bars: 400, title: 'Kept' });
    before.addPreview({ ...before.need(), title: 'Option' }, [1, 4], 'Option');
    const id = before.nextId('note');
    await saveSession(store, before);
    const after = new ScoreSession();
    await loadSession(store, after);
    expect(after.need()).toEqual(before.need());
    expect(after.commit('p1').title).toBe('Option');
    expect(after.undo(1)).toBe(1);
    expect(after.need().title).toBe('Kept');
    expect(after.nextId('note')).not.toBe(id);
  });

  it('leaves an empty session alone', async () => {
    const after = new ScoreSession();
    await loadSession(memory(), after);
    expect(() => after.need()).toThrow(/pull_live_score/);
  });
});
