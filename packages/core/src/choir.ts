import { arrangeForInstruments } from './arrange';
import type { ArrangeLine, ArrangeLineReport } from './arrange';
import { applyCommand } from './commands';
import type { IdGenerator } from './ids';
import { harmonise } from './harmonise';
import type { ChosenChord } from './harmonise';
import { eventTicks, parseVoiceKey } from './model';
import type { Part, Score, ScoreEvent } from './model';
import { applyNotation } from './notation/apply';
import { toMidi } from './pitch';
import { addPartFromPreset } from './presets';
import { DEFAULT_RULE_SETTINGS } from './rules';
import { checkScoreRules } from './rules/segments';
import type { StaffRef } from './selection';

/**
 * Recipes for turning other music into music for a choir. They do the mechanical part and say what they did; the musical choices (which words, whether the
 * key suits the singers, what to leave out) stay with the composer, Prof or the assistant.
 */

const VOICES = ['soprano', 'alto', 'tenor', 'bass'] as const;

/** The musical lines of a stretch of a score: one per staff that plays notes, with the middle pitch of what it plays (top voice of each staff only). */
export function linesIn(score: Score, fromMeasure: number, toMeasure: number): { from: StaffRef; part: Part; median: number; notes: number }[] {
  const out: { from: StaffRef; part: Part; median: number; notes: number }[] = [];
  for (const part of score.parts) {
    part.staves.forEach((_, staff) => {
      const midis: number[] = [];
      for (let b = fromMeasure; b <= toMeasure; b++) {
        for (const [key, events] of Object.entries(score.measures[b]?.voices ?? {})) {
          const v = parseVoiceKey(key);
          if (v.part !== part.id || v.staff !== staff || v.voice !== 1) continue;
          for (const e of events) if (e.pitches.length) midis.push(Math.max(...e.pitches.map(toMidi)));
        }
      }
      if (midis.length === 0) return;
      midis.sort((a, b) => a - b);
      out.push({ from: { part: part.id, staff }, part, median: midis[Math.floor(midis.length / 2)]!, notes: midis.length });
    });
  }
  return out;
}

export interface ChoirSuggestion {
  /** How the lines should become a choir. */
  recipe: 'melody' | 'lines';
  lines: ArrangeLine[];
  notes: string[];
}

/**
 * Looks at a stretch of a source score and suggests how to make a choir of it: one line is treated as a melody to be harmonised; two to four lines go to the voices
 * from the top down (two: soprano and bass; three: soprano, tenor and bass; four: SATB); more are thinned to the highest, the lowest and two spread between.
 * Only the top voice of each staff is used, and a part that sings words in the source keeps them.
 */
export function suggestChoirLines(score: Score, fromMeasure: number, toMeasure: number): ChoirSuggestion {
  const lines = linesIn(score, fromMeasure, toMeasure).sort((a, b) => b.median - a.median);
  const notes: string[] = [];
  if (lines.length === 0) return { recipe: 'lines', lines: [], notes: ['There is no music in these bars.'] };
  if (lines.length === 1) {
    return { recipe: 'melody', lines: [{ instrument: 'soprano', from: lines[0]!.from }], notes: [`One line (${lines[0]!.part.name}): treat it as the melody and harmonise it for four voices.`] };
  }
  let chosen = lines;
  if (lines.length > 4) {
    const pick = [0, Math.round((lines.length - 1) / 3), Math.round(((lines.length - 1) * 2) / 3), lines.length - 1];
    chosen = pick.map((i) => lines[i]!);
    const left = lines.filter((l) => !chosen.includes(l)).map((l) => l.part.name);
    notes.push(`${lines.length} lines are more than four voices: left out ${[...new Set(left)].join(', ')}. Consider doubling them into the voices that remain.`);
  }
  const voices = chosen.length === 2 ? [0, 3] : chosen.length === 3 ? [0, 2, 3] : [0, 1, 2, 3];
  return {
    recipe: 'lines',
    lines: chosen.map((l, i) => ({ instrument: VOICES[voices[i]!]!, from: l.from })),
    notes: [...notes, `${chosen.length} lines go to ${voices.map((v) => VOICES[v]).join(', ')}, highest first.`],
  };
}

export interface MelodyToChoirOptions {
  title: string;
  fromMeasure: number;
  toMeasure: number;
  /** The line to treat as the tune. */
  melody: StaffRef;
  /** The syllable to sing if the tune has no words. Default "ah". */
  syllable?: string;
}

export interface MelodyToChoirResult {
  score: Score;
  /** What happened to the tune: octave shift, range, words. */
  melody: ArrangeLineReport;
  chords: ChosenChord[];
  /** Theory-check findings in the new harmony (errors first), as text. */
  problems: string[];
  notes: string[];
}

/** Copies the words of the soprano to the lower voices where a note starts together with a sung syllable (hymn-style underlay). Returns how many were copied. */
function shareWords(score: Score, from: StaffRef, to: StaffRef[]): { score: Score; copied: number } {
  const startsOf = (events: ScoreEvent[]) => { let t = 0; return events.map((e) => { const s = t; t += eventTicks(e); return s; }); };
  let copied = 0;
  const measures = score.measures.map((m) => {
    const top = Object.entries(m.voices).find(([k]) => { const v = parseVoiceKey(k); return v.part === from.part && v.staff === from.staff && v.voice === 1; })?.[1];
    if (!top) return m;
    const words = new Map<number, ScoreEvent['lyrics']>();
    startsOf(top).forEach((s, i) => { if (Object.keys(top[i]!.lyrics).length) words.set(s, top[i]!.lyrics); });
    const voices = { ...m.voices };
    for (const [k, events] of Object.entries(m.voices)) {
      const v = parseVoiceKey(k);
      if (!to.some((t) => t.part === v.part && t.staff === v.staff) || v.voice !== 1) continue;
      const starts = startsOf(events);
      voices[k] = events.map((e, i) => {
        const w = words.get(starts[i]!);
        if (!w || e.pitches.length === 0 || Object.keys(e.lyrics).length) return e;
        copied++;
        return { ...e, lyrics: { ...w } };
      });
    }
    return { ...m, voices };
  });
  return { score: { ...score, measures }, copied };
}

/**
 * Melody to four-part choir: the tune goes to the soprano (moved by whole octaves into its range), and the library's harmoniser writes alto, tenor and bass under it
 * (rule-checked, one chord per beat). The soprano keeps the tune's words, or sings a neutral syllable if there are none; the lower voices share the words where they move with the tune.
 * It does not change key, and it only handles simple and compound time with whole beats (the harmoniser's limit): otherwise it throws with the reason.
 */
export function melodyToChoir(source: Score, options: MelodyToChoirOptions, ids: IdGenerator): MelodyToChoirResult {
  const arranged = arrangeForInstruments(source, {
    title: options.title, fromMeasure: options.fromMeasure, toMeasure: options.toMeasure,
    lines: [{ instrument: 'soprano', from: options.melody, ...(options.syllable ? { syllable: options.syllable } : {}) }],
  }, ids);
  let score = arranged.score;
  const top = score.parts[0]!;
  for (const key of ['alto', 'tenor', 'bass'] as const) score = applyCommand(score, addPartFromPreset(score, key));
  const [a, t, b] = score.parts.slice(1) as [Part, Part, Part];
  const bars = score.measures.length;
  const h = harmonise(score, { melody: { part: top.id, staff: 0 }, targets: [{ part: a.id, staff: 0 }, { part: t.id, staff: 0 }, { part: b.id, staff: 0 }], fromMeasure: 0, toMeasure: bars - 1 });
  if ('error' in h) throw new Error(h.error);
  const staves = [a, t, b].map((p) => ({ part: p.id, staff: 0 }));
  const applied = applyNotation(score, h.notation, { nextId: ids, range: { fromMeasure: 0, toMeasure: bars - 1, staves } });
  if (applied.errors.length > 0) throw new Error(`The harmony could not be written into the score: ${applied.errors[0]}`);
  score = applyCommand(score, { type: 'batch', commands: applied.commands });
  const shared = shareWords(score, { part: top.id, staff: 0 }, staves);
  score = shared.score;
  const check = checkScoreRules(score, { fromMeasure: 0, toMeasure: bars - 1 }, DEFAULT_RULE_SETTINGS);
  const found = [...check.problems].sort((x, y) => (x.severity === y.severity ? 0 : x.severity === 'error' ? -1 : 1));
  const notes = [
    ...arranged.report[0]!.remarks,
    `Alto, tenor and bass were harmonised from the tune with these chords: ${[...new Set(h.chords.map((c) => c.bar))].map((bar) => `bar ${bar + 1} ${h.chords.filter((c) => c.bar === bar).map((c) => c.symbol).join(' ')}`).join('; ')}.`,
    shared.copied > 0 ? `The words are shared with the lower voices on ${shared.copied} notes that move with the tune; check the others by hand.` : 'The lower voices have no words yet.',
    found.length === 0 ? 'The theory checks found no problems.' : `The theory checks found ${found.filter((p) => p.severity === 'error').length} errors and ${found.filter((p) => p.severity !== 'error').length} warnings (listed below).`,
  ];
  return { score, melody: arranged.report[0]!, chords: h.chords, problems: found.slice(0, 20).map((p) => `${p.severity}: ${p.message}`), notes };
}

/** Lines to voices: applies a suggestion (or any list of voice lines) and returns the new score with its report. */
export function linesToChoir(source: Score, options: { title: string; fromMeasure: number; toMeasure: number; lines: ArrangeLine[] }, ids: IdGenerator) {
  return arrangeForInstruments(source, options, ids);
}

