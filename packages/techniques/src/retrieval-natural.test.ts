import { describe, expect, it } from 'vitest';
import { ASKED_AS } from './asked-as';
import { LIBRARY } from './library';
import { selectTechniques } from './retrieve';
import { FRESH_SET, HELD_OUT_SET, NATURAL_SET } from './retrieval-set-natural';
import type { NaturalQuery } from './retrieval-set-natural';

const score = (set: NaturalQuery[]) => {
  const first = set.filter((q) => q.expect.includes(selectTechniques(LIBRARY, { text: q.text }, 3)[0]?.technique.id ?? '')).length;
  const top3 = set.filter((q) => selectTechniques(LIBRARY, { text: q.text }, 3).some((r) => q.expect.includes(r.technique.id))).length;
  return { hit1: first / set.length, hit3: top3 / set.length };
};

describe('natural-language retrieval', () => {
  it('every expected technique exists', () => {
    const ids = new Set(LIBRARY.map((t) => t.id));
    for (const q of [...NATURAL_SET, ...HELD_OUT_SET, ...FRESH_SET]) for (const id of q.expect) expect(ids.has(id), `${q.text} expects ${id}`).toBe(true);
  });
  it('every entry has asked-as phrases, and none for an entry that does not exist', () => {
    const ids = new Set(LIBRARY.map((t) => t.id));
    for (const t of LIBRARY) expect(ASKED_AS[t.id], `${t.id} has no asked-as phrases`).toBeTruthy();
    for (const id of Object.keys(ASKED_AS)) expect(ids.has(id), `asked-as has an unknown id ${id}`).toBe(true);
  });
  it('the fresh set stays honest: none of its requests is a phrase in asked-as', () => {
    const phrases = new Set(Object.values(ASKED_AS).flatMap((v) => v.split('|').map((p) => p.trim().toLowerCase())));
    for (const q of FRESH_SET) expect(phrases.has(q.text.toLowerCase()), `"${q.text}" is in asked-as.ts: add a new query to the fresh set instead`).toBe(false);
  });
  it('does not fall on the set it was tuned on', () => {
    const s = score(NATURAL_SET);
    expect(s.hit1).toBeGreaterThanOrEqual(0.9);
    expect(s.hit3).toBeGreaterThanOrEqual(0.97);
  }, 30_000);
  it('does not fall on requests it was not tuned on (the honest number: about 46% and 67% when this was written; raise it as retrieval improves)', () => {
    const s = score(FRESH_SET);
    expect(s.hit1).toBeGreaterThanOrEqual(0.4);
    expect(s.hit3).toBeGreaterThanOrEqual(0.6);
  }, 30_000);
});
