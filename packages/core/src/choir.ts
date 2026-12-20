import { arrangeForInstruments, vocaliseEvents } from './arrange';
import type { ArrangeLine, ArrangeLineReport } from './arrange';
import { applyCommand } from './commands';
import type { IdGenerator } from './ids';
import { harmonise } from './harmonise';
import type { ChosenChord } from './harmonise';
import { eventTicks, measureLength, parseVoiceKey } from './model';
import { beatTicks } from './analysis/analyse';
import { restDurationsFor } from './entry';
import { makeEvent } from './score';
import type { HarmonyMark } from './model';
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
  /**
   * `chorale` (default): alto, tenor and bass move beat by beat with the tune (shared words where they move together).
   * `pad`: alto and tenor hold each chord on "oo" while the bass keeps its moving line on "doo" and the soprano keeps the tune: the usual backing for a pop song.
   */
  texture?: 'chorale' | 'pad';
  /** Pad only. `held` (default): sing each chord as one long "oo". `doo-wap`: sing it as a pulse, re-sounding on every beat and alternating "doo" and "wap". */
  padStyle?: 'held' | 'doo-wap';
  /** Pad only. `close` (default): alto and tenor sit as the harmoniser put them. `open`: the tenor drops an octave where it can, leaving a wide gap under the alto. */
  padVoicing?: 'close' | 'open';
  /** Pad only. Where the tune rests for a beat or more, alto and tenor answer with short "wap" notes on the chord that was playing, instead of falling silent. */
  padAnswer?: boolean;
  /** Follow the chord symbols written in the source bars when there are any (default true). */
  followSymbols?: boolean;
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
 * The pad texture: alto and tenor hold the voicing chosen where each chord begins (a run of beats with the same chord) on "oo", tied across beats and bars,
 * and the bass keeps its moving line on "doo". Beats where the tune rests (so no chord was chosen) stay silent. Rewrites the notes of the three staves in place.
 */
interface PadOptions { style: 'held' | 'doo-wap'; voicing: 'close' | 'open'; answer: boolean }
function padTexture(score: Score, chords: ChosenChord[], alto: StaffRef, tenor: StaffRef, bass: StaffRef, ids: IdGenerator, opts: PadOptions): Score {
  // A chord is listed only where it (or its voicing) changes, so it holds on until the next one, or until the singers rest.
  const keyOf = (c: ChosenChord) => c.symbol.split('/')[0]!;
  const at = new Map(chords.map((c) => [`${c.bar}:${c.beat}`, keyOf(c)]));
  const singing = (bar: number, off: number): boolean => {
    const m = score.measures[bar]!;
    const key = Object.keys(m.voices).find((k) => { const v = parseVoiceKey(k); return v.part === bass.part && v.staff === bass.staff && v.voice === 1; });
    let t = 0;
    for (const e of key ? m.voices[key]! : []) {
      const end = t + eventTicks(e);
      if (t <= off && off < end) return e.pitches.length > 0;
      t = end;
    }
    return false;
  };
  interface Beat { bar: number; off: number; len: number; region: number; answer?: boolean }
  const beats: Beat[] = [];
  let region = -1;
  let prev: string | undefined;
  let lastRegion = -1;
  let gapBeats = 0;
  const answers = new Map<number, number>();
  for (let bar = 0; bar < score.measures.length; bar++) {
    const bt = beatTicks(score, bar);
    const barLen = measureLength(score, bar);
    for (let off = 0, beat = 1; off < barLen; off += bt, beat++) {
      if (!singing(bar, off)) {
        // the tune rests: stay silent, or (call and answer) re-sound the chord that was in force, from the second beat of the gap on
        if (opts.answer && lastRegion >= 0 && gapBeats >= 1) { region++; answers.set(region, lastRegion); beats.push({ bar, off, len: bt, region, answer: true }); gapBeats++; continue; }
        beats.push({ bar, off, len: bt, region: -1 }); gapBeats++; prev = undefined; continue;
      }
      gapBeats = 0;
      const k = at.get(`${bar}:${beat}`) ?? prev;
      if (k === undefined) { region++; prev = undefined; lastRegion = region; beats.push({ bar, off, len: bt, region }); continue; }
      if (k !== prev) region++;
      prev = k;
      lastRegion = region;
      beats.push({ bar, off, len: bt, region });
    }
  }
  const bassAt = (bar: number, off: number): number | undefined => {
    const key = Object.keys(score.measures[bar]!.voices).find((k) => { const v = parseVoiceKey(k); return v.part === bass.part && v.staff === bass.staff && v.voice === 1; });
    let t = 0;
    for (const e of key ? score.measures[bar]!.voices[key]! : []) {
      const end = t + eventTicks(e);
      if (t <= off && off < end) return e.pitches.length ? toMidi(e.pitches[0]!) : undefined;
      t = end;
    }
    return undefined;
  };
  const voiceOf = (m: Score['measures'][number], ref: StaffRef) => Object.keys(m.voices).find((k) => { const v = parseVoiceKey(k); return v.part === ref.part && v.staff === ref.staff && v.voice === 1; });
  const measures = score.measures.map((m) => ({ ...m, voices: { ...m.voices } }));

  for (const ref of [alto, tenor]) {
    // the pitch each region holds: what the chorale voice sang where the region begins
    const held = new Map<number, ScoreEvent['pitches'][number]>();
    for (const b of beats) {
      if (b.region < 0 || held.has(b.region)) continue;
      if (b.answer) { const src = held.get(answers.get(b.region)!); if (src) held.set(b.region, src); continue; }
      const key = voiceOf(score.measures[b.bar]!, ref);
      let t = 0;
      for (const e of key ? score.measures[b.bar]!.voices[key]! : []) {
        if (t === b.off && e.pitches.length) {
          let pitch = e.pitches[0]!;
          // open voicing: the tenor drops an octave when it stays in its range and clear of the bass
          if (opts.voicing === 'open' && ref === tenor) {
            const low = { ...pitch, octave: pitch.octave - 1 };
            const bassNote = bassAt(b.bar, b.off);
            if (toMidi(low) >= 48 && (bassNote === undefined || toMidi(low) >= bassNote + 3)) pitch = low;
          }
          held.set(b.region, pitch);
        }
        t += eventTicks(e);
      }
    }
    const pieces: { bar: number; event: ScoreEvent; region: number; answer: boolean; beatIndex: number }[] = [];
    for (let i = 0; i < beats.length;) {
      let j = i;
      // one piece per beat for a pulse or an answer; otherwise a run of beats on the same chord is one held note
      const pulse = opts.style === 'doo-wap' || beats[i]!.answer;
      while (!pulse && j + 1 < beats.length && beats[j + 1]!.bar === beats[i]!.bar && beats[j + 1]!.region === beats[i]!.region) j++;
      const first = beats[i]!;
      const pitch = first.region >= 0 ? held.get(first.region) : undefined;
      const ticks = beats[j]!.off + beats[j]!.len - first.off;
      const bt = beatTicks(score, first.bar);
      for (const d of restDurationsFor(ticks, first.off, bt, measureLength(score, first.bar))) {
        pieces.push({ bar: first.bar, event: makeEvent(ids, d, pitch ? [pitch] : []), region: pitch ? first.region : -1, answer: !!first.answer, beatIndex: Math.round(first.off / bt) });
      }
      i = j + 1;
    }
    if (opts.style !== 'doo-wap') pieces.forEach((p, i) => { const next = pieces[i + 1]; if (p.region >= 0 && !p.answer && next && next.region === p.region) p.event.tieToNext = true; });
    vocaliseEvents(pieces.map((p) => p.event), 'oo');
    // the syllables: a pulse alternates doo and wap on the beats of the bar, an answer is always wap
    for (const p of pieces) {
      if (p.event.pitches.length === 0) continue;
      const word = p.answer ? 'wap' : opts.style === 'doo-wap' ? (p.beatIndex % 2 === 0 ? 'doo' : 'wap') : undefined;
      if (word) p.event.lyrics = { 1: { text: word, syllabic: 'single' } };
    }
    for (let bar = 0; bar < measures.length; bar++) {
      const key = voiceOf(score.measures[bar]!, ref);
      if (key) measures[bar]!.voices[key] = pieces.filter((p) => p.bar === bar).map((p) => p.event);
    }
  }

  // the bass keeps its line, now sung on "doo"
  const bassEvents: ScoreEvent[] = [];
  const bassBars: { bar: number; key: string; from: number; to: number }[] = [];
  score.measures.forEach((m, bar) => {
    const key = voiceOf(m, bass);
    if (!key) return;
    const copy = m.voices[key]!.map((e) => ({ ...e, lyrics: {} }));
    bassBars.push({ bar, key, from: bassEvents.length, to: bassEvents.length + copy.length });
    bassEvents.push(...copy);
  });
  vocaliseEvents(bassEvents, 'doo');
  for (const b of bassBars) measures[b.bar]!.voices[b.key] = bassEvents.slice(b.from, b.to);
  return { ...score, measures };
}

/** The chords the harmoniser used, as symbols placed in their bars (a chord is only written where it changes). */
function chordMarks(score: Score, chords: ChosenChord[], plain: boolean): Map<number, HarmonyMark[]> {
  const out = new Map<number, HarmonyMark[]>();
  let last: string | undefined;
  for (const c0 of chords) {
    const c = plain ? { ...c0, symbol: c0.symbol.split('/')[0]! } : c0;
    if (c.symbol === last) continue;
    last = c.symbol;
    const marks = out.get(c.bar) ?? [];
    marks.push({ at: (c.beat - 1) * beatTicks(score, c.bar), symbol: c.symbol });
    out.set(c.bar, marks);
  }
  return out;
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
  const hasSymbols = score.measures.some((m) => m.harmony?.length);
  const follow = (options.followSymbols ?? true) && hasSymbols;
  const h = harmonise(score, { melody: { part: top.id, staff: 0 }, targets: [{ part: a.id, staff: 0 }, { part: t.id, staff: 0 }, { part: b.id, staff: 0 }], fromMeasure: 0, toMeasure: bars - 1, followSymbols: follow });
  if ('error' in h) throw new Error(h.error);
  const staves = [a, t, b].map((p) => ({ part: p.id, staff: 0 }));
  const applied = applyNotation(score, h.notation, { nextId: ids, range: { fromMeasure: 0, toMeasure: bars - 1, staves } });
  if (applied.errors.length > 0) throw new Error(`The harmony could not be written into the score: ${applied.errors[0]}`);
  score = applyCommand(score, { type: 'batch', commands: applied.commands });
  const pad = options.texture === 'pad';
  const shared = pad ? { score, copied: 0 } : shareWords(score, { part: top.id, staff: 0 }, staves);
  score = pad ? padTexture(score, h.chords, staves[0]!, staves[1]!, staves[2]!, ids, { style: options.padStyle ?? 'held', voicing: options.padVoicing ?? 'close', answer: options.padAnswer ?? false }) : shared.score;
  // The result carries chord symbols: the source's own where it had them, otherwise the chords chosen.
  const generated = chordMarks(score, h.chords, pad);
  for (const [bar, marks] of generated) {
    const m = score.measures[bar]!;
    if (!m.harmony?.length) score = applyCommand(score, { type: 'setChords', measureId: m.id, chords: marks });
  }
  const check = checkScoreRules(score, { fromMeasure: 0, toMeasure: bars - 1 }, DEFAULT_RULE_SETTINGS);
  const found = [...check.problems].sort((x, y) => (x.severity === y.severity ? 0 : x.severity === 'error' ? -1 : 1));
  const notes = [
    ...arranged.report[0]!.remarks,
    `Alto, tenor and bass were harmonised from the tune with these chords: ${[...new Set(h.chords.map((c) => c.bar))].map((bar) => `bar ${bar + 1} ${h.chords.filter((c) => c.bar === bar).map((c) => c.symbol).join(' ')}`).join('; ')}.`,
    ...(h.symbols ? [h.symbols.written === 0 ? 'The source has chord symbols, but none fall in these bars.' : `The source's chord symbols were followed on ${h.symbols.followed} of ${h.symbols.written} beats; on the others the chord did not fit the tune note (or is not one this harmoniser writes), so the usual choice was made.`] : hasSymbols ? [] : ['The source has no chord symbols, so the chords were chosen from the tune; the chosen chords are written above the staff.']),
    ...(pad ? [`Pad texture: alto and tenor ${options.padStyle === 'doo-wap' ? 're-sound each chord on every beat, alternating "doo" and "wap"' : 'hold each chord on "oo"'}, the bass keeps its moving line on "doo", the soprano keeps the tune.${options.padVoicing === 'open' ? ' Open voicing: the tenor sits an octave lower where its range and the bass allow.' : ''}${options.padAnswer ? ' Where the tune rests for a beat or more, alto and tenor answer on "wap".' : ''}`] : []),
    ...(pad ? [] : [shared.copied > 0 ? `The words are shared with the lower voices on ${shared.copied} notes that move with the tune; check the others by hand.` : 'The lower voices have no words yet.']),
    found.length === 0 ? 'The theory checks found no problems.' : `The theory checks found ${found.filter((p) => p.severity === 'error').length} errors and ${found.filter((p) => p.severity !== 'error').length} warnings (listed below).`,
  ];
  return { score, melody: arranged.report[0]!, chords: h.chords, problems: found.slice(0, 20).map((p) => `${p.severity}: ${p.message}`), notes };
}

/** Lines to voices: applies a suggestion (or any list of voice lines) and returns the new score with its report. */
export function linesToChoir(source: Score, options: { title: string; fromMeasure: number; toMeasure: number; lines: ArrangeLine[] }, ids: IdGenerator) {
  return arrangeForInstruments(source, options, ids);
}

