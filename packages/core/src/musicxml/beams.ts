import { eventTicks } from '../model';
import type { ScoreEvent } from '../model';

/**
 * Beaming for the MusicXML we write. The engraver beams only what the file tells it to, so without this every eighth and sixteenth is drawn with its own flag.
 * Rules: notes shorter than a quarter are grouped within one beat (a dotted quarter in compound time such as 6/8); a rest, a chord-free gap, a tuplet or grace
 * note, or the start of a new syllable in a sung line ends a group (so a run on one syllable is beamed together, as in a printed choral score).
 * Sixteenths and shorter get secondary beams, with a hook where a short note stands alone in its group.
 */

const LEVEL: Partial<Record<ScoreEvent['duration']['base'], number>> = { eighth: 1, '16th': 2, '32nd': 3 };
const WORD = { begin: 'begin', continue: 'continue', end: 'end', forward: 'forward hook', backward: 'backward hook' } as const;

/** Ticks in one beat of a bar: a quarter for x/4, a dotted quarter for compound metres (6/8, 9/8, 12/8), else one beat-type unit. */
export const beamBeatTicks = (time: { beats: number; beatType: number }): number => (time.beatType === 8 && time.beats % 3 === 0 && time.beats >= 6 ? 1440 : 3840 / time.beatType);

const beamable = (e: ScoreEvent): boolean => e.pitches.length > 0 && !e.grace && e.beam !== 'none' && !e.tuplet && LEVEL[e.duration.base] !== undefined;
const hasSyllable = (e: ScoreEvent): boolean => Object.keys(e.lyrics).length > 0;

/** For each event of one voice in one bar, the `<beam>` elements to write on its (first) note ('' for none). */
export function beamPlan(events: ScoreEvent[], beat: number): string[] {
  const out = events.map(() => '');
  const groups: number[][] = [];
  let current: number[] = [];
  let groupBeat = -1;
  let at = 0;
  const close = () => { if (current.length > 1) groups.push(current); current = []; };
  events.forEach((e, i) => {
    const start = at;
    at += eventTicks(e);
    if (!beamable(e)) { close(); return; }
    const thisBeat = Math.floor(start / beat);
    // a new beat, or a note that starts a new syllable, starts a new group
    if (current.length > 0 && (thisBeat !== groupBeat || hasSyllable(e) || e.beam === 'break')) close();
    if (current.length === 0) groupBeat = thisBeat;
    current.push(i);
  });
  close();
  for (const g of groups) {
    const top = Math.max(...g.map((i) => LEVEL[events[i]!.duration.base]!));
    for (let level = 1; level <= top; level++) {
      const has = (k: number) => LEVEL[events[g[k]!]!.duration.base]! >= level;
      let k = 0;
      while (k < g.length) {
        if (!has(k)) { k++; continue; }
        let end = k;
        while (end + 1 < g.length && has(end + 1)) end++;
        for (let j = k; j <= end; j++) {
          const word = end === k ? (k === g.length - 1 || k > 0 ? WORD.backward : WORD.forward) : j === k ? WORD.begin : j === end ? WORD.end : WORD.continue;
          out[g[j]!] += `<beam number="${level}">${word}</beam>`;
        }
        k = end + 1;
      }
    }
  }
  return out;
}
