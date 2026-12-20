import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyCommand, applyNotation, arrangeForInstruments, createScoreFromTemplate, createSequentialIds, linesIn, melodyToChoir, parseMusicXml, suggestChoirLines, validateScore, vocaliseEvents, dur, makeEvent, parsePitch } from './index';
import type { Score } from './index';

/** A made-up four-bar tune (ours, not from a piece) for flute in C major. */
function tune(): Score {
  const ids = createSequentialIds(1);
  let s = createScoreFromTemplate('melody', { title: 'Tune', bars: 4, key: { fifths: 0, mode: 'major' } }, ids);
  const r = applyNotation(s, '#allegro 0.2\nm1\nMel: E5q G5q E5q C5q\nm2\nMel: D5q F5q E5h\nm3\nMel: G5q A5q G5q E5q\nm4\nMel: D5q B4q C5h', {
    nextId: createSequentialIds(100), range: { fromMeasure: 0, toMeasure: 3, staves: [{ part: s.parts[0]!.id, staff: 0 }] },
  });
  expect(r.errors).toEqual([]);
  s = applyCommand(s, { type: 'batch', commands: r.commands });
  return s;
}

describe('vocalise', () => {
  it('sings one syllable per note, held over ties and slurs, and none on rests', () => {
    const ids = createSequentialIds(1);
    const n = (p: string, tie = false) => makeEvent(ids, dur('quarter'), [parsePitch(p)], tie);
    const a = n('C4', true); const b = n('C4'); const c = n('D4'); c.slurStart = true; const d = n('E4'); d.slurStop = true; const rest = makeEvent(ids, dur('quarter')); const e = n('F4');
    vocaliseEvents([a, b, c, d, rest, e], 'oo');
    expect(a.lyrics[1]).toEqual({ text: 'oo', syllabic: 'single', melisma: true });
    expect(b.lyrics).toEqual({});
    expect(c.lyrics[1]!.melisma).toBe(true);
    expect(d.lyrics).toEqual({});
    expect(rest.lyrics).toEqual({});
    expect(e.lyrics[1]).toEqual({ text: 'oo', syllabic: 'single' });
  });
});

describe('arranging a line for a choir voice', () => {
  it('vocalises an instrumental line by default and keeps one note of a chord', () => {
    const src = tune();
    const { score, report } = arrangeForInstruments(src, { title: 'x', fromMeasure: 0, toMeasure: 3, lines: [{ instrument: 'alto', from: { part: src.parts[0]!.id, staff: 0 } }] }, createSequentialIds(900));
    const first = Object.values(score.measures[0]!.voices).flat()[0]!;
    expect(first.lyrics[1]!.text).toBe('ah');
    expect(report[0]!.remarks.join(' ')).toMatch(/sings "ah"/);
    expect(validateScore(score)).toEqual([]);
  });
});

describe('melodyToChoir', () => {
  it('writes alto, tenor and bass under the tune, with the tune in the soprano range and words shared', () => {
    const src = tune();
    const r = melodyToChoir(src, { title: 'Tune for choir', fromMeasure: 0, toMeasure: 3, melody: { part: src.parts[0]!.id, staff: 0 } }, createSequentialIds(3000));
    expect(r.score.parts.map((p) => p.instrument)).toEqual(['soprano', 'alto', 'tenor', 'bass']);
    expect(validateScore(r.score)).toEqual([]);
    expect(r.chords.length).toBeGreaterThanOrEqual(4);
    const bar1 = r.score.measures[0]!;
    const voices = Object.entries(bar1.voices).filter(([, ev]) => ev.some((e) => e.pitches.length > 0)).map(([k]) => k.split(':')[0]);
    expect(voices).toEqual(r.score.parts.map((p) => p.id));
    // soprano sings, and the lower voices got the syllable where they move with it
    const word = (part: string) => Object.entries(bar1.voices).find(([k]) => k.startsWith(`${part}:`))![1][0]!.lyrics[1]?.text;
    expect(word(r.score.parts[0]!.id)).toBe('ah');
    expect(word(r.score.parts[2]!.id)).toBe('ah');
    expect(r.notes.join(' ')).toMatch(/harmonised from the tune/);
  });
  it('says why when the melody cannot be harmonised', () => {
    const src = tune();
    const odd = { ...src, measures: src.measures.map((m, i) => (i === 0 ? { ...m, time: { beats: 5, beatType: 8 } } : m)) };
    expect(() => melodyToChoir(odd, { title: 'x', fromMeasure: 0, toMeasure: 3, melody: { part: src.parts[0]!.id, staff: 0 } }, createSequentialIds(3000))).toThrow();
  });
});

describe('suggestChoirLines', () => {
  const gloria = () => parseMusicXml(readFileSync(new URL('../fixtures/choir-gloria.musicxml', import.meta.url), 'utf8'), createSequentialIds(5000)).score;
  it('treats a single line as a melody', () => {
    const s = suggestChoirLines(tune(), 0, 3);
    expect(s.recipe).toBe('melody');
    expect(s.lines).toHaveLength(1);
  });
  it('sends several lines to voices from the top down and thins out more than four', () => {
    const g = gloria();
    expect(linesIn(g, 0, 3).length).toBeGreaterThan(4);
    const s = suggestChoirLines(g, 0, 3);
    expect(s.recipe).toBe('lines');
    expect(s.lines.map((l) => l.instrument)).toEqual(['soprano', 'alto', 'tenor', 'bass']);
    expect(s.notes.join(' ')).toMatch(/left out/);
    // the highest line goes to the soprano
    const medians = linesIn(g, 0, 3);
    const top = medians.sort((a, b) => b.median - a.median)[0]!;
    expect(s.lines[0]!.from).toEqual(top.from);
  });
});
