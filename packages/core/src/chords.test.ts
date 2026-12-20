import { describe, expect, it } from 'vitest';
import { applyCommand, createScoreFromTemplate, createSequentialIds, writeMusicXml, parseMusicXml, INTERVALS, transposeScore, validateScore } from './index';
import { chordPitchClasses, formatChordSymbol, normaliseChordSymbol, parseChordSymbol, transposeChordSymbol } from './chords';

const base = () => createScoreFromTemplate('melody', { title: 'T', bars: 4, key: { fifths: 0, mode: 'major' } }, createSequentialIds(1));

describe('chord symbols', () => {
  it('reads many spellings and writes one tidy form', () => {
    for (const [text, tidy] of [['c', 'C'], ['Am', 'Am'], ['a-7', 'Am7'], ['Bbmaj7', 'Bbmaj7'], ['F#m7b5', 'Fm7b5'.replace('F', 'F#')], ['G7sus4', undefined], ['D/F#', 'D/F#'], ['Cmin', 'Cm']] as const) {
      const n = normaliseChordSymbol(text);
      if (tidy !== undefined) expect(n, text).toBe(tidy);
    }
    expect(normaliseChordSymbol('hello')).toBeUndefined();
    expect(normaliseChordSymbol('')).toBeUndefined();
  });
  it('knows the notes of a chord', () => {
    expect(chordPitchClasses(parseChordSymbol('Am')!).sort((a, b) => a - b)).toEqual([0, 4, 9]);
    expect(chordPitchClasses(parseChordSymbol('G7')!).sort((a, b) => a - b)).toEqual([2, 5, 7, 11]);
  });
  it('moves with a transposition', () => {
    expect(transposeChordSymbol('C', INTERVALS.majorSecondUp ?? { steps: 1, semitones: 2 })).toBe('D');
    expect(transposeChordSymbol('Am7/G', { steps: 2, semitones: 4 })).toBe('C#m7/B');
    const c = parseChordSymbol('Ebmaj7')!;
    expect(parseChordSymbol(formatChordSymbol(c))).toEqual(c);
  });
});

describe('setChords', () => {
  it('stores tidy symbols in order and removes them with an empty list', () => {
    let s = base();
    const m = s.measures[0]!.id;
    s = applyCommand(s, { type: 'setChords', measureId: m, chords: [{ at: 1920, symbol: 'g' }, { at: 0, symbol: 'a-' }] });
    expect(s.measures[0]!.harmony).toEqual([{ at: 0, symbol: 'Am' }, { at: 1920, symbol: 'G' }]);
    s = applyCommand(s, { type: 'setChords', measureId: m, chords: [] });
    expect(s.measures[0]!.harmony).toBeUndefined();
  });
  it('refuses nonsense, out-of-bar places and doubles', () => {
    const s = base();
    const m = s.measures[0]!.id;
    expect(() => applyCommand(s, { type: 'setChords', measureId: m, chords: [{ at: 0, symbol: 'hello' }] })).toThrow(/not a chord/);
    expect(() => applyCommand(s, { type: 'setChords', measureId: m, chords: [{ at: 99999, symbol: 'C' }] })).toThrow(/outside/);
    expect(() => applyCommand(s, { type: 'setChords', measureId: m, chords: [{ at: 0, symbol: 'C' }, { at: 0, symbol: 'G' }] })).toThrow(/same place/);
  });
  it('is transposed with the score', () => {
    let s = base();
    s = applyCommand(s, { type: 'setChords', measureId: s.measures[1]!.id, chords: [{ at: 0, symbol: 'C' }, { at: 1920, symbol: 'Am' }] });
    s = applyCommand(s, transposeScore(s, { steps: 4, semitones: 7 }));
    expect(s.measures[1]!.harmony!.map((h) => h.symbol)).toEqual(['G', 'Em']);
    expect(validateScore(s)).toEqual([]);
  });
});

describe('chord symbols in MusicXML', () => {
  it('round trips, including a bass note, an added ninth and a mid-bar chord', () => {
    let s = base();
    s = applyCommand(s, { type: 'setChords', measureId: s.measures[0]!.id, chords: [{ at: 0, symbol: 'C' }, { at: 1920, symbol: 'G/B' }] });
    s = applyCommand(s, { type: 'setChords', measureId: s.measures[2]!.id, chords: [{ at: 0, symbol: 'Fadd9' }] });
    const xml = writeMusicXml(s);
    expect(xml).toContain('<harmony');
    const back = parseMusicXml(xml, createSequentialIds(1000)).score;
    expect(back.measures[0]!.harmony).toEqual([{ at: 0, symbol: 'C' }, { at: 1920, symbol: 'G/B' }]);
    expect(back.measures[2]!.harmony).toEqual([{ at: 0, symbol: 'Fadd9' }]);
  });
  it('reads a hand-written harmony placed between notes, with an offset', () => {
    const xml = `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>A</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>2</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
<harmony><root><root-step>A</root-step></root><kind text="m7">minor-seventh</kind></harmony>
<note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><type>half</type></note>
<harmony><root><root-step>B</root-step><root-alter>-1</root-alter></root><kind>major</kind><offset>1</offset></harmony>
<note><pitch><step>D</step><octave>5</octave></pitch><duration>4</duration><type>half</type></note></measure></part></score-partwise>`;
    const r = parseMusicXml(xml, createSequentialIds(1000));
    expect(r.score.measures[0]!.harmony).toEqual([{ at: 0, symbol: 'Am7' }, { at: 1920 + 480, symbol: 'Bb' }]);
  });
});

describe('chord symbols in notation', () => {
  it('are written as chords="C Am7@3" and read back by a replacement', async () => {
    const { serializeNotation, applyNotation } = await import('./index');
    let s = base();
    s = applyCommand(s, { type: 'setChords', measureId: s.measures[0]!.id, chords: [{ at: 0, symbol: 'C' }, { at: 1920, symbol: 'Am7' }] });
    const text = serializeNotation(s, { fromMeasure: 0, toMeasure: 1, staves: [{ part: s.parts[0]!.id, staff: 0 }] });
    expect(text).toContain('chords="C Am7@3"');
    // changing the text changes the chords; echoing it back changes nothing
    expect(applyNotation(s, text, { nextId: createSequentialIds(500), range: { fromMeasure: 0, toMeasure: 1, staves: [{ part: s.parts[0]!.id, staff: 0 }] } }).commands).toEqual([]);
    const r = applyNotation(s, text.replace('chords="C Am7@3"', 'chords="F G@2.5"'), { nextId: createSequentialIds(500), range: { fromMeasure: 0, toMeasure: 1, staves: [{ part: s.parts[0]!.id, staff: 0 }] } });
    expect(r.errors).toEqual([]);
    s = applyCommand(s, { type: 'batch', commands: r.commands });
    expect(s.measures[0]!.harmony).toEqual([{ at: 0, symbol: 'F' }, { at: 1440, symbol: 'G' }]);
    const bad = applyNotation(s, text.replace('chords="C Am7@3"', 'chords="Zz"'), { nextId: createSequentialIds(500), range: { fromMeasure: 0, toMeasure: 1, staves: [{ part: s.parts[0]!.id, staff: 0 }] } });
    expect(bad.errors.join(' ')).toMatch(/not a chord symbol/);
  });
});

describe('chords as one line of text', () => {
  const four = { length: 3840, beat: 960 };
  it('shares a bar between its chords and reads @beat', async () => {
    const { parseChordBars, chordBarsText } = await import('./chords');
    const r = parseChordBars('C | Am | F G | G7 C@3', [four, four, four, four]);
    expect('bars' in r && r.bars).toEqual([[{ at: 0, symbol: 'C' }], [{ at: 0, symbol: 'Am' }], [{ at: 0, symbol: 'F' }, { at: 1920, symbol: 'G' }], [{ at: 0, symbol: 'G7' }, { at: 1920, symbol: 'C' }]]);
    if ('bars' in r) expect(parseChordBars(chordBarsText(r.bars, [four, four, four, four]), [four, four, four, four])).toEqual(r);
    expect(chordBarsText([[{ at: 0, symbol: 'C' }], [], [{ at: 0, symbol: 'F' }, { at: 1440, symbol: 'G' }]], [four, four, four])).toBe('C | - | F G@2.5');
  });
  it('says what is wrong', async () => {
    const { parseChordBars } = await import('./chords');
    expect(parseChordBars('C | Zz', [four, four])).toEqual({ error: expect.stringMatching(/Bar 2.*not a chord/) });
    expect(parseChordBars('C | C | C', [four, four])).toEqual({ error: expect.stringMatching(/3 bars but only 2/) });
    expect(parseChordBars('C G Am F G', [four])).toEqual({ error: expect.stringMatching(/5 chords but only 4 beats/) });
  });
});
