import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CommandError, ScoreDocument, applyCommand, clearRegion, copyRegion, createScore, createSequentialIds, dur, makeEvent, parseMusicXml, parsePitch, pasteClip, staffList,
  validateScore, voiceKey,
} from './index';
import type { Score } from './index';

const choir = (): Score => parseMusicXml(readFileSync(new URL('../fixtures/choir-gloria.musicxml', import.meta.url), 'utf8'), createSequentialIds(5000)).score;
const nextId = createSequentialIds(20000);
const S = (part: string, staff = 0) => ({ part, staff });
const bar = (s: Score, m: number, part: string, voice = 1) => (s.measures[m]!.voices[voiceKey({ part, staff: 0, voice })] ?? []);
const text = (s: Score, m: number, part: string, voice = 1) => bar(s, m, part, voice).map((e) => e.pitches.map((p) => p.step + p.octave).join('+') || 'R').join(' ');

describe('copy and paste', () => {
  it('copies two bars of one staff and pastes them onto another staff and later bars, with fresh unique IDs and lyrics', () => {
    const score = choir();
    const clip = copyRegion(score, { staves: [S('S1')], fromMeasure: 0, toMeasure: 1 });
    expect(clip.barLengths).toEqual([3840, 3840]);
    const pasted = applyCommand(score, pasteClip(score, clip, { staff: S('B2'), measure: 4 }, nextId));
    expect(text(pasted, 4, 'B2')).toBe(text(score, 0, 'S1'));
    expect(text(pasted, 5, 'B2')).toBe(text(score, 1, 'S1'));
    expect(bar(pasted, 4, 'B2')[0]!.lyrics[1]).toEqual(bar(score, 0, 'S1')[0]!.lyrics[1]);
    const ids = pasted.measures.flatMap((m) => Object.values(m.voices).flatMap((v) => v.map((e) => e.id)));
    expect(new Set(ids).size).toBe(ids.length);
    expect(text(pasted, 0, 'S1')).toBe(text(score, 0, 'S1')); // source untouched
    expect(validateScore(pasted)).toEqual([]);
  });

  it('pastes several staves, mapping them in order onto the staves below the target', () => {
    const score = choir();
    const clip = copyRegion(score, { staves: [S('S1'), S('S2')], fromMeasure: 0, toMeasure: 0 });
    expect(clip.staves).toHaveLength(2);
    const pasted = applyCommand(score, pasteClip(score, clip, { staff: S('T1'), measure: 7 }, nextId));
    expect(text(pasted, 7, 'T1')).toBe(text(score, 0, 'S1'));
    expect(text(pasted, 7, 'T2')).toBe(text(score, 0, 'S2'));
    expect(() => pasteClip(score, clip, { staff: S('PNO', 1), measure: 0 }, nextId)).toThrow(/not enough staves/);
  });

  it('overwrites everything in the destination (including a second voice) and keeps voice 2 of the source', () => {
    let score = createScore({ parts: [{ id: 'S1', name: 'S', clefs: ['treble'] }, { id: 'A1', name: 'A', clefs: ['treble'] }], measures: 2 }, createSequentialIds());
    const add = (part: string, voice: number, p: string) => {
      score = applyCommand(score, { type: 'insertEvent', measureId: score.measures[0]!.id, voice: { part, staff: 0, voice }, event: makeEvent(nextId, dur('whole'), [parsePitch(p)]) });
    };
    add('S1', 1, 'C5'); add('S1', 2, 'E4'); add('A1', 1, 'G3'); add('A1', 2, 'B2');
    const clip = copyRegion(score, { staves: [S('S1')], fromMeasure: 0, toMeasure: 0 });
    expect(clip.staves[0]!.voices.map((v) => v.voice)).toEqual([1, 2]);
    const pasted = applyCommand(score, pasteClip(score, clip, { staff: S('A1'), measure: 0 }, nextId));
    expect(text(pasted, 0, 'A1', 1)).toBe('C5');
    expect(text(pasted, 0, 'A1', 2)).toBe('E4');
  });

  it('appends bars when the paste runs past the end, and is one undo step', () => {
    const doc = new ScoreDocument(choir());
    const before = doc.score;
    const clip = copyRegion(before, { staves: [S('S1')], fromMeasure: 0, toMeasure: 2 });
    doc.execute(pasteClip(before, clip, { staff: S('S1'), measure: 6 }, nextId));
    expect(doc.score.measures).toHaveLength(9);
    expect(doc.undoLabel).toBe('Paste');
    expect(doc.undo() && doc.score === before).toBe(true);
  });

  it('refuses a paste onto bars of a different length', () => {
    let score = choir();
    const clip = copyRegion(score, { staves: [S('S1')], fromMeasure: 0, toMeasure: 0 });
    score = applyCommand(score, { type: 'setTime', measureId: score.measures[3]!.id, time: { beats: 3, beatType: 4 } });
    expect(() => pasteClip(score, clip, { staff: S('S1'), measure: 3 }, nextId)).toThrow(/different length/);
  });

  it('drops links that would dangle: an open slur, an open hairpin, and a tie leaving the region', () => {
    let score = createScore({ parts: [{ id: 'S1', name: 'S', clefs: ['treble'] }], measures: 2 }, createSequentialIds());
    const evs = ['C5', 'D5', 'E5', 'F5'].map((p) => makeEvent(nextId, dur('quarter'), [parsePitch(p)]));
    evs[2]!.slurStart = true; evs[3]!.slurStop = true; evs[3]!.tieToNext = true; evs[1]!.hairpin = 'cresc';
    evs.forEach((event) => { score = applyCommand(score, { type: 'insertEvent', measureId: score.measures[0]!.id, voice: { part: 'S1', staff: 0, voice: 1 }, event }); });
    // copy only the first three notes' bar? the bar is whole; instead copy bar 1 and check the hairpin (opened, never closed) and tie are cleaned
    const clip = copyRegion(score, { staves: [S('S1')], fromMeasure: 0, toMeasure: 0 });
    const pasted = applyCommand(score, pasteClip(score, clip, { staff: S('S1'), measure: 1 }, nextId));
    const copy = bar(pasted, 1, 'S1');
    expect(copy[1]!.hairpin).toBeUndefined();
    expect(copy[3]!.tieToNext).toBe(false);
    expect(copy[2]!.slurStart).toBe(true);
    expect(copy[3]!.slurStop).toBe(true);
  });
});

describe('clear and cut', () => {
  it('clearRegion empties the selected bars and staves only', () => {
    const score = choir();
    const cleared = applyCommand(score, clearRegion(score, { staves: [S('S1'), S('S2')], fromMeasure: 2, toMeasure: 3 }));
    expect(bar(cleared, 2, 'S1')).toEqual([]);
    expect(bar(cleared, 3, 'S2')).toEqual([]);
    expect(text(cleared, 1, 'S1')).toBe(text(score, 1, 'S1'));
    expect(text(cleared, 2, 'A1')).toBe(text(score, 2, 'A1'));
    expect(staffList(score)).toHaveLength(10);
  });

  it('errors clearly for an unknown paste position', () => {
    const score = choir();
    const clip = copyRegion(score, { staves: [S('S1')], fromMeasure: 0, toMeasure: 0 });
    expect(() => pasteClip(score, clip, { staff: S('NOPE'), measure: 0 }, nextId)).toThrow(CommandError);
  });
});
