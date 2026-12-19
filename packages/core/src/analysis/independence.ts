import { eventTicks, measureLength } from '../model';
import type { Score } from '../model';
import { soundOf } from '../sounds';

/**
 * How independent the parts are, in two measures that stood out when a composer found machine-written arrangements "plodding" (2026-11-26):
 * lower sung parts that only move when the tune moves, and bars that repeat the rhythm of the bar before. Measured on the notes alone.
 */
export interface IndependenceFacts {
  /** The sung parts, top first; the first is read as the tune. */
  sungParts: string[];
  /** Notes started by the lower sung parts, and the share of them that start while the tune is holding a note (counterpoint moves; block chords do not). */
  lowerNotes: number;
  movesUnderHeldTune: number | undefined;
  /** Pairs of neighbouring bars in which a lower sung part sings in both, the share with the identical rhythm, and the longest run of identical bars. */
  lowerBarPairs: number;
  lowerBarRepeats: number | undefined;
  lowerLongestRun: number;
  /** The same for the piano parts. */
  pianoBarPairs: number;
  pianoBarRepeats: number | undefined;
  pianoLongestRun: number;
}

/**
 * Measured on real music, for comparison only (statistics from public data, nothing kept): 30 four-part Bach chorales (music21 corpus), lower voices against the
 * soprano, quartiles; and the piano parts of 169 songs for voice and piano (OpenScore Lieder), quartiles. One style and one period: a direction, not a target.
 */
export const INDEPENDENCE_REFERENCE = {
  bachMovesUnderHeldTune: [0.23, 0.27, 0.32],
  bachLowerBarRepeats: [0.02, 0.04, 0.1],
  songPianoBarRepeats: [0.31, 0.53, 0.69],
  songPianoLongestRunMedian: 9,
} as const;

const MIN_NOTES = 8;
const MIN_PAIRS = 4;

interface VoiceBars { key: string; part: string; bars: { rhythm: string; length: number }[]; onsets: { t: number; end: number }[] }

function readVoice(score: Score, key: string, from: number, to: number, starts: number[]): VoiceBars {
  const bars: VoiceBars['bars'] = [];
  const onsets: VoiceBars['onsets'] = [];
  for (let b = from; b <= to; b++) {
    let t = 0;
    const rhythm: string[] = [];
    for (const e of score.measures[b]!.voices[key] ?? []) {
      if (e.grace) continue;
      const len = eventTicks(e);
      if (e.pitches.length > 0) {
        rhythm.push(`${t}:${len}`);
        onsets.push({ t: starts[b]! + t, end: starts[b]! + t + len });
      }
      t += len;
    }
    bars.push({ rhythm: rhythm.join(' '), length: measureLength(score, b) });
  }
  return { key, part: key.split(':')[0]!, bars, onsets };
}

function repeats(voices: VoiceBars[]): { pairs: number; share: number | undefined; run: number } {
  let pairs = 0;
  let same = 0;
  let longest = 1;
  for (const v of voices) {
    let run = 1;
    for (let b = 1; b < v.bars.length; b++) {
      const a = v.bars[b - 1]!;
      const c = v.bars[b]!;
      if (!a.rhythm || !c.rhythm || a.length !== c.length) { run = 1; continue; }
      pairs++;
      if (a.rhythm === c.rhythm) { same++; run++; longest = Math.max(longest, run); } else run = 1;
    }
  }
  return { pairs, share: pairs >= MIN_PAIRS ? same / pairs : undefined, run: longest };
}

export function independenceFacts(score: Score, range: { fromMeasure: number; toMeasure: number }): IndependenceFacts {
  const from = Math.max(0, range.fromMeasure);
  const to = Math.min(score.measures.length - 1, range.toMeasure);
  const starts: number[] = [];
  for (let b = 0, t = 0; b < score.measures.length; b++) { starts.push(t); t += measureLength(score, b); }
  const keys = [...new Set(score.measures.slice(from, to + 1).flatMap((m) => Object.keys(m.voices)))];
  const isPiano = (key: string) => { const p = score.parts.find((x) => x.id === key.split(':')[0]); return p ? soundOf(p) === 'piano' : false; };
  const order = (key: string) => score.parts.findIndex((p) => p.id === key.split(':')[0]);
  const sung = keys.filter((k) => !isPiano(k)).sort((a, b) => order(a) - order(b) || a.localeCompare(b));
  const piano = keys.filter(isPiano);
  const voices = sung.map((k) => readVoice(score, k, from, to, starts));
  const tune = voices[0];
  const lower = voices.slice(1);
  const under = lower.flatMap((v) => v.onsets);
  const against = tune ? under.filter((n) => tune.onsets.some((m) => m.t < n.t && n.t < m.end)).length : 0;
  const lowerRep = repeats(lower);
  const pianoRep = repeats(piano.map((k) => readVoice(score, k, from, to, starts)));
  return {
    sungParts: [...new Set(sung.map((k) => k.split(':')[0]!))],
    lowerNotes: under.length,
    movesUnderHeldTune: tune && under.length >= MIN_NOTES ? against / under.length : undefined,
    lowerBarPairs: lowerRep.pairs,
    lowerBarRepeats: lowerRep.share,
    lowerLongestRun: lowerRep.run,
    pianoBarPairs: pianoRep.pairs,
    pianoBarRepeats: pianoRep.share,
    pianoLongestRun: pianoRep.run,
  };
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const ref = (q: readonly number[]) => `${pct(q[0]!)} to ${pct(q[2]!)}`;

/** The facts as plain lines, with the reference figures, and a note where the music looks plodding by them. Empty lines are left out when a figure cannot be measured. */
export function independenceNotes(f: IndependenceFacts): string[] {
  const out: string[] = [];
  if (f.movesUnderHeldTune !== undefined) {
    const low = f.movesUnderHeldTune < INDEPENDENCE_REFERENCE.bachMovesUnderHeldTune[0] / 2;
    out.push(`Lower sung parts start ${pct(f.movesUnderHeldTune)} of their notes while the tune holds a note (Bach chorales: ${ref(INDEPENDENCE_REFERENCE.bachMovesUnderHeldTune)}).${low ? ' They mostly move only when the tune moves: little counterpoint.' : ''}`);
  }
  if (f.lowerBarRepeats !== undefined) {
    const high = f.lowerBarRepeats > INDEPENDENCE_REFERENCE.bachLowerBarRepeats[2] * 2;
    out.push(`${pct(f.lowerBarRepeats)} of neighbouring bars in the lower sung parts repeat the rhythm of the bar before, longest run ${f.lowerLongestRun} bars (Bach chorales: ${ref(INDEPENDENCE_REFERENCE.bachLowerBarRepeats)}).${high ? ' The rhythm repeats more than in Bach chorales.' : ''}`);
  }
  if (f.pianoBarRepeats !== undefined) {
    const high = f.pianoBarRepeats > INDEPENDENCE_REFERENCE.songPianoBarRepeats[2];
    out.push(`${pct(f.pianoBarRepeats)} of neighbouring piano bars repeat the rhythm of the bar before, longest run ${f.pianoLongestRun} bars (piano parts of songs: ${ref(INDEPENDENCE_REFERENCE.songPianoBarRepeats)}).${high ? ' The piano figure hardly changes.' : ''}`);
  }
  if (out.length === 0) out.push('Too few notes or bars here to measure how independent the parts are.');
  return out;
}
