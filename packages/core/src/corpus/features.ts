import type { EventPiece, NoteEvent } from './events';

/** Measurements of how a piece is built, in shares and rates so pieces of different lengths compare. These are the facts a gap analysis looks at. */
export interface PieceFeatures {
  bars: number;
  voiceParts: number;
  /** Share of bars that contain a tuplet note. */
  tupletBars: number;
  /** Share of attacks (new notes, ties and grace notes left out) that are in a tuplet. */
  tupletAttacks: number;
  /** Shares of attacks by length: a half note or longer, a quarter, an eighth, shorter than an eighth. */
  valueShare: { long: number; quarter: number; eighth: number; short: number };
  /** Share of attacks that are dotted. */
  dotted: number;
  /** Share of attacks that start off the beat (between beats). */
  offBeat: number;
  /** Share of bars where something is tied across the barline. */
  tiedOverBar: number;
  /** For pieces with a keyboard and a singer: share of the keyboard's attack times that no singer attacks at (1 = the keyboard never moves with the voice). */
  keysIndependence: number | undefined;
  /** Keyboard attacks per quarter-note beat. */
  keysDensity: number | undefined;
  /** Share of keyboard bars that are mostly single notes moving in groups (broken chords and figures) rather than chords struck together. */
  keysBroken: number | undefined;
  /** Share of keyboard bars where the same pitches are struck again and again as chords. */
  keysRepeatedChords: number | undefined;
  /** Distinct note lengths per voice part, averaged (how varied the rhythm of the singing is). */
  voiceRhythmVariety: number | undefined;
  /** Of the moments where three or more voice parts sound, the share where nearly all of them start a note together (1 = block chords). */
  voiceLockstep: number | undefined;
  /** How unevenly busy the voice parts are (spread of attack counts over their mean; 0 = every part equally busy). */
  voiceSpread: number | undefined;
}

const attacksOf = (es: NoteEvent[]) => es.filter((e) => e.pitches.length > 0 && !e.tiedFromPrev && !e.grace);
const share = (n: number, d: number) => (d === 0 ? 0 : n / d);
const mean = (xs: number[]) => (xs.length === 0 ? undefined : xs.reduce((a, b) => a + b, 0) / xs.length);

export function pieceFeatures(piece: EventPiece): PieceFeatures {
  const all = attacksOf(piece.events);
  const bars = piece.barLengths.length;
  const beat = 960;
  const tupletBars = new Set(all.filter((e) => e.tuplet).map((e) => e.bar)).size;
  const tiedBars = new Set(piece.events.filter((e) => e.tiedFromPrev && e.start === piece.barStarts[e.bar]).map((e) => e.bar)).size;
  const valueShare = {
    long: share(all.filter((e) => e.dur >= 1900).length, all.length),
    quarter: share(all.filter((e) => e.dur >= 900 && e.dur < 1900).length, all.length),
    eighth: share(all.filter((e) => e.dur >= 440 && e.dur < 900).length, all.length),
    short: share(all.filter((e) => e.dur < 440).length, all.length),
  };
  const voices = attacksOf(piece.events.filter((e) => e.role === 'voice'));
  const keys = attacksOf(piece.events.filter((e) => e.role === 'keys'));
  const voiceTimes = new Set(voices.map((e) => e.start));
  const keysTimes = [...new Set(keys.map((e) => e.start))];
  const keyBars = new Map<number, NoteEvent[]>();
  for (const e of keys) keyBars.set(e.bar, [...(keyBars.get(e.bar) ?? []), e]);
  let broken = 0;
  let repeated = 0;
  for (const es of keyBars.values()) {
    const singles = es.filter((e) => e.pitches.length === 1).length;
    const distinctPitches = new Set(es.flatMap((e) => e.pitches)).size;
    if (es.length >= 4 && singles / es.length >= 0.7 && distinctPitches >= 3) broken++;
    const chordSets = es.filter((e) => e.pitches.length >= 2).map((e) => e.pitches.join(','));
    if (chordSets.length >= 3 && new Set(chordSets).size <= Math.ceil(chordSets.length / 2)) repeated++;
  }
  const voiceParts = [...new Set(piece.events.filter((e) => e.role === 'voice').map((e) => e.part))];
  const variety = mean(voiceParts.map((p) => new Set(attacksOf(piece.events.filter((e) => e.role === 'voice' && e.part === p)).map((e) => Math.round(e.dur / 30))).size));
  let lockstep: number | undefined;
  let spread: number | undefined;
  if (voiceParts.length >= 3) {
    const times = [...new Set(voices.map((e) => e.start))].sort((a, b) => a - b);
    const sounding = piece.events.filter((e) => e.role === 'voice' && e.pitches.length > 0 && !e.grace);
    let counted = 0;
    let locked = 0;
    for (const t of times) {
      const active = new Set(sounding.filter((e) => e.start <= t && t < e.start + e.dur).map((e) => e.part));
      const starting = new Set(voices.filter((e) => e.start === t).map((e) => e.part));
      if (active.size >= 3) { counted++; if (starting.size / active.size >= 0.8) locked++; }
    }
    lockstep = counted === 0 ? undefined : locked / counted;
    const counts = voiceParts.map((p) => voices.filter((e) => e.part === p).length);
    const m = counts.reduce((a, b) => a + b, 0) / counts.length;
    spread = m === 0 ? undefined : Math.sqrt(counts.reduce((a, b) => a + (b - m) ** 2, 0) / counts.length) / m;
  }
  const totalKeyBeats = piece.barLengths.reduce((a, b) => a + b, 0) / beat;
  const hasPair = keys.length > 0 && voices.length > 0;
  return {
    bars,
    voiceParts: voiceParts.length,
    tupletBars: share(tupletBars, bars),
    tupletAttacks: share(all.filter((e) => e.tuplet).length, all.length),
    valueShare,
    dotted: share(all.filter((e) => e.dots > 0).length, all.length),
    offBeat: share(all.filter((e) => e.start % beat !== 0).length, all.length),
    tiedOverBar: share(tiedBars, bars),
    keysIndependence: hasPair ? share(keysTimes.filter((t) => !voiceTimes.has(t)).length, keysTimes.length) : undefined,
    keysDensity: keys.length > 0 ? keys.length / Math.max(1, totalKeyBeats) : undefined,
    keysBroken: keyBars.size > 0 ? broken / keyBars.size : undefined,
    keysRepeatedChords: keyBars.size > 0 ? repeated / keyBars.size : undefined,
    voiceRhythmVariety: variety,
    voiceLockstep: lockstep,
    voiceSpread: spread,
  };
}

/** The average of each feature over many pieces (pieces where a feature does not apply are left out of that feature's average). */
export function averageFeatures(list: PieceFeatures[]): Record<string, number> {
  const out: Record<string, number> = {};
  const flat = (f: PieceFeatures): Record<string, number | undefined> => ({
    tupletBars: f.tupletBars, tupletAttacks: f.tupletAttacks, long: f.valueShare.long, quarter: f.valueShare.quarter, eighth: f.valueShare.eighth, short: f.valueShare.short,
    dotted: f.dotted, offBeat: f.offBeat, tiedOverBar: f.tiedOverBar, keysIndependence: f.keysIndependence, keysDensity: f.keysDensity, keysBroken: f.keysBroken,
    keysRepeatedChords: f.keysRepeatedChords, voiceRhythmVariety: f.voiceRhythmVariety, voiceLockstep: f.voiceLockstep, voiceSpread: f.voiceSpread,
  });
  const keys = Object.keys(flat(list[0]!));
  for (const k of keys) {
    const vals = list.map((f) => flat(f)[k]).filter((v): v is number => v !== undefined);
    if (vals.length > 0) out[k] = vals.reduce((a, b) => a + b, 0) / vals.length;
  }
  return out;
}
