import { measureLength, timeAt } from '@allegroscore/core';
import type { Score } from '@allegroscore/core';
import type { Playback, PlaybackNote } from './playback';

export interface MetronomeOptions {
  /** A click on every beat while the music plays. */
  clicks?: boolean;
  /** One bar of clicks before the music starts. */
  countIn?: boolean;
}

/** The click: a short high blip from the built-in synthesiser (the accented one is higher). */
export const CLICK_SOUND = 'click';

/** Beats in a bar as a conductor counts them: compound times (6/8, 9/8, 12/8) in dotted quarters. */
export function pulses(beats: number, beatType: number): number {
  return beatType >= 8 && beats > 3 && beats % 3 === 0 ? beats / 3 : beats;
}

const click = (at: number, accent: boolean): PlaybackNote => ({
  eventId: '', partId: '', sound: CLICK_SOUND, staff: 0, voice: 0, midi: accent ? 96 : 89, startSec: at, endSec: at + 0.05, velocity: accent ? 100 : 70, startTick: 0, endTick: 0, bar: 0,
});

/** Adds metronome clicks, and a count-in bar in front, to a built playback. Note highlighting is unaffected (clicks belong to no note). */
export function addMetronome(score: Score, playback: Playback, options: MetronomeOptions): Playback {
  if (!options.clicks && !options.countIn) return playback;
  const during: PlaybackNote[] = [];
  const before: PlaybackNote[] = [];
  if (options.clicks) {
    playback.bars.forEach((b, i) => {
      const end = playback.bars[i + 1]?.startSec ?? playback.totalSeconds;
      const t = timeAt(score, b.bar);
      const n = pulses(t.beats, t.beatType);
      const full = (3840 * t.beats) / t.beatType;
      const actual = measureLength(score, b.bar);
      // a pick-up bar is the end of a full bar: its clicks are the last beats of the count
      const pulse = full / n;
      const sec = (end - b.startSec) / actual;
      for (let k = 0; k < n; k++) {
        const fromEnd = full - k * pulse;
        if (fromEnd > actual + 1e-6) continue;
        during.push(click(b.startSec + (actual - fromEnd) * sec, k === 0));
      }
    });
  }
  let lead = 0;
  const first = playback.bars[0];
  if (options.countIn && first) {
    const t = timeAt(score, first.bar);
    const bpm = ([...playback.tempos].reverse().find((x) => x.tick <= first.startTick) ?? playback.tempos[0])?.bpm ?? 100;
    const n = pulses(t.beats, t.beatType);
    const full = (3840 * t.beats) / t.beatType;
    const pulseSec = ((full / n / 960) * 60) / bpm; // the playback's tempos already include the speed setting
    // count one whole bar, plus the beats a pick-up bar is short by, so the pick-up lands where the count expects it
    const short = Math.max(0, full - measureLength(score, first.bar));
    const count = n + Math.round(short / (full / n));
    lead = count * pulseSec;
    for (let k = 0; k < count; k++) before.push(click(k * pulseSec, k % n === 0));
  }
  const later = (x: PlaybackNote): PlaybackNote => ({ ...x, startSec: x.startSec + lead, endSec: x.endSec + lead });
  const notes = [...before, ...[...playback.notes, ...during].map(later)].sort((a, b) => a.startSec - b.startSec);
  return { ...playback, notes, totalSeconds: playback.totalSeconds + lead, bars: playback.bars.map((b) => ({ ...b, startSec: b.startSec + lead })) };
}
