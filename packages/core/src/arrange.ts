import type { IdGenerator } from './ids';
import type { Measure, Part, Score, ScoreEvent } from './model';
import { parseVoiceKey, voiceKey } from './model';
import { toMidi } from './pitch';
import { presetByKey, uniquePartId } from './presets';
import { sliceScore } from './slice';
import { presetRange } from './written';

/**
 * Rewrites a line of a source score for another instrument: the notes are copied as they sound, shifted by whole octaves so the line sits in the instrument's range.
 * The copy is a new score; the source is never touched. This does the mechanical part (bars, notes, octave placement, a range report); choices that need musical judgement
 * (a different key, a simpler rhythm, a re-voiced chord) are left to the person, Prof or the assistant, who see the report.
 */

export interface ArrangeLine {
  /** Instrument preset key for the new part. */
  instrument: string;
  /** The source voice to copy. */
  from: { part: string; staff: number; voice?: number };
  /** 'auto' picks the whole-octave shift that fits the range best; a number forces that many octaves (0 keeps the pitch). */
  octave?: 'auto' | number;
  /** Part name; defaults to the preset's name. */
  name?: string;
  /**
   * What happens to the words, for a singing instrument. `keep` copies the source's words, `vocalise` sings a neutral syllable (an instrumental line has no words), `none` writes none.
   * Default: keep when the source line has words, otherwise vocalise. An instrument that does not sing never gets words.
   */
  words?: 'keep' | 'vocalise' | 'none';
  /** The syllable sung when vocalising. Default "ah", the most open vowel. */
  syllable?: string;
}

export interface ArrangeOptions {
  title: string;
  /** 0-based inclusive bars of the source. */
  fromMeasure: number;
  toMeasure: number;
  lines: ArrangeLine[];
}

export interface ArrangeLineReport {
  partId: string;
  instrument: string;
  /** Whole octaves the line was moved (negative = down). */
  octaveShift: number;
  notes: number;
  /** Notes outside the comfortable range, and outside the extreme range, after the shift. */
  outsideComfortable: number;
  outsideRange: number;
  /** Source bar numbers (1-based) holding notes outside the comfortable range. */
  barsOutsideComfortable: number[];
  /** True when the line is wider than the instrument's range, so no octave placement fits all of it. */
  lineWiderThanRange: boolean;
  /** Lyrics are dropped for an instrument that does not sing. */
  lyricsDropped: boolean;
  /** Chords reduced to one note because the instrument plays one note at a time. */
  chordsReduced: number;
  /** Plain-language notes for the person or assistant. */
  remarks: string[];
}

export interface ArrangeResult {
  score: Score;
  report: ArrangeLineReport[];
}

const isVoice = (soundKey: string | undefined) => soundKey === 'choir';
const MAX_SHIFT = 3;

function countOutside(midis: number[], low: number, high: number): number {
  return midis.filter((m) => m < low || m > high).length;
}

/** The whole-octave shift that fits a set of pitches best: fewest outside the extreme range, then fewest outside the comfortable range, then the smallest move. */
export function bestOctaveShift(midis: number[], range: { low: number; high: number; comfortLow: number; comfortHigh: number }): number {
  let best = 0;
  let bestCost = Infinity;
  for (let k = -MAX_SHIFT; k <= MAX_SHIFT; k++) {
    const shifted = midis.map((m) => m + 12 * k);
    const cost = countOutside(shifted, range.low, range.high) * 100000 + countOutside(shifted, range.comfortLow, range.comfortHigh) * 100 + Math.abs(k);
    if (cost < bestCost) {
      bestCost = cost;
      best = k;
    }
  }
  return best;
}

const SINGLE_LINE = new Set(['choir', 'voice', 'flute', 'oboe', 'clarinet', 'bassoon', 'horn', 'trumpet', 'trombone', 'tuba', 'sax', 'soprano-sax', 'tenor-sax', 'baritone-sax', 'piccolo', 'recorder', 'cor-anglais']);

/** Gives a line a neutral syllable: one per note or per tied/slurred group (held over the rest of the group), none on rests. */
export function vocaliseEvents(events: ScoreEvent[], syllable: string): void {
  let inSlur = false;
  let tiedFrom = false;
  for (const e of events) {
    if (e.pitches.length === 0) { tiedFrom = false; continue; }
    const continuation = tiedFrom || (inSlur && !e.slurStart);
    if (!continuation) e.lyrics = { 1: { text: syllable, syllabic: 'single', ...(e.tieToNext || e.slurStart ? { melisma: true } : {}) } };
    else e.lyrics = {};
    if (e.slurStart) inSlur = true;
    if (e.slurStop) inSlur = false;
    tiedFrom = e.tieToNext;
  }
}

export function arrangeForInstruments(source: Score, options: ArrangeOptions, ids: IdGenerator): ArrangeResult {
  const { fromMeasure, toMeasure } = options;
  if (options.lines.length === 0) throw new Error('Choose at least one line to arrange');
  const region = sliceScore(source, { fromMeasure, toMeasure });
  const barCount = toMeasure - fromMeasure + 1;

  // Bars: the same structure as the source (time, key, tempo, repeats, barlines), with fresh ids and no notes.
  const measures: Measure[] = region.measures.map((m) => {
    const out: Measure = { ...m, id: ids('measure'), voices: {} };
    delete out.clefs;
    return out;
  });

  const parts: Part[] = [];
  const report: ArrangeLineReport[] = [];
  const stub: Score = { id: 'x', title: options.title, parts, measures };

  for (const line of options.lines) {
    const preset = presetByKey(line.instrument);
    const srcPart = source.parts.find((p) => p.id === line.from.part);
    if (!srcPart) throw new Error(`Unknown source part '${line.from.part}'`);
    if (line.from.staff < 0 || line.from.staff >= srcPart.staves.length) throw new Error(`Part '${srcPart.id}' has no staff ${line.from.staff + 1}`);
    const voice = line.from.voice ?? 1;
    const srcKey = voiceKey({ part: line.from.part, staff: line.from.staff, voice });

    const id = uniquePartId(stub, preset.idStem);
    const number = parts.filter((p) => p.instrument === preset.key).length + 1;
    const part: Part = {
      id,
      name: line.name ?? (number > 1 ? `${preset.name} ${number}` : preset.name),
      sound: preset.sound,
      instrument: preset.key,
      ...(preset.transpose ? { transpose: preset.transpose } : {}),
      staves: preset.clefs.map((clef, i) => ({ id: `${id}.${i}`, clef })),
    };
    parts.push(part);
    const targetKey = voiceKey({ part: id, staff: 0, voice: 1 });

    const sourceBars: ScoreEvent[][] = region.measures.map((m) => m.voices[srcKey] ?? []);
    // A line for a one-note-at-a-time instrument keeps one note of each chord: the top, or the bottom for a bass line.
    let chordsReduced = 0;
    if (SINGLE_LINE.has(preset.sound) || preset.key === 'double-bass' || preset.key === 'cello') {
      const lowest = preset.key === 'bass' || preset.key === 'tuba' || preset.key === 'double-bass';
      for (let i = 0; i < sourceBars.length; i++) {
        sourceBars[i] = sourceBars[i]!.map((e) => {
          if (e.pitches.length < 2) return e;
          chordsReduced++;
          const sorted = [...e.pitches].sort((a, b) => toMidi(a) - toMidi(b));
          return { ...e, pitches: [lowest ? sorted[0]! : sorted[sorted.length - 1]!] };
        });
      }
    }
    const allMidis = sourceBars.flat().flatMap((e) => e.pitches.map(toMidi));
    const range = presetRange(preset);
    const sourceHasWords = sourceBars.flat().some((e) => Object.keys(e.lyrics).length > 0);
    const lyricsDropped = !isVoice(preset.sound) && sourceHasWords;
    const words = !isVoice(preset.sound) ? 'none' : (line.words ?? (sourceHasWords ? 'keep' : 'vocalise'));

    let shift = 0;
    const notes: string[] = [];
    if (line.octave !== undefined && line.octave !== 'auto') shift = Math.round(line.octave);
    else if (range && allMidis.length > 0) shift = bestOctaveShift(allMidis, range);

    sourceBars.forEach((events, bi) => {
      if (events.length === 0) return;
      const copied = events.map((e): ScoreEvent => {
        const c: ScoreEvent = {
          ...e,
          id: ids(e.pitches.length === 0 ? 'rest' : 'note'),
          pitches: e.pitches.map((p) => ({ ...p, octave: p.octave + shift })),
          lyrics: words === 'keep' ? { ...e.lyrics } : {},
        };
        // Dynamics, hairpins and slurs travel with the line; cross-staff and pedal marks belong to the source instrument.
        delete c.crossStaff;
        delete c.pedal;
        return c;
      });
      measures[bi]!.voices[targetKey] = copied;
    });
    if (words === 'vocalise') {
      const all = measures.flatMap((m) => m.voices[targetKey] ?? []);
      vocaliseEvents(all, line.syllable ?? 'ah');
      notes.push(`There are no words, so the line sings "${line.syllable ?? 'ah'}" (held over tied and slurred notes). Replace it with the real words or another vowel.`);
    }
    // A tie that runs out of the region has nothing to tie to.
    const lastBar = measures[barCount - 1]!.voices[targetKey];
    const last = lastBar?.[lastBar.length - 1];
    if (last?.tieToNext) last.tieToNext = false;

    const shifted = allMidis.map((m) => m + 12 * shift);
    const outsideComfortable = range ? countOutside(shifted, range.comfortLow, range.comfortHigh) : 0;
    const outsideRange = range ? countOutside(shifted, range.low, range.high) : 0;
    const barsOutsideComfortable = range
      ? sourceBars.flatMap((events, bi) => (events.some((e) => e.pitches.some((p) => toMidi(p) + 12 * shift < range.comfortLow || toMidi(p) + 12 * shift > range.comfortHigh)) ? [fromMeasure + bi + 1] : []))
      : [];
    const lineWiderThanRange = range !== undefined && allMidis.length > 0 && Math.max(...allMidis) - Math.min(...allMidis) > range.high - range.low;
    if (shift !== 0) notes.push(`Moved ${Math.abs(shift)} octave${Math.abs(shift) === 1 ? '' : 's'} ${shift > 0 ? 'up' : 'down'} to suit the ${preset.name.toLowerCase()}.`);
    if (outsideRange > 0) notes.push(`${outsideRange} note${outsideRange === 1 ? ' is' : 's are'} outside what the instrument can play. They need re-writing.`);
    else if (outsideComfortable > 0) notes.push(`${outsideComfortable} note${outsideComfortable === 1 ? ' is' : 's are'} in the extremes of the range (bars ${barsOutsideComfortable.join(', ')}).`);
    if (lineWiderThanRange) notes.push('The line is wider than this instrument can play, so no octave placement fits all of it.');
    if (chordsReduced > 0) notes.push(`${chordsReduced} chord${chordsReduced === 1 ? '' : 's'} in the source line had to be reduced to one note (${preset.key === 'bass' || preset.key === 'tuba' || preset.key === 'double-bass' ? 'the lowest' : 'the top'}) because this instrument plays one note at a time.`);
    if (lyricsDropped) notes.push('Words were left out because this instrument does not sing.');
    if (!range) notes.push('No range is known for this instrument, so no fit was checked.');
    report.push({
      partId: id, instrument: preset.key, octaveShift: shift, chordsReduced, notes: allMidis.length, outsideComfortable, outsideRange, barsOutsideComfortable, lineWiderThanRange, lyricsDropped, remarks: notes,
    });
  }

  // Parts are mutated above; measures keep their (now filled) voices. Sanity: every voice key belongs to a part.
  for (const m of measures) for (const k of Object.keys(m.voices)) if (!parts.some((p) => p.id === parseVoiceKey(k).part)) throw new Error('Internal: voice for unknown part');
  return { score: { id: ids('part'), title: options.title, parts, measures }, report };
}
