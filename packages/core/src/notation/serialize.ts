import { beatTicksFor } from '../entry';
import { chordsText } from '../chords';
import { ARTICULATION_MARK, ORNAMENT_MARK, clefAt, eventTicks, keyAt, staffKey, tempoAt, timeAt, voiceKey } from '../model';
import type { LyricSyllable, Score, ScoreEvent } from '../model';
import { pitchToString } from '../pitch';
import type { StaffRef } from '../selection';
import { DOT_TEXT, DURATION_LETTER, NOTATION_VERSION, keyToText, staffLabel, voiceLabel } from './shared';

export interface SerializeOptions {
  /** 0-based inclusive measure range. */
  fromMeasure: number;
  toMeasure: number;
  /** Staves to include; default all staves of all parts. */
  staves?: StaffRef[];
}

export function lyricsToText(lyrics: Record<number, LyricSyllable>): string {
  const verses = Object.keys(lyrics).map(Number);
  if (verses.length === 0) return '';
  const max = Math.max(...verses);
  const segs: string[] = [];
  for (let v = 1; v <= max; v++) {
    const l = lyrics[v];
    if (!l) {
      segs.push('');
      continue;
    }
    const lead = l.syllabic === 'middle' || l.syllabic === 'end' ? '-' : '';
    const trail = l.syllabic === 'begin' || l.syllabic === 'middle' ? '-' : '';
    segs.push(`${lead}${l.text}${trail}${l.melisma ? '_' : ''}`);
  }
  return `{${segs.join('|')}}`;
}

const HAIRPIN_TOKEN = { cresc: '!cresc', dim: '!dim', stop: '!end' } as const;
const PEDAL_TOKEN = { start: '!ped', stop: '!ped-end', change: '!ped-change' } as const;

export function eventToText(e: ScoreEvent): string {
  const d = `${DURATION_LETTER[e.duration.base]}${DOT_TEXT[e.duration.dots]}`;
  const marks = [
    e.hairpin ? HAIRPIN_TOKEN[e.hairpin] : '',
    e.dynamic ? `!${e.dynamic}` : '',
    e.pedal ? PEDAL_TOKEN[e.pedal] : '',
    ...(e.articulations ?? []).map((a) => `!${ARTICULATION_MARK[a]}`),
    e.ornament ? `!${ORNAMENT_MARK[e.ornament]}` : '',
    e.crossStaff !== undefined ? `!staff${e.crossStaff + 1}` : '',
    e.grace ? (e.grace === 'acciaccatura' ? '!grace' : '!appog') : '',
    e.text ? `"${e.text}"` : '',
  ].filter(Boolean).join(' ');
  const open = `${e.slur2Start ? '(2' : ''}${e.slurStart ? '(' : ''}`;
  const close = `${e.slurStop ? ')' : ''}${e.slur2Stop ? ')2' : ''}`;
  let body: string;
  if (e.pitches.length === 0) body = `R${d}`;
  else {
    const tie = e.tieToNext ? '~' : '';
    const lyr = lyricsToText(e.lyrics);
    body = e.pitches.length === 1 ? `${pitchToString(e.pitches[0]!)}${d}${tie}${lyr}` : `[${e.pitches.map(pitchToString).join(' ')}]${d}${tie}${lyr}`;
  }
  const text = `${marks ? marks + ' ' : ''}${open}${body}${close}`;
  const opener = e.tuplet && e.tupletStart ? `${e.tuplet.actual}:${e.tuplet.normal}< ` : '';
  return `${opener}${text}${e.tuplet && e.tupletStop ? ' >' : ''}`;
}

/** Serialises a range of the score into the notation sent to the AI (and shown nowhere else). */
export function serializeNotation(score: Score, options: SerializeOptions): string {
  const { fromMeasure, toMeasure } = options;
  if (fromMeasure < 0 || toMeasure >= score.measures.length || fromMeasure > toMeasure) {
    throw new Error(`Invalid measure range ${fromMeasure}..${toMeasure} for a score of ${score.measures.length} measures`);
  }
  const staves: StaffRef[] = options.staves ?? score.parts.flatMap((p) => p.staves.map((_, i) => ({ part: p.id, staff: i })));
  const lines: string[] = [`#allegro ${NOTATION_VERSION}`];
  const key = keyAt(score, fromMeasure);
  const time = timeAt(score, fromMeasure);
  lines.push(`key: ${keyToText(key)}`, `time: ${time.beats}/${time.beatType}`);
  const bpm = tempoAt(score, fromMeasure);
  if (bpm !== undefined) lines.push(`tempo: q=${bpm}`);
  const staffDefs = staves.map((s) => {
    const part = score.parts.find((p) => p.id === s.part);
    if (!part || !part.staves[s.staff]) throw new Error(`Unknown staff ${s.part}:${s.staff}`);
    return { s, part, clef: part.staves[s.staff]!.clef };
  });
  lines.push(`parts: ${staffDefs.map((d) => `${staffLabel(d.part, d.s.staff)}=${clefAt(score, d.s.part, d.s.staff, fromMeasure)}`).join(' ')}`);

  for (let mi = fromMeasure; mi <= toMeasure; mi++) {
    const m = score.measures[mi]!;
    const changes: string[] = [];
    if (mi > fromMeasure) {
      if (m.key) changes.push(`key=${keyToText(m.key)}`);
      if (m.time) changes.push(`time=${m.time.beats}/${m.time.beatType}`);
      if (m.tempo) changes.push(`tempo=q=${m.tempo.bpm}`);
      for (const d of staffDefs) {
        const c = m.clefs?.[staffKey(d.s.part, d.s.staff)];
        if (c) changes.push(`clef.${staffLabel(d.part, d.s.staff)}=${c}`);
      }
    }
    if (m.tempo?.text && mi >= fromMeasure) changes.push(`tempo-text="${m.tempo.text}"`);
    if (m.length !== undefined) changes.push(`length=${m.length / 960}`);
    if (m.rehearsal) changes.push(`rehearsal="${m.rehearsal}"`);
    if (m.harmony?.length) changes.push(`chords="${chordsText(m.harmony, beatTicksFor(timeAt(score, mi)))}"`);
    if (m.repeatStart) changes.push('repeat-start');
    if (m.repeatEnd) changes.push('repeat-end');
    if (m.barline) changes.push(`barline=${m.barline}`);
    if (m.ending) changes.push(`ending=${m.ending.numbers}:${m.ending.role}`);
    lines.push('', `m${mi + 1}${changes.length ? ' ' + changes.join(' ') : ''}`);
    for (const { s, part } of staffDefs) {
      // Voice 1 is always written (empty line = empty bar); further voices only when they have events in this measure.
      const voices = new Set<number>([1]);
      for (const [k, events] of Object.entries(m.voices)) {
        const [p, st, v] = k.split(':');
        if (p === s.part && Number(st) === s.staff && events.length > 0) voices.add(Number(v));
      }
      for (const v of [...voices].sort((a, b) => a - b)) {
        const events = m.voices[voiceKey({ part: s.part, staff: s.staff, voice: v })] ?? [];
        lines.push(`${voiceLabel(part, s.staff, v)}: ${events.map(eventToText).join(' ')}`.trimEnd());
      }
    }
  }
  return lines.join('\n') + '\n';
}

/** Total ticks of an event list (exported for callers that build prompts or checks). */
export const eventsTicks = (events: ScoreEvent[]): number => events.reduce((s, e) => s + eventTicks(e), 0);
