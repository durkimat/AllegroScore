import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ScoreDocument, applyCommand, applyNotation, createScore, createSequentialIds, dur, makeEvent, parseMusicXml, parseNotation, parsePitch,
  serializeNotation, voiceKey,
} from '../index';
import type { Score } from '../index';

const choir = () => parseMusicXml(readFileSync(new URL('../../fixtures/choir-gloria.musicxml', import.meta.url), 'utf8'), createSequentialIds(5000)).score;
const S1 = (part = 'S1') => ({ part, staff: 0, voice: 1 });

describe('serializeNotation', () => {
  it('writes header, staves with clefs, lyrics, chords and multi-staff labels', () => {
    const text = serializeNotation(choir(), { fromMeasure: 0, toMeasure: 1, staves: [{ part: 'S1', staff: 0 }, { part: 'PNO', staff: 0 }, { part: 'PNO', staff: 1 }] });
    expect(text).toMatch(/^#allegro 0\.2\nkey: D major\ntime: 4\/4\nparts: S1=treble PNO@1=treble PNO@2=bass\n/);
    expect(text).toMatch(/^S1: .*\{Glo-\}/m);
    expect(text).toMatch(/^PNO@1: \[[^\]]+\]h \[[^\]]+\]h$/m);
    expect(text).toMatch(/^m2$/m);
  });

  it('writes an empty voice line for empty bars and rejects bad ranges', () => {
    const nextId = createSequentialIds();
    const score = createScore({ parts: [{ id: 'S1', name: 'S', clefs: ['treble'] }], measures: 2 }, nextId);
    expect(serializeNotation(score, { fromMeasure: 0, toMeasure: 1 })).toMatch(/m1\nS1:\n\nm2\nS1:\n$/);
    expect(() => serializeNotation(score, { fromMeasure: 1, toMeasure: 5 })).toThrow('Invalid measure range');
  });
});

describe('parseNotation', () => {
  it('parses notes, dots, ties, chords, rests and lyrics', () => {
    const { doc, errors } = parseNotation(`#allegro 0.2
key: Bb major
time: 3/4
tempo: q=90
parts: S1=treble PNO@2=bass

m1
S1: F#5h.~{Glo-|Lux_} Bb4q [C4 E4 G4]e RS
`.replace('RS', 'Rq'));
    expect(errors).toEqual([]);
    expect(doc.key).toEqual({ fifths: -2, mode: 'major' });
    expect(doc.time).toEqual({ beats: 3, beatType: 4 });
    const [a, b, c, d] = doc.measures[0]!.voices[0]!.events;
    expect(a).toMatchObject({ duration: { base: 'half', dots: 1 }, tieToNext: true, lyrics: { 1: { text: 'Glo', syllabic: 'begin' }, 2: { text: 'Lux', syllabic: 'single', melisma: true } } });
    expect(b!.pitches[0]).toEqual(parsePitch('Bb4'));
    expect(c!.pitches).toHaveLength(3);
    expect(d!.pitches).toEqual([]);
  });

  it('classifies syllables: begin, middle, end, single', () => {
    const { doc } = parseNotation('#allegro 0.2\nm1\nS1: C4q{Glo-} D4q{-ri-} E4q{-a} F4q{in}');
    expect(doc.measures[0]!.voices[0]!.events.map((e) => e.lyrics[1]!.syllabic)).toEqual(['begin', 'middle', 'end', 'single']);
  });

  it('reports errors in a prompt-ready form', () => {
    const { errors } = parseNotation('#allegro 0.2\nm1\nS1: C4q H4q !zz !mf\nm2 key=Z major\nS1: C4q{a b}');
    expect(errors).toEqual([
      "m1 S1: bad token 'H4q'",
      "m1 S1: unknown mark '!zz' (use !pp !p !mp !mf !f !ff !fp !sfz !cresc !dim !end !stacc !acc !ten !marc !ferm !ped !ped-end !ped-change !trill !mord !imord !turn !arp !trem1 !trem2 !trem3 !staff1 !staff2 !grace !appog)",
      "m1 S1: a !mark at the end of the bar has no note to attach to",
      "m2: unexpected 'key=Z major'",
      "m2 S1: bad lyric 'a b' in 'C4q{a b}'",
    ]);
    expect(parseNotation('m1\nS1: C4q').errors).toContain('missing #allegro header');
  });
});

describe('serialize -> parse -> apply round trip', () => {
  it('re-applying a serialised range to the same score yields no commands', () => {
    const score = choir();
    const sel = { fromMeasure: 4, toMeasure: 5, staves: score.parts.flatMap((p) => p.staves.map((_, i) => ({ part: p.id, staff: i }))) };
    const text = serializeNotation(score, { fromMeasure: sel.fromMeasure, toMeasure: sel.toMeasure });
    const r = applyNotation(score, text, { nextId: createSequentialIds(9000), range: sel });
    expect(r.errors).toEqual([]);
    expect(r.commands).toEqual([]);
    expect(r.diff).toEqual({ changed: [], added: [], removed: [] });
  });

  it('applying edited notation changes only what differs and keeps IDs of unchanged notes', () => {
    const score = choir();
    const sel = { fromMeasure: 4, toMeasure: 5, staves: [{ part: 'S1', staff: 0 }] };
    const original = serializeNotation(score, { ...sel });
    const s1m5 = score.measures[4]!.voices[voiceKey(S1())]!;
    // Replace bar 5 of S1 (two half notes) with quarter, quarter, half (a changed first note, one extra, one removed original).
    const edited = original.replace(/^m5\nS1: .*$/m, 'm5\nS1: B4q{-} D5q F#5h{-ri}').replace(/\{-\}/, '');
    const r = applyNotation(score, edited, { nextId: createSequentialIds(9000), range: sel });
    expect(r.errors).toEqual([]);
    expect(r.diff.changed).toEqual([s1m5[0]!.id, s1m5[1]!.id]);
    expect(r.diff.added).toHaveLength(1);
    expect(r.diff.removed).toEqual([]);
    // m6 untouched: its ids are not in the diff.
    const doc = new ScoreDocument(score);
    doc.execute({ type: 'batch', label: 'Accept proposal', commands: r.commands });
    const after = doc.score.measures[4]!.voices[voiceKey(S1())]!;
    expect(after.map((e) => e.duration.base)).toEqual(['quarter', 'quarter', 'half']);
    expect(after[0]!.id).toBe(s1m5[0]!.id);
    expect(doc.undo()).toBe(true);
    expect(doc.score).toBe(score);
  });

  it('clears a voice that is written as empty and leaves unmentioned voices alone', () => {
    const score = choir();
    const sel = { fromMeasure: 0, toMeasure: 0, staves: [{ part: 'S1', staff: 0 }, { part: 'S2', staff: 0 }] };
    const r = applyNotation(score, '#allegro 0.2\nm1\nS1:\n', { nextId: createSequentialIds(9000), range: sel });
    expect(r.errors).toEqual([]);
    expect(r.diff.removed).toHaveLength(2);
    const next = applyCommand(score, { type: 'batch', commands: r.commands });
    expect(next.measures[0]!.voices[voiceKey(S1())]).toEqual([]);
    expect(next.measures[0]!.voices[voiceKey(S1('S2'))]).toEqual(score.measures[0]!.voices[voiceKey(S1('S2'))]);
  });
});

describe('applyNotation guards (what the AI may not do)', () => {
  const score = choir();
  const sel = { fromMeasure: 4, toMeasure: 5, staves: [{ part: 'S1', staff: 0 }] };
  const run = (text: string) => applyNotation(score, text, { nextId: createSequentialIds(9000), range: sel });

  it('rejects changes outside the selected bars or staves', () => {
    expect(run('#allegro 0.2\nm7\nS1: C5w').errors).toEqual(['m7: outside the selected range m5-m6; do not change other bars']);
    expect(run('#allegro 0.2\nm5\nS2: C5w').errors).toEqual(['m5 S2: this staff is outside the selection; do not change it']);
  });

  it('rejects unknown parts, ambiguous multi-staff labels, and duplicate voices', () => {
    expect(run('#allegro 0.2\nm5\nQ9: C5w').errors).toEqual(["m5: unknown part 'Q9'"]);
    expect(run('#allegro 0.2\nm5\nPNO: C5w').errors[0]).toMatch(/has 2 staves; write PNO@1 or PNO@2/);
    expect(run('#allegro 0.2\nm5\nS1: C5w\nS1: D5w').errors).toEqual(['m5 S1: written more than once']);
  });

  it('rejects key/time changes inside a replacement', () => {
    expect(run('#allegro 0.2\nm5 time=3/4\nS1: C5h.').errors).toEqual(['m5: key, time, tempo, clef, repeat, barline, ending, rehearsal and bar length changes are not allowed in a replacement']);
  });

  it('rejects bars that do not add up, with the exact bar and voice', () => {
    const r = run('#allegro 0.2\nm5\nS1: C5h D5q\nm6\nS1: C5w');
    expect(r.errors).toEqual(['m5 S1: duration 3 beats (quarter=1), expected 4']);
    expect(r.commands).toEqual([]);
  });

  it('accepts irregular bars when strict validation is off', () => {
    const r = applyNotation(score, '#allegro 0.2\nm5\nS1: C5h D5q', { nextId: createSequentialIds(9000), range: sel, validation: { strictMeasureDuration: false } });
    expect(r.errors).toEqual([]);
    expect(r.commands.length).toBeGreaterThan(0);
  });
});

describe('empty bars (the "fill these bars" case)', () => {
  it('serialises empty bars with empty voice lines and fills them from the reply', () => {
    const nextId = createSequentialIds();
    let score: Score = createScore({ parts: [{ id: 'S1', name: 'S', clefs: ['treble'] }], measures: 2, time: { beats: 4, beatType: 4 } }, nextId);
    score = applyCommand(score, { type: 'insertEvent', measureId: score.measures[0]!.id, voice: S1(), event: makeEvent(nextId, dur('whole'), [parsePitch('C5')]) });
    const sel = { fromMeasure: 1, toMeasure: 1, staves: [{ part: 'S1', staff: 0 }] };
    expect(serializeNotation(score, sel)).toMatch(/m2\nS1:\n$/);
    const r = applyNotation(score, '#allegro 0.2\nm2\nS1: D5h E5h', { nextId, range: sel });
    expect(r.errors).toEqual([]);
    expect(r.diff.added).toHaveLength(2);
    const next = applyCommand(score, { type: 'batch', commands: r.commands });
    expect(next.measures[1]!.voices[voiceKey(S1())]!.map((e) => e.pitches[0]!.step)).toEqual(['D', 'E']);
  });
});
