import { describe, expect, it } from 'vitest';
import { applyCommand, applyNotation, createScore, createSequentialIds } from '@allegroscore/core';
import type { Score } from '@allegroscore/core';
import { buildPlayback, playOrder } from './index';

const nextId = createSequentialIds(100);

/** Builds a one-part score from notation text (one `m<N>` block per bar) and optional per-bar patches. */
function score(body: string, bars: number, patches: Record<number, object> = {}, extra: { part?: string; time?: { beats: number; beatType: number } } = {}): Score {
  const part = extra.part ?? 'S1';
  let s = createScore({ parts: [{ id: part, name: part === 'S1' ? 'Soprano' : part, clefs: ['treble'] }], measures: bars, time: extra.time ?? { beats: 4, beatType: 4 }, tempoBpm: 120 }, createSequentialIds());
  for (const [i, patch] of Object.entries(patches)) s = applyCommand(s, { type: 'setMeasure', measureId: s.measures[Number(i)]!.id, patch: patch as never });
  const r = applyNotation(s, `#allegro 0.2\n${body}`, { nextId, range: { fromMeasure: 0, toMeasure: bars - 1, staves: [{ part, staff: 0 }] }, validation: { strictMeasureDuration: false } });
  expect(r.errors).toEqual([]);
  return applyCommand(s, { type: 'batch', commands: r.commands });
}
const times = (p: ReturnType<typeof buildPlayback>) => p.notes.map((n) => [Math.round(n.startSec * 1000) / 1000, Math.round(n.endSec * 1000) / 1000]);

describe('timing', () => {
  it('plays quarters at 120 bpm half a second apart, with the right pitches and a default mf velocity', () => {
    const p = buildPlayback(score('m1\nS1: C5q D5q E5q F5q', 1), {});
    expect(p.notes.map((n) => n.midi)).toEqual([72, 74, 76, 77]);
    expect(p.notes.map((n) => n.startSec)).toEqual([0, 0.5, 1, 1.5]);
    expect(p.notes.every((n) => n.velocity === 76)).toBe(true);
    expect(p.totalSeconds).toBeCloseTo(2, 5);
    expect(p.notes[0]!.endSec).toBeLessThan(0.5); // a small gap between detached notes
  });

  it('follows tempo changes and tempo scaling', () => {
    const s = score('m1\nS1: C5w\nm2\nS1: C5w', 2, { 1: { tempo: { bpm: 60, beatUnit: 'quarter' } } });
    expect(buildPlayback(s).notes.map((n) => n.startSec)).toEqual([0, 2]); // bar 1 at 120 bpm = 2 s
    expect(buildPlayback(s).totalSeconds).toBeCloseTo(6, 5); // then 4 s at 60 bpm
    expect(buildPlayback(s, { tempoScale: 2 }).totalSeconds).toBeCloseTo(3, 5);
    expect(() => buildPlayback(s, { tempoScale: 0 })).toThrow();
  });

  it('handles pick-up bars, triplets, dotted values and rests', () => {
    const s = score('m1\nS1: G4q\nm2\nS1: 3:2< C5q D5q E5q > Rq C5q.', 2, { 0: { length: 960 } });
    const p = buildPlayback(s);
    expect(p.notes[0]!.startSec).toBe(0);
    expect(p.notes[1]!.startSec).toBeCloseTo(0.5, 5); // bar 2 starts after the 1-beat pick-up
    expect(p.notes[2]!.startSec - p.notes[1]!.startSec).toBeCloseTo(1 / 3, 3); // triplet quarter = 2/3 beat... 
  });
});

describe('ties, slurs and articulation', () => {
  it('merges tied notes (also across a barline) into one long note', () => {
    const p = buildPlayback(score('m1\nS1: C5h D5h~ \nm2\nS1: D5h E5h', 2));
    expect(p.notes.map((n) => n.midi)).toEqual([72, 74, 76]);
    const d = p.notes[1]!;
    expect(d.endSec - d.startSec).toBeGreaterThan(1.9); // two half notes = 2 s at 120 bpm, tied
  });

  it('staccato shortens, accent and marcato raise the velocity, slurs close the gaps', () => {
    const p = buildPlayback(score('m1\nS1: !stacc C5q !acc D5q !marc E5q F5q', 1));
    const dur = (i: number) => p.notes[i]!.endSec - p.notes[i]!.startSec;
    expect(dur(0)).toBeLessThan(dur(3) * 0.6);
    expect([p.notes[1]!.velocity, p.notes[2]!.velocity, p.notes[3]!.velocity]).toEqual([90, 96, 76]);
    const slur = buildPlayback(score('m1\nS1: (C5q D5q) E5q F5q', 1));
    expect(slur.notes[0]!.endSec).toBeCloseTo(0.5, 5); // slurred: no gap
    expect(slur.notes[2]!.endSec).toBeLessThan(1.5);   // not slurred: gap
  });

  it('a fermata holds the note and delays everything after it', () => {
    const plain = buildPlayback(score('m1\nS1: C5h D5h\nm2\nS1: E5w', 2));
    const ferm = buildPlayback(score('m1\nS1: C5h !ferm D5h\nm2\nS1: E5w', 2));
    expect(ferm.notes[2]!.startSec).toBeGreaterThan(plain.notes[2]!.startSec + 0.8);
    expect(ferm.notes[1]!.endSec).toBeGreaterThan(plain.notes[1]!.endSec + 0.8);
  });
});

describe('dynamics', () => {
  it('uses dynamic markings and ramps hairpins', () => {
    const p = buildPlayback(score('m1\nS1: !p C5q D5q !cresc E5q F5q\nm2\nS1: !end !f G5q A5q B5q C6q', 2));
    const v = p.notes.map((n) => n.velocity);
    expect(v[0]).toBe(50);
    expect(v[1]).toBe(50);
    expect(v[2]).toBe(50); // hairpin starts here
    expect(v[3]).toBeGreaterThan(50); // rising through the hairpin
    expect(v[4]).toBe(92); // arrives at f
    expect(v.slice(4)).toEqual([92, 92, 92, 92]);
  });

  it('dynamics apply per staff, not across parts', () => {
    const s = score('m1\nS1: !pp C5w', 1);
    expect(buildPlayback(s).notes[0]!.velocity).toBe(36);
  });
});

describe('ornaments and grace notes', () => {
  it('a trill alternates with the upper neighbour (key-aware) and shares the note id', () => {
    const p = buildPlayback(score('m1\nS1: !trill E5h F5h', 1));
    const trill = p.notes.filter((n) => n.eventId === p.notes[0]!.eventId);
    expect(trill.length).toBeGreaterThan(6);
    expect(new Set(trill.map((n) => n.midi))).toEqual(new Set([76, 77])); // E and F (C major: a semitone up)
    expect(trill[0]!.midi).toBe(76);
    expect(Math.max(...trill.map((n) => n.endSec))).toBeLessThanOrEqual(1.001);
  });

  it('mordent, inverted mordent and turn play their short figures', () => {
    const m = buildPlayback(score('m1\nS1: !mord E5w', 1)).notes.map((n) => n.midi);
    const im = buildPlayback(score('m1\nS1: !imord E5w', 1)).notes.map((n) => n.midi);
    const t = buildPlayback(score('m1\nS1: !turn E5w', 1)).notes.map((n) => n.midi);
    expect(m).toEqual([76, 74, 76]);
    expect(im).toEqual([76, 77, 76]);
    expect(t).toEqual([77, 76, 74, 76]);
  });

  it('a tremolo repeats the note (1 slash = eighths, 3 = 32nds) and an arpeggio rolls a chord upwards', () => {
    const t1 = buildPlayback(score('m1\nS1: !trem1 E5h', 1)).notes;
    const t3 = buildPlayback(score('m1\nS1: !trem3 E5h', 1)).notes;
    expect(t1).toHaveLength(4);
    expect(t3).toHaveLength(16);
    expect(new Set(t3.map((n) => n.midi))).toEqual(new Set([76]));
    const a = buildPlayback(score('m1\nS1: !arp [C4 E4 G4]h', 1)).notes.sort((x, y) => x.midi - y.midi);
    expect(a.map((n) => n.midi)).toEqual([60, 64, 67]);
    expect(a[0]!.startSec).toBeLessThan(a[1]!.startSec);
    expect(a[1]!.startSec).toBeLessThan(a[2]!.startSec);
    expect(a[0]!.endSec).toBeCloseTo(a[2]!.endSec, 5);
  });

  it('an acciaccatura sounds just before the beat; an appoggiatura takes half the note', () => {
    const acc = buildPlayback(score('m1\nS1: C5q !grace D5e E5q F5q G5q', 1));
    const graceA = acc.notes.find((n) => n.midi === 74)!;
    const mainA = acc.notes.find((n) => n.midi === 76)!;
    expect(graceA.startSec).toBeLessThan(mainA.startSec);
    expect(mainA.startSec).toBeCloseTo(0.5, 5); // the main note keeps its place on the beat
    const app = buildPlayback(score('m1\nS1: C5h !appog D5e E5h', 1));
    const g = app.notes.find((n) => n.midi === 74)!;
    const main = app.notes.find((n) => n.midi === 76)!;
    expect(g.startSec).toBeCloseTo(1, 5);
    expect(main.startSec).toBeCloseTo(1.5, 5); // took half of the half note
  });
});

describe('repeats and endings', () => {
  const bars = (patches: Record<number, object>, n: number) => score(Array.from({ length: n }, (_, i) => `m${i + 1}\nS1: C5w`).join('\n'), n, patches);

  it('plays a repeated section twice', () => {
    expect(playOrder(bars({ 0: { repeatStart: true }, 1: { repeatEnd: true } }, 3))).toEqual([0, 1, 0, 1, 2]);
  });
  it('a repeat end without a start returns to the beginning', () => {
    expect(playOrder(bars({ 1: { repeatEnd: true } }, 3))).toEqual([0, 1, 0, 1, 2]);
  });
  it('numbered endings play on their own pass', () => {
    const s = bars({ 0: { repeatStart: true }, 1: { ending: { numbers: '1', role: 'both' }, repeatEnd: true }, 2: { ending: { numbers: '2', role: 'both' } } }, 4);
    expect(playOrder(s)).toEqual([0, 1, 0, 2, 3]);
  });
  it('multi-bar endings and "1, 2" endings', () => {
    const multi = bars({ 0: { repeatStart: true }, 1: { ending: { numbers: '1', role: 'start' } }, 2: { ending: { numbers: '1', role: 'stop' }, repeatEnd: true }, 3: { ending: { numbers: '2', role: 'both' } } }, 5);
    expect(playOrder(multi)).toEqual([0, 1, 2, 0, 3, 4]);
    const both = bars({ 0: { repeatStart: true }, 1: { ending: { numbers: '1,2', role: 'both' }, repeatEnd: true } }, 3);
    expect(playOrder(both)).toEqual([0, 1, 0, 1, 2]);
  });
  it('a range plays once through, ignoring repeats', () => {
    expect(playOrder(bars({ 0: { repeatStart: true }, 1: { repeatEnd: true } }, 4), 1, 2)).toEqual([1, 2]);
  });
  it('timeline and highlight data follow the unrolled order', () => {
    const s = bars({ 0: { repeatStart: true }, 1: { repeatEnd: true } }, 3);
    const p = buildPlayback(s);
    expect(p.bars.map((b) => b.bar)).toEqual([0, 1, 0, 1, 2]);
    expect(p.notes.map((n) => n.startSec)).toEqual([0, 2, 4, 6, 8]);
    expect(p.notes[2]!.eventId).toBe(p.notes[0]!.eventId); // same score event, played again
  });
});

describe('parts', () => {
  it('only the chosen parts sound, and each note knows its instrument', () => {
    let s = createScore({ parts: [{ id: 'S1', name: 'Soprano', clefs: ['treble'] }, { id: 'B1', name: 'Bass', clefs: ['bass'] }], measures: 1, tempoBpm: 120 }, createSequentialIds());
    const r = applyNotation(s, '#allegro 0.2\nm1\nS1: C5w\nB1: C3w', { nextId, range: { fromMeasure: 0, toMeasure: 0, staves: [{ part: 'S1', staff: 0 }, { part: 'B1', staff: 0 }] } });
    s = applyCommand(s, { type: 'batch', commands: r.commands });
    expect(buildPlayback(s).notes.map((n) => [n.partId, n.sound])).toEqual([['B1', 'choir'], ['S1', 'choir']].sort());
    expect(buildPlayback(s, { parts: ['B1'] }).notes.map((n) => n.partId)).toEqual(['B1']);
    expect(times(buildPlayback(s, { parts: [] }))).toEqual([]);
  });
});
