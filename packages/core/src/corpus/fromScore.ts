import type { Score } from '../model';
import { eventTicks, measureLength, parseVoiceKey } from '../model';
import { soundOf } from '../sounds';
import type { EventPiece, NoteEvent } from './events';
import { toMidi } from '../pitch';

/** One of our scores as a flat list of notes (rests are kept, with no pitches, so silence can be measured too). */
/** `allVoices` treats every part as a voice (for choral files whose parts carry no usable instrument information). */
export function eventsFromScore(score: Score, options: { allVoices?: boolean } = {}): EventPiece {
  const roleOf = new Map(score.parts.map((p) => [p.id, options.allVoices || ['choir', 'voice'].includes(soundOf(p)) ? 'voice' : soundOf(p) === 'piano' || soundOf(p) === 'organ' ? 'keys' : 'other'] as const));
  const barLengths = score.measures.map((_, i) => measureLength(score, i));
  const barStarts: number[] = [];
  let at = 0;
  for (const len of barLengths) { barStarts.push(at); at += len; }
  const events: NoteEvent[] = [];
  const pending = new Set<string>(); // voice|midi of a note tied into the next event
  score.measures.forEach((m, bar) => {
    for (const [key, evs] of Object.entries(m.voices)) {
      const ref = parseVoiceKey(key);
      let offset = 0;
      for (const e of evs) {
        const len = eventTicks(e);
        const pitches = e.pitches.map(toMidi);
        const tiedFromPrev = pitches.length > 0 && pitches.every((p) => pending.has(`${key}|${p}`));
        for (const p of pitches) pending.delete(`${key}|${p}`);
        if (e.tieToNext) for (const p of pitches) pending.add(`${key}|${p}`);
        events.push({ role: roleOf.get(ref.part) ?? 'other', part: ref.part, staff: ref.staff, voice: ref.voice, bar, start: barStarts[bar]! + offset, dur: len, pitches, tuplet: Boolean(e.tuplet), dots: e.duration.dots, tiedFromPrev, grace: Boolean(e.grace) });
        offset += len;
      }
    }
  });
  return { events, barLengths, barStarts };
}
