import { eventTicks, parseVoiceKey } from './model';
import type { Score, ScoreEvent } from './model';

type End = { id: string; voice: string; bar: number; at: number; kind: 'start' | 'stop' };

/**
 * Slur ends that have lost their partner (its note was deleted or written over): they are neither drawn nor heard, so that one cannot
 * join up with a later slur. Ends are paired within a voice first, then across the voices of a part, as some imported music does.
 * Returned as `${eventId}:${field}`.
 */
export function looseSlurs(score: Score): Set<string> {
  const loose = new Set<string>();
  for (const [start, stop] of [['slurStart', 'slurStop'], ['slur2Start', 'slur2Stop']] as const) {
    for (const part of score.parts) {
      const ends: End[] = [];
      score.measures.forEach((m, bar) => {
        for (const [voice, events] of Object.entries(m.voices)) {
          if (parseVoiceKey(voice).part !== part.id) continue;
          let at = 0;
          for (const e of events as ScoreEvent[]) {
            // a note's stop comes before its start: one slur may end where the next begins
            for (const [field, kind] of [[stop, 'stop'], [start, 'start']] as const) {
              if (!e[field]) continue;
              if (e.pitches.length === 0) loose.add(`${e.id}:${field}`);
              else ends.push({ id: e.id, voice, bar, at, kind });
            }
            at += eventTicks(e);
          }
        }
      });
      ends.sort((a, b) => a.bar - b.bar || a.at - b.at);
      const pair = (from: End[], group: (e: End) => string, fits: (open: End, stop: End) => boolean): End[] => {
        const open = new Map<string, End>();
        const left: End[] = [];
        for (const e of from) {
          const waiting = open.get(group(e));
          if (e.kind === 'start') {
            if (waiting) left.push(waiting);
            open.set(group(e), e);
          } else if (waiting && fits(waiting, e)) open.delete(group(e));
          else left.push(e);
        }
        return [...left, ...open.values()].sort((a, b) => a.bar - b.bar || a.at - b.at);
      };
      for (const e of pair(pair(ends, (x) => x.voice, () => true), () => '', (a, b) => a.voice !== b.voice)) loose.add(`${e.id}:${e.kind === 'start' ? start : stop}`);
    }
  }
  return loose;
}
