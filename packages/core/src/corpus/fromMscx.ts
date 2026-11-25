import type { Score } from '../model';
import { applyCommand } from '../commands';
import { createSequentialIds } from '../ids';
import { applyNotation, textToKey } from '../notation';
import { createScore } from '../score';
import type { EventPiece, NoteEvent } from './events';

const DURATIONS: [number, string][] = [[3840, 'w'], [1920, 'h'], [960, 'q'], [480, 'e'], [240, 's'], [120, 't']];
/** A length in ticks as a duration token (`q`, `h.`, `e.`...), or undefined if it is not a plain or dotted value (a tuplet, say). */
export function durationToken(ticks: number): string | undefined {
  for (const [t, letter] of DURATIONS) {
    if (ticks === t) return letter;
    if (ticks === t * 1.5) return `${letter}.`;
    if (ticks === t * 1.75) return `${letter}..`;
  }
  return undefined;
}

const MAJOR_TONIC_BY_FIFTHS = ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
const MAJOR_TONIC_FLATS = ['C', 'F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Cb'];
const tonicName = (fifths: number): string => (fifths >= 0 ? MAJOR_TONIC_BY_FIFTHS[fifths]! : MAJOR_TONIC_FLATS[-fifths]!);

/**
 * A sung line from a MuseScore piece as a one-part score: the starting point for a benchmark task ("write the other parts"). One note at a time (the highest, if the source has chords),
 * the key and time signature of the source, irregular bars (a pick-up, a short bar) kept, ties kept, grace notes left out. It refuses tuplets and unusual lengths rather than guessing. The mode (major or minor) is taken from the last note.
 */
export function lineScoreFromMscx(piece: EventPiece, options: { part?: string; title?: string; name?: string } = {}): { score: Score; notes: string } {
  const voices = piece.events.filter((e) => e.role === 'voice' && !e.grace);
  if (voices.length === 0) throw new Error('the piece has no singing part');
  const part = options.part ?? voices[0]!.part;
  const staff = voices.find((e) => e.part === part)!.staff;
  const line = voices.filter((e) => e.part === part && e.staff === staff && e.voice === 0);
  const bars = piece.barLengths.length;
  const fifths = piece.keyFifths ?? 0;
  const lastNote = [...line].reverse().find((e) => e.pitches.length > 0);
  const lastName = lastNote?.names?.[lastNote.names.length - 1]?.replace(/\d+$/, '') ?? '';
  const major = tonicName(fifths);
  const mode: 'major' | 'minor' = lastName === major ? 'major' : 'minor';

  let score = createScore({ parts: [{ id: 'S', name: options.name ?? 'Soprano', clefs: ['treble'] as never, sound: 'voice' }], measures: bars }, createSequentialIds());
  const key = textToKey(mode === 'major' ? major : relativeMinor(major), mode);
  if (key) score = applyCommand(score, { type: 'setKey', measureId: score.measures[0]!.id, key });
  if (piece.time && (piece.time.beats !== 4 || piece.time.beatType !== 4)) score = applyCommand(score, { type: 'setTime', measureId: score.measures[0]!.id, time: piece.time });
  const full = piece.time ? (piece.time.beats * 3840) / piece.time.beatType : 3840;
  for (let bar = 0; bar < bars; bar++) if (piece.barLengths[bar] !== full) score = applyCommand(score, { type: 'setMeasure', measureId: score.measures[bar]!.id, patch: { length: piece.barLengths[bar]! } });

  const lines: string[] = ['#allegro 0.2'];
  const sung: string[] = [];
  for (let bar = 0; bar < bars; bar++) {
    const evs = line.filter((e) => e.bar === bar).sort((a, b) => a.start - b.start);
    const tokens: string[] = [];
    let used = 0;
    evs.forEach((e, i) => {
      const tok = durationToken(e.dur);
      if (tok === undefined) throw new Error(`bar ${bar + 1}: a note of ${e.dur} ticks (a tuplet or an unusual length) cannot be copied`);
      used += e.dur;
      if (e.pitches.length === 0) { tokens.push(`R${tok}`); return; }
      const name = e.names?.[e.names.length - 1] ?? '';
      if (!name) throw new Error(`bar ${bar + 1}: the source gives no pitch spelling`);
      const next = evs[i + 1];
      const tied = next?.tiedFromPrev && next.pitches[0] === e.pitches[e.pitches.length - 1];
      tokens.push(`${name}${tok}${tied ? '~' : ''}`);
      if (!e.tiedFromPrev) sung.push(name);
    });
    if (used < piece.barLengths[bar]!) {
      const gap = piece.barLengths[bar]! - used;
      const tok = durationToken(gap);
      if (tok === undefined) throw new Error(`bar ${bar + 1}: a gap of ${gap} ticks cannot be filled with a rest`);
      tokens.push(`R${tok}`);
    }
    lines.push(`m${bar + 1}`, `S: ${tokens.join(' ')}`);
  }
  const r = applyNotation(score, lines.join('\n'), { nextId: createSequentialIds(100), range: { fromMeasure: 0, toMeasure: bars - 1, staves: [{ part: 'S', staff: 0 }] } });
  if (r.errors.length > 0) throw new Error(r.errors.slice(0, 3).join('; '));
  return { score: applyCommand(score, { type: 'batch', commands: r.commands }), notes: sung.join(' ') };
}

/** The relative minor's tonic name for a major tonic (A for C, C for E-flat). */
function relativeMinor(major: string): string {
  const order = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  const semis: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const letter = major[0]!;
  const target = order[(order.indexOf(letter) + 5) % 7]!;
  const majorPc = (semis[letter]! + (major.includes('#') ? 1 : major.includes('b') ? -1 : 0) + 12) % 12;
  const minorPc = (majorPc + 9) % 12;
  const diff = (minorPc - semis[target]! + 12) % 12;
  return `${target}${diff === 1 ? '#' : diff === 11 ? 'b' : ''}`;
}
export type { NoteEvent };
