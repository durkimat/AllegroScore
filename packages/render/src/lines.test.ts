import { beforeAll, describe, expect, it } from 'vitest';
import { applyCommand, createScore, createSequentialIds, writeMusicXml } from '@allegroscore/core';
import type { Score, ScoreEvent } from '@allegroscore/core';
import { DEFAULT_RENDER_OPTIONS, VerovioEngine, lineKey, lineScore, replan, spans } from './index';
import type { DrawnLine } from './index';

let engine: VerovioEngine;
beforeAll(async () => {
  engine = await VerovioEngine.create();
}, 30000);

/** Four parts of quarter notes. */
function long(bars: number): Score {
  const ids = createSequentialIds();
  const score = createScore({ parts: ['S', 'A', 'T', 'B'].map((name) => ({ id: name, name, abbreviation: name, clefs: [name === 'B' ? 'bass' : 'treble'] })), measures: bars }, ids);
  let n = 0;
  return {
    ...score,
    measures: score.measures.map((m) => ({
      ...m,
      voices: Object.fromEntries(score.parts.map((p) => [`${p.id}:0:1`, (['C', 'D', 'E', 'D'] as const).map((step): ScoreEvent => ({ id: `n${n++}`, lyrics: {}, tieToNext: false, duration: { base: 'quarter', dots: 0 }, pitches: [{ step, alter: 0, octave: p.id === 'B' ? 3 : 4 }] }))])),
    })),
  };
}

/** The bar IDs on each line of an engraving. */
const linesOf = (score: Score, firstBarNumber?: number): string[][] => {
  const { svg } = engine.render(writeMusicXml(score, { fillEmptyBars: true, pageBreaks: false, ...(firstBarNumber === undefined ? {} : { firstBarNumber }) }), DEFAULT_RENDER_OPTIONS);
  return svg.split(/<g id="[^"]*" class="system">/).slice(1).map((s) => [...s.matchAll(/<g id="([^"]+)" class="measure">/g)].map((m) => m[1]!));
};

const drawnFrom = (score: Score): DrawnLine[] => {
  let from = 0;
  return linesOf(score).map((bars) => {
    const line = { from, to: from + bars.length - 1 };
    from += bars.length;
    return { ...line, key: lineKey(score, line, spans(score)) };
  });
};

const edit = (score: Score, eventId: string, patch: Partial<ScoreEvent>): Score => {
  const event = score.measures.flatMap((m) => Object.values(m.voices).flat()).find((e) => e.id === eventId)!;
  return applyCommand(score, { type: 'replaceEvent', eventId, event: { ...event, ...patch } });
};
const noteIn = (score: Score, bar: number, at = 0): string => Object.values(score.measures[bar]!.voices)[0]![at]!.id;

describe('engraving one line of a long score', () => {
  let score: Score;
  let drawn: DrawnLine[];
  beforeAll(() => {
    score = long(60);
    drawn = drawnFrom(score);
  });

  it('gives a line the same bars as the full layout does', () => {
    expect(drawn.length).toBeGreaterThan(4);
    for (const line of [drawn[0]!, drawn[2]!, drawn.at(-1)!]) {
      const chunk = lineScore(score, line, spans(score));
      expect(linesOf(chunk.score, chunk.firstBarNumber)).toContainEqual(score.measures.slice(line.from, line.to + 1).map((m) => m.id));
    }
  });

  it('after an edit, only the lines whose drawing can change are engraved again', () => {
    const line = drawn[3]!;
    const next = edit(score, noteIn(score, line.from + 2), { pitches: [{ step: 'G', alter: 0, octave: 4 }] });
    const plan = replan(score, drawn, next)!;
    expect(plan.map((l) => [l.from, l.to])).toEqual(drawn.map((l) => [l.from, l.to]));
    expect(plan.flatMap((l, i) => (l.old === undefined ? [i] : []))).toEqual([3]);
    // an edit in the first bar of a line can also change the end of the line before (a courtesy clef, a tie)
    const edge = replan(score, drawn, edit(score, noteIn(score, line.from), { pitches: [] }))!;
    expect(edge.flatMap((l, i) => (l.old === undefined ? [i] : []))).toEqual([2, 3]);
  });

  it('takes in both ends of a slur that runs across lines', () => {
    const slurred = edit(edit(score, noteIn(score, drawn[1]!.from + 1), { slurStart: true }), noteIn(score, drawn[2]!.from + 3), { slurStop: true });
    expect(spans(slurred)).toEqual([[drawn[1]!.from + 1, drawn[2]!.from + 3]]);
    const chunk = lineScore(slurred, drawn[1]!, spans(slurred));
    expect(chunk.offset + chunk.score.measures.length - 1).toBe(drawn[2]!.from + 3);
    expect(writeMusicXml(chunk.score)).toContain('<slur type="stop"');
  });

  it('adds bars at the end to the last line', () => {
    const longer = applyCommand(score, { type: 'insertMeasures', measures: [{ id: 'new', voices: {} }] });
    const plan = replan(score, drawn, longer)!;
    expect(plan.at(-1)!.to).toBe(60);
    expect(plan.at(-1)!.grew).toBe(true);
    expect(plan.at(-1)!.old).toBeUndefined();
    expect(plan[0]!.old).toBe(0);
  });

  it('says which lines have lost bars', () => {
    const last = drawn.at(-1)!;
    const shorter = applyCommand(score, { type: 'deleteMeasures', measureIds: [score.measures[last.from]!.id] });
    expect(replan(score, drawn, shorter)!.at(-1)!.shrank).toBe(true);
  });

  it('lays the whole score out afresh when the parts or the line breaks change, or nearly everything does', () => {
    expect(replan(score, drawn, applyCommand(score, { type: 'renamePart', partId: 'S', name: 'Soprano' }))).toBeUndefined();
    expect(replan(score, drawn, applyCommand(score, { type: 'setMeasure', measureId: score.measures[5]!.id, patch: { systemBreak: true } }))).toBeUndefined();
    expect(replan(score, drawn, applyCommand(score, { type: 'insertMeasures', measures: [{ id: 'first', voices: {} }], atIndex: 0 }))).toBeUndefined();
  });
});
