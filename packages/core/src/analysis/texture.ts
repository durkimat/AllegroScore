import { eventTicks, parseVoiceKey } from '../model';
import type { Score } from '../model';
import { toMidi } from '../pitch';
import { eventsFromScore } from '../corpus/fromScore';
import { soundOf } from '../sounds';
import { rhythmFacts } from './rhythm';

/**
 * Advice about texture, from the engine alone (no model): are the voices all moving together, all busy at once, all holding long notes, or is the piano only doubling the voices, or repeating one broken-chord pattern bar after bar? These are
 * observations, not errors: block chords are right for a chorale and wrong for a piece that should sound like independent singers, so each note says what it saw and what could change,
 * and the composer can mark it "intended". The measures are in `rhythmFacts`; the library entries named in each note say how to change it.
 */
export interface TextureNote {
  /** Stable for the same finding in the same bars, so a composer's "I meant this" can be remembered. */
  id: string;
  kind: 'lockstep' | 'all-busy' | 'all-static' | 'piano-doubles' | 'same-figure';
  /** 0-based bars, inclusive. */
  fromBar: number;
  toBar: number;
  /** What was seen, in plain words, ending with what to do if it is unwanted. */
  message: string;
  /** Library entries that describe how to change it. */
  techniques: string[];
  /** The parts involved. */
  parts: string[];
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** Bars in a row of one broken-chord pattern before it is worth mentioning. */
const SAME_FIGURE_BARS = 8;

/** One bar of a broken chord: its rhythm, and whether the line goes up, down or stays between each note and the next. */
interface Figure { rhythm: string; shape: number[] }
/** The same pattern: the same rhythm and nearly the same shape (a chord change may turn one corner). */
const sameFigure = (a: Figure, b: Figure) => a.rhythm === b.rhythm && a.shape.filter((d, i) => d === b.shape[i]).length >= a.shape.length * 0.85;

/** One hand's bar if it is a broken chord (several notes, mostly moving by leap), else undefined. */
function figureIn(score: Score, bar: number, part: string, staff: number): Figure | undefined {
  for (const [key, events] of Object.entries(score.measures[bar]!.voices)) {
    const v = parseVoiceKey(key);
    if (v.part !== part || v.staff !== staff) continue;
    let at = 0;
    const onsets: string[] = [];
    const lows: number[] = [];
    for (const e of events) {
      const len = eventTicks(e);
      if (e.grace || len === 0) continue;
      if (e.pitches.length > 0) {
        onsets.push(`${at}:${len}`);
        lows.push(Math.min(...e.pitches.map(toMidi)));
      }
      at += len;
    }
    const steps = lows.slice(1).map((m, i) => Math.abs(m - lows[i]!));
    if (onsets.length >= 4 && steps.filter((d) => d >= 3).length > steps.length / 2) return { rhythm: onsets.join(), shape: lows.slice(1).map((m, i) => Math.sign(m - lows[i]!)) };
  }
  return undefined;
}

/** Stretches where a piano hand repeats one broken-chord pattern without a break. */
function sameFigures(score: Score, from: number, to: number): TextureNote[] {
  const out: TextureNote[] = [];
  for (const part of score.parts.filter((p) => soundOf(p) === 'piano')) {
    part.staves.forEach((_, staff) => {
      let start = from;
      let figure = figureIn(score, from, part.id, staff);
      for (let b = from + 1; b <= to + 1; b++) {
        const next = b <= to ? figureIn(score, b, part.id, staff) : undefined;
        // compared with the first bar of the stretch, so a pattern that slowly turns into another one ends it
        if (next && figure && sameFigure(figure, next)) continue;
        if (figure !== undefined && b - start >= SAME_FIGURE_BARS) {
          const hand = part.staves.length === 2 ? `${staff === 0 ? 'right' : 'left'} hand` : 'part';
          out.push({ id: '', kind: 'same-figure', fromBar: start, toBar: b - 1, parts: [part.id], techniques: ['texture.change-of-texture', 'texture.piano-independent-role', 'texture.piano-bass-patterns'],
            message: `The piano's ${hand} keeps the same broken-chord pattern for ${b - start} bars. A pattern can carry a piece, but this long without a change may tire the ear: change its shape at a phrase end, let it pause, or pass it to the other hand.` });
        }
        start = b;
        figure = next;
      }
    });
  }
  return out;
}

/** Texture notes for the bars (all bars by default), looking at two-bar windows and joining neighbours that say the same thing. */
export function textureNotes(score: Score, range?: { fromMeasure: number; toMeasure: number }): TextureNote[] {
  const from = Math.max(0, range?.fromMeasure ?? 0);
  const to = Math.min(score.measures.length - 1, range?.toMeasure ?? score.measures.length - 1);
  const events = eventsFromScore(score).events;
  const sung = score.parts.filter((p) => soundOf(p) !== 'piano');
  const hasPiano = score.parts.some((p) => soundOf(p) === 'piano');
  const windows: { from: number; to: number; notes: Omit<TextureNote, 'id' | 'fromBar' | 'toBar'>[] }[] = [];
  for (let b = from; b <= to; b += 2) {
    const wTo = Math.min(to, b + 1);
    const f = rhythmFacts(score, { fromMeasure: b, toMeasure: wTo });
    const notes: Omit<TextureNote, 'id' | 'fromBar' | 'toBar'>[] = [];
    const attacks = f.perPart.reduce((a, p) => a + p.attacks, 0);
    if (f.parts.length >= 3 && attacks >= f.parts.length * 2) {
      if (f.lockstep >= 0.85) {
        notes.push({ kind: 'lockstep', parts: f.parts, techniques: ['texture.rhythmic-independence', 'rhythm.layering', 'rhythm.offbeat-entries'],
          message: `The voices start almost every note together (${pct(f.lockstep)} of the moments where three or more sing), so it sounds like block chords. Fine for a chorale or when you mean it; if not, give each voice its own rhythm so they take turns to move and hold.` });
      }
      const busy = f.perBar.every((pb) => f.parts.every((p) => (pb.attacks[p] ?? 0) >= 8));
      if (busy) {
        notes.push({ kind: 'all-busy', parts: f.parts, techniques: ['rhythm.single-voice-decoration', 'rhythm.rests-and-silence', 'rhythm.layering'],
          message: 'Every voice is moving in quick notes at once. When everything is busy nothing stands out: let one or two voices carry the quick notes while the others hold or rest.' });
      }
      if (f.longShare >= 0.9 && f.lockstep < 0.85) {
        notes.push({ kind: 'all-static', parts: f.parts, techniques: ['rhythm.single-voice-decoration', 'rhythm.dotted-rhythms', 'rhythm.triplets'],
          message: `Nearly every note (${pct(f.longShare)}) is a half note or longer, so the rhythm barely moves. Give one voice quicker notes, or add a dotted or triplet figure.` });
      }
    }
    if (hasPiano && sung.length > 0) {
      const inWin = events.filter((e) => e.bar >= b && e.bar <= wTo && e.pitches.length > 0 && !e.tiedFromPrev && !e.grace);
      const voiceTimes = new Set(inWin.filter((e) => e.role === 'voice').map((e) => e.start));
      const keys = [...new Set(inWin.filter((e) => e.role === 'keys').map((e) => e.start))];
      if (keys.length >= 4 && voiceTimes.size >= 4) {
        const independent = keys.filter((t) => !voiceTimes.has(t)).length / keys.length;
        if (independent < 0.2) {
          notes.push({ kind: 'piano-doubles', parts: score.parts.filter((p) => soundOf(p) === 'piano').map((p) => p.id), techniques: ['texture.piano-independent-role', 'texture.piano-triplet-accompaniment', 'texture.piano-arpeggiated-accompaniment'],
            message: `The piano starts its notes almost only when the voices do (${pct(1 - independent)} of the time). It could do its own job: fill the gaps in the voices, play a flowing pattern under them, or answer them.` });
        }
      }
    }
    windows.push({ from: b, to: wTo, notes });
  }
  // join neighbouring windows with the same finding
  const out: TextureNote[] = [];
  for (const w of windows) {
    for (const n of w.notes) {
      const prev = [...out].reverse().find((x) => x.kind === n.kind);
      if (prev && prev.toBar + 1 >= w.from) prev.toBar = w.to;
      else out.push({ ...n, id: '', fromBar: w.from, toBar: w.to });
    }
  }
  if (to >= from) out.push(...sameFigures(score, from, to));
  for (const n of out) n.id = `${n.kind}:${n.fromBar}-${n.toBar}`;
  return out.sort((a, b) => a.fromBar - b.fromBar || a.kind.localeCompare(b.kind));
}

/** The attacks of each part over some bars, and the moments where nearly every sounding part starts together: the data for a rhythm map. */
export interface RhythmMap {
  /** Ticks from the first bar of the range (960 to a quarter note). */
  length: number;
  bars: { bar: number; start: number }[];
  rows: { part: string; name: string; attacks: { start: number; dur: number }[] }[];
  /** Start times where three or more parts sound and at least 80% of them start together. */
  together: number[];
}

export function rhythmMap(score: Score, range: { fromMeasure: number; toMeasure: number }): RhythmMap {
  const piece = eventsFromScore(score);
  const from = Math.max(0, range.fromMeasure);
  const to = Math.min(score.measures.length - 1, range.toMeasure);
  const origin = piece.barStarts[from] ?? 0;
  const end = (piece.barStarts[to] ?? 0) + (piece.barLengths[to] ?? 0);
  const evs = piece.events.filter((e) => e.bar >= from && e.bar <= to && e.pitches.length > 0 && !e.tiedFromPrev && !e.grace);
  const rows = score.parts.map((p) => ({ part: p.id, name: p.name, attacks: evs.filter((e) => e.part === p.id).map((e) => ({ start: e.start - origin, dur: e.dur })).sort((a, b) => a.start - b.start) }));
  const times = [...new Set(evs.map((e) => e.start))].sort((a, b) => a - b);
  const together: number[] = [];
  for (const t of times) {
    const sounding = new Set(piece.events.filter((e) => e.pitches.length > 0 && !e.grace && e.start <= t && t < e.start + e.dur).map((e) => e.part));
    const starting = new Set(evs.filter((e) => e.start === t).map((e) => e.part));
    if (sounding.size >= 3 && starting.size / sounding.size >= 0.8) together.push(t - origin);
  }
  return { length: end - origin, bars: Array.from({ length: to - from + 1 }, (_, i) => ({ bar: from + i, start: (piece.barStarts[from + i] ?? 0) - origin })), rows, together };
}
