import { durationTicks } from './duration';
import type { Duration } from './duration';
import { beatTicksFor, restDurationsFor } from './entry';
import type { IdGenerator } from './ids';
import type { ClefSign, Dynamic, KeySignature, LyricSyllable, Measure, Part, Score, ScoreEvent, TimeSignature } from './model';
import { voiceKey } from './model';
import { parseMusicXmlFile } from './musicxml/mxl';
import type { ImportResult, ImportWarning } from './musicxml/import';
import { spellMidi } from './pitch';
import { DRUMS } from './drums';

const DURATIONS: Duration[] = (['whole', 'half', 'quarter', 'eighth', '16th', '32nd'] as const).flatMap((base) => ([0, 1, 2] as const).map((dots): Duration => ({ base, dots })));
import { SOUNDS, soundForProgram } from './sounds';

/**
 * Reads a Standard MIDI File as a score. MIDI records sounding notes with no spelling, bars, voices or note values, so this makes careful, plain choices
 * and says what it did: notes are snapped to a grid (16ths by default), spelled from the key signature, grouped into chords, spread over up to four voices where
 * they overlap, and a line that spans both sides of middle C with chords goes on a treble and bass staff. Triplets and other free timing are rounded to the grid.
 * Drum tracks (channel 10) are left out. The result is a starting point to tidy, not a finished score.
 */

export class MidiImportError extends Error {}

export interface MidiImportOptions {
  /** The shortest note value kept (default 16th). */
  grid?: 'eighth' | '16th' | '32nd';
  title?: string;
}
export interface MidiImportResult {
  score: Score;
  warnings: string[];
}

interface RawEvent {
  tick: number;
  kind: 'on' | 'off' | 'program' | 'tempo' | 'time' | 'key' | 'name' | 'lyric' | 'text' | 'other';
  channel?: number;
  a?: number;
  b?: number;
  text?: string;
}

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_BARS = 2000;
const MAX_VOICES = 4;

function readSmf(bytes: Uint8Array): { division: number; tracks: RawEvent[][] } {
  if (bytes.length > MAX_BYTES) throw new MidiImportError('That MIDI file is too large to import');
  let p = 0;
  const need = (n: number) => { if (p + n > bytes.length) throw new MidiImportError('The MIDI file is cut short or damaged'); };
  const u8 = () => { need(1); return bytes[p++]!; };
  const u16 = () => (u8() << 8) | u8();
  const u32 = () => ((u8() << 24) | (u8() << 16) | (u8() << 8) | u8()) >>> 0;
  const str = (n: number) => { need(n); const s = String.fromCharCode(...bytes.subarray(p, p + n)); p += n; return s; };
  const vl = () => { let v = 0; for (let i = 0; i < 4; i++) { const b = u8(); v = (v << 7) | (b & 0x7f); if (!(b & 0x80)) return v; } throw new MidiImportError('The MIDI file has a damaged time value'); };
  if (str(4) !== 'MThd') throw new MidiImportError('This is not a MIDI file (no MThd header)');
  const headerLen = u32();
  const format = u16();
  const ntracks = u16();
  const division = u16();
  p += Math.max(0, headerLen - 6);
  if (format > 2) throw new MidiImportError(`MIDI format ${format} is not supported`);
  if (division & 0x8000) throw new MidiImportError('MIDI files timed in frames (SMPTE) are not supported');
  if (division === 0) throw new MidiImportError('The MIDI file has no time resolution');
  const tracks: RawEvent[][] = [];
  for (let t = 0; t < ntracks && p < bytes.length; t++) {
    const id = str(4);
    const len = u32();
    if (id !== 'MTrk') { need(len); p += len; t--; continue; }
    need(len);
    const end = p + len;
    const events: RawEvent[] = [];
    let tick = 0;
    let running = 0;
    while (p < end) {
      tick += vl();
      let status = u8();
      if (status < 0x80) { p--; status = running; if (!status) throw new MidiImportError('The MIDI file has data with no status byte'); } else if (status < 0xf0) running = status;
      if (status === 0xff) {
        const type = u8();
        const l = vl();
        need(l);
        const data = bytes.subarray(p, p + l);
        p += l;
        if (type === 0x51 && l === 3) events.push({ tick, kind: 'tempo', a: (data[0]! << 16) | (data[1]! << 8) | data[2]! });
        else if (type === 0x58 && l >= 2) events.push({ tick, kind: 'time', a: data[0]!, b: 2 ** data[1]! });
        else if (type === 0x59 && l >= 2) events.push({ tick, kind: 'key', a: (data[0]! << 24) >> 24, b: data[1]! });
        else if (type === 0x03) events.push({ tick, kind: 'name', text: String.fromCharCode(...data).replace(/\0/g, '').trim() });
        else if (type === 0x05 || type === 0x01) events.push({ tick, kind: type === 0x05 ? 'lyric' : 'text', text: decodeText(data) });
        else if (type === 0x2f) break;
      } else if (status === 0xf0 || status === 0xf7) {
        const l = vl();
        need(l);
        p += l;
      } else {
        const hi = status & 0xf0;
        const channel = status & 0x0f;
        const n = hi === 0xc0 || hi === 0xd0 ? 1 : 2;
        const d1 = u8();
        const d2 = n === 2 ? u8() : 0;
        if (hi === 0x90) events.push(d2 === 0 ? { tick, kind: 'off', channel, a: d1 } : { tick, kind: 'on', channel, a: d1, b: d2 });
        else if (hi === 0x80) events.push({ tick, kind: 'off', channel, a: d1 });
        else if (hi === 0xc0) events.push({ tick, kind: 'program', channel, a: d1 });
      }
    }
    p = end;
    tracks.push(events);
  }
  if (tracks.length === 0) throw new MidiImportError('The MIDI file has no tracks');
  return { division, tracks };
}

interface Note { start: number; end: number; midi: number; rawStart?: number; rawEnd?: number; velocity?: number | undefined }
interface Chord { start: number; end: number; midis: number[]; feet?: boolean }
/** Bass drum and pedal hi-hat are played with the feet. */
const isFoot = (midi: number): boolean => midi === 35 || midi === 36 || midi === 44;
interface Bar { start: number; len: number; time: TimeSignature }

export function parseMidi(bytes: Uint8Array, nextId: IdGenerator, options: MidiImportOptions = {}): MidiImportResult {
  const { division, tracks } = readSmf(bytes);
  const warnings: string[] = [];
  const unit = 960 / division;
  const toScore = (t: number) => Math.round(t * unit);
  let grid = options.grid === 'eighth' ? 480 : options.grid === '32nd' ? 120 : 240;
  const snap = (t: number) => Math.round(t / grid) * grid;

  // Lines: one per track and channel that plays notes.
  interface Line { name: string; program: number; channel: number; notes: Note[]; trackName: string; drums?: boolean; changes: { tick: number; program: number }[] }
  const lines: Line[] = [];
  const tempos: { tick: number; bpm: number }[] = [];
  const timeSigs: { tick: number; time: TimeSignature }[] = [];
  const keySigs: { tick: number; key: KeySignature }[] = [];
  let firstName = '';
  let drumNotes = 0;
  let unknownDrums = 0;
  let unsupportedTime = false;
  const lyricEvents: { tick: number; text: string }[] = [];
  const textEvents: { tick: number; text: string }[] = [];
  tracks.forEach((events, ti) => {
    const byChannel = new Map<number, Line>();
    const open = new Map<string, { start: number; line: Line; velocity: number }[]>();
    const programs = new Map<number, number>();
    let trackName = '';
    let last = 0;
    for (const e of [...events].sort((x, y) => x.tick - y.tick)) {
      last = Math.max(last, e.tick);
      if (e.kind === 'lyric') lyricEvents.push({ tick: toScore(e.tick), text: e.text ?? '' });
      else if (e.kind === 'text') textEvents.push({ tick: toScore(e.tick), text: e.text ?? '' });
      if (e.kind === 'name') { trackName ||= e.text ?? ''; firstName ||= ti === 0 ? e.text ?? '' : ''; }
      else if (e.kind === 'tempo') tempos.push({ tick: toScore(e.tick), bpm: 60_000_000 / e.a! });
      else if (e.kind === 'time') {
        if ([1, 2, 4, 8, 16, 32].includes(e.b!) && e.a! >= 1 && e.a! <= 32) timeSigs.push({ tick: toScore(e.tick), time: { beats: e.a!, beatType: e.b! } });
        else unsupportedTime = true;
      } else if (e.kind === 'key') keySigs.push({ tick: toScore(e.tick), key: { fifths: Math.max(-7, Math.min(7, e.a!)), mode: e.b === 1 ? 'minor' : 'major' } });
      else if (e.kind === 'program') {
        const line = byChannel.get(e.channel!);
        if (line && !line.drums && programs.get(e.channel!) !== e.a) line.changes.push({ tick: toScore(e.tick), program: e.a! });
        programs.set(e.channel!, e.a!);
      }
      else if (e.kind === 'on') {
        if (e.channel === 9) {
          // every hit on the drum channel goes to one drum part for this track; each note number is a drum, kept as it is
          drumNotes++;
          if (!(e.a! in DRUMS)) unknownDrums++;
          let dl = byChannel.get(9);
          if (!dl) { dl = { name: '', program: 0, channel: 9, notes: [], trackName, drums: true, changes: [] }; byChannel.set(9, dl); lines.push(dl); }
          dl.notes.push({ start: toScore(e.tick), end: toScore(e.tick), midi: e.a!, velocity: e.b! });
          continue;
        }
        let line = byChannel.get(e.channel!);
        if (!line) {
          line = { name: '', program: programs.get(e.channel!) ?? 0, channel: e.channel!, notes: [], trackName, changes: [] };
          byChannel.set(e.channel!, line);
          lines.push(line);
        }
        const k = `${e.channel}:${e.a}`;
        if (!open.has(k)) open.set(k, []);
        open.get(k)!.push({ start: e.tick, line, velocity: e.b! });
      } else if (e.kind === 'off' && e.channel !== 9) {
        const stack = open.get(`${e.channel}:${e.a}`);
        const on = stack?.shift();
        if (on) on.line.notes.push({ start: toScore(on.start), end: toScore(e.tick), midi: e.a!, velocity: on.velocity });
      }
    }
    for (const [k, stack] of open) for (const on of stack) on.line.notes.push({ start: toScore(on.start), end: toScore(last), midi: Number(k.split(':')[1]), velocity: on.velocity });
    for (const l of byChannel.values()) l.trackName = byChannel.size > 1 ? '' : trackName;
  });
  if (unsupportedTime) warnings.push('A time signature that cannot be written (such as 5/16) was ignored.');
  if (drumNotes > 0) warnings.push(`${drumNotes} drum hit${drumNotes === 1 ? '' : 's'} on channel 10 became a drum part: each hit is one General MIDI drum, written short (an eighth at most) on a percussion staff.${unknownDrums > 0 ? ` ${unknownDrums} used drum numbers outside the standard kit and are drawn on a default line.` : ''}`);
  const playing = lines.filter((l) => l.notes.length > 0);
  if (playing.length === 0) throw new MidiImportError('The MIDI file has no notes to import');

  // The grid has to divide every bar, or notes could not end on a barline (an eighth-note grid cannot hold 7/16).
  const asked = grid;
  while (grid > 120 && timeSigs.some((t) => ((3840 * t.time.beats) / t.time.beatType) % grid !== 0)) grid /= 2;
  if (grid !== asked) warnings.push(`A time signature here needs a finer grid than the one chosen, so notes were snapped to ${grid === 240 ? '16th' : '32nd'} notes.`);

  // Snap every note to the grid.
  for (const l of playing) {
    if (l.drums) {
      // a hit has no length in MIDI: write each as an eighth, or up to the next hit when that comes sooner
      // hands and feet are written as separate voices, so each hit lasts until the next one by the same limbs
      const startsOf = [false, true].map((feet) => [...new Set(l.notes.filter((n) => isFoot(n.midi) === feet).map((n) => snap(n.start)))].sort((a, b) => a - b));
      l.notes = l.notes.map((n) => {
        const s = snap(n.start);
        const next = startsOf[isFoot(n.midi) ? 1 : 0]!.find((x) => x > s);
        return { start: s, end: s + Math.max(grid, Math.min(480, next === undefined ? 480 : next - s)), midi: n.midi, rawStart: n.start, velocity: n.velocity };
      });
      continue;
    }
    l.notes = l.notes.map((n) => {
      const s = snap(n.start);
      let e = snap(n.end);
      if (e <= s) e = s + grid;
      return { start: s, end: e, midi: n.midi, rawStart: n.start, rawEnd: n.end, velocity: n.velocity };
    });
  }

  // Bars.
  const endAll = Math.max(...playing.flatMap((l) => l.notes.map((n) => n.end)));
  const sigs = [...timeSigs].sort((a, b) => a.tick - b.tick);
  const bars: Bar[] = [];
  let time: TimeSignature = sigs.find((s) => s.tick === 0)?.time ?? { beats: 4, beatType: 4 };
  if (sigs.length > 0 && sigs[0]!.tick > 0) time = sigs[0]!.tick <= 0 ? sigs[0]!.time : time;
  let at = 0;
  let si = sigs.findIndex((s) => s.tick > 0);
  if (si < 0) si = sigs.length;
  // Pick-up bar. MIDI has no mark for one, so look for the two ways files show it: a short opening time signature that gives way to the real one
  // (what notation programs write), or a silence of half a bar or more before the first note.
  let pickup = false;
  const ticksOf = (t: TimeSignature) => (3840 * t.beats) / t.beatType;
  const [s0, s1] = sigs;
  if (s0 && s1 && s0.tick === 0 && s0.time.beatType === s1.time.beatType && s0.time.beats < s1.time.beats && s1.tick === ticksOf(s0.time)) {
    bars.push({ start: 0, len: ticksOf(s0.time), time: s1.time });
    at = ticksOf(s0.time);
    time = s1.time;
    si = 2;
    pickup = true;
  }
  while (at < endAll) {
    while (si < sigs.length && sigs[si]!.tick <= at) { time = sigs[si]!.time; si++; }
    const len = (3840 * time.beats) / time.beatType;
    bars.push({ start: at, len, time });
    at += len;
    if (bars.length > MAX_BARS) throw new MidiImportError(`The piece is longer than ${MAX_BARS} bars, which is more than can be imported`);
  }
  const firstOnset = Math.min(...playing.flatMap((l) => l.notes.map((n) => n.start)));
  if (!pickup && bars.length > 1) {
    const b0 = bars[0]!;
    const beat = beatTicksFor(b0.time);
    const from = Math.floor(firstOnset / beat) * beat;
    // an upbeat leads into the downbeat, it is not held over it
    const heldOver = playing.some((l) => l.notes.some((n) => n.start < b0.len && n.end > b0.len));
    if (from >= b0.len / 2 && from < b0.len && !heldOver) {
      bars[0] = { start: from, len: b0.len - from, time: b0.time };
      pickup = true;
    }
  }
  if (pickup) warnings.push('The piece starts part-way through a bar, so the first bar was written as a pick-up bar.');
  const barIndex = (tick: number) => {
    let lo = 0;
    let hi = bars.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (bars[mid]!.start <= tick) lo = mid; else hi = mid - 1; }
    return lo;
  };

  // Tuplets: where the notes of a stretch (half a beat up to a whole bar of 4/4) sit on thirds or fifths of it and not on quarter-beat steps,
  // that stretch gets a tuplet grid: 3 in the time of 2 (triplets) or 5 in the time of 4 (quintuplets). Septuplets and the like are not supported by the score model.
  interface Span { start: number; len: number; actual: number; normal: number }
  const LENGTHS = [3840, 1920, 960, 480] as const; // biggest first, so quarter-note triplets are not mistaken for eighth ones
  const KINDS: Record<number, number[]> = { 3840: [3], 1920: [3, 5], 960: [3, 5], 480: [3] };
  const NORMAL: Record<number, number> = { 3: 2, 5: 4 };
  // the plain grid a stretch is compared against: quarter beats, or finer when a finer grid was asked for (so a run of 32nds is not taken for a tuplet)
  const straight = Math.min(grid, 240);
  const tupletSpans = new Map<Line, Map<number, Span>>(); // by span start; spans of one line never overlap
  let tripletCount = 0;
  let quintupletCount = 0;
  const spanStart = (t: number, len: number): number | undefined => {
    const b = bars[barIndex(t)]!;
    const start = b.start + Math.floor((t - b.start) / len) * len;
    return start + len <= b.start + b.len ? start : undefined; // a short last beat (3/8 and the like) never holds a tuplet
  };
  const spanOf = (t: number, spans: Map<number, Span> | undefined): Span | undefined => {
    if (!spans) return undefined;
    for (const len of LENGTHS) {
      const st = spanStart(t, len);
      const sp = st === undefined ? undefined : spans.get(st);
      if (sp && sp.len === len) return sp;
    }
    return undefined;
  };
  /** How well the times (ticks from the start of the span) fit `actual` equal slots: the total miss, against the total miss on quarter-beat steps. */
  const fit = (rel: number[], len: number, actual: number): { good: boolean; sumTuplet: number; sumStraight: number } => {
    const slot = len / actual;
    let evidence = 0;
    let sumStraight = 0;
    let sumTuplet = 0;
    for (const r of rel) {
      const dS = Math.abs(r - Math.round(r / straight) * straight);
      const dT = Math.abs(r - Math.round(r / slot) * slot);
      sumStraight += dS;
      sumTuplet += dT;
      if (dT + 20 < dS) evidence++;
    }
    return { good: evidence >= (actual === 3 ? 2 : 3) && sumTuplet < 0.6 * sumStraight, sumTuplet, sumStraight };
  };
  for (const l of playing) {
    const per = new Map<number, Map<number, number[]>>(LENGTHS.map((len) => [len, new Map()]));
    for (const n of l.notes) {
      for (const t of l.drums ? [n.rawStart!] : [n.rawStart!, n.rawEnd!]) {
        const isEnd = t === n.rawEnd && t !== n.rawStart;
        for (const len of LENGTHS) {
          const st = spanStart(t, len);
          if (st === undefined || (isEnd && t <= st)) continue;
          const map = per.get(len)!;
          const list = map.get(st) ?? [];
          list.push(t - st);
          map.set(st, list);
        }
      }
    }
    const set = new Map<number, Span>();
    for (const len of LENGTHS) {
      for (const [st, rel] of per.get(len)!) {
        if (spanOf(st, set)) continue; // inside a bigger tuplet already
        let best: { actual: number; sum: number } | undefined;
        for (const actual of KINDS[len]!) {
          const f = fit(rel, len, actual);
          if (f.good && (!best || f.sumTuplet < best.sum)) best = { actual, sum: f.sumTuplet };
        }
        if (best) {
          set.set(st, { start: st, len, actual: best.actual, normal: NORMAL[best.actual]! });
          if (best.actual === 3) tripletCount++;
          else quintupletCount++;
        }
      }
    }
    if (set.size === 0) continue;
    tupletSpans.set(l, set);
    const snapIn = (t: number, sp: Span): number => sp.start + Math.round((t - sp.start) / (sp.len / sp.actual)) * (sp.len / sp.actual);
    l.notes = l.notes.map((n) => {
      let start = n.start;
      let end = n.end;
      const ss = spanOf(n.rawStart!, set);
      if (ss) start = snapIn(n.rawStart!, ss);
      if (!l.drums) {
        const es = spanOf(n.rawEnd!, set);
        if (es && n.rawEnd! > es.start) end = snapIn(n.rawEnd!, es);
        if (end <= start) end = start + (ss ? ss.len / ss.actual : es ? es.len / es.actual : grid);
      }
      return { ...n, start, end };
    });
    if (l.drums) {
      // a hit lasts until the next one, an eighth at most, and never runs into (or out of) a tuplet's inside
      const startsOf = [false, true].map((feet) => [...new Set(l.notes.filter((n) => isFoot(n.midi) === feet).map((n) => n.start))].sort((a, b) => a - b));
      l.notes = l.notes.map((n) => {
        const sp = spanOf(n.start, set);
        const next = startsOf[isFoot(n.midi) ? 1 : 0]!.find((x) => x > n.start);
        let end = Math.min(n.start + 480, next ?? Infinity);
        if (sp) end = Math.min(end, n.start + sp.len / sp.actual, sp.start + sp.len);
        else {
          const ahead = [...set.values()].filter((x) => x.start > n.start && x.start < end).map((x) => x.start);
          if (ahead.length) end = Math.min(end, ...ahead);
        }
        return { ...n, end: Math.max(end, n.start + 1) };
      });
    }
  }
  // Every start and end must now be a place a note value can begin or stop: a slot inside a tuplet, a grid line outside one. Loose playing can
  // otherwise leave a note a fraction past a tuplet, which no note value fits.
  for (const [l, set] of tupletSpans) {
    const legal = (t: number): number => {
      const sp = spanOf(t, set);
      if (sp && t > sp.start) return sp.start + Math.round((t - sp.start) / (sp.len / sp.actual)) * (sp.len / sp.actual);
      return snap(t);
    };
    l.notes = l.notes.map((n) => {
      const start = Math.max(bars[0]!.start, legal(n.start)); // re-snapping must not move a note back out of a pick-up bar
      let end = legal(n.end);
      if (end <= start) {
        const sp = spanOf(start, set);
        end = sp ? start + sp.len / sp.actual : start + grid;
      }
      return { ...n, start, end };
    });
  }
  if (tripletCount + quintupletCount > 0) {
    const kinds = [tripletCount ? `${tripletCount} triplet${tripletCount === 1 ? '' : 's'}` : '', quintupletCount ? `${quintupletCount} quintuplet${quintupletCount === 1 ? '' : 's'}` : ''].filter(Boolean).join(' and ');
    warnings.push(`Tuplets were found and written as tuplets: ${kinds} (each a beat, half a beat, two beats or a bar of 4/4). Swung eighths count as triplets too. Septuplets and other tuplets are still rounded to the grid.`);
  }
  {
    let moved = 0;
    let total = 0;
    for (const l of playing) for (const n of l.notes) { total++; if (Math.abs(n.rawStart! - n.start) > grid / 4) moved++; }
    if (total > 0 && moved / total > 0.1) warnings.push(`${Math.round((moved / total) * 100)}% of the notes were not close to the ${grid === 480 ? 'eighth' : grid === 120 ? '32nd' : '16th'}-note grid and were moved onto it (played-in timing and tuplets other than eighth triplets are rounded). Try a finer grid if rhythms look wrong.`);
  }

  const first = bars[0]!;
  const measures: Measure[] = bars.map((b, i) => {
    const m: Measure = { id: nextId('measure'), voices: {} };
    if (i === 0 || b.time !== bars[i - 1]!.time && (b.time.beats !== bars[i - 1]!.time.beats || b.time.beatType !== bars[i - 1]!.time.beatType)) m.time = b.time;
    return m;
  });
  measures[0]!.time = first.time;
  if (pickup) measures[0]!.length = first.len;
  const keys = [...keySigs].sort((a, b) => a.tick - b.tick);
  let startKey: KeySignature = keys.find((k) => k.tick === 0)?.key ?? { fifths: 0, mode: 'major' };
  if (keys.length === 0) {
    const guess = estimateKey(playing.filter((l) => !l.drums).flatMap((l) => l.notes));
    if (guess) {
      startKey = guess;
      warnings.push(`The file has no key signature, so the key was estimated from the notes as ${keyName(guess)}. Check it: a wrong guess spells some notes with the wrong sharps or flats.`);
    } else if (playing.some((l) => !l.drums)) warnings.push('The file has no key signature, so C major was assumed and notes are spelled with sharps.');
  }
  measures[0]!.key = startKey;
  let currentKey = startKey;
  const keyByBar: KeySignature[] = bars.map(() => startKey);
  for (const k of keys) {
    if (k.tick === 0) continue;
    const bi = barIndex(k.tick);
    const when = bars[bi]!.start === k.tick ? bi : bi + 1;
    if (when < bars.length) {
      for (let j = when; j < bars.length; j++) keyByBar[j] = k.key;
      if (k.key.fifths !== currentKey.fifths || k.key.mode !== currentKey.mode) { measures[when]!.key = k.key; currentKey = k.key; }
    }
  }
  startKey = measures[0]!.key!;
  const tempoSorted = [...tempos].sort((a, b) => a.tick - b.tick);
  let lastBpm = 0;
  let tempoMidBar = false;
  for (const t of tempoSorted) {
    const bi = barIndex(t.tick);
    if (bars[bi]!.start !== t.tick && t.tick > 0) tempoMidBar = true;
    const bpm = Math.max(20, Math.min(300, Math.round(t.bpm)));
    if (bpm !== lastBpm && (bars[bi]!.start === t.tick || t.tick === 0 || bi === 0 || !measures[bi]!.tempo)) {
      measures[bi]!.tempo = { bpm, beatUnit: 'quarter' };
      lastBpm = bpm;
    }
  }
  if (tempoMidBar) warnings.push('A tempo change that falls inside a bar was moved to the start of that bar.');

  // Lyrics: karaoke files put them in "lyric" events, or (with an @K header) in plain text events. They belong to the line whose notes start with them.
  const karaoke = textEvents.some((e) => e.text.startsWith('@K'));
  const syllables = syllablesOf(lyricEvents.length > 0 ? lyricEvents : karaoke ? textEvents : []);
  const NEAR = 120; // an eighth of a beat: how far a syllable may be from its note
  let sung: Line | undefined;
  let sungCount = 0;
  for (const l of playing) {
    if (l.drums) continue;
    const count = syllables.filter((y) => l.notes.some((n) => Math.abs(n.rawStart! - y.tick) <= NEAR)).length;
    if (count > sungCount) { sung = l; sungCount = count; }
  }
  let dynamicCount = 0;
  let changeCount = 0;

  // Parts.
  const parts: Part[] = [];
  const usedNames = new Map<string, number>();
  playing.forEach((line, li) => {
    const sound = line.drums ? 'drums' : soundForProgram(line.program + 1) ?? 'piano';
    const soundName = SOUNDS.find((s) => s.key === sound)?.name ?? 'Piano';
    let name = line.trackName || soundName;
    const count = (usedNames.get(name) ?? 0) + 1;
    usedNames.set(name, count);
    if (count > 1) name = `${name} ${count}`;
    const id = `P${li + 1}`;

    const tb = tupletSpans.get(line);
    // Chords: notes that start and end together.
    const byKey = new Map<string, Chord>();
    for (const n of line.notes) {
      const feet = line.drums && isFoot(n.midi);
      const k = `${n.start}:${n.end}:${feet ? 'feet' : ''}`;
      const c: Chord = byKey.get(k) ?? { start: n.start, end: n.end, midis: [], ...(feet ? { feet } : {}) };
      if (!c.midis.includes(n.midi)) c.midis.push(n.midi);
      byKey.set(k, c);
    }
    const chords = [...byKey.values()].map((c) => ({ ...c, ...(line.drums ? { end: Math.min(c.end, bars[barIndex(c.start)]!.start + bars[barIndex(c.start)]!.len) } : {}), midis: c.midis.sort((a, b) => a - b) }));
    // One staff, or a treble and a bass staff when the line sits on both sides of middle C and has chords.
    const all = line.notes.map((n) => n.midi).sort((a, b) => a - b);
    const below = all.filter((m) => m < 60).length;
    const above = all.length - below;
    const hasChords = chords.some((c) => c.midis.length > 1) || chords.some((c, i) => chords.some((d, j) => i !== j && d.start < c.end && c.start < d.end));
    const twoStaves = !line.drums && hasChords && below >= all.length * 0.2 && above >= all.length * 0.2 && all[all.length - 1]! - all[0]! > 24;
    const median = all[Math.floor(all.length / 2)]!;
    const clefs: ClefSign[] = line.drums ? ['percussion'] : twoStaves ? ['treble', 'bass'] : [median < 55 ? 'bass' : 'treble'];
    parts.push({ id, name, sound, staves: clefs.map((clef, i) => ({ id: `${id}.${i}`, clef })) });

    const staffChords: Chord[][] = twoStaves ? [[], []] : [[]];
    for (const c of chords) {
      if (!twoStaves) { staffChords[0]!.push(c); continue; }
      const hi = c.midis.filter((m) => m >= 60);
      const lo = c.midis.filter((m) => m < 60);
      if (hi.length) staffChords[0]!.push({ ...c, midis: hi });
      if (lo.length) staffChords[1]!.push({ ...c, midis: lo });
    }
    let dropped = 0;
    const onsets: { tick: number; staff: number; event: ScoreEvent }[] = [];
    staffChords.forEach((list, staff) => {
      list.sort((a, b) => a.start - b.start || b.end - a.end);
      const voices: Chord[][] = [];
      const ends: number[] = [];
      // a drum part has two voices: hands (stems up) and feet (stems down)
      if (line.drums && list.some((c) => c.feet) && list.some((c) => !c.feet)) for (let i = 0; i < 2; i++) { voices.push([]); ends.push(0); }
      for (const c of list) {
        let v = line.drums && voices.length === 2 ? (c.feet ? 1 : 0) : ends.findIndex((e) => e <= c.start);
        if (v < 0 && voices.length < MAX_VOICES) { v = voices.length; voices.push([]); ends.push(0); }
        if (v < 0) { dropped += c.midis.length; continue; }
        voices[v]!.push(c);
        ends[v] = c.end;
      }
      voices.forEach((vc, vi) => {
        if (vc.length === 0) return;
        const key = voiceKey({ part: id, staff, voice: vi + 1 });
        const put = (from: number, to: number, midis: number[] | null) => {
          let pos = from;
          while (pos < to) {
            const b = barIndex(pos);
            const bar = bars[b]!;
            const segEnd = Math.min(to, bar.start + bar.len);
            // the pieces of this stretch: plain values, and eighth or quarter members of a triplet in triplet beats
            const pieces: { d: Duration; ticks: number; tuplet?: { actual: number; normal: number }; start?: boolean; stop?: boolean }[] = [];
            let q = pos;
            const plain = (from: number, upTo: number) => { for (const d of restDurationsFor(upTo - from, from - bar.start, beatTicksFor(bar.time), bar.len)) pieces.push({ d, ticks: durationTicks(d) }); };
            while (q < segEnd) {
              const span = spanOf(q, tb);
              if (span) {
                // inside a tuplet: some of its equal slots at a time, as one value; a value that fills the whole span is not a tuplet
                const slot = span.len / span.actual;
                const e = Math.min(segEnd, span.start + span.len);
                const slots = (e - q) / slot;
                const d = (q - span.start) % slot === 0 && slots >= 1 && slots < span.actual ? DURATIONS.find((x) => durationTicks(x) === (slots * slot * span.actual) / span.normal) : undefined;
                if (d) pieces.push({ d, ticks: slots * slot, tuplet: { actual: span.actual, normal: span.normal }, start: q === span.start, stop: e === span.start + span.len });
                else plain(q, e);
                q = e;
                continue;
              }
              // plain values up to the next tuplet (or the end of the stretch)
              let e = q;
              do {
                e = Math.min(segEnd, bar.start + (Math.floor((e - bar.start) / 480) + 1) * 480);
              } while (e < segEnd && !spanOf(e, tb));
              plain(q, e);
              q = e;
            }
            let cursor = pos;
            for (const pc of pieces) {
              cursor += pc.ticks;
              const last = cursor >= to;
              const tup = pc.tuplet ? { tuplet: pc.tuplet, ...(pc.start ? { tupletStart: true } : {}), ...(pc.stop ? { tupletStop: true } : {}) } : {};
              const ev: ScoreEvent = midis
                ? { id: nextId('note'), duration: pc.d, pitches: midis.map((m) => spellMidi(m, keyByBar[b]!.fifths)), tieToNext: !last, lyrics: {}, ...tup }
                : { id: nextId('rest'), duration: pc.d, pitches: [], tieToNext: false, lyrics: {}, ...tup };
              (measures[b]!.voices[key] ??= []).push(ev);
              if (midis && cursor - pc.ticks === from) onsets.push({ tick: from, staff, event: ev });
            }
            pos = segEnd;
          }
        };
        const gap = (from: number, to: number) => {
          if (to <= from) return;
          const bf = barIndex(from);
          const bt = barIndex(to);
          if (bf === bt) { put(from, to, null); return; }
          if (from > bars[bf]!.start) put(from, bars[bf]!.start + bars[bf]!.len, null);
          if (to > bars[bt]!.start) put(bars[bt]!.start, to, null);
        };
        let pos = bars[0]!.start;
        for (const c of vc) {
          gap(pos, c.start);
          put(c.start, c.end, c.midis);
          pos = c.end;
        }
        const lastBar = bars[barIndex(Math.max(0, pos - 1))]!;
        const barEnd = lastBar.start + lastBar.len;
        if (pos < barEnd) put(pos, barEnd, null);
      });
    });
    onsets.sort((a, b) => a.tick - b.tick || a.staff - b.staff);
    const firstAt = (test: (tick: number) => boolean) => onsets.find((o) => test(o.tick));
    for (const change of line.changes) {
      const on = firstAt((t) => t >= change.tick - NEAR);
      const to = SOUNDS.find((x) => x.key === soundForProgram(change.program + 1))?.name;
      if (on && to) { on.event.text = `to ${to}`; changeCount++; }
    }
    if (line === sung) {
      for (const y of syllables) {
        let best: (typeof onsets)[number] | undefined;
        let miss = NEAR + 1;
        for (const n of line.notes) {
          const d = Math.abs(n.rawStart! - y.tick);
          if (d >= miss) continue;
          const o = onsets.find((x) => x.tick === n.start && x.event.lyrics[1] === undefined);
          if (o) { best = o; miss = d; }
        }
        if (best) best.event.lyrics[1] = y.syllable;
      }
    }
    for (const [tick, dynamic] of dynamicsOf(line.notes, barIndex)) {
      const on = firstAt((t) => t === tick);
      if (on) { on.event.dynamic = dynamic; dynamicCount++; }
    }
    if (dropped > 0) warnings.push(`${name}: ${dropped} note${dropped === 1 ? '' : 's'} overlapped more than four voices allow and ${dropped === 1 ? 'was' : 'were'} left out.`);
    if (twoStaves) warnings.push(`${name}: split over a treble and a bass staff at middle C.`);
  });

  if (sung) warnings.push(`Lyrics were found and set under the notes of one line. Check the word breaks: MIDI files mark them in different ways.`);
  if (dynamicCount > 0) warnings.push(`${dynamicCount} dynamic mark${dynamicCount === 1 ? ' was' : 's were'} added from how hard the notes were played. They are a suggestion: change or delete them as you like.`);
  if (changeCount > 0) warnings.push(`A change of instrument part-way through a part is written as a note above the staff (${changeCount}); playback keeps the part's first sound.`);
  const title = options.title ?? (firstName || 'Imported MIDI');
  warnings.push('MIDI holds no note spelling, voices or bar structure: check the spelling, the voices and the bars before relying on this score.');
  return { score: { id: nextId('part'), title, parts, measures }, warnings };
}

const KEY_NAMES_MAJOR = ['C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'D♭', 'A♭', 'E♭', 'B♭', 'F'];
const keyName = (k: KeySignature): string => {
  const major = KEY_NAMES_MAJOR[((k.fifths % 12) + 12) % 12]!;
  if (k.mode === 'major') return `${major} major`;
  const minor = ['A', 'E', 'B', 'F♯', 'C♯', 'G♯', 'D♯', 'B♭', 'F', 'C', 'G', 'D'][((k.fifths % 12) + 12) % 12]!;
  return `${minor} minor`;
};

/**
 * Guesses a key from which pitch classes the notes use, weighted by length, by comparing with the usual major and minor profiles
 * (Krumhansl and Kessler's probe-tone ratings, the standard method). Returns nothing when there are too few notes to say.
 */
function estimateKey(notes: Note[]): KeySignature | undefined {
  if (notes.length < 8) return undefined;
  const weight = new Array<number>(12).fill(0);
  for (const n of notes) weight[n.midi % 12]! += Math.max(1, n.end - n.start);
  const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  const corr = (profile: number[], tonic: number): number => {
    const xs = weight.map((_, i) => weight[(i + tonic) % 12]!);
    const mx = xs.reduce((a, b) => a + b, 0) / 12;
    const my = profile.reduce((a, b) => a + b, 0) / 12;
    let num = 0;
    let dx = 0;
    let dy = 0;
    for (let i = 0; i < 12; i++) { num += (xs[i]! - mx) * (profile[i]! - my); dx += (xs[i]! - mx) ** 2; dy += (profile[i]! - my) ** 2; }
    return dx === 0 || dy === 0 ? 0 : num / Math.sqrt(dx * dy);
  };
  let best: { score: number; key: KeySignature } | undefined;
  // pitch class of a major tonic to its number of sharps (positive) or flats (negative)
  const fifthsOf = (pc: number): number => { const f = (pc * 7) % 12; return f > 6 ? f - 12 : f; };
  for (let t = 0; t < 12; t++) {
    for (const mode of ['major', 'minor'] as const) {
      const score = corr(mode === 'major' ? MAJOR : MINOR, t);
      const fifths = fifthsOf(mode === 'major' ? t : (t + 3) % 12);
      if (!best || score > best.score) best = { score, key: { fifths, mode } };
    }
  }
  return best && best.score > 0.3 ? best.key : undefined;
}

/** MIDI text is usually Latin-1 or UTF-8 and does not say which: take UTF-8 when the bytes are valid UTF-8. */
function decodeText(data: Uint8Array): string {
  try {
    return decodeURIComponent([...data].map((b) => `%${b.toString(16).padStart(2, '0')}`).join('')).replace(/\0/g, ''); // throws unless valid UTF-8
  } catch {
    return String.fromCharCode(...data).replace(/\0/g, '');
  }
}

/**
 * Turns lyric events into syllables. Files mark word breaks either with spaces (a syllable without a trailing space runs on into the next)
 * or with trailing hyphens; if neither appears, each event is a word of its own. Karaoke headers (@...) and line-break marks are dropped.
 */
function syllablesOf(events: { tick: number; text: string }[]): { tick: number; syllable: LyricSyllable }[] {
  const raw = [...events].sort((a, b) => a.tick - b.tick).map((e) => ({ tick: e.tick, text: e.text.startsWith('@') ? '' : e.text.replace(/^[/\\]/, ' ').replace(/[\r\n]/g, ' ') })).filter((e) => e.text.trim() !== '');
  const spaced = raw.some((e, i) => /\s$/.test(e.text) || (i > 0 && /^\s/.test(e.text)));
  const hyphened = !spaced && raw.some((e) => e.text.endsWith('-'));
  let inWord = false;
  return raw.map((e, i) => {
    const next = raw[i + 1];
    const text = e.text.trim().replace(/-+$/, '');
    const runsOn = next !== undefined && (e.text.trim().endsWith('-') ? true : spaced ? !/\s$/.test(e.text) && !/^\s/.test(next.text) : false) && (spaced || hyphened);
    const syllabic: LyricSyllable['syllabic'] = runsOn ? (inWord ? 'middle' : 'begin') : inWord ? 'end' : 'single';
    inWord = runsOn;
    return { tick: e.tick, syllable: { text: text || e.text.trim(), syllabic } };
  });
}

/**
 * Dynamic marks from note-on velocities: the average of each bar, marked where the level really changes. A file whose notes are all
 * about the same strength (most typed-in files) gets none.
 */
function dynamicsOf(notes: Note[], barIndex: (tick: number) => number): [number, Dynamic][] {
  const bars = new Map<number, { sum: number; n: number; first: number }>();
  for (const note of notes) {
    if (note.velocity === undefined) continue;
    const b = barIndex(note.start);
    const x = bars.get(b) ?? { sum: 0, n: 0, first: note.start };
    x.sum += note.velocity;
    x.n++;
    x.first = Math.min(x.first, note.start);
    bars.set(b, x);
  }
  const rows = [...bars.entries()].sort((a, b) => a[0] - b[0]).map(([, x]) => ({ level: x.sum / x.n, tick: x.first }));
  if (rows.length === 0 || Math.max(...rows.map((r) => r.level)) - Math.min(...rows.map((r) => r.level)) < 20) return [];
  const mark = (v: number): Dynamic => (v < 25 ? 'ppp' : v < 41 ? 'pp' : v < 57 ? 'p' : v < 72 ? 'mp' : v < 88 ? 'mf' : v < 104 ? 'f' : v < 120 ? 'ff' : 'fff');
  const out: [number, Dynamic][] = [];
  let at = -Infinity;
  let current: Dynamic | undefined;
  for (const r of rows) {
    const m = mark(r.level);
    if (m !== current && Math.abs(r.level - at) >= 12) { out.push([r.tick, m]); current = m; at = r.level; }
  }
  return out;
}

export const isMidiFile = (b: Uint8Array): boolean => b.length >= 4 && b[0] === 0x4d && b[1] === 0x54 && b[2] === 0x68 && b[3] === 0x64;

/** Opens a MusicXML (.musicxml, .xml, .mxl) or MIDI (.mid, .midi) file, whichever the bytes are. */
export function parseScoreFile(input: string | Uint8Array, nextId: IdGenerator, options: MidiImportOptions = {}): ImportResult {
  if (typeof input !== 'string' && isMidiFile(input)) {
    const r = parseMidi(input, nextId, options);
    return { score: r.score, warnings: r.warnings.map((message): ImportWarning => ({ code: 'midi', message })) };
  }
  return parseMusicXmlFile(input, nextId);
}
