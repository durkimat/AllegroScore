import { describe, expect, it } from 'vitest';
import { pitchAtStaffPosition, createSequentialIds, eventTicks, isDrumPart, parseMidi, parseMusicXml, toMidi, validateScore, writeMusicXml } from '@allegroscore/core';
import type { Score } from '@allegroscore/core';
import { exportMidi, soundSlot } from './index';

/** A one-track MIDI file (division 480): events are [delta ticks, ...bytes]. */
function smf(events: number[][]): Uint8Array {
  const vl = (n: number): number[] => { const out = [n & 0x7f]; while ((n >>= 7) > 0) out.unshift((n & 0x7f) | 0x80); return out; };
  const body = [...events.flatMap(([d, ...b]) => [...vl(d!), ...b!]), 0, 0xff, 0x2f, 0];
  return Uint8Array.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0, 0x4d, 0x54, 0x72, 0x6b, ...[24, 16, 8, 0].map((sh) => (body.length >>> sh) & 0xff), ...body]);
}
const on = (d: number, ch: number, n: number) => [d, 0x90 | ch, n, 90];
const off = (d: number, ch: number, n: number) => [d, 0x80 | ch, n, 0];

/** Drum channel: kick on 1, closed hat on 1 and 2, snare on 3, hat on 4 (quarter notes), plus a D major tune on channel 0. */
function drumFile(): Uint8Array {
  const ev: number[][] = [];
  const tune = [62, 64, 66, 67, 69, 67, 66, 64, 62, 66, 69, 66, 62, 64, 66, 62];
  // quarter = 480 ticks; the hits are listed in time order with deltas
  ev.push(on(0, 9, 36), on(0, 9, 42), on(0, 0, tune[0]!));
  ev.push(off(0, 9, 36), off(0, 9, 42));
  let t = 0;
  const hits: [number, number][] = [[480, 42], [480, 38], [480, 42]];
  for (const [d, n] of hits) { ev.push(on(d, 9, n)); ev.push(off(0, 9, n)); t += d; }
  void t;
  ev.push(off(0, 0, tune[0]!));
  for (const n of tune.slice(1)) { ev.push(on(0, 0, n)); ev.push(off(120, 0, n)); }
  return smf(ev);
}

const notes = (s: Score, part: string) => s.measures.flatMap((m) => Object.entries(m.voices).filter(([k]) => k.startsWith(`${part}:`)).flatMap(([, ev]) => ev)).filter((e) => e.pitches.length > 0);

describe('drums', () => {
  it('imports drum-channel hits as a drum part, and estimates a missing key', () => {
    const { score, warnings } = parseMidi(drumFile(), createSequentialIds(100));
    expect(validateScore(score)).toEqual([]);
    const drums = score.parts.find((p) => isDrumPart(p))!;
    expect(drums).toBeDefined();
    expect(drums.sound).toBe('drums');
    expect(drums.staves[0]!.clef).toBe('percussion');
    const hits = notes(score, drums.id);
    expect(hits.map((e) => e.pitches.map(toMidi))).toEqual([[36, 42], [42], [38], [42]]);
    expect(hits.every((e) => eventTicks(e) <= 960)).toBe(true);
    expect(warnings.some((w) => /4 drum hits/.test(w) || /drum hit/.test(w))).toBe(true);
    // the tune has F# and C#, so D major is the better guess than C major
    expect(score.measures[0]!.key).toEqual({ fifths: 2, mode: 'major' });
    expect(warnings.some((w) => /estimated from the notes as D major/.test(w))).toBe(true);
  });

  it('writes MusicXML with unpitched notes and the drum named, and reads the same hits back', () => {
    const { score } = parseMidi(drumFile(), createSequentialIds(100));
    const xml = writeMusicXml(score);
    expect(xml).toContain('<unpitched>');
    expect(xml).toMatch(/<midi-unpitched>39<\/midi-unpitched>/); // snare is 38; midi-unpitched counts from 1
    const back = parseMusicXml(xml, createSequentialIds(5000)).score;
    const d = back.parts.find((p) => isDrumPart(p))!;
    expect(d.sound).toBe('drums');
    expect(notes(back, d.id).map((e) => e.pitches.map(toMidi))).toEqual([[36, 42], [42], [38], [42]]);
  });

  it('reads percussion that only gives a staff position', () => {
    const xml = `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Drums</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>percussion</sign></clef></attributes><note><unpitched><display-step>C</display-step><display-octave>5</display-octave></unpitched><duration>4</duration><voice>1</voice><type>whole</type></note></measure></part></score-partwise>`;
    const { score } = parseMusicXml(xml, createSequentialIds());
    expect(notes(score, 'P1').map((e) => e.pitches.map(toMidi))).toEqual([[38]]);
    expect(score.parts[0]!.sound).toBe('drums');
  });

  it('exports a drum part on the drum channel with no program change, and reads it back as drums', () => {
    const { score } = parseMidi(drumFile(), createSequentialIds(100));
    const bytes = exportMidi(score);
    expect([...bytes].some((b, i) => b === 0x99 && bytes[i + 1] === 38)).toBe(true);
    const again = parseMidi(bytes, createSequentialIds(900)).score;
    const d = again.parts.find((p) => isDrumPart(p))!;
    expect(notes(again, d.id).map((e) => e.pitches.map(toMidi))).toEqual([[36, 42], [42], [38], [42]]);
    expect(soundSlot('drums')).toEqual({ channel: 9, program: 0 });
  });

  it('turns a click on a percussion staff into the drum usually written there', () => {
    const key = { fifths: 0, mode: 'major' } as const;
    expect(toMidi(pitchAtStaffPosition('percussion', 5, key))).toBe(38); // third space: snare
    expect(toMidi(pitchAtStaffPosition('percussion', 1, key))).toBe(36); // bottom space: bass drum
  });
});
