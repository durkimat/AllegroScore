import { eventTicks, measureLength, parseVoiceKey } from '../model';
import type { Score } from '../model';
import { toMidi } from '../pitch';
import { soundOf } from '../sounds';
import type { Problem } from '../validate';
import type { Line, LineNote, LinePair, Moment, RuleConfig, RuleContext, RuleRange, Severity, VoiceType } from './types';

/** Comfortable ranges (MIDI) for the four choral voice types. */
export const VOICE_RANGES: Record<VoiceType, readonly [number, number]> = { S: [60, 79], A: [55, 74], T: [48, 67], B: [40, 62] };
export const TYPE_ORDER: VoiceType[] = ['S', 'A', 'T', 'B'];

/** Which choral voice a part is, from its name; undefined for instruments and anything unclear. */
export function voiceTypeOf(part: { name: string; sound?: string | undefined }): VoiceType | undefined {
  const sound = soundOf({ name: part.name, ...(part.sound ? { sound: part.sound } : {}) });
  if (sound !== 'choir' && sound !== 'voice') return undefined;
  const n = part.name.toLowerCase();
  if (/sopran|treble/.test(n)) return 'S';
  if (/\balto|contralto|\balt\b/.test(n)) return 'A';
  if (/tenor/.test(n)) return 'T';
  if (/\bbass|baritone|\bbas\b/.test(n)) return 'B';
  return undefined;
}

const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export const noteName = (m: number): string => NOTE_NAMES[((m % 12) + 12) % 12]! + (Math.floor(m / 12) - 1);

/** Start tick of every bar, and the total length. */
export function barStarts(score: Score): { starts: number[]; total: number } {
  const starts: number[] = [];
  let t = 0;
  for (let i = 0; i < score.measures.length; i++) {
    starts.push(t);
    t += measureLength(score, i);
  }
  return { starts, total: t };
}

function buildLines(score: Score, fromBar: number, toBar: number, starts: number[]): Line[] {
  const lines = new Map<string, Line>();
  const lastTied = new Map<string, boolean>();
  const staffIndex = new Map<string, number>();
  let order = 0;
  for (const p of score.parts) for (let s = 0; s < p.staves.length; s++) staffIndex.set(`${p.id}:${s}`, order++);
  const partOf = new Map(score.parts.map((p) => [p.id, p]));
  for (let bar = Math.max(0, fromBar); bar <= Math.min(score.measures.length - 1, toBar); bar++) {
    for (const [key, events] of Object.entries(score.measures[bar]!.voices)) {
      const v = parseVoiceKey(key);
      const part = partOf.get(v.part);
      if (!part) continue;
      let line = lines.get(key);
      if (!line) lines.set(key, (line = { key, part: v.part, staffOrder: (staffIndex.get(`${v.part}:${v.staff}`) ?? 0) * 10 + v.voice, type: voiceTypeOf(part), vocal: ['choir', 'voice'].includes(soundOf({ name: part.name, ...(part.sound ? { sound: part.sound } : {}) })), notes: [], polyphonic: false }));
      let offset = 0;
      for (const e of events) {
        const len = eventTicks(e);
        if (e.grace || len === 0) continue;
        if (e.pitches.length > 1) line.polyphonic = true;
        if (e.pitches.length > 0) {
          const midi = toMidi(e.pitches[0]!);
          const prev = line.notes.at(-1);
          const start = starts[bar]! + offset;
          // A tied continuation extends the previous note instead of being a new one.
          if (prev && prev.midi === midi && prev.end === start && lastTied.get(key)) prev.end = start + len;
          else line.notes.push({ start, end: start + len, midi, eventId: e.id, bar });
        }
        lastTied.set(key, e.tieToNext);
        offset += len;
      }
    }
  }
  return [...lines.values()].sort((a, b) => a.staffOrder - b.staffOrder);
}

const noteAt = (line: Line, tick: number): LineNote | undefined => line.notes.find((n) => n.start <= tick && tick < n.end);

function buildPair(upper: Line, lower: Line): LinePair {
  const ticks = [...new Set([...upper.notes, ...lower.notes].map((n) => n.start))].sort((a, b) => a - b);
  const moments: Moment[] = ticks.map((t) => ({ t, a: noteAt(upper, t), b: noteAt(lower, t) }));
  const motions: LinePair['motions'] = [];
  let prev: { a: LineNote; b: LineNote } | undefined;
  for (const m of moments) {
    if (!m.a || !m.b) {
      prev = undefined;
      continue;
    }
    // Motion means both lines start a new note at this moment, straight after their previous notes (no rest between).
    if (prev && m.a.start === m.t && m.b.start === m.t && prev.a.end === m.t && prev.b.end === m.t) motions.push({ prev, cur: { a: m.a, b: m.b }, t: m.t });
    prev = { a: m.a, b: m.b };
  }
  return { upper, lower, moments, motions };
}

/** Builds the shared context for one check run. Bars from one before `range.fromMeasure` are read so a change at the start is judged against what precedes it. */
export function createContext(score: Score, range: RuleRange | undefined, sink: Problem[]): RuleContext {
  const from = range?.fromMeasure ?? 0;
  const to = range?.toMeasure ?? score.measures.length - 1;
  const { starts } = barStarts(score);
  const lines = buildLines(score, from - 1, to, starts);
  const lo = starts[from] ?? 0;
  const hi = (starts[to] ?? 0) + measureLength(score, to);
  const wanted = range?.staves ? new Set(range.staves.map((s) => s.part)) : undefined;
  const involves = (...keys: string[]) => !wanted || keys.some((k) => wanted.has(parseVoiceKey(k).part));
  const usable = lines.filter((l) => !l.polyphonic && l.notes.length > 0);
  // With two or more sung parts, "the outer voices" are the highest and lowest of those: a piano part doubles and supports the voices.
  const sung = usable.filter((l) => l.vocal);
  const outerSet = sung.length >= 2 ? sung : usable;
  const outer = outerSet.length > 1 ? [outerSet[0]!, outerSet.at(-1)!] : [];
  // Two lines are compared only if they are independent: not the two staves of one instrument (a piano's hands, an organ's manuals), and not a sung
  // part against an instrument (an accompaniment doubles the voices on purpose).
  const independent = (a: Line, b: Line) => !(a.part === b.part && !a.vocal) && a.vocal === b.vocal;
  let pairs: LinePair[] | undefined;
  return {
    score, lines, lo, hi, usable, outer, involves,
    pairs() {
      if (!pairs) {
        pairs = [];
        for (let i = 0; i < usable.length; i++) for (let j = i + 1; j < usable.length; j++) if (independent(usable[i]!, usable[j]!) && involves(usable[i]!.key, usable[j]!.key)) pairs.push(buildPair(usable[i]!, usable[j]!));
      }
      return pairs;
    },
    report(cfg: RuleConfig, bar: number, keys: string[], message: string, eventIds: string[], severity?: Severity) {
      sink.push({ severity: severity ?? cfg.severity, code: cfg.rule, measureId: score.measures[bar]!.id, measureNumber: bar + 1, voice: keys.join('+'), message, eventIds });
    },
  };
}
