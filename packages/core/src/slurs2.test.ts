import { describe, expect, it } from 'vitest';
import { applyCommand, applyNotation, copyRegion, createScore, createSequentialIds, parseMusicXml, pasteClip, serializeNotation, toggleSlur, writeMusicXml } from './index';
import type { Score } from './index';

const nextId = createSequentialIds(7000);
const range = { fromMeasure: 0, toMeasure: 1, staves: [{ part: 'S1', staff: 0 }] };
const make = (text: string): Score => {
  const s = createScore({ parts: [{ id: 'S1', name: 'S', clefs: ['treble'] }], measures: 2 }, createSequentialIds());
  const r = applyNotation(s, `#allegro 0.2\n${text}`, { nextId, range });
  expect(r.errors).toEqual([]);
  return applyCommand(s, { type: 'batch', commands: r.commands });
};
const notes = (s: Score, m = 0) => s.measures[m]!.voices['S1:0:1']!;

describe('two levels of slur', () => {
  it('reads and writes nested slurs in the notation, including both levels starting or ending on one note', () => {
    const s = make('m1\nS1: (2(C5q D5q) (E5q F5q)2\nm2\nS1: (G5q A5q) B5h');
    // bar 1: phrase and slur both start on C, the slur ends on D, a second slur starts on E, F ends the phrase
    const n1 = notes(s);
    expect([n1[0]!.slur2Start, n1[0]!.slurStart, n1[1]!.slurStop, n1[2]!.slurStart, n1[3]!.slur2Stop]).toEqual([true, true, true, true, true]);
    const text = serializeNotation(s, range);
    expect(text).toContain('(2(C5q D5q) (E5q F5q)2');
    expect(applyNotation(s, text, { nextId, range }).commands).toEqual([]);
  });

  it('adds and removes a phrase slur independently of the note slur', () => {
    let s = make('m1\nS1: (C5q D5q) E5q F5q\nm2\nS1: G5w');
    const [a, , , d] = notes(s);
    s = applyCommand(s, toggleSlur(s, a!.id, d!.id, 2));
    expect(notes(s)[0]).toMatchObject({ slurStart: true, slur2Start: true });
    expect(notes(s)[3]).toMatchObject({ slur2Stop: true });
    s = applyCommand(s, toggleSlur(s, a!.id, d!.id, 2));
    expect(notes(s)[0]!.slur2Start).toBeUndefined();
    expect(notes(s)[0]!.slurStart).toBe(true);
  });

  it('round-trips through MusicXML as slur numbers 1 and 2, and files with more than two levels are simplified with a warning', () => {
    const s = make('m1\nS1: (2(C5q D5q) (E5q F5q))2\nm2\nS1: G5w');
    const xml = writeMusicXml(s);
    expect(xml).toContain('<slur type="start" number="2"/>');
    const back = parseMusicXml(xml, createSequentialIds(1));
    expect(back.warnings).toEqual([]);
    expect(back.score.measures[0]!.voices).toEqual(s.measures[0]!.voices);
    const deep = xml.replace('<slur type="start" number="2"/>', '<slur type="start" number="3"/>');
    expect(parseMusicXml(deep, createSequentialIds(1)).warnings.map((w) => w.code)).toEqual(['simplified']);
  });

  it('a copied phrase slur that loses its partner is dropped on paste', () => {
    const s = make('m1\nS1: (2(C5q D5q) E5q F5q)2\nm2\nS1: G5w');
    const clip = copyRegion(s, { staves: [{ part: 'S1', staff: 0 }], fromMeasure: 0, toMeasure: 0 });
    // copy only first half by clearing the closing note in the clip
    clip.staves[0]!.voices[0]!.bars[0]!.pop();
    const pasted = applyCommand(s, pasteClip(s, clip, { staff: { part: 'S1', staff: 0 }, measure: 1 }, nextId));
    expect(pasted.measures[1]!.voices['S1:0:1']!.some((e) => e.slur2Start)).toBe(false);
  });
});
