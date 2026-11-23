import { describe, expect, it } from 'vitest';
import {
  applyCommand, applyNotation, createScore, createSequentialIds, copyRegion, parseMusicXml, pasteClip, serializeNotation, setCrossStaff, validateScore, writeMusicXml,
} from './index';
import type { Score } from './index';

const nextId = createSequentialIds(7000);
const piano = (): Score => {
  const s = createScore({ parts: [{ id: 'PNO', name: 'Piano', clefs: ['treble', 'bass'] }, { id: 'S1', name: 'Voice', clefs: ['treble'] }], measures: 2 }, createSequentialIds());
  const range = { fromMeasure: 0, toMeasure: 1, staves: [{ part: 'PNO', staff: 0 }, { part: 'PNO', staff: 1 }, { part: 'S1', staff: 0 }] };
  const r = applyNotation(s, '#allegro 0.2\nm1\nPNO@1: C5q E5q G5q C6q\nPNO@2: C3w\nS1: C5w\nm2\nPNO@1: C5w\nPNO@2: C3w\nS1: C5w', { nextId, range });
  expect(r.errors).toEqual([]);
  return applyCommand(s, { type: 'batch', commands: r.commands });
};
const rh = (s: Score, m = 0) => s.measures[m]!.voices['PNO:0:1']!;

describe('cross-staff notes', () => {
  it('shows a note on the other staff of its part, stays in its own voice, and can be put back', () => {
    let s = piano();
    s = applyCommand(s, setCrossStaff(s, rh(s)[1]!.id, 1));
    expect(rh(s)[1]!.crossStaff).toBe(1);
    expect(rh(s)).toHaveLength(4); // still one voice of four quarters: the bar stays full
    expect(validateScore(s)).toEqual([]);
    s = applyCommand(s, setCrossStaff(s, rh(s)[1]!.id, null));
    expect(rh(s)[1]!.crossStaff).toBeUndefined();
  });

  it('refuses rests, one-staff instruments, the same staff and missing staves', () => {
    const s = piano();
    const voiceNote = s.measures[0]!.voices['S1:0:1']![0]!.id;
    expect(() => setCrossStaff(s, voiceNote, 1)).toThrow(/only one staff/);
    expect(() => setCrossStaff(s, rh(s)[0]!.id, 0)).toThrow(/already on that staff/);
    expect(() => setCrossStaff(s, rh(s)[0]!.id, 5)).toThrow(/does not exist/);
  });

  it('round-trips through MusicXML: same voice, the note carries the other staff number', () => {
    let s = piano();
    s = applyCommand(s, setCrossStaff(s, rh(s)[1]!.id, 1));
    s = applyCommand(s, setCrossStaff(s, rh(s)[2]!.id, 1));
    const xml = writeMusicXml(s);
    const back = parseMusicXml(xml, createSequentialIds(1));
    expect(back.warnings).toEqual([]);
    expect(back.score.measures[0]!.voices).toEqual(s.measures[0]!.voices);
    expect(writeMusicXml(back.score)).toBe(xml);
  });

  it('imports a file from another program where one voice hops between staves, but not ones that just reuse a voice number', () => {
    const note = (step: string, dur: number, staff: number, voice = 1) => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>${dur}</duration><voice>${voice}</voice><type>quarter</type><staff>${staff}</staff></note>`;
    const head = '<score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>';
    const hop = `${head}${note('C', 1, 1)}${note('E', 1, 2)}${note('G', 1, 1)}${note('C', 1, 2)}</measure></part></score-partwise>`;
    const r = parseMusicXml(hop, createSequentialIds(1));
    expect(r.warnings).toEqual([]);
    const v = r.score.measures[0]!.voices;
    expect(Object.keys(v)).toEqual(['P1:0:1']);
    expect(v['P1:0:1']!.map((e) => e.crossStaff)).toEqual([undefined, 1, undefined, 1]);
    // two independent lines, both numbered voice 1 (one per staff): untouched
    const reuse = `${head}${note('C', 4, 1)}<backup><duration>4</duration></backup>${note('C', 4, 2)}</measure></part></score-partwise>`.replace(/<type>quarter/g, '<type>whole');
    const r2 = parseMusicXml(reuse, createSequentialIds(1));
    expect(Object.keys(r2.score.measures[0]!.voices).sort()).toEqual(['P1:0:1', 'P1:1:1']);
    expect(r2.score.measures[0]!.voices['P1:0:1']![0]!.crossStaff).toBeUndefined();
  });

  it('is written and read in the notation, and a wrong staff is a prompt-ready error', () => {
    let s = piano();
    s = applyCommand(s, setCrossStaff(s, rh(s)[1]!.id, 1));
    const range = { fromMeasure: 0, toMeasure: 0, staves: [{ part: 'PNO', staff: 0 }, { part: 'PNO', staff: 1 }] };
    const text = serializeNotation(s, range);
    expect(text).toContain('!staff2 E5q');
    expect(applyNotation(s, text, { nextId, range }).commands).toEqual([]);
    const without = applyNotation(s, text.replace('!staff2 ', ''), { nextId, range });
    expect(without.errors).toEqual([]);
    expect(without.diff.changed).toHaveLength(1);
    const bad = applyNotation(s, text.replace('!staff2', '!staff1'), { nextId, range });
    expect(bad.errors[0]).toMatch(/must name the OTHER staff/);
    const onVoice = applyNotation(s, '#allegro 0.2\nm1\nS1: !staff2 C5w', { nextId, range: { ...range, staves: [{ part: 'S1', staff: 0 }] } });
    expect(onVoice.errors[0]).toMatch(/must name the OTHER staff/);
  });

  it('pasting onto the staff a note is shown on drops the marking instead of leaving a nonsense note', () => {
    let s = piano();
    s = applyCommand(s, setCrossStaff(s, rh(s)[1]!.id, 1));
    const clip = copyRegion(s, { staves: [{ part: 'PNO', staff: 0 }], fromMeasure: 0, toMeasure: 0 });
    const target = { staff: { part: 'PNO', staff: 1 }, measure: 1 };
    const pasted = applyCommand(s, pasteClip(s, clip, target, nextId));
    for (const e of pasted.measures[1]!.voices['PNO:1:1'] ?? []) expect(e.crossStaff).not.toBe(1);
  });
});
