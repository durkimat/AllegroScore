import { describe, expect, it } from 'vitest';
import { applyCommand } from './commands';
import { createSequentialIds } from './ids';
import { serializeNotation } from './notation/serialize';
import { createScoreFromTemplate } from './presets';
import { applyNotation } from './notation/apply';
import { scoreWithSnapshot } from './versions';
import type { Score } from './model';

const nextId = createSequentialIds();
const blank = () => createScoreFromTemplate('satb', { title: 't', bars: 4, time: { beats: 4, beatType: 4 }, key: { fifths: 0, mode: 'major' } }, nextId);

function write(score: Score, text: string): Score {
  const range = { fromMeasure: 0, toMeasure: score.measures.length - 1, staves: score.parts.flatMap((p) => p.staves.map((_, i) => ({ part: p.id, staff: i }))) };
  const r = applyNotation(score, text, { nextId, range });
  expect(r.errors).toEqual([]);
  return applyCommand(score, { type: 'batch', commands: r.commands });
}

const notes = (score: Score, bar: number) => serializeNotation(score, { fromMeasure: bar, toMeasure: bar }).split('\n').slice(6).join('\n');

describe('scoreWithSnapshot', () => {
  const part = () => blank().parts[0]!.id;
  const old = () => {
    const s = blank();
    return write(s, `#allegro 1\nm2\n${part()}: C5h D5h`);
  };
  const snap = (s: Score) => ({ notation: serializeNotation(s, { fromMeasure: 1, toMeasure: 1 }), barId: s.measures[1]!.id });

  it('restores the earlier notes without touching the score', () => {
    const before = old();
    const now = write(before, `#allegro 1\nm2\n${part()}: G5w`);
    const r = scoreWithSnapshot(now, snap(before), nextId);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(notes(r.score, 1)).toBe(notes(before, 1));
    expect(notes(now, 1)).not.toBe(notes(before, 1));
  });

  it('empties a voice added since', () => {
    const before = old();
    const now = write(before, `#allegro 1\nm2\n${part()}.2: E4w`);
    const r = scoreWithSnapshot(now, snap(before), nextId);
    expect(r.ok && notes(r.score, 1)).toBe(notes(before, 1));
  });

  it('follows the bar when bars are added in front', () => {
    const before = old();
    const s = snap(before);
    const moved = applyCommand(before, { type: 'insertMeasures', atIndex: 0, measures: [{ id: nextId('measure'), voices: {} }] });
    const r = scoreWithSnapshot(moved, s, nextId);
    expect(r.ok && r.fromMeasure).toBe(2);
    expect(scoreWithSnapshot(moved, { notation: s.notation }, nextId)).toMatchObject({ ok: true, fromMeasure: 1 });
  });

  it('says why when it cannot be shown', () => {
    const before = old();
    expect(scoreWithSnapshot(before, { ...snap(before), barId: 'gone' }, nextId)).toEqual({ ok: false, reason: 'The bar it started at has since been deleted.' });
    expect(scoreWithSnapshot(before, { notation: 'nonsense' }, nextId).ok).toBe(false);
  });
});
