import { describe, expect, it } from 'vitest';
import {
  ScoreDocument, applyCommand, applyNotation, clefAt, createScore, createSequentialIds, deleteBarsAt, dur, insertBarsAt, keyAt, makeEvent, parseMusicXml, parseNotation,
  parsePitch, serializeNotation, setEventText, setPedal, timeAt, validateScore, voiceKey, writeMusicXml, eventToText,
} from './index';
import type { Score } from './index';

const nextId = createSequentialIds(5000);
const V = { part: 'S1', staff: 0, voice: 1 };
const base = (measures = 6): Score =>
  createScore({ parts: [{ id: 'S1', name: 'S', clefs: ['treble'] }, { id: 'PNO', name: 'Piano', clefs: ['treble', 'bass'] }], measures, key: { fifths: 2, mode: 'major' }, tempoBpm: 72 }, createSequentialIds());
const withNotes = (s: Score): Score =>
  s.measures.reduce((acc, m) => applyCommand(acc, { type: 'insertEvent', measureId: m.id, voice: V, event: makeEvent(nextId, dur('whole'), [parsePitch('C5')]) }), s);
const ids = (s: Score) => s.measures.map((m) => m.id);

describe('setMeasure', () => {
  it('sets and clears bar properties, merging clef changes per staff', () => {
    let s = base();
    const m = s.measures[2]!.id;
    s = applyCommand(s, { type: 'setMeasure', measureId: m, patch: { time: { beats: 3, beatType: 4 }, repeatStart: true, rehearsal: 'A', barline: 'double', clefs: { 'S1:0': 'bass' } } });
    expect(s.measures[2]).toMatchObject({ time: { beats: 3, beatType: 4 }, repeatStart: true, rehearsal: 'A', barline: 'double', clefs: { 'S1:0': 'bass' } });
    s = applyCommand(s, { type: 'setMeasure', measureId: m, patch: { clefs: { 'PNO:1': 'tenor' } } });
    expect(s.measures[2]!.clefs).toEqual({ 'S1:0': 'bass', 'PNO:1': 'tenor' });
    s = applyCommand(s, { type: 'setMeasure', measureId: m, patch: { repeatStart: null, rehearsal: null, clefs: { 'S1:0': null, 'PNO:1': null } } });
    expect(s.measures[2]).not.toHaveProperty('repeatStart');
    expect(s.measures[2]).not.toHaveProperty('clefs');
    expect(s.measures[2]!.rehearsal).toBeUndefined();
  });

  it('clefAt finds the latest change, else the staff clef', () => {
    let s = base();
    s = applyCommand(s, { type: 'setMeasure', measureId: s.measures[3]!.id, patch: { clefs: { 'S1:0': 'bass' } } });
    expect([0, 2, 3, 5].map((i) => clefAt(s, 'S1', 0, i))).toEqual(['treble', 'treble', 'bass', 'bass']);
    expect(clefAt(s, 'PNO', 1, 4)).toBe('bass');
  });
});

describe('inserting and deleting bars', () => {
  it('inserts empty bars in the middle, keeping everything else; one undo step', () => {
    const doc = new ScoreDocument(withNotes(base()));
    const before = doc.score;
    doc.execute(insertBarsAt(before, 2, 2, nextId));
    expect(doc.score.measures).toHaveLength(8);
    expect(doc.score.measures[2]!.voices).toEqual({});
    expect(doc.score.measures[4]!.id).toBe(before.measures[2]!.id);
    expect(doc.undoLabel).toBe('Insert bars');
    expect(doc.undo() && doc.score === before).toBe(true);
  });

  it('inserting before the first bar keeps the score starting with its key, time and tempo', () => {
    const s = applyCommand(base(), insertBarsAt(base(), 0, 1, nextId));
    expect(keyAt(s, 0)).toEqual({ fifths: 2, mode: 'major' });
    expect(s.measures[0]!.tempo?.bpm).toBe(72);
    expect(timeAt(s, 0)).toEqual({ beats: 4, beatType: 4 });
  });

  it('deleting bars removes their music and carries time/key changes forward to the next bar', () => {
    let s = withNotes(base());
    s = applyCommand(s, { type: 'setMeasure', measureId: s.measures[2]!.id, patch: { time: { beats: 3, beatType: 4 }, key: { fifths: -1, mode: 'major' } } });
    const [m2, m3] = [s.measures[2]!.id, s.measures[3]!.id];
    const after = applyCommand(s, deleteBarsAt(s, 1, 2));
    expect(after.measures).toHaveLength(4);
    expect(ids(after)).not.toContain(m2);
    expect(after.measures[1]!.id).toBe(m3);
    expect(after.measures[1]!.time).toEqual({ beats: 3, beatType: 4 }); // carried
    expect(after.measures[1]!.key).toEqual({ fifths: -1, mode: 'major' });
    // a later bar's own setting wins over a carried one
    const s2 = applyCommand(s, { type: 'setMeasure', measureId: m3, patch: { time: { beats: 2, beatType: 4 } } });
    expect(applyCommand(s2, deleteBarsAt(s2, 1, 2)).measures[1]!.time).toEqual({ beats: 2, beatType: 4 });
  });

  it('deleting the first bar moves its settings to the new first bar; refuses to delete everything', () => {
    const s = base();
    const after = applyCommand(s, deleteBarsAt(s, 0, 0));
    expect(keyAt(after, 0)).toEqual({ fifths: 2, mode: 'major' });
    expect(after.measures[0]!.tempo?.bpm).toBe(72);
    expect(() => applyCommand(s, deleteBarsAt(s, 0, 5))).toThrow(/at least one bar/);
    expect(() => deleteBarsAt(s, 3, 2)).toThrow(/Invalid bar range/);
  });
});

describe('text and pedal on notes', () => {
  it('sets and clears text and pedal; refuses rests and quotes', () => {
    let s = withNotes(base(1));
    const id = s.measures[0]!.voices[voiceKey(V)]![0]!.id;
    s = applyCommand(s, setEventText(s, id, ' dolce '));
    s = applyCommand(s, setPedal(s, id, 'start'));
    expect(s.measures[0]!.voices[voiceKey(V)]![0]).toMatchObject({ text: 'dolce', pedal: 'start' });
    s = applyCommand(s, setEventText(s, id, ''));
    expect(s.measures[0]!.voices[voiceKey(V)]![0]!.text).toBeUndefined();
    expect(() => setEventText(s, id, 'say "hi"')).toThrow(/quotes/);
  });
});

describe('MusicXML round trip of bar properties, text and pedal', () => {
  const rich = (): Score => {
    let s = withNotes(base(6));
    const m = (i: number) => s.measures[i]!.id;
    s = applyCommand(s, { type: 'setMeasure', measureId: m(1), patch: { repeatStart: true, rehearsal: 'A' } });
    s = applyCommand(s, { type: 'setMeasure', measureId: m(2), patch: { ending: { numbers: '1', role: 'start' } } });
    s = applyCommand(s, { type: 'setMeasure', measureId: m(3), patch: { ending: { numbers: '1', role: 'stop' }, repeatEnd: true } });
    s = applyCommand(s, { type: 'setMeasure', measureId: m(4), patch: { ending: { numbers: '2', role: 'both' }, barline: 'double' } });
    s = applyCommand(s, { type: 'setMeasure', measureId: m(5), patch: { barline: 'final', clefs: { 'S1:0': 'bass', 'PNO:1': 'treble' } } });
    s = applyCommand(s, { type: 'setMeasure', measureId: m(0), patch: { tempo: { bpm: 90, beatUnit: 'quarter', text: 'Allegro' } } });
    const first = s.measures[1]!.voices[voiceKey(V)]![0]!.id;
    s = applyCommand(s, setEventText(s, first, 'dolce e piano'));
    s = applyCommand(s, setPedal(s, first, 'start'));
    return s;
  };

  it('writes the expected elements', () => {
    const xml = writeMusicXml(rich());
    expect(xml).toContain('<repeat direction="forward"/>');
    expect(xml).toContain('<repeat direction="backward"/>');
    expect(xml).toContain('<ending number="1" type="start"/>');
    expect(xml).toContain('<ending number="2" type="start"/>');
    expect(xml).toContain('<bar-style>light-light</bar-style>');
    expect(xml).toContain('<rehearsal>A</rehearsal>');
    expect(xml).toContain('<words>Allegro</words>');
    expect(xml).toContain('<words>dolce e piano</words>');
    expect(xml).toContain('<pedal type="start" line="no"/>');
    expect(xml).toContain('<sign>F</sign>'); // the clef change to bass in the last bar
  });

  it('imports back to exactly the same score (and the same XML)', () => {
    const s = rich();
    const xml = writeMusicXml(s);
    const back = parseMusicXml(xml, createSequentialIds(9000));
    expect(back.warnings).toEqual([]);
    expect(back.score.measures.map((m) => ({ ...m, voices: undefined }))).toEqual(s.measures.map((m) => ({ ...m, voices: undefined })));
    expect(back.score.measures[1]!.voices).toEqual(s.measures[1]!.voices);
    expect(writeMusicXml(back.score)).toBe(xml);
  });
});

describe('notation for bar properties and text/pedal', () => {
  it('serialises bar properties and marks, and parses them back', () => {
    let s = withNotes(base(3));
    s = applyCommand(s, { type: 'setMeasure', measureId: s.measures[1]!.id, patch: { repeatStart: true, rehearsal: 'B', clefs: { 'S1:0': 'bass' }, ending: { numbers: '1,2', role: 'both' } } });
    const id = s.measures[0]!.voices[voiceKey(V)]![0]!.id;
    s = applyCommand(s, setEventText(s, id, 'dolce'));
    s = applyCommand(s, setPedal(s, id, 'change'));
    const text = serializeNotation(s, { fromMeasure: 0, toMeasure: 2, staves: [{ part: 'S1', staff: 0 }] });
    expect(text).toContain('!ped-change "dolce" C5w');
    expect(text).toMatch(/^m2 .*clef\.S1=bass.*rehearsal="B".*repeat-start.*ending=1,2:both$/m);
    const parsed = parseNotation(text);
    expect(parsed.errors).toEqual([]);
    expect(parsed.doc.measures[1]).toMatchObject({ rehearsal: 'B', repeatStart: true, clefs: { S1: 'bass' }, ending: { numbers: '1,2', role: 'both' } });
    expect(parsed.doc.measures[0]!.voices[0]!.events[0]).toMatchObject({ text: 'dolce', pedal: 'change' });
  });

  it('a reply may change text and pedal on notes but not bar properties, and the diff sees it', () => {
    const doc = new ScoreDocument(withNotes(base(2)));
    const range = { fromMeasure: 0, toMeasure: 1, staves: [{ part: 'S1', staff: 0 }] };
    const ok = applyNotation(doc.score, '#allegro 0.2\nm1\nS1: !ped "dolce" C5w', { nextId, range });
    expect(ok.errors).toEqual([]);
    expect(ok.diff.changed).toHaveLength(1);
    doc.execute({ type: 'batch', commands: ok.commands });
    expect(applyNotation(doc.score, '#allegro 0.2\nm1\nS1: !ped "dolce" C5w', { nextId, range }).commands).toEqual([]);
    const bad = applyNotation(doc.score, '#allegro 0.2\nm1 repeat-start\nS1: C5w', { nextId, range });
    expect(bad.errors).toEqual(['m1: key, time, tempo, clef, repeat, barline, ending, rehearsal and bar length changes are not allowed in a replacement']);
    expect(parseNotation('#allegro 0.2\nm1\nS1: "unterminated C5w').errors.length).toBeGreaterThan(0);
    expect(eventToText({ id: 'x', duration: dur('half'), pitches: [parsePitch('C4')], tieToNext: false, lyrics: {}, text: 'rit.', pedal: 'start' })).toBe('!ped "rit." C4h');
    expect(validateScore(doc.score)).toEqual([]);
  });
});
