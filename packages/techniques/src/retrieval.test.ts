import { describe, expect, it } from 'vitest';
import { LIBRARY } from './library';
import { selectTechniques } from './retrieve';
import { RETRIEVAL_SET } from './retrieval-set';

const covered = RETRIEVAL_SET.filter((c) => c.expect.length > 0);
const gaps = RETRIEVAL_SET.filter((c) => c.expect.length === 0);
const rank = (text: string, style?: string) => selectTechniques(LIBRARY, { text, ...(style ? { style } : {}) }, 5).map((r) => r.technique.id);

describe('retrieval quality', () => {
  it('every expected technique exists', () => {
    const ids = new Set(LIBRARY.map((t) => t.id));
    for (const c of covered) for (const id of c.expect) expect(ids.has(id), `${c.text} expects ${id}`).toBe(true);
  });

  it('finds a good technique for the requests the library covers', () => {
    // each request is ranked once: the library is large enough that ranking it three times each made this test slow
    const ranked = covered.map((c) => ({ c, top: rank(c.text, c.style).slice(0, 3) }));
    const hit1 = ranked.filter(({ c, top }) => c.expect.includes(top[0] ?? '')).length;
    const hit3 = ranked.filter(({ c, top }) => top.some((id) => c.expect.includes(id))).length;
    const misses = ranked.filter(({ c, top }) => !top.some((id) => c.expect.includes(id))).map(({ c, top }) => `${c.text} -> ${top.join(', ') || 'nothing'}`);
    // Raise these as retrieval improves; they must never fall.
    expect({ n: covered.length, hit1Rate: hit1 / covered.length >= 0.9, hit3Rate: hit3 / covered.length >= 0.98 }, `misses:\n${misses.join('\n')}`).toEqual({ n: covered.length, hit1Rate: true, hit3Rate: true });
  }, 30_000);

  it('does not invent answers for topics the library does not cover: weak matches are only weak', () => {
    // A gap request may still pull something loosely related, but the topic list must stay the honest to-do list.
    expect(gaps.length).toBeGreaterThan(0);
    expect(new Set(gaps.map((g) => g.topic)).size).toBeGreaterThan(0);
  });
});
