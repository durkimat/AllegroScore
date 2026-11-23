import { describe, expect, it } from 'vitest';
import { STYLES, applyCommand, certaintyLevel, createScoreFromTemplate, createSequentialIds, parseMusicXml, strengthIn, styleChain, writeMusicXml } from './index';
import type { Evidence, Review, Source } from './index';

const own: Source = { kind: 'original', citation: 'ours', licence: 'original', use: 'content' };
const book: Source = { kind: 'textbook', citation: 'A textbook', licence: 'cc-by', use: 'reference' };
const rev = (verdict: Review['verdict']): Review => ({ reviewer: 'R', qualification: 'Lecturer', date: '2026-12-01', verdict, comment: 'c' });
const ev = (basis: Evidence['basis'], sources: Source[] = [own], reviews: Review[] = []): Evidence => ({ basis, sources, reviews });

describe('certainty level', () => {
  it('is derived from evidence: basis, citations and reviews', () => {
    expect(certaintyLevel(ev('heuristic'))).toBe(0);
    expect(certaintyLevel(ev('learned'))).toBe(0);
    expect(certaintyLevel(ev('recognised-theory'))).toBe(1);
    expect(certaintyLevel(ev('recognised-theory', [own, book]))).toBe(2);
    expect(certaintyLevel({ ...ev('learned'), corpus: { corpus: 'DCML Bach chorales', cases: 400, exceptions: 3 } })).toBe(2);
    expect(certaintyLevel(ev('recognised-theory', [own], [rev('changes')]))).toBe(3);
    expect(certaintyLevel(ev('heuristic', [own], [rev('approve')]))).toBe(4);
  });
  it('a rejection alone does not promote; promotion needs only data', () => {
    expect(certaintyLevel(ev('recognised-theory', [own], [rev('reject')]))).toBe(1);
    const before = ev('recognised-theory');
    const after = { ...before, reviews: [rev('approve')] };
    expect([certaintyLevel(before), certaintyLevel(after)]).toEqual([1, 4]);
  });
});

describe('styles', () => {
  it('has a hierarchy: baroque inherits from common practice, which inherits from any', () => {
    expect(styleChain('baroque')).toEqual(['baroque', 'common-practice', 'any']);
    expect(styleChain('jazz')).toEqual(['jazz', 'any']);
    expect(styleChain('nonsense')).toEqual(['any']);
    expect(STYLES.every((s) => !s.parent || STYLES.some((p) => p.id === s.parent))).toBe(true);
  });
  it('finds the most specific applicable entry; none means the rule does not apply', () => {
    const applies = [{ style: 'common-practice', strength: 'rule' as const }, { style: 'romantic', strength: 'guideline' as const }];
    expect(strengthIn(applies, 'baroque')?.strength).toBe('rule');
    expect(strengthIn(applies, 'romantic')?.strength).toBe('guideline'); // more specific entry wins
    expect(strengthIn(applies, 'jazz')).toBeUndefined();
    expect(strengthIn(applies, 'free')).toBeUndefined();
    expect(strengthIn([{ style: 'any', strength: 'rule' }], 'jazz')?.strength).toBe('rule');
    expect(strengthIn([{ style: 'any', strength: 'rule' }], 'free')).toBeUndefined(); // free matches only entries for free itself
  });
});

describe('score style', () => {
  it('can be set, cleared and is validated; it survives MusicXML', () => {
    let s = createScoreFromTemplate('satb', { bars: 1 }, createSequentialIds());
    expect(s.style).toBeUndefined();
    s = applyCommand(s, { type: 'setStyle', style: 'baroque' });
    expect(s.style).toBe('baroque');
    expect(parseMusicXml(writeMusicXml(s, { extended: true }), createSequentialIds(1)).score.style).toBe('baroque');
    expect(() => applyCommand(s, { type: 'setStyle', style: 'polka' })).toThrow(/Unknown style/);
    s = applyCommand(s, { type: 'setStyle', style: null });
    expect(s.style).toBeUndefined();
    expect(writeMusicXml(s)).not.toContain('allegroscore-style');
  });
});
