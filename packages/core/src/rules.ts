import { eventTicks, measureLength, parseVoiceKey } from './model';
import { soundOf } from './sounds';
import type { Score } from './model';
import { toMidi } from './pitch';
import type { Problem } from './validate';

/* ------------------------------------------------------------------------------------------------
 * Voice-leading rules. Deterministic checks over the lines (voices) of a score, used to check the user's writing
 * and every proposal Prof makes. Rules are data (an ID, severity and parameters), so rule sets can differ by style.
 * -------------------------------------------------------------------------------------------- */

export type RuleId = 'parallel-perfects' | 'hidden-perfects' | 'voice-range' | 'melodic-leap' | 'voice-spacing' | 'voice-crossing';

const num = (cfg: { params?: Record<string, number | boolean> | undefined }, key: string, fallback: number): number => {
  const v = cfg.params?.[key];
  return typeof v === 'number' ? v : fallback;
};
const flag = (cfg: { params?: Record<string, number | boolean> | undefined }, key: string): boolean => cfg.params?.[key] === true;

export interface RuleConfig {
  rule: RuleId;
  severity: 'error' | 'warning';
  params?: Record<string, number | boolean>;
}

export interface RuleSet {
  id: string;
  name: string;
  rules: RuleConfig[];
}

export const RULE_LABELS: Record<RuleId, { name: string; passed: string }> = {
  'parallel-perfects': { name: 'Parallel fifths and octaves', passed: 'No parallel fifths or octaves' },
  'hidden-perfects': { name: 'Hidden fifths and octaves', passed: 'No hidden fifths or octaves in the outer voices' },
  'voice-range': { name: 'Voice ranges', passed: 'Every note is within a comfortable range for its voice' },
  'melodic-leap': { name: 'Awkward leaps', passed: 'No awkward melodic leaps' },
  'voice-spacing': { name: 'Voice spacing', passed: 'Upper voices are spaced within an octave' },
  'voice-crossing': { name: 'Voice crossing', passed: 'No voices cross' },
};

export const RULE_SETS: Record<string, RuleSet> = {
  'chorale-strict': {
    id: 'chorale-strict',
    name: 'Chorale (strict)',
    rules: [
      { rule: 'parallel-perfects', severity: 'error' },
      { rule: 'hidden-perfects', severity: 'warning' },
      { rule: 'voice-range', severity: 'warning', params: { tolerance: 0 } },
      { rule: 'melodic-leap', severity: 'warning', params: { maxLeap: 12, warnTritone: true, warnSevenths: true } },
      { rule: 'voice-spacing', severity: 'warning', params: { maxGap: 12 } },
      { rule: 'voice-crossing', severity: 'error' },
    ],
  },
  'chorale-lenient': {
    id: 'chorale-lenient',
    name: 'Choral writing (lenient)',
    rules: [
      { rule: 'parallel-perfects', severity: 'warning' },
      { rule: 'voice-range', severity: 'warning', params: { tolerance: 2 } },
      { rule: 'melodic-leap', severity: 'warning', params: { maxLeap: 12, warnTritone: true, warnSevenths: false } },
      { rule: 'voice-crossing', severity: 'warning' },
    ],
  },
  free: { id: 'free', name: 'No voice-leading rules', rules: [] },
};

/** Comfortable ranges (MIDI) for the four choral voice types. */
export const VOICE_RANGES = { S: [60, 79], A: [55, 74], T: [48, 67], B: [40, 62] } as const;
export type VoiceType = keyof typeof VOICE_RANGES;
const TYPE_ORDER: VoiceType[] = ['S', 'A', 'T', 'B'];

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

interface LineNote {
  start: number;
  end: number;
  midi: number;
  eventId: string;
  bar: number;
}

interface Line {
  key: string;
  part: string;
  staffOrder: number;
  type: VoiceType | undefined;
  notes: LineNote[];
  /** Chords make a line unsuitable for two-line rules (piano, for example). */
  polyphonic: boolean;
}

export interface RuleRange {
  /** 0-based inclusive bars to report on. Motion from the bar before is considered, so a change at the start is checked against what precedes it. */
  fromMeasure: number;
  toMeasure: number;
  /** Report only problems that involve at least one of these staves. Default: all. */
  staves?: { part: string; staff: number }[];
}

const NAMES = ['unison', 'minor 2nd', 'major 2nd', 'minor 3rd', 'major 3rd', 'perfect 4th', 'tritone', 'perfect 5th', 'minor 6th', 'major 6th', 'minor 7th', 'major 7th'];
const noteName = (m: number) => ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'][((m % 12) + 12) % 12]! + (Math.floor(m / 12) - 1);

function buildLines(score: Score, fromBar: number, toBar: number): Line[] {
  const barStart: number[] = [];
  let t = 0;
  for (let i = 0; i < score.measures.length; i++) {
    barStart.push(t);
    t += measureLength(score, i);
  }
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
      if (!line) lines.set(key, (line = { key, part: v.part, staffOrder: (staffIndex.get(`${v.part}:${v.staff}`) ?? 0) * 10 + v.voice, type: voiceTypeOf(part), notes: [], polyphonic: false }));
      let offset = 0;
      for (const e of events) {
        const len = eventTicks(e);
        if (e.grace || len === 0) continue;
        if (e.pitches.length > 1) line.polyphonic = true;
        if (e.pitches.length > 0) {
          const midi = toMidi(e.pitches[0]!);
          const prev = line.notes.at(-1);
          const start = barStart[bar]! + offset;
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

/**
 * Runs a rule set over a score. Looks at motion between lines from one bar before `range.fromMeasure` to `range.toMeasure`, and reports
 * only problems whose second note falls inside the range and that involve one of `range.staves` (default: everything).
 */
export function checkRules(score: Score, ruleSet: RuleSet | RuleConfig[], range?: RuleRange): Problem[] {
  const rules = Array.isArray(ruleSet) ? ruleSet : ruleSet.rules;
  if (rules.length === 0) return [];
  const from = range?.fromMeasure ?? 0;
  const to = range?.toMeasure ?? score.measures.length - 1;
  const lines = buildLines(score, from - 1, to);
  const barStart: number[] = [];
  let acc = 0;
  for (let i = 0; i < score.measures.length; i++) {
    barStart.push(acc);
    acc += measureLength(score, i);
  }
  const lo = barStart[from] ?? 0;
  const hi = (barStart[to] ?? 0) + measureLength(score, to);
  const wanted = range?.staves ? new Set(range.staves.map((s) => s.part)) : undefined;
  const involves = (...keys: string[]) => !wanted || keys.some((k) => wanted.has(parseVoiceKey(k).part));
  const problems: Problem[] = [];
  const add = (cfg: RuleConfig, bar: number, keys: string[], message: string, eventIds: string[]) => {
    problems.push({ severity: cfg.severity, code: cfg.rule, measureId: score.measures[bar]!.id, measureNumber: bar + 1, voice: keys.join('+'), message, eventIds });
  };
  const label = (l: Line) => l.part;

  // Pairs of lines: parallel/hidden perfects, spacing, crossing.
  const pairRules = rules.filter((r) => r.rule === 'parallel-perfects' || r.rule === 'hidden-perfects' || r.rule === 'voice-spacing' || r.rule === 'voice-crossing');
  if (pairRules.length > 0) {
    const usable = lines.filter((l) => !l.polyphonic && l.notes.length > 0);
    const outer = usable.length > 1 ? [usable[0]!, usable.at(-1)!] : [];
    for (let i = 0; i < usable.length; i++) {
      for (let j = i + 1; j < usable.length; j++) {
        const upper = usable[i]!;
        const lower = usable[j]!;
        if (!involves(upper.key, lower.key)) continue;
        const ticks = [...new Set([...upper.notes, ...lower.notes].map((n) => n.start))].sort((a, b) => a - b);
        let prev: { a: LineNote; b: LineNote } | undefined;
        for (const t of ticks) {
          const a = noteAt(upper, t);
          const b = noteAt(lower, t);
          if (!a || !b) {
            prev = undefined;
            continue;
          }
          const inside = t >= lo && t < hi;
          for (const cfg of pairRules) {
            if (!inside) continue;
            if (cfg.rule === 'voice-crossing' && (upper.type !== undefined || lower.type !== undefined) && a.midi < b.midi && a.start === t) {
              // Only report at the moment the later of the two notes begins.
              add(cfg, a.bar, [upper.key, lower.key], `m${a.bar + 1} ${label(upper)}/${label(lower)}: voices cross (${noteName(a.midi)} is below ${noteName(b.midi)})`, [a.eventId, b.eventId]);
            }
            if (cfg.rule === 'voice-spacing' && upper.type && lower.type && TYPE_ORDER.indexOf(lower.type) === TYPE_ORDER.indexOf(upper.type) + 1 && lower.type !== 'B' && a.midi - b.midi > num(cfg, 'maxGap', 12) && (a.start === t || b.start === t)) {
              add(cfg, Math.max(a.bar, b.bar), [upper.key, lower.key], `m${Math.max(a.bar, b.bar) + 1} ${label(upper)}/${label(lower)}: more than an octave apart (${a.midi - b.midi} semitones)`, [a.eventId, b.eventId]);
            }
          }
          // Motion between two lines means both start a new note at this moment, straight after their previous notes (no rest between).
          if (prev && inside && a.start === t && b.start === t && prev.a.end === t && prev.b.end === t) {
            const i0 = Math.abs(prev.a.midi - prev.b.midi) % 12;
            const i1 = Math.abs(a.midi - b.midi) % 12;
            const da = Math.sign(a.midi - prev.a.midi);
            const db = Math.sign(b.midi - prev.b.midi);
            const similar = da !== 0 && da === db;
            const perfect = (i: number) => i === 0 || i === 7;
            for (const cfg of pairRules) {
              const where = `m${Math.max(a.bar, b.bar) + 1} ${label(upper)}/${label(lower)}`;
              if (cfg.rule === 'parallel-perfects' && similar && perfect(i0) && i0 === i1 && (a.midi - b.midi) % 12 === (prev.a.midi - prev.b.midi) % 12) {
                add(cfg, Math.max(a.bar, b.bar), [upper.key, lower.key], `${where}: parallel ${i1 === 7 ? 'fifths' : 'octaves'} (${noteName(prev.a.midi)}-${noteName(prev.b.midi)} to ${noteName(a.midi)}-${noteName(b.midi)})`, [prev.a.eventId, prev.b.eventId, a.eventId, b.eventId]);
              }
              if (cfg.rule === 'hidden-perfects' && similar && perfect(i1) && !perfect(i0) && outer.includes(upper) && outer.includes(lower) && Math.abs(a.midi - prev.a.midi) > 2) {
                add(cfg, Math.max(a.bar, b.bar), [upper.key, lower.key], `${where}: hidden ${i1 === 7 ? 'fifth' : 'octave'} in the outer voices (both move the same way into ${NAMES[i1]})`, [a.eventId, b.eventId]);
              }
            }
          }
          prev = { a, b };
        }
      }
    }
  }

  // Single-line rules: range and leaps.
  for (const line of lines) {
    if (!involves(line.key)) continue;
    for (const cfg of rules) {
      if (cfg.rule === 'voice-range' && line.type) {
        const [lowLimit, highLimit] = VOICE_RANGES[line.type];
        const tol = num(cfg, 'tolerance', 0);
        for (const n of line.notes) {
          if (n.start < lo || n.start >= hi) continue;
          if (n.midi < lowLimit - tol || n.midi > highLimit + tol) {
            add(cfg, n.bar, [line.key], `m${n.bar + 1} ${label(line)}: ${noteName(n.midi)} is outside the usual ${line.type} range (${noteName(lowLimit)}-${noteName(highLimit)})`, [n.eventId]);
          }
        }
      }
      if (cfg.rule === 'melodic-leap' && !line.polyphonic) {
        const max = num(cfg, 'maxLeap', 12);
        for (let k = 1; k < line.notes.length; k++) {
          const p = line.notes[k - 1]!;
          const n = line.notes[k]!;
          if (n.start < lo || n.start >= hi) continue;
          const leap = Math.abs(n.midi - p.midi);
          let why: string | undefined;
          if (leap > max) why = `a leap of ${leap} semitones is larger than an octave`;
          else if (leap === 6 && flag(cfg, 'warnTritone')) why = `a tritone leap (${noteName(p.midi)} to ${noteName(n.midi)}) is awkward to sing and hear`;
          else if ((leap === 10 || leap === 11) && flag(cfg, 'warnSevenths')) why = `a leap of a seventh (${noteName(p.midi)} to ${noteName(n.midi)}) is awkward`;
          if (why) add(cfg, n.bar, [line.key], `m${n.bar + 1} ${label(line)}: ${why}`, [p.eventId, n.eventId]);
        }
      }
    }
  }
  // Stable order: by bar, then message.
  return problems.sort((a, b) => a.measureNumber - b.measureNumber || a.message.localeCompare(b.message));
}

/** One line per rule in the set saying whether it passed or what it found, for showing next to a proposal. */
export interface RuleReport {
  rule: RuleId;
  label: string;
  status: 'pass' | 'warning' | 'error';
  messages: string[];
}

export function reportRules(ruleSet: RuleSet, problems: Problem[]): RuleReport[] {
  return ruleSet.rules.map((cfg) => {
    const mine = problems.filter((p) => p.code === cfg.rule);
    return {
      rule: cfg.rule,
      label: mine.length === 0 ? RULE_LABELS[cfg.rule].passed : RULE_LABELS[cfg.rule].name,
      status: mine.length === 0 ? 'pass' : cfg.severity,
      messages: mine.map((p) => p.message),
    };
  });
}
