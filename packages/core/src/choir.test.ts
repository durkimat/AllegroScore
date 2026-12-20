import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyCommand, applyNotation, arrangeForInstruments, createScoreFromTemplate, createSequentialIds, linesIn, melodyToChoir, parseMusicXml, suggestChoirLines, validateScore, vocaliseEvents, dur, makeEvent, parsePitch, toMidi } from './index';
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

describe('chord symbols and the pad texture', () => {
  const withChords = () => {
    let s = tune();
    // C | C | F G7 | C  — the tune's notes fit these (E G E C / D F E / G A G E / D B C)
    const set = (i: number, chords: { at: number; symbol: string }[]) => { s = applyCommand(s, { type: 'setChords', measureId: s.measures[i]!.id, chords }); };
    set(0, [{ at: 0, symbol: 'C' }]);
    set(1, [{ at: 0, symbol: 'G7' }, { at: 1920, symbol: 'C' }]);
    set(2, [{ at: 0, symbol: 'C' }, { at: 1920, symbol: 'Am' }]);
    set(3, [{ at: 0, symbol: 'G' }, { at: 1920, symbol: 'C' }]);
    return s;
  };
  const run = (src: Score, extra: Record<string, unknown> = {}) => melodyToChoir(src, { title: 'T', fromMeasure: 0, toMeasure: 3, melody: { part: src.parts[0]!.id, staff: 0 }, ...extra }, createSequentialIds(3000));

  it('follows the symbols written in the source where they fit the tune', () => {
    const r = run(withChords());
    expect(r.notes.join(' ')).toMatch(/chord symbols were followed on \d+ of \d+ beats/);
    // bar 1 is C throughout (the tune's E G E C all fit it)
    expect(r.chords.filter((c) => c.bar === 0).every((c) => c.symbol.startsWith('C'))).toBe(true);
    // the result keeps the source's own chord symbols
    expect(r.score.measures[1]!.harmony!.map((h) => h.symbol)).toEqual(['G7', 'C']);
    expect(validateScore(r.score)).toEqual([]);
  });
  it('writes the chosen chords into the score when the source had none', () => {
    const r = run(tune());
    expect(r.score.measures[0]!.harmony?.length).toBeGreaterThan(0);
    expect(r.notes.join(' ')).toMatch(/no chord symbols/);
  });
  it('pad texture holds alto and tenor on "oo", ties them over barlines, and keeps the bass moving on "doo"', () => {
    const r = run(withChords(), { texture: 'pad' });
    expect(validateScore(r.score)).toEqual([]);
    const [, a, t, b] = r.score.parts;
    const events = (partId: string) => r.score.measures.flatMap((m) => m.voices[`${partId}:0:1`] ?? []);
    const alto = events(a!.id);
    const tenor = events(t!.id);
    const bass = events(b!.id);
    // fewer, longer notes than the chorale (one per beat), and the held ones are tied
    expect(alto.length).toBeLessThan(events(r.score.parts[0]!.id).length);
    expect(alto.some((e) => e.tieToNext)).toBe(true);
    expect(new Set(alto.flatMap((e) => Object.values(e.lyrics).map((l) => l.text)))).toEqual(new Set(['oo']));
    expect(new Set(tenor.flatMap((e) => Object.values(e.lyrics).map((l) => l.text)))).toEqual(new Set(['oo']));
    expect(new Set(bass.flatMap((e) => Object.values(e.lyrics).map((l) => l.text)))).toEqual(new Set(['doo']));
    // bar 1 is one chord: alto and tenor hold a single pitch across it (the first bar's four beats, one note)
    const bar1 = r.score.measures[0]!.voices[`${a!.id}:0:1`]!;
    expect(bar1).toHaveLength(1);
    expect(r.notes.join(' ')).toMatch(/Pad texture/);
  });
  const textOf = (r: ReturnType<typeof run>, i: number) => r.score.measures.flatMap((m) => m.voices[`${r.score.parts[i]!.id}:0:1`] ?? []);
  it('doo-wap pad re-sounds the chord every beat and alternates the two syllables', () => {
    const r = run(withChords(), { texture: 'pad', padStyle: 'doo-wap' });
    expect(validateScore(r.score)).toEqual([]);
    const alto = textOf(r, 1).filter((e) => e.pitches.length);
    expect(alto.some((e) => e.tieToNext)).toBe(false);
    expect(alto.length).toBe(16);
    const bar1 = r.score.measures[0]!.voices[`${r.score.parts[1]!.id}:0:1`]!.map((e) => e.lyrics[1]?.text);
    expect(bar1).toEqual(['doo', 'wap', 'doo', 'wap']);
    expect(r.notes.join(' ')).toMatch(/alternating "doo" and "wap"/);
  });
  it('open voicing drops the tenor an octave where it can, and keeps the others the same', () => {
    const close = run(withChords(), { texture: 'pad' });
    const open = run(withChords(), { texture: 'pad', padVoicing: 'open' });
    expect(validateScore(open.score)).toEqual([]);
    const midi = (r: ReturnType<typeof run>, i: number) => textOf(r, i).filter((e) => e.pitches.length).map((e) => toMidi(e.pitches[0]!));
    expect(midi(open, 1)).toEqual(midi(close, 1));
    const lowered = midi(open, 2).filter((m, i) => m === midi(close, 2)[i]! - 12).length;
    expect(lowered).toBeGreaterThan(0);
    expect(Math.min(...midi(open, 2))).toBeGreaterThanOrEqual(48);
    expect(open.notes.join(' ')).toMatch(/Open voicing/);
  });
  it('answers in the rests of the tune on "wap" when asked, and stays silent otherwise', () => {
    const ids = createSequentialIds(1);
    let src = createScoreFromTemplate('melody', { title: 'Gap', bars: 2, key: { fifths: 0, mode: 'major' } }, ids);
    const rr = applyNotation(src, '#allegro 0.2\nm1\nMel: E5q G5q E5q C5q\nm2\nMel: D5q G5q Rq Rq', { nextId: createSequentialIds(100), range: { fromMeasure: 0, toMeasure: 1, staves: [{ part: src.parts[0]!.id, staff: 0 }] } });
    expect(rr.errors).toEqual([]);
    src = applyCommand(src, { type: 'batch', commands: rr.commands });
    const go = (extra: Record<string, unknown>) => melodyToChoir(src, { title: 'T', fromMeasure: 0, toMeasure: 1, melody: { part: src.parts[0]!.id, staff: 0 }, texture: 'pad', ...extra }, createSequentialIds(4000));
    const plain = go({});
    const answered = go({ padAnswer: true });
    expect(validateScore(answered.score)).toEqual([]);
    const bar2 = (r: ReturnType<typeof go>) => r.score.measures[1]!.voices[`${r.score.parts[1]!.id}:0:1`]!;
    expect(bar2(plain).slice(-1)[0]!.pitches).toEqual([]);
    const tail = bar2(answered).filter((e) => e.pitches.length && e.lyrics[1]?.text === 'wap');
    expect(tail.length).toBe(1);
    expect(answered.notes.join(' ')).toMatch(/answer on "wap"/);
  });
});
