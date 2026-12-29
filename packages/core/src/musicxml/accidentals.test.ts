import { describe, expect, it } from 'vitest';
import { applyCommand, createScore, createSequentialIds, dur, makeEvent, parsePitch, writeMusicXml } from '../index';

/** Writes a treble line in the given key, one list of bars of quarter notes, and returns the sign drawn on each note ('' for none). */
function signs(fifths: number, bars: string[][], tied: number[] = []): string[] {
  const nextId = createSequentialIds();
  let s = createScore({ title: 't', parts: [{ id: 'S1', name: 'Soprano', clefs: ['treble'] }], measures: bars.length, time: { beats: 4, beatType: 4 }, key: { fifths, mode: 'major' } }, nextId);
  let n = 0;
  bars.forEach((bar, mi) => bar.forEach((name) => {
    s = applyCommand(s, { type: 'insertEvent', measureId: s.measures[mi]!.id, voice: { part: 'S1', staff: 0, voice: 1 }, event: makeEvent(nextId, dur('quarter'), [parsePitch(name)], tied.includes(n++)) });
  }));
  return [...writeMusicXml(s).matchAll(/<note [^>]*>.*?<\/note>/g)].filter((m) => m[0].includes('<pitch>')).map((m) => /<accidental>(.*?)<\/accidental>/.exec(m[0])?.[1] ?? '');
}

describe('accidentals in MusicXML, so that they are drawn', () => {
  it('shows a sharp once in a bar, a natural to cancel it, and the sharp again in the next bar', () => {
    expect(signs(0, [['A#4', 'A#4', 'A4', 'A#5'], ['A#4', 'Bb4', 'Bbb4', 'C4']])).toEqual(['sharp', '', 'natural', 'sharp', 'sharp', 'flat', 'flat-flat', '']);
  });
  it('leaves what the key signature already says unmarked, and marks what departs from it', () => {
    expect(signs(1, [['F#4', 'F4', 'F#4', 'F##4']])).toEqual(['', 'natural', 'sharp', 'double-sharp']);
  });
  it('does not repeat the sign on a note tied over the barline, but does on the next one', () => {
    expect(signs(0, [['C4', 'D4', 'E4', 'G#4'], ['G#4', 'G#4']], [3])).toEqual(['', '', '', 'sharp', '', 'sharp']);
  });
});

describe('ties in MusicXML, so that they are drawn', () => {
  it('marks both ends, within a bar and across a barline', () => {
    const nextId = createSequentialIds();
    let s = createScore({ title: 't', parts: [{ id: 'S1', name: 'Soprano', clefs: ['treble'] }], measures: 2, time: { beats: 2, beatType: 4 } }, nextId);
    [[0, true], [0, true], [1, false]].forEach(([mi, tie]) => {
      s = applyCommand(s, { type: 'insertEvent', measureId: s.measures[mi as number]!.id, voice: { part: 'S1', staff: 0, voice: 1 }, event: makeEvent(nextId, dur('quarter'), [parsePitch('C5')], tie as boolean) });
    });
    const ends = [...writeMusicXml(s).matchAll(/<note [^>]*>.*?<\/note>/g)].filter((m) => m[0].includes('<pitch>')).map((m) => [...m[0].matchAll(/<tied type="(\w+)"/g)].map((t) => t[1]).join('+'));
    expect(ends).toEqual(['start', 'stop+start', 'stop']);
  });
});
