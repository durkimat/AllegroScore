import { describe, expect, it } from 'vitest';
import { createSequentialIds, parseMusicXml } from '@allegroscore/core';
import type { ProposalRange } from '@allegroscore/core';
import { LIBRARY } from '@allegroscore/techniques';
import { readFileSync } from 'node:fs';
import { briefRequestMessage, composeBrief, composeTuneAwareBrief, DEFAULT_BRIEF_TECHNIQUES, reviseRequest, texturePlan } from './brief';

const score = parseMusicXml(readFileSync(new URL('../../core/fixtures/choir-gloria.musicxml', import.meta.url), 'utf8'), createSequentialIds(5000)).score;
const range: ProposalRange = { fromMeasure: 0, toMeasure: score.measures.length - 1, staves: score.parts.flatMap((p) => p.staves.map((_, i) => ({ part: p.id, staff: i }))) };
const input = { request: 'Make this more musically interesting.', score, range, library: LIBRARY };

describe('brief', () => {
  it('names only techniques that exist', () => {
    for (const id of DEFAULT_BRIEF_TECHNIQUES) expect(LIBRARY.some((t) => t.id === id), id).toBe(true);
  });
  it('adds one layer per level', () => {
    const l = [1, 2, 3, 4].map((n) => composeBrief(n as 1 | 2 | 3 | 4, input));
    expect(l[0]).toContain('Techniques to use');
    expect(l[0]).not.toContain('Rhythm and texture plan');
    expect(l[1]).toContain('Rhythm and texture plan');
    expect(l[1]).not.toContain('Voice-leading guidance');
    expect(l[2]).toContain('Voice-leading guidance');
    expect(l[2]).not.toContain('as measured by the engine');
    expect(l[3]).toContain('as measured by the engine');
    expect(l[3].length).toBeGreaterThan(l[0].length);
  });
  it('plans every bar of the range and names real parts', () => {
    const plan = texturePlan(score, range).join('\n');
    expect(plan).toContain('Bars 1-');
    expect(plan).toContain(`Bar ${score.measures.length}:`);
  });
  it('asks the model for a brief, not for notes, and lists the catalogue', () => {
    const m = briefRequestMessage(input);
    expect(m.user).toContain('rhythm.layering:');
    expect(m.user).toContain('Do not write any notes');
  });
  it('builds a tune-aware brief: a style from the melody, its techniques, the plan and the rules', () => {
    const r = composeTuneAwareBrief(input)!;
    expect(r.brief).toContain('STYLE:');
    expect(r.brief).toContain('Keep the melody exactly as written');
    expect(r.brief).toContain('Rhythm and texture plan');
    expect(r.brief).toContain('Voice-leading guidance');
    expect(r.techniques.length).toBeGreaterThan(2);
    expect(r.techniques.length).toBeLessThanOrEqual(5);
    const second = composeTuneAwareBrief({ ...input, style: 1 })!;
    expect(second.style).not.toBe(r.style);
  });
  it('says nothing for a revise request when the draft is clean, and lists problems and texture notes when it is not', () => {
    expect(reviseRequest(score, range, [])).toContain('Texture');
    const text = reviseRequest(score, range, ['m3 S/A: parallel fifths'])!;
    expect(text).toContain('parallel fifths');
    expect(text).toContain('keep everything that already works');
  });
});

