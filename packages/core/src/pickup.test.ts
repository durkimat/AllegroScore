import { describe, expect, it } from 'vitest';
import {
  ScoreDocument, applyCommand, applyNotation, copyRegion, createScore, createSequentialIds, dur, makeEvent, measureLength, parseMusicXml, parseNotation, parsePitch, pasteClip,
  placeEvent, placeEventAcross, serializeNotation, validateScore, voiceKey, writeMusicXml,
} from './index';
import type { Score } from './index';

const V = { part: 'S1', staff: 0, voice: 1 };
const nextId = createSequentialIds(5000);
const withPickup = (beats = 1): Score => {
  let s = createScore({ parts: [{ id: 'S1', name: 'S', clefs: ['treble'] }], measures: 3, time: { beats: 4, beatType: 4 } }, createSequentialIds());
  s = applyCommand(s, { type: 'setMeasure', measureId: s.measures[0]!.id, patch: { length: beats * 960 } });
  return s;
};
const bar = (s: Score, m: number) => (s.measures[m]!.voices[voiceKey(V)] ?? []).map((e) => `${e.pitches.length ? e.pitches[0]!.step : 'R'}:${e.duration.base}`).join(' ');
const place = (s: Score, m: number, at: number, d: ReturnType<typeof dur>, p: string[]) =>
  applyCommand(s, placeEvent(s, { measureId: s.measures[m]!.id, voice: V, startTicks: at, duration: d, pitches: p.map(parsePitch) }, nextId));

describe('pick-up bars', () => {
  it('measureLength uses the bar own length, otherwise the time signature', () => {
    const s = withPickup(1);
    expect([0, 1, 2].map((i) => measureLength(s, i))).toEqual([960, 3840, 3840]);
    expect(applyCommand(s, { type: 'setMeasure', measureId: s.measures[0]!.id, patch: { length: null } }).measures[0]!.length).toBeUndefined();
  });

  it('validation expects the pick-up length, not the full bar', () => {
    let s = withPickup(1);
    s = place(s, 0, 0, dur('quarter'), ['G4']);
    expect(validateScore(s)).toEqual([]); // a single quarter fills a 1-beat pick-up
    // entry itself would refuse a half note here, so insert it directly to prove validation notices
    const base = withPickup(1);
    const wrong = applyCommand(base, { type: 'insertEvent', measureId: base.measures[0]!.id, voice: V, event: makeEvent(nextId, dur('half'), [parsePitch('G4')]) });
    expect(validateScore(wrong)[0]!.message).toBe('m1 S1: duration 2 beats (quarter=1), expected 1');
  });

  it('entry keeps the pick-up bar full and refuses to overrun it; notes split into the next bar if allowed', () => {
    let s = withPickup(2); // two beats
    s = place(s, 0, 960, dur('quarter'), ['E4']);
    expect(bar(s, 0)).toBe('R:quarter E:quarter');
    expect(() => placeEvent(s, { measureId: s.measures[0]!.id, voice: V, startTicks: 960, duration: dur('half'), pitches: [] }, nextId)).toThrow(/does not fit/);
    const across = applyCommand(s, placeEventAcross(s, { measureId: s.measures[0]!.id, voice: V, startTicks: 960, duration: dur('half'), pitches: [parsePitch('A4')] }, nextId));
    expect(bar(across, 0)).toBe('R:quarter A:quarter');
    expect(bar(across, 1)).toBe('A:quarter R:quarter R:half');
    expect(validateScore(across)).toEqual([]);
  });

  it('copy and paste respect bar lengths', () => {
    const s = place(withPickup(1), 0, 0, dur('quarter'), ['G4']);
    const clip = copyRegion(s, { staves: [{ part: 'S1', staff: 0 }], fromMeasure: 0, toMeasure: 0 });
    expect(clip.barLengths).toEqual([960]);
    expect(() => pasteClip(s, clip, { staff: { part: 'S1', staff: 0 }, measure: 1 }, nextId)).toThrow(/different length/);
    const again = applyCommand(s, { type: 'setMeasure', measureId: s.measures[2]!.id, patch: { length: 960 } });
    expect(applyCommand(again, pasteClip(again, clip, { staff: { part: 'S1', staff: 0 }, measure: 2 }, nextId)).measures[2]!.voices[voiceKey(V)]).toHaveLength(1);
  });

  it('MusicXML: written as an implicit bar number 0, and read back with its length', () => {
    const s = place(withPickup(1), 0, 0, dur('quarter'), ['G4']);
    const xml = writeMusicXml(s);
    expect(xml).toContain('number="0" implicit="yes"');
    expect(xml).toContain('<measure number="1" id=');
    const back = parseMusicXml(xml, createSequentialIds(900));
    expect(back.warnings).toEqual([]);
    expect(back.score.measures[0]!.length).toBe(960);
    expect(back.score.measures[1]!.length).toBeUndefined();
    expect(writeMusicXml(back.score)).toBe(xml);
  });

  it('reads a pick-up bar written by another program (implicit bar, no length stored anywhere)', () => {
    const xml = `<score-partwise version="3.1"><part-list><score-part id="P1"><part-name>V</part-name></score-part></part-list><part id="P1">
      <measure number="0" implicit="yes"><attributes><divisions>1</divisions><time><beats>3</beats><beat-type>4</beat-type></time></attributes><note><pitch><step>D</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type></note></measure>
      <measure number="1"><note><pitch><step>G</step><octave>4</octave></pitch><duration>3</duration><type>half</type><dot/></note></measure></part></score-partwise>`;
    const { score } = parseMusicXml(xml, createSequentialIds());
    expect(score.measures[0]!.length).toBe(960);
    expect(validateScore(score)).toEqual([]);
  });

  it('notation: serialised with its length, parsed back, and not changeable by a reply', () => {
    const doc = new ScoreDocument(place(withPickup(1.5), 0, 0, dur('quarter', 1), ['G4']));
    const text = serializeNotation(doc.score, { fromMeasure: 0, toMeasure: 1, staves: [{ part: 'S1', staff: 0 }] });
    expect(text).toMatch(/^m1 length=1\.5$/m);
    expect(parseNotation(text).doc.measures[0]!.length).toBe(1440);
    const range = { fromMeasure: 0, toMeasure: 0, staves: [{ part: 'S1', staff: 0 }] };
    expect(applyNotation(doc.score, '#allegro 0.2\nm1\nS1: A4q.', { nextId, range }).errors).toEqual([]);
    expect(applyNotation(doc.score, '#allegro 0.2\nm1\nS1: A4h', { nextId, range }).errors).toEqual(['m1 S1: duration 2 beats (quarter=1), expected 1.5']);
    expect(applyNotation(doc.score, '#allegro 0.2\nm1 length=2\nS1: A4h', { nextId, range }).errors[0]).toMatch(/bar length changes are not allowed/);
    expect(parseNotation('#allegro 0.2\nm1 length=0.1\nS1: R2').errors[0]).toMatch(/bad bar length/);
  });
});
