import { chordSymbol, romanNumeral, tonicOf } from './analysis/chords';
import type { ChordMatch, ChordQuality } from './analysis/chords';
import { beatTicks, soundingNotes } from './analysis/analyse';
import type { SoundingNote } from './analysis/analyse';
import type { KeySignature, Score } from './model';
import { keyAt, measureLength, parseVoiceKey } from './model';
import { chordRootPc, parseChordSymbol } from './chords';
import type { ChordKind } from './chords';
import { staffLabel } from './notation/shared';
import { VOICE_RANGES, barStarts } from './rules/context';
import type { StaffRef } from './selection';

/**
 * A four-part harmoniser built on the theory rules: given a melody (the top voice), it chooses a chord for each beat and voices alto, tenor and
 * bass under it so that the rules hold: chords start and end on the tonic with a cadence, notes stay in range with even spacing, there are no parallel
 * fifths or octaves, voices do not cross, the leading tone and sevenths resolve, and each voice moves as little as it can. It is a search (dynamic
 * programming over chord and voicing choices), not a model, so the result is correct by construction and the same every time.
 */

export interface HarmoniseRequest {
  /** The staff holding the melody. */
  melody: StaffRef;
  /** The staves to write, top to bottom: alto, tenor, bass. */
  targets: [StaffRef, StaffRef, StaffRef];
  fromMeasure: number;
  toMeasure: number;
  /**
   * Force the chord for each beat that has a melody note, in order, by Roman numeral (`I`, `IV`, `V7`, `vi`, or in minor `i`, `iv`, `V`).
   * `I` in a minor key means the major tonic (a Picardy third). A beat's chord must contain its melody note or the search falls back to the usual choice.
   * Used to build listening-test stimuli that differ only in the chords.
   */
  forceChords?: string[];
  /**
   * Follow the chord symbols written in the score (`Measure.harmony`). The chord in force at each beat is used when it fits the melody note
   * and is one this harmoniser knows (diatonic triads and V7; sevenths and sixths count as their triad); otherwise the usual choice is made.
   * `forceChords`, where given, wins.
   */
  followSymbols?: boolean;
}

export interface ChosenChord {
  bar: number;
  beat: number;
  roman: string;
  symbol: string;
}

export interface HarmoniseResult {
  /** AllegroScore notation for the three target staves over the bars. */
  notation: string;
  chords: ChosenChord[];
  /** Total search cost (lower is smoother); for tests and comparisons. */
  cost: number;
  /** With `followSymbols`: how many beats carried a written chord symbol, and how many of them the result used. */
  symbols?: { written: number; followed: number };
}

interface Slot {
  bar: number;
  beat: number;
  start: number;
  /** Ticks from the start of the bar. */
  off: number;
  end: number;
  /** MIDI of the melody note sounding at the start, or undefined for a rest. */
  melody: number | undefined;
  key: KeySignature;
}

interface ChordDef {
  degree: number;
  quality: ChordQuality;
  tones: number[];
  /** Function class: tonic, subdominant, dominant, mediant/submediant. */
  fn: 'T' | 'S' | 'D' | 'M';
  cost: number;
}

const MAJOR_CHORDS: ChordDef[] = [
  { degree: 0, quality: 'major', tones: [0, 4, 7], fn: 'T', cost: 0 },
  { degree: 2, quality: 'minor', tones: [0, 3, 7], fn: 'S', cost: 0.6 },
  { degree: 4, quality: 'minor', tones: [0, 3, 7], fn: 'M', cost: 1.2 },
  { degree: 5, quality: 'major', tones: [0, 4, 7], fn: 'S', cost: 0.3 },
  { degree: 7, quality: 'major', tones: [0, 4, 7], fn: 'D', cost: 0.3 },
  { degree: 7, quality: 'dominant7', tones: [0, 4, 7, 10], fn: 'D', cost: 0.6 },
  { degree: 9, quality: 'minor', tones: [0, 3, 7], fn: 'M', cost: 0.6 },
  { degree: 11, quality: 'diminished', tones: [0, 3, 6], fn: 'D', cost: 2.5 },
];
const MINOR_CHORDS: ChordDef[] = [
  { degree: 0, quality: 'minor', tones: [0, 3, 7], fn: 'T', cost: 0 },
  { degree: 0, quality: 'major', tones: [0, 4, 7], fn: 'T', cost: 3 }, // Picardy third: only when asked for
  { degree: 2, quality: 'diminished', tones: [0, 3, 6], fn: 'S', cost: 1.5 },
  { degree: 3, quality: 'major', tones: [0, 4, 7], fn: 'M', cost: 0.8 },
  { degree: 5, quality: 'minor', tones: [0, 3, 7], fn: 'S', cost: 0.3 },
  { degree: 7, quality: 'major', tones: [0, 4, 7], fn: 'D', cost: 0.3 },
  { degree: 7, quality: 'dominant7', tones: [0, 4, 7, 10], fn: 'D', cost: 0.6 },
  { degree: 8, quality: 'major', tones: [0, 4, 7], fn: 'M', cost: 0.6 },
  { degree: 11, quality: 'diminished', tones: [0, 3, 6], fn: 'D', cost: 2.5 },
];

/** The Roman numeral a chord definition goes by in a key (the same spelling `forceChords` uses). */
function defLabel(d: ChordDef, minor: boolean): string {
  const names: Record<number, string> = minor ? { 0: 'I', 2: 'II', 3: 'III', 5: 'IV', 7: 'V', 8: 'VI', 11: 'VII' } : { 0: 'I', 2: 'II', 4: 'III', 5: 'IV', 7: 'V', 9: 'VI', 11: 'VII' };
  const n = names[d.degree] ?? '?';
  const lower = d.quality === 'minor' || d.quality === 'diminished';
  return `${lower ? n.toLowerCase() : n}${d.quality === 'diminished' ? '°' : ''}${d.quality === 'dominant7' ? '7' : ''}`;
}

const QUALITY_OF_KIND: Partial<Record<ChordKind, ChordQuality>> = {
  major: 'major', six: 'major', major7: 'major', major9: 'major', add9: 'major', sus4: 'major', sus2: 'major', power: 'major', augmented: 'major',
  minor: 'minor', minor6: 'minor', minor7: 'minor', minor9: 'minor',
  diminished: 'diminished', 'half-diminished': 'diminished', diminished7: 'diminished',
  dominant7: 'dominant7', dominant9: 'dominant7',
};

/** The Roman numeral label (as `forceChords` spells it) of a chord symbol in a key, or undefined when the harmoniser has no such chord. */
function symbolLabel(symbol: string, key: KeySignature): string | undefined {
  const c = parseChordSymbol(symbol);
  const quality = c ? QUALITY_OF_KIND[c.kind] : undefined;
  if (!c || !quality) return undefined;
  const minor = key.mode === 'minor';
  const degree = (((chordRootPc(c) - tonicOf(key)) % 12) + 12) % 12;
  const defs = minor ? MINOR_CHORDS : MAJOR_CHORDS;
  let def = defs.find((d) => d.degree === degree && d.quality === quality);
  // A seventh chord off the dominant is just its triad here; a plain major chord on the dominant of a minor key stays V.
  if (!def && quality === 'dominant7') def = defs.find((d) => d.degree === degree && d.quality === 'major');
  return def ? defLabel(def, minor) : undefined;
}

/** The written chord symbol in force at a beat (the latest one at or before it, carried over from earlier bars). */
function symbolAt(score: Score, bar: number, off: number): string | undefined {
  for (let b = bar; b >= 0; b--) {
    const marks = score.measures[b]?.harmony ?? [];
    for (let i = marks.length - 1; i >= 0; i--) if (b < bar || marks[i]!.at <= off) return marks[i]!.symbol;
  }
  return undefined;
}

const FN_COST: Record<string, Record<string, number>> = {
  T: { T: 0.4, S: 0.5, D: 0.6, M: 0.8 },
  S: { T: 0.8, S: 0.6, D: 0, M: 1.2 },
  D: { T: 0, S: 3, D: 0.5, M: 1 },
  M: { T: 1, S: 0.3, D: 0.8, M: 0.6 },
};

const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const noteText = (midi: number, key: KeySignature): string => `${(key.fifths < 0 ? FLAT : SHARP)[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
const pc = (m: number) => ((m % 12) + 12) % 12;

interface Voicing {
  a: number;
  t: number;
  b: number;
}

interface State {
  chord: { def: ChordDef; root: number; tones: number[] };
  v: Voicing;
  unary: number;
  cost: number;
  back: number;
}

const DURATIONS: [number, string][] = [[3840, 'w'], [2880, 'h.'], [1920, 'h'], [1440, 'q.'], [960, 'q'], [720, 'e.'], [480, 'e'], [240, 's']];
function durationText(ticks: number): string[] | undefined {
  const out: string[] = [];
  let left = ticks;
  for (const [v, t] of DURATIONS) while (left >= v) { out.push(t); left -= v; }
  return left === 0 ? out : undefined;
}

/** Slots (one per beat) of the bars, with the melody note sounding at each start. */
function slotsOf(score: Score, melody: SoundingNote[], from: number, to: number): Slot[] | undefined {
  const { starts } = barStarts(score);
  const slots: Slot[] = [];
  for (let bar = from; bar <= to; bar++) {
    const bt = beatTicks(score, bar);
    const len = measureLength(score, bar);
    if (len % bt !== 0) return undefined;
    for (let off = 0, beat = 1; off < len; off += bt, beat++) {
      const t0 = starts[bar]! + off;
      const m = melody.find((n) => n.start <= t0 && t0 < n.end);
      slots.push({ bar, beat, start: t0, off, end: t0 + bt, melody: m?.midi, key: keyAt(score, bar) });
    }
  }
  return slots;
}

/** Harmonises a melody. Returns an error message if the passage cannot be handled (the caller then simply does not offer this option). */
export function harmonise(score: Score, req: HarmoniseRequest): HarmoniseResult | { error: string } {
  const from = Math.max(0, req.fromMeasure);
  const to = Math.min(score.measures.length - 1, req.toMeasure);
  const line = `${req.melody.part}:${req.melody.staff}:1`;
  const melody = soundingNotes(score, from, to).filter((n) => n.line === line);
  if (melody.length === 0) return { error: 'There is no melody to harmonise in these bars.' };
  const slots = slotsOf(score, melody, from, to);
  if (!slots) return { error: 'Only simple and compound time with whole beats can be harmonised for now.' };
  const sounding = slots.map((s, i) => ({ s, i })).filter((x) => x.s.melody !== undefined);
  if (sounding.length === 0) return { error: 'The melody is silent in these bars.' };

  const states: State[][] = [];
  const lastSounding = sounding.at(-1)!.i;
  const firstSounding = sounding[0]!.i;
  const beamSize = 160;
  let prev: State[] = [];
  let prevSlot: Slot | undefined;
  for (const slot of slots) {
    if (slot.melody === undefined) {
      states.push([]);
      prev = [];
      prevSlot = undefined;
      continue;
    }
    const key = slot.key;
    const tonic = tonicOf(key);
    const minor = key.mode === 'minor';
    const lt = (tonic + 11) % 12;
    const s = slot.melody;
    const idx = states.length;
    const defs = (minor ? MINOR_CHORDS : MAJOR_CHORDS).map((d) => ({ def: d, root: (tonic + d.degree) % 12, tones: d.tones.map((x) => (tonic + d.degree + x) % 12) }));
    const written = req.followSymbols ? symbolAt(score, slot.bar, slot.off) : undefined;
    const forced = req.forceChords?.[sounding.findIndex((x) => x.i === idx)] ?? (written ? symbolLabel(written, key) : undefined);
    let candidates = defs.filter((c) => c.tones.includes(pc(s)) && (forced === undefined || defLabel(c.def, minor) === forced));
    if (candidates.length === 0 && forced !== undefined) candidates = defs.filter((c) => c.tones.includes(pc(s)));
    const chromatic = candidates.length === 0;
    if (chromatic) candidates = defs; // a chromatic melody note: any chord, at a price
    const next: State[] = [];
    for (const chord of candidates) {
      const seventhPc = chord.def.quality === 'dominant7' ? (chord.root + 10) % 12 : undefined;
      let chordUnary = chord.def.cost + (chromatic ? 4 : 0);
      if (idx === firstSounding && chord.def.fn !== 'T') chordUnary += 6;
      if (idx === lastSounding && chord.def.fn !== 'T') chordUnary += 8;
      if (idx === sounding.at(-2)?.i && sounding.length >= 3 && chord.def.fn !== 'D') chordUnary += chord.def.fn === 'S' ? 1 : 2;
      if (pc(s) === chord.tones[2] && chord.def.quality !== 'dominant7') chordUnary += 0.4; // melody on the fifth
      if (seventhPc !== undefined && pc(s) === seventhPc) chordUnary += 3; // a seventh in the melody must resolve and we do not control it
      if (pc(s) === lt && chord.def.fn !== 'D') chordUnary += 1.5;
      // voicings: bass, alto, tenor drawn from the chord's pitch classes inside their ranges
      const pick = (lo: number, hi: number) => { const out: number[] = []; for (let m = lo; m <= hi; m++) if (chord.tones.includes(pc(m))) out.push(m); return out; };
      const basses = pick(VOICE_RANGES.B[0], VOICE_RANGES.B[1]);
      const altos = pick(VOICE_RANGES.A[0], Math.min(VOICE_RANGES.A[1], s));
      const tenors = pick(VOICE_RANGES.T[0], VOICE_RANGES.T[1]);
      for (const b of basses) for (const a of altos) for (const t of tenors) {
        if (!(s >= a && a >= t && t >= b) || s - a > 12 || a - t > 12 || t - b > 24 || a === t || a === s) continue;
        const pcs = [pc(s), pc(a), pc(t), pc(b)];
        const has = (p: number) => pcs.includes(p);
        let unary = chordUnary;
        if (!has(chord.root)) unary += 6;
        if (!has(chord.tones[1]!)) unary += 6;
        if (seventhPc !== undefined && !has(seventhPc)) unary += 6;
        // doubling
        const counts = new Map<number, number>();
        for (const p of pcs) counts.set(p, (counts.get(p) ?? 0) + 1);
        for (const [p, n] of counts) {
          if (n < 2) continue;
          if (p === lt) unary += 50 * (n - 1);
          else if (p === chord.root) unary += 0;
          else if (p === chord.tones[2]) unary += 0.6;
          else if (p === chord.tones[1]) unary += 1.5 * (n - 1);
          else if (p === seventhPc) unary += 50;
        }
        const bassPc = pc(b);
        unary += bassPc === chord.root ? 0 : bassPc === chord.tones[1] ? 0.7 : 2.5;
        if (idx === lastSounding && bassPc !== chord.root) unary += 6; // a final chord is in root position
        if (bassPc === lt) unary += 8; // the leading tone makes a poor bass note
        next.push({ chord, v: { a, t, b }, unary, cost: Infinity, back: -1 });
      }
    }
    // dynamic programming over the previous slot's states
    for (const st of next) {
      if (prev.length === 0 || !prevSlot) {
        st.cost = st.unary;
        continue;
      }
      let best = Infinity;
      let bi = -1;
      for (let j = 0; j < prev.length; j++) {
        const p = prev[j]!;
        const c = p.cost + st.unary + transition(p, st, prevSlot.melody!, s, tonic, lt, p.chord.def.fn, st.chord.def.fn, key);
        if (c < best) { best = c; bi = j; }
      }
      st.cost = best;
      st.back = bi;
    }
    next.sort((x, y) => x.cost - y.cost);
    const kept = next.slice(0, beamSize);
    states.push(kept);
    prev = kept;
    prevSlot = slot;
  }
  // best end state of the last sounding slot, then back through the contiguous run (rests break the chain)
  const chosen: (State | undefined)[] = new Array(slots.length).fill(undefined);
  let totalCost = 0;
  let i = slots.length - 1;
  while (i >= 0) {
    if (slots[i]!.melody === undefined) { i--; continue; }
    const set = states[i]!;
    if (set.length === 0) return { error: 'No valid voicing was found for part of the melody (it may go outside the singable range).' };
    let st: State | undefined = set[0];
    totalCost += st!.cost;
    let k = i;
    while (st && k >= 0 && slots[k]!.melody !== undefined) {
      chosen[k] = st;
      const before = k - 1;
      if (st.back >= 0 && before >= 0 && slots[before]!.melody !== undefined) st = states[before]![st.back];
      else break;
      k--;
    }
    i = k - 1;
  }
  const result = { ...render(score, req, slots, chosen), cost: totalCost };
  if (!req.followSymbols) return result;
  let written = 0;
  let followed = 0;
  slots.forEach((slot, k) => {
    const st = chosen[k];
    const sym = symbolAt(score, slot.bar, slot.off);
    if (!st || !sym) return;
    written++;
    if (symbolLabel(sym, slot.key) === defLabel(st.chord.def, slot.key.mode === 'minor')) followed++;
  });
  return { ...result, symbols: { written, followed } };
}

function transition(p: State, n: State, sPrev: number, sNext: number, tonic: number, lt: number, fp: string, fn: string, key: KeySignature): number {
  void key;
  let c = FN_COST[fp]![fn]!;
  if (p.chord.def === n.chord.def) c += 0.4;
  const prevV = [sPrev, p.v.a, p.v.t, p.v.b];
  const nextV = [sNext, n.v.a, n.v.t, n.v.b];
  const names = ['S', 'A', 'T', 'B'];
  for (let x = 0; x < 4; x++) {
    const d = Math.abs(nextV[x]! - prevV[x]!);
    if (x === 0) continue; // the melody is given
    if (x === 3) c += d <= 2 ? 0.2 : d <= 4 ? 0.6 : d <= 5 ? 0.9 : d <= 7 ? 1 : d <= 12 ? 1.6 : 4;
    else c += d === 0 ? -0.3 : d <= 2 ? 0.2 : d <= 4 ? 0.9 : d === 5 ? 1.8 : d <= 7 ? 3.5 : 8;
  }
  // parallel perfect intervals between any two voices, and hidden ones between the outer voices
  for (let x = 0; x < 4; x++) {
    for (let y = x + 1; y < 4; y++) {
      const i0 = (prevV[x]! - prevV[y]!) % 12;
      const i1 = (nextV[x]! - nextV[y]!) % 12;
      const dx = Math.sign(nextV[x]! - prevV[x]!);
      const dy = Math.sign(nextV[y]! - prevV[y]!);
      if (dx !== 0 && dx === dy && (i0 === 0 || i0 === 7) && i0 === i1) c += 60;
      if (x === 0 && y === 3 && dx !== 0 && dx === dy && (i1 === 0 || i1 === 7) && Math.abs(nextV[0]! - prevV[0]!) > 2) c += 4;
    }
  }
  // no overlap: a voice should not jump past where its neighbour just was
  if (nextV[1]! > prevV[0]!) c += 8;
  if (nextV[2]! > prevV[1]!) c += 6;
  if (nextV[3]! > prevV[2]!) c += 6;
  if (nextV[1]! < prevV[2]!) c += 6;
  if (nextV[2]! < prevV[3]!) c += 6;
  // the leading tone rises to the tonic; a chord seventh falls by step
  const prevSeventh = p.chord.def.quality === 'dominant7' ? (p.chord.root + 10) % 12 : undefined;
  for (let x = 0; x < 4; x++) {
    const from = prevV[x]!;
    const to = nextV[x]!;
    if (x > 0 && pc(from) === lt) {
      // whatever the chords, a leading tone should not leap away (an inner voice may drop a third)
      const step = to - from;
      if (!(Math.abs(step) <= 2 || ((x === 1 || x === 2) && step === -4))) c += 7;
    }
    if (pc(from) === lt && n.chord.tones.includes(tonic) && fp === 'D') {
      const inner = x === 1 || x === 2;
      const ok = to - from === 1 || (inner && to - from === -4);
      if (!ok) c += x === 0 ? 3 : 5;
    }
    if (prevSeventh !== undefined && pc(from) === prevSeventh) {
      const ok = from - to === 1 || from - to === 2;
      if (!ok) c += x === 0 ? 3 : 5;
    }
  }
  void names;
  return c;
}

function render(score: Score, req: HarmoniseRequest, slots: Slot[], chosen: (State | undefined)[]): Omit<HarmoniseResult, 'cost'> {
  const labels = req.targets.map((t) => staffLabel(score.parts.find((p) => p.id === t.part)!, t.staff));
  const chords: ChosenChord[] = [];
  const lines: string[] = ['#allegro 0.2'];
  const bars = [...new Set(slots.map((s) => s.bar))];
  for (const bar of bars) {
    const inBar = slots.map((s, i) => ({ s, i })).filter((x) => x.s.bar === bar);
    const key = inBar[0]!.s.key;
    lines.push(`m${bar + 1}`);
    const barStart = inBar[0]!.s.start;
    // group consecutive slots with the same voicing so held chords are written as one longer note when the length is neat and beat-aligned
    const runs: { from: number; to: number; st: State | undefined }[] = [];
    inBar.forEach(({ s, i }, k) => {
      const st = chosen[i];
      const last = runs.at(-1);
      if (last) {
        const joinedLen = s.end - inBar[last.from]!.s.start;
        const off = inBar[last.from]!.s.start - barStart;
        const neat = (joinedLen === 1920 || joinedLen === 3840 || (joinedLen === 2880 && off === 0)) && off % joinedLen === 0;
        const same = last.st !== undefined && st !== undefined && last.st.v.a === st.v.a && last.st.v.t === st.v.t && last.st.v.b === st.v.b && last.st.chord.def === st.chord.def;
        if ((same && neat) || (!last.st && !st)) {
          last.to = k;
          return;
        }
      }
      runs.push({ from: k, to: k, st });
    });
    for (let v = 0; v < 3; v++) {
      const parts: string[] = [];
      for (const r of runs) {
        const ticks = inBar[r.to]!.s.end - inBar[r.from]!.s.start;
        const d = durationText(ticks);
        if (!d) { parts.push(`R${durationText(inBar[r.from]!.s.end - inBar[r.from]!.s.start)?.[0] ?? 'q'}`); continue; }
        if (!r.st) { parts.push(...d.map((x) => `R${x}`)); continue; }
        const midi = [r.st.v.a, r.st.v.t, r.st.v.b][v]!;
        parts.push(d.map((x, k) => `${noteText(midi, key)}${x}${k < d.length - 1 ? '~' : ''}`).join(' '));
      }
      lines.push(`${labels[v]}: ${parts.join(' ')}`);
    }
    for (const { s, i } of inBar) {
      const st = chosen[i];
      if (!st) continue;
      const prevChord = chords.at(-1);
      const match: ChordMatch = { root: st.chord.root, quality: st.chord.def.quality, tones: st.chord.tones, inversion: Math.max(0, st.chord.tones.indexOf(pc(st.v.b))), confidence: 1 };
      const rn = romanNumeral(match, s.key).roman;
      if (prevChord && prevChord.bar === s.bar && prevChord.roman === rn) continue;
      chords.push({ bar: s.bar, beat: s.beat, roman: rn, symbol: chordSymbol(match, pc(st.v.b)) });
    }
  }
  return { notation: lines.join('\n'), chords };
}

/**
 * Works out what to harmonise from a selection: three selected staves with no music in the bars (alto, tenor, bass, top to bottom), and the topmost
 * other staff that has a melody there. Returns undefined when the selection is not that shape.
 */
export function harmonisationFor(score: Score, selection: { fromMeasure: number; toMeasure: number; staves: StaffRef[] }): HarmoniseRequest | undefined {
  if (selection.staves.length !== 3) return undefined;
  const order: StaffRef[] = score.parts.flatMap((p) => p.staves.map((_, i) => ({ part: p.id, staff: i })));
  const idx = (s: StaffRef) => order.findIndex((o) => o.part === s.part && o.staff === s.staff);
  const targets = [...selection.staves].sort((a, b) => idx(a) - idx(b));
  const hasMusic = (s: StaffRef) => {
    for (let b = selection.fromMeasure; b <= selection.toMeasure; b++) {
      for (const [key, events] of Object.entries(score.measures[b]!.voices)) {
        const v = parseVoiceKey(key);
        if (v.part === s.part && v.staff === s.staff && events.some((e) => e.pitches.length > 0)) return true;
      }
    }
    return false;
  };
  if (targets.some(hasMusic)) return undefined;
  const melody = order.find((s) => !targets.some((t) => t.part === s.part && t.staff === s.staff) && hasMusic(s));
  if (!melody) return undefined;
  return { melody, targets: targets as [StaffRef, StaffRef, StaffRef], fromMeasure: selection.fromMeasure, toMeasure: selection.toMeasure };
}
