import type { KeySignature, Score } from '../model';
import { eventTicks, keyAt, measureLength, parseVoiceKey, timeAt } from '../model';
import { toMidi } from '../pitch';
import type { StaffRef } from '../selection';
import { barStarts, noteName } from '../rules/context';
import { bestChordPath, DEFAULT_PATH_WEIGHTS, type PathWeights } from './chord-path';
import { type ChordCandidate, chordCandidates, chordSymbol, pcName, romanNumeral, tonicOf } from './chords';
import type { ChordMatch } from './chords';

/** One sounding note (ties merged), with where it is. */
export interface SoundingNote {
  /** Voice key, for example `S1:0:1`. */
  line: string;
  part: string;
  staff: number;
  midi: number;
  start: number;
  end: number;
  bar: number;
  eventId: string;
}

export interface HarmonyEvent {
  bar: number;
  /** 1-based beat within the bar. */
  beat: number;
  startTick: number;
  endTick: number;
  key: KeySignature;
  chord: ChordMatch | undefined;
  symbol: string | undefined;
  roman: string | undefined;
  diatonic: boolean;
  /** Pitch class of the lowest sounding note. */
  bass: number | undefined;
  /** How far the chosen reading leads the best reading on a different root, as a share of the sounding notes. Small or negative means the notes could be read either way. */
  margin?: number;
  /** The best reading on a different root, if there is one. */
  rival?: ChordCandidate | undefined;
}

export type NonChordKind = 'passing' | 'neighbour' | 'suspension' | 'appoggiatura' | 'other';

export interface NonChordTone {
  kind: NonChordKind;
  part: string;
  line: string;
  midi: number;
  bar: number;
  beat: number;
  /** For a suspension: whether it was a chord tone (or the same note) just before, and where it resolves. */
  prepared?: boolean;
  resolvesTo?: number;
  resolvedDown?: boolean;
  eventId: string;
}

export type CadenceKind = 'authentic (perfect)' | 'authentic (imperfect)' | 'plagal' | 'deceptive' | 'half';

export interface Cadence {
  kind: CadenceKind;
  bar: number;
  beat: number;
  chords: string;
}

export interface LineFacts {
  part: string;
  line: string;
  low: number;
  high: number;
  /** Scale degrees of the first notes, relative to the key. */
  degrees: string[];
  leaps: { bar: number; from: number; to: number; semitones: number }[];
  longestRepeat: number;
}

export interface Analysis {
  fromMeasure: number;
  toMeasure: number;
  keys: { bar: number; key: KeySignature }[];
  harmony: HarmonyEvent[];
  nonChordTones: NonChordTone[];
  cadences: Cadence[];
  lines: LineFacts[];
}

export interface AnalyseRange {
  fromMeasure: number;
  toMeasure: number;
  /** Staves to describe line by line (the harmony always uses every staff). Default all. */
  staves?: StaffRef[];
}

/** Every note in the bars, with ties merged and grace notes left out. */
export function soundingNotes(score: Score, fromBar: number, toBar: number): SoundingNote[] {
  const { starts } = barStarts(score);
  const out: SoundingNote[] = [];
  const open = new Map<string, SoundingNote>(); // `${line}|${midi}` of a note tied from the previous event
  for (let bar = Math.max(0, fromBar); bar <= Math.min(score.measures.length - 1, toBar); bar++) {
    for (const [key, events] of Object.entries(score.measures[bar]!.voices)) {
      const ref = parseVoiceKey(key);
      let offset = 0;
      for (const e of events) {
        const len = eventTicks(e);
        if (e.grace || len === 0) continue;
        const start = starts[bar]! + offset;
        for (const p of e.pitches) {
          const midi = toMidi(p);
          const tie = `${key}|${midi}`;
          const prev = open.get(tie);
          if (prev && prev.end === start) {
            prev.end = start + len;
            if (!e.tieToNext) open.delete(tie);
            continue;
          }
          const n: SoundingNote = { line: key, part: ref.part, staff: ref.staff, midi, start, end: start + len, bar, eventId: e.id };
          out.push(n);
          if (e.tieToNext) open.set(tie, n);
          else open.delete(tie);
        }
        if (e.pitches.length === 0) for (const k of [...open.keys()]) if (k.startsWith(`${key}|`)) open.delete(k);
        offset += len;
      }
    }
  }
  return out;
}

/** Ticks per beat for the time signature in force (a dotted beat in compound time such as 6/8). */
export function beatTicks(score: Score, bar: number): number {
  const t = timeAt(score, bar);
  const unit = (960 * 4) / t.beatType;
  return t.beatType === 8 && t.beats >= 6 && t.beats % 3 === 0 ? unit * 3 : unit;
}

const MAJOR_DEGREE_NAMES = ['1', 'b2', '2', 'b3', '3', '4', '#4', '5', 'b6', '6', 'b7', '7'];
const degreeOf = (midi: number, key: KeySignature): string => MAJOR_DEGREE_NAMES[(((midi - tonicOf(key)) % 12) + 12) % 12]!;

/** Weights for choosing chords across beats; the corpus check swaps these to try variants. */
export const pathSettings: { weights: PathWeights | undefined; divide: number; compoundDivide: number } = { weights: DEFAULT_PATH_WEIGHTS, divide: 2, compoundDivide: 2 };

function harmonyOf(score: Score, notes: SoundingNote[], fromBar: number, toBar: number): HarmonyEvent[] {
  const { starts } = barStarts(score);
  const raw: HarmonyEvent[] = [];
  const cands: ReturnType<typeof chordCandidates>[] = [];
  const keyList: KeySignature[] = [];
  for (let bar = fromBar; bar <= toBar; bar++) {
    const bt = beatTicks(score, bar);
    const len = measureLength(score, bar);
    const key = keyAt(score, bar);
    const compound = timeAt(score, bar).beatType === 8 && bt === 1440;
    const step = bt / (compound ? pathSettings.compoundDivide : pathSettings.divide);
    for (let off = 0; off < len - 1e-9; off += step) {
      const beat = Math.floor(off / bt + 1e-9) + 1;
      const t0 = starts[bar]! + off;
      const t1 = Math.min(t0 + step, starts[bar]! + len);
      const weights = new Map<number, number>();
      let bass: SoundingNote | undefined;
      for (const n of notes) {
        const overlap = Math.min(n.end, t1) - Math.max(n.start, t0);
        if (overlap <= 0) continue;
        const pc = ((n.midi % 12) + 12) % 12;
        weights.set(pc, (weights.get(pc) ?? 0) + overlap);
        if (!bass || n.midi < bass.midi) bass = n;
      }
      const bassPc = bass ? ((bass.midi % 12) + 12) % 12 : undefined;
      const list = chordCandidates(weights, bassPc, 6);
      cands.push(list);
      keyList.push(key);
      const chord = list[0] ? { root: list[0].root, quality: list[0].quality, tones: list[0].tones, inversion: list[0].inversion, confidence: list[0].confidence } : undefined;
      raw.push({ bar, beat, startTick: t0, endTick: t1, key, chord, symbol: undefined, roman: undefined, diatonic: false, bass: bassPc });
    }
  }
  if (pathSettings.weights) {
    const pick = bestChordPath(cands, keyList, pathSettings.weights);
    pick.forEach((k, i) => {
      const c = k >= 0 ? cands[i]![k] : undefined;
      if (c) raw[i]!.chord = { root: c.root, quality: c.quality, tones: c.tones, inversion: c.inversion, confidence: c.confidence };
    });
  }
  // how clearly the notes pick this chord: its fit, and its lead over the best reading on a different root
  raw.forEach((h, i) => {
    if (!h.chord) return;
    const chosen = cands[i]!.find((c) => c.root === h.chord!.root && c.quality === h.chord!.quality);
    const rival = cands[i]!.find((c) => c.root !== h.chord!.root);
    h.margin = chosen ? chosen.score - (rival?.score ?? 0) : 0;
    if (rival) h.rival = rival;
  });
  // merge neighbouring beats with the same chord
  const merged: HarmonyEvent[] = [];
  for (const h of raw) {
    const prev = merged.at(-1);
    const same = prev && prev.chord && h.chord && prev.chord.root === h.chord.root && prev.chord.quality === h.chord.quality && prev.chord.inversion === h.chord.inversion && prev.bar === h.bar;
    if (same) {
      prev!.endTick = h.endTick;
      // a chord held over several steps is as clear as its clearest step
      if ((h.margin ?? 0) > (prev!.margin ?? 0)) {
        prev!.margin = h.margin!;
        prev!.rival = h.rival;
      }
    }
    else merged.push({ ...h });
  }
  merged.forEach((h, i) => {
    if (!h.chord) return;
    const next = merged.slice(i + 1).find((x) => x.chord)?.chord;
    const r = romanNumeral(h.chord, h.key, next);
    h.symbol = chordSymbol(h.chord, h.bass);
    h.roman = r.roman;
    h.diatonic = r.diatonic;
  });
  return merged;
}

function cadencesOf(harmony: HarmonyEvent[], notes: SoundingNote[]): Cadence[] {
  const out: Cadence[] = [];
  const withChord = harmony.filter((h) => h.chord);
  /** The dominant may pass through the chord on the leading note (still dominant harmony) on its way to chord vi. */
  const throughLeadingChord = (i: number): boolean => {
    const [dominant, passing, goal] = [withChord[i - 2], withChord[i - 1], withChord[i]];
    if (!dominant || !passing || !goal) return false;
    const rel = (h: HarmonyEvent) => (h.chord!.root - tonicOf(goal.key) + 12) % 12;
    return rel(dominant) === 7 && (dominant.chord!.quality === 'major' || dominant.chord!.quality === 'dominant7') && rel(passing) === 11 && ['diminished', 'diminished7', 'half-diminished7'].includes(passing.chord!.quality);
  };
  for (let i = 1; i < withChord.length; i++) {
    const prev = withChord[i - 1]!;
    const cur = withChord[i]!;
    const tonic = tonicOf(cur.key);
    const rel = (h: HarmonyEvent) => (h.chord!.root - tonic + 12) % 12;
    const isDominant = (h: HarmonyEvent) => rel(h) === 7 && (h.chord!.quality === 'major' || h.chord!.quality === 'dominant7');
    const strong = cur.beat === 1 || cur.beat === 3 || cur.endTick - cur.startTick >= 1920;
    if (!strong) continue;
    const label = `${prev.roman} - ${cur.roman}`;
    if (isDominant(prev) && rel(cur) === 0 && (cur.chord!.quality === 'major' || cur.chord!.quality === 'minor')) {
      const top = notes.filter((n) => n.start <= cur.startTick && n.end > cur.startTick).sort((a, b) => b.midi - a.midi)[0];
      const perfect = prev.chord!.inversion <= 0 && cur.chord!.inversion === 0 && top !== undefined && ((top.midi % 12) + 12) % 12 === tonic;
      out.push({ kind: perfect ? 'authentic (perfect)' : 'authentic (imperfect)', bar: cur.bar, beat: cur.beat, chords: label });
    } else if (rel(prev) === 5 && rel(cur) === 0 && (prev.chord!.quality === 'major' || prev.chord!.quality === 'minor')) {
      out.push({ kind: 'plagal', bar: cur.bar, beat: cur.beat, chords: label });
    } else if ((rel(cur) === 9 || rel(cur) === 8) && cur.chord!.quality !== 'dominant7' && (isDominant(prev) || throughLeadingChord(i))) {
      out.push({ kind: 'deceptive', bar: cur.bar, beat: cur.beat, chords: isDominant(prev) ? label : `${withChord[i - 2]!.roman} - ${label}` });
    }
  }
  const last = withChord.at(-1);
  if (last && withChord.length > 1 && last.chord!.root === (tonicOf(last.key) + 7) % 12 && (last.chord!.quality === 'major' || last.chord!.quality === 'dominant7') && last.endTick - last.startTick >= 960) {
    out.push({ kind: 'half', bar: last.bar, beat: last.beat, chords: `... - ${last.roman}` });
  }
  return out;
}

function nonChordTonesOf(score: Score, notes: SoundingNote[], harmony: HarmonyEvent[], fromBar: number, toBar: number): NonChordTone[] {
  const byLine = new Map<string, SoundingNote[]>();
  for (const n of notes) (byLine.get(n.line) ?? byLine.set(n.line, []).get(n.line)!).push(n);
  const out: NonChordTone[] = [];
  const at = (t: number) => harmony.find((h) => h.startTick <= t && t < h.endTick);
  for (const [line, list] of byLine) {
    list.sort((a, b) => a.start - b.start);
    list.forEach((n, i) => {
      if (n.bar < fromBar || n.bar > toBar) return;
      // judge at the first moment the note sounds against the chord, and (for a note held over a change) at the change
      const h = at(n.start);
      const heldInto = harmony.find((x) => x.startTick > n.start && x.startTick < n.end && x.chord);
      const test = (hh: HarmonyEvent | undefined) => hh?.chord !== undefined && !hh.chord.tones.includes(((n.midi % 12) + 12) % 12);
      const prevN = list[i - 1] && list[i - 1]!.end === n.start ? list[i - 1] : undefined;
      const nextN = list.find((x) => x.start === n.end);
      const beat = h ? h.beat : 1;
      if (test(h) && h) {
        const stepIn = prevN ? n.midi - prevN.midi : undefined;
        const stepOut = nextN ? nextN.midi - n.midi : undefined;
        const steppedOut = stepOut !== undefined && Math.abs(stepOut) <= 2;
        let kind: NonChordKind = 'other';
        if (stepIn !== undefined && Math.abs(stepIn) <= 2 && steppedOut && Math.sign(stepIn) === Math.sign(stepOut!) && stepIn !== 0) kind = 'passing';
        else if (stepIn !== undefined && Math.abs(stepIn) <= 2 && steppedOut && Math.sign(stepIn) === -Math.sign(stepOut!) && stepIn !== 0) kind = 'neighbour';
        else if (stepIn !== undefined && Math.abs(stepIn) > 2 && steppedOut) kind = 'appoggiatura';
        out.push({ kind, part: n.part, line, midi: n.midi, bar: n.bar, beat, eventId: n.eventId, ...(nextN ? { resolvesTo: nextN.midi } : {}) });
      } else if (heldInto && test(heldInto) && n.start < heldInto.startTick) {
        const wasChordTone = h?.chord?.tones.includes(((n.midi % 12) + 12) % 12) ?? false;
        out.push({
          kind: 'suspension', part: n.part, line, midi: n.midi, bar: heldInto.bar, beat: heldInto.beat, prepared: wasChordTone, eventId: n.eventId,
          ...(nextN ? { resolvesTo: nextN.midi, resolvedDown: nextN.midi - n.midi >= -2 && nextN.midi - n.midi <= -1 } : { resolvedDown: false }),
        });
      }
    });
  }
  return out.sort((a, b) => a.bar - b.bar || a.beat - b.beat);
}

function lineFactsOf(notes: SoundingNote[], score: Score, range: AnalyseRange): LineFacts[] {
  const wanted = range.staves ? new Set(range.staves.map((s) => `${s.part}:${s.staff}`)) : undefined;
  const byLine = new Map<string, SoundingNote[]>();
  for (const n of notes) if (!wanted || wanted.has(`${n.part}:${n.staff}`)) (byLine.get(n.line) ?? byLine.set(n.line, []).get(n.line)!).push(n);
  const out: LineFacts[] = [];
  for (const [line, list] of byLine) {
    list.sort((a, b) => a.start - b.start);
    if (list.length === 0) continue;
    const mono = list.every((n, i) => i === 0 || n.start >= list[i - 1]!.end); // skip chordal voices
    if (!mono) continue;
    const leaps: LineFacts['leaps'] = [];
    let run = 1;
    let longest = 1;
    for (let i = 1; i < list.length; i++) {
      const d = Math.abs(list[i]!.midi - list[i - 1]!.midi);
      if (d >= 6 && list[i]!.start === list[i - 1]!.end) leaps.push({ bar: list[i]!.bar, from: list[i - 1]!.midi, to: list[i]!.midi, semitones: d });
      run = list[i]!.midi === list[i - 1]!.midi ? run + 1 : 1;
      longest = Math.max(longest, run);
    }
    out.push({
      part: list[0]!.part, line, low: Math.min(...list.map((n) => n.midi)), high: Math.max(...list.map((n) => n.midi)),
      degrees: list.slice(0, 12).map((n) => degreeOf(n.midi, keyAt(score, n.bar))), leaps, longestRepeat: longest,
    });
  }
  return out;
}

/** Works out the harmony, cadences, non-chord tones and the shape of each line in some bars: facts about the music from our own engine. */
export function analyse(score: Score, range: AnalyseRange): Analysis {
  const fromBar = Math.max(0, range.fromMeasure);
  const toBar = Math.min(score.measures.length - 1, range.toMeasure);
  const notes = soundingNotes(score, fromBar, toBar);
  const harmony = harmonyOf(score, notes, fromBar, toBar);
  const keys: Analysis['keys'] = [];
  for (let b = fromBar; b <= toBar; b++) {
    const k = keyAt(score, b);
    const last = keys.at(-1);
    if (!last || last.key.fifths !== k.fifths || last.key.mode !== k.mode) keys.push({ bar: b, key: k });
  }
  return { fromMeasure: fromBar, toMeasure: toBar, keys, harmony, nonChordTones: nonChordTonesOf(score, notes, harmony, fromBar, toBar), cadences: cadencesOf(harmony, notes), lines: lineFactsOf(notes, score, range) };
}

const keyName = (k: KeySignature): string => `${pcName(tonicOf(k))} ${k.mode}`;

/** Chord types the engine often gets wrong (right about 30 to 55% of the time against human analysts, docs/coverage/detector-check.md). */
const WEAK_QUALITIES = new Set(['diminished', 'diminished7', 'augmented', 'major7', 'minor7', 'half-diminished7']);

/**
 * Is this chord label one to doubt? True when another reading fits the notes nearly as well, when it is a chord type the engine is weak on, or when the lowest note does not fit the usual
 * way (not a chord note, or the seventh). Measured against human analyses: labels that pass are right about 86% of the time, the others about half the time.
 */
export function doubtfulChord(h: HarmonyEvent): boolean {
  if (!h.chord) return false;
  return (h.margin ?? 1) < 0.3 || WEAK_QUALITIES.has(h.chord.quality) || h.chord.inversion === -1 || h.chord.inversion === 3;
}

/** The analysis as compact text for a model: what comes straight from the score, and the engine's reading of the harmony, with the doubtful labels marked. */
export function analysisToPrompt(a: Analysis, partName: (id: string) => string = (id) => id): string[] {
  const where = (bar: number, beat: number) => `m${bar + 1} beat ${beat}`;
  const lines: string[] = [
    `Analysis of bars ${a.fromMeasure + 1}-${a.toMeasure + 1}, worked out by the music engine. Ranges, degrees and leaps are exact. Chords, cadences and non-chord tones are its reading: in tests an unmarked chord had the right root about 6 times in 7, one marked "?" about half the time. Where the notes disagree, trust the notes.`,
  ];
  lines.push(`Key (from the key signature; other changes of key are not detected): ${a.keys.map((k) => `${keyName(k.key)}${a.keys.length > 1 ? ` from bar ${k.bar + 1}` : ''}`).join(', ')}.`);
  const chords = a.harmony.filter((h) => h.symbol);
  const label = (h: HarmonyEvent) => {
    const doubt = doubtfulChord(h);
    const rival = doubt && h.rival ? `, or ${chordSymbol(h.rival, h.bass)}` : '';
    return `${where(h.bar, h.beat)} ${h.symbol}${doubt ? '?' : ''} (${h.roman}${h.diatonic ? '' : ', chromatic'}${rival})`;
  };
  if (chords.length > 0) lines.push(`Harmony: ${chords.map(label).join('; ')}.`);
  const chordAt = (bar: number, beat: number) => [...chords].reverse().find((h) => h.bar === bar && h.beat <= beat);
  const mark = (bar: number, beat: number) => {
    const h = chordAt(bar, beat);
    return h && doubtfulChord(h) ? ' (?)' : '';
  };
  if (a.cadences.length > 0) lines.push(`Cadences: ${a.cadences.map((c) => `${c.kind} at ${where(c.bar, c.beat)} (${c.chords})${mark(c.bar, c.beat)}`).join('; ')}.`);
  const nct = a.nonChordTones.slice(0, 8);
  if (nct.length > 0) {
    lines.push(`Non-chord tones: ${nct.map((n) => `${partName(n.part)} ${noteName(n.midi)} at ${where(n.bar, n.beat)} is ${n.kind === 'suspension' ? `a suspension${n.prepared ? '' : ' (unprepared)'}${n.resolvedDown === false ? ', not resolved down by step' : ''}` : n.kind === 'other' ? 'an unclassified non-chord tone' : `a ${n.kind} tone`}${mark(n.bar, n.beat)}`).join('; ')}.`);
  }
  for (const l of a.lines.slice(0, 4)) {
    const leaps = l.leaps.slice(0, 3).map((x) => `${noteName(x.from)} to ${noteName(x.to)} (${x.semitones} semitones, m${x.bar + 1})`);
    lines.push(`${partName(l.part)}: range ${noteName(l.low)}-${noteName(l.high)}; scale degrees ${l.degrees.join(' ')}${leaps.length ? `; leaps: ${leaps.join(', ')}` : ''}${l.longestRepeat >= 3 ? `; one note repeated ${l.longestRepeat} times` : ''}.`);
  }
  return lines;
}
