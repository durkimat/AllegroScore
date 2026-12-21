import { describe, expect, it } from 'vitest';
import { INTERVALS, RULE_SETS, checkRules, transposeScore, applyCommand, applyNotation, createScoreFromTemplate, pitchAtStaffPosition, createSequentialIds, eventTicks, isDrumPart, parseMidi, parseMusicXml, toMidi, validateScore, writeMusicXml } from '@allegroscore/core';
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
    expect(hits.map((e) => e.pitches.map(toMidi))).toEqual([[42], [42], [38], [42], [36]]);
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
    expect(notes(back, d.id).map((e) => e.pitches.map(toMidi))).toEqual([[42], [42], [38], [42], [36]]);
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
    expect(notes(again, d.id).map((e) => e.pitches.map(toMidi))).toEqual([[42], [42], [38], [42], [36]]);
    expect(soundSlot('drums')).toEqual({ channel: 9, program: 0 });
  });

  it('turns a click on a percussion staff into the drum usually written there', () => {
    const key = { fifths: 0, mode: 'major' } as const;
    expect(toMidi(pitchAtStaffPosition('percussion', 5, key))).toBe(38); // third space: snare
    expect(toMidi(pitchAtStaffPosition('percussion', 1, key))).toBe(36); // bottom space: bass drum
  });
});

describe('triplets in MIDI import', () => {
  // division 480 (a quarter is 480): a triplet slot is 160. Notes: [start, length, midi] in file ticks.
  const file = (notes: [number, number, number][], ch = 0): Uint8Array => {
    const ev: { t: number; b: number[] }[] = [{ t: 0, b: [0xff, 0x59, 2, 0, 0] }];
    for (const [t, len, n] of notes) { ev.push({ t, b: [0x90 | ch, n, 80] }, { t: t + len, b: [0x80 | ch, n, 0] }); }
    ev.sort((a, b) => a.t - b.t || (a.b[0] === 0x80 ? -1 : 1));
    let last = 0;
    const evs = ev.map((e) => { const d = e.t - last; last = e.t; return [d, ...e.b]; });
    return smf(evs);
  };
  const bar1 = (s: Score) => Object.values(s.measures[0]!.voices).flat();

  it('writes three even notes in a beat as an eighth-note triplet, and a quarter plus an eighth as one too', () => {
    // beat 1: three eighth triplets; beat 2: one quarter; beat 3: a triplet quarter then triplet eighth; beat 4: two plain eighths
    const { score, warnings } = parseMidi(file([
      [0, 160, 60], [160, 160, 62], [320, 160, 64],
      [480, 480, 65],
      [960, 320, 67], [1280, 160, 69],
      [1440, 240, 71], [1680, 240, 72],
    ]), createSequentialIds(100));
    expect(validateScore(score)).toEqual([]);
    const ev = bar1(score);
    const t = ev.filter((e) => e.tuplet);
    expect(t.map((e) => `${e.duration.base}:${e.pitches.map(toMidi).join('')}`)).toEqual(['eighth:60', 'eighth:62', 'eighth:64', 'quarter:67', 'eighth:69']);
    expect(t.every((e) => e.tuplet!.actual === 3 && e.tuplet!.normal === 2)).toBe(true);
    expect(t.filter((e) => e.tupletStart).length).toBe(2);
    expect(t.filter((e) => e.tupletStop).length).toBe(2);
    expect(ev.reduce((sum, e) => sum + eventTicks(e), 0)).toBe(3840);
    expect(ev.filter((e) => !e.tuplet).map((e) => e.pitches.map(toMidi).join('') + ':' + e.duration.base)).toEqual(['65:quarter', '71:eighth', '72:eighth']);
    expect(warnings.some((w) => /Tuplets were found and written as tuplets: 2 triplets/.test(w))).toBe(true);
    // saved as MusicXML and read again, the triplets survive
    const back = parseMusicXml(writeMusicXml(score), createSequentialIds(7000)).score;
    expect(Object.values(back.measures[0]!.voices).flat().filter((e) => e.tuplet).length).toBe(5);
  });

  it('keeps a rest inside a triplet beat and a note held out of one', () => {
    // beat 1: note, rest, note (the middle third silent); the second note is held through beat 2 (so ties out of the triplet)
    const { score } = parseMidi(file([[0, 160, 60], [320, 640, 62], [960, 480, 64]]), createSequentialIds(100));
    expect(validateScore(score)).toEqual([]);
    const ev = bar1(score);
    expect(ev.slice(0, 3).map((e) => (e.pitches.length ? 'n' : 'r') + e.duration.base)).toEqual(['neighth', 'reighth', 'neighth']);
    expect(ev[2]!.tieToNext).toBe(true);
    expect(ev.reduce((sum, e) => sum + eventTicks(e), 0)).toBe(3840);
  });

  it('leaves plain straight eighths alone, even when they are a little loose', () => {
    const loose = [0, 245, 480, 730, 960, 1190, 1440, 1690].map((t, i): [number, number, number] => [t, 220, 60 + i]);
    const { score, warnings } = parseMidi(file(loose), createSequentialIds(100));
    expect(bar1(score).some((e) => e.tuplet)).toBe(false);
    expect(warnings.some((w) => /Triplets/.test(w))).toBe(false);
  });

  it('finds the triplets in a file this program wrote from a score that has them', () => {
    const base = createScoreFromTemplate('melody', { title: 'Trip', bars: 2, key: { fifths: 0, mode: 'major' }, tempoBpm: 100 }, createSequentialIds());
    const part = base.parts[0]!.id;
    const text = `#allegro 0.2\nm1\n${part}: 3:2< C5e D5e E5e > F5q 3:2< G5e A5e B5e > C6q\nm2\n${part}: 3:2< C6q B5q A5q > G5h`;
    const r = applyNotation(base, text, { nextId: createSequentialIds(500), range: { fromMeasure: 0, toMeasure: 1, staves: [{ part, staff: 0 }] } });
    expect(r.errors).toEqual([]);
    const original = applyCommand(base, { type: 'batch', commands: r.commands });
    const { score } = parseMidi(exportMidi(original), createSequentialIds(2000));
    expect(validateScore(score)).toEqual([]);
    const shape = (s: Score) => s.measures.flatMap((m) => Object.values(m.voices).flat()).filter((e) => e.pitches.length).map((e) => `${e.pitches.map(toMidi)}:${e.duration.base}:${e.tuplet ? 't' : 'p'}`);
    expect(shape(score)).toEqual(shape(original));
  });

  const shape = (s: Score) => s.measures.flatMap((m) => Object.values(m.voices).flat()).filter((e) => e.pitches.length).map((e) => `${e.pitches.map(toMidi)}:${e.duration.base}${'.'.repeat(e.duration.dots)}:${e.tuplet ? `${e.tuplet.actual}/${e.tuplet.normal}` : 'p'}`);

  it('finds sixteenth triplets (six to a beat)', () => {
    const six = [0, 1, 2, 3, 4, 5].map((i): [number, number, number] => [i * 80, 80, 60 + i]);
    const { score } = parseMidi(file([...six, [480, 480, 67], [960, 960, 69]]), createSequentialIds(100));
    expect(validateScore(score)).toEqual([]);
    const ev = bar1(score);
    expect(shape(score).slice(0, 6)).toEqual(['60:16th:3/2', '61:16th:3/2', '62:16th:3/2', '63:16th:3/2', '64:16th:3/2', '65:16th:3/2']);
    expect(ev.filter((e) => e.tupletStart).length).toBe(2);
    expect(ev.filter((e) => e.tupletStop).length).toBe(2);
    expect(ev.reduce((sum, e) => sum + eventTicks(e), 0)).toBe(3840);
  });

  it('finds quintuplets, with a dotted member', () => {
    // five even notes in the first beat; in the second beat a note three fifths long then two single ones
    const { score } = parseMidi(file([...[0, 1, 2, 3, 4].map((i): [number, number, number] => [i * 96, 96, 60 + i]), [480, 288, 67], [768, 96, 69], [864, 96, 71], [960, 960, 72]]), createSequentialIds(100));
    expect(validateScore(score)).toEqual([]);
    expect(shape(score).slice(0, 8)).toEqual(['60:16th:5/4', '61:16th:5/4', '62:16th:5/4', '63:16th:5/4', '64:16th:5/4', '67:eighth.:5/4', '69:16th:5/4', '71:16th:5/4']);
    expect(bar1(score).reduce((sum, e) => sum + eventTicks(e), 0)).toBe(3840);
    const back = parseMusicXml(writeMusicXml(score), createSequentialIds(7000)).score;
    expect(shape(back)).toEqual(shape(score));
  });

  it('finds three half notes in the time of two (a bar of three half-note triplets)', () => {
    const { score } = parseMidi(file([[0, 640, 60], [640, 640, 62], [1280, 640, 64]]), createSequentialIds(100));
    expect(validateScore(score)).toEqual([]);
    expect(shape(score)).toEqual(['60:half:3/2', '62:half:3/2', '64:half:3/2']);
  });

  it('finds triplets in drum hits (a hi-hat in eighth triplets), and keeps straight hits straight', () => {
    const { score } = parseMidi(file([[0, 1, 42], [160, 1, 42], [320, 1, 42], [480, 1, 38], [960, 1, 36], [1200, 1, 42]], 9), createSequentialIds(100));
    expect(validateScore(score)).toEqual([]);
    const shapes = shape(score);
    expect(shapes.slice(0, 3)).toEqual(['42:eighth:3/2', '42:eighth:3/2', '42:eighth:3/2']);
    expect(shapes.slice(3)).toEqual(['38:eighth:p', '42:eighth:p', '36:eighth:p']);
    // two voices, hands and feet, each a full bar
    expect(bar1(score).reduce((sum, e) => sum + eventTicks(e), 0)).toBe(7680);
    expect(Object.keys(score.measures[0]!.voices)).toHaveLength(2);
  });

  it('leaves a steady run of sixteenths alone', () => {
    const run = Array.from({ length: 16 }, (_, i): [number, number, number] => [i * 120, 110, 60 + (i % 5)]);
    const { score, warnings } = parseMidi(file(run), createSequentialIds(100));
    expect(bar1(score).some((e) => e.tuplet)).toBe(false);
    expect(warnings.some((w) => /Tuplets were found/.test(w))).toBe(false);
  });

  it('is not fooled by loosely played straight notes, and still finds loosely played triplets', () => {
    let seed = 7;
    const jitter = (amount: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return Math.round(((seed % 1000) / 1000 - 0.5) * 2 * amount); };
    // four bars of mixed eighths and sixteenths, each start moved by up to 12 file ticks (about a 40th of a beat)
    const straight: [number, number, number][] = [];
    for (let i = 0; i < 64; i++) straight.push([Math.max(0, i * 120 + jitter(12)), 100, 55 + (i % 12)]);
    const loose = parseMidi(file(straight), createSequentialIds(100));
    expect(loose.score.measures.some((m) => Object.values(m.voices).flat().some((e) => e.tuplet))).toBe(false);
    // the same, with triplet eighths (160 apart): still found
    const trips: [number, number, number][] = [];
    for (let i = 0; i < 24; i++) trips.push([Math.max(0, i * 160 + jitter(12)), 140, 55 + (i % 12)]);
    const found = parseMidi(file(trips), createSequentialIds(100));
    const all = found.score.measures.flatMap((m) => Object.values(m.voices).flat()).filter((e) => e.pitches.length);
    expect(all.length).toBe(24);
    expect(all.filter((e) => e.tuplet).length).toBeGreaterThanOrEqual(21);
  });
});

describe('drum parts and the rest of the app', () => {
  it('are not checked as voice leading and are not moved by transposing', () => {
    // a G major tune that sounds F# (the leading tone) on beat 4, with a hi-hat (note 42, which is F#2) on the same beat
    const melody = [67, 69, 71, 72, 74, 72, 71, 69, 67, 69, 71, 72, 74, 76, 78, 79];
    const fileNotes = melody.map((n, i): [number, number, number] => [i * 120, 110, n]);
    const drumHits: [number, number, number][] = [[0, 1, 36], [480, 1, 38], [960, 1, 36], [1440, 1, 42]];
    const withDrums = (() => {
      // one file with both: tune on channel 0 and the hits on channel 9
      const ev: { t: number; b: number[] }[] = [{ t: 0, b: [0xff, 0x59, 2, 1, 0] }];
      for (const [t, len, n] of fileNotes) ev.push({ t, b: [0x90, n, 80] }, { t: t + len, b: [0x80, n, 0] });
      for (const [t, len, n] of drumHits) ev.push({ t, b: [0x99, n, 80] }, { t: t + len, b: [0x89, n, 0] });
      ev.sort((a, b) => a.t - b.t);
      let last = 0;
      return smf(ev.map((e) => { const d = e.t - last; last = e.t; return [d, ...e.b]; }));
    })();
    const { score } = parseMidi(withDrums, createSequentialIds(100));
    const drums = score.parts.find((p) => isDrumPart(p))!;
    const problems = Object.values(RULE_SETS).flatMap((set) => checkRules(score, set));
    expect(problems.filter((p) => p.message.includes(drums.id))).toEqual([]);
    const moved = applyCommand(score, transposeScore(score, INTERVALS['major 2nd']));
    expect(notes(moved, drums.id).map((e) => e.pitches.map(toMidi))).toEqual([[38], [42], [36], [36]]);
    const tune = score.parts.find((p) => !isDrumPart(p))!;
    expect(notes(moved, tune.id)[0]!.pitches.map(toMidi)).not.toEqual(notes(score, tune.id)[0]!.pitches.map(toMidi));
  });
});

describe('sloppy timing', () => {
  it('never produces a length that no note value can write, however loose the playing', () => {
    let seed = 1234;
    const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const off = () => Math.round((rand() + rand() + rand() - 1.5) * 60);
    for (const offsets of [[0, 160, 320], [0, 80, 160, 240, 320, 400], [0, 96, 192, 288, 384], [0, 120, 240, 360]]) {
      const ev: { t: number; b: number[] }[] = [];
      for (let beat = 0; beat < 120; beat++) {
        offsets.forEach((o, i) => {
          const start = Math.max(0, beat * 480 + o + off());
          const end = Math.max(start + 20, beat * 480 + (offsets[i + 1] ?? 480) + off() - 5);
          const n = 60 + ((beat + i) % 12);
          ev.push({ t: start, b: [0x90, n, 80] }, { t: end, b: [0x80, n, 0] });
        });
      }
      ev.sort((a, b) => a.t - b.t);
      let last = 0;
      const bytes = smf(ev.map((e) => { const d = e.t - last; last = e.t; return [d, ...e.b]; }));
      expect(validateScore(parseMidi(bytes, createSequentialIds()).score)).toEqual([]);
    }
  });
});
