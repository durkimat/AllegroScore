/**
 * Thousands of random editing steps, checking after each that what is stored, what is drawn (the MusicXML the page is laid out from,
 * read as a musician would read it) and what is heard all agree.
 */
import { describe, expect, it } from 'vitest';
import {
  CommandError, applyCommand, createScore, createSequentialIds, deleteToRest, dur, eventTicks, keyAlter, measureLength, parseMusicXml, placeEventAcross,
  setDots, setEventDuration, toMidi, toggleSlur, toggleTie, validateScore, voiceKey, writeMusicXml,
} from '@allegroscore/core';
import type { Command, Pitch, Score, ScoreEvent, Step } from '@allegroscore/core';
import { buildPlayback } from './playback';

const KEY = voiceKey({ part: 'S1', staff: 0, voice: 1 });
const ALTER: Record<string, number> = { 'flat-flat': -2, flat: -1, natural: 0, sharp: 1, 'double-sharp': 2 };

function random(seed: number) {
  let a = seed;
  const next = () => ((a = (a * 48271) % 2147483647), a / 2147483647);
  return <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)]!;
}

const events = (s: Score): ScoreEvent[] => s.measures.flatMap((m) => m.voices[KEY] ?? []);
const same = (a: Pitch[], b: Pitch[]) => a.length === b.length && a.every((p, i) => toMidi(p) === toMidi(b[i]!) && p.step === b[i]!.step);

/** What is heard, worked out from the stored notes: tied notes are one long note. */
function expected(s: Score): string[] {
  const list: { e: ScoreEvent; at: number; bar: number }[] = [];
  let bar = 0;
  s.measures.forEach((m, mi) => {
    let at = bar;
    for (const e of m.voices[KEY] ?? []) {
      list.push({ e, at, bar: mi });
      at += eventTicks(e);
    }
    bar += measureLength(s, mi);
  });
  const out: string[] = [];
  let from: number | undefined;
  list.forEach(({ e, at }, i) => {
    const end = at + eventTicks(e);
    const next = list[i + 1];
    if (e.tieToNext && next && next.at === end && same(e.pitches, next.e.pitches)) {
      from ??= at;
      return;
    }
    for (const p of e.pitches) out.push(`${from ?? at}-${end}:${toMidi(p)}`);
    from = undefined;
  });
  return out;
}

/** Reads the drawn signs: key signature, accidentals carried through the bar, and ties. Returns where they disagree with the sound. */
function misread(xml: string, fifths: number): string[] {
  const wrong: string[] = [];
  let open = new Map<string, number>();
  xml.split('</measure>').forEach((bar, mi) => {
    const state = new Map<string, number>();
    for (const [note] of bar.matchAll(/<note [^>]*>.*?<\/note>/g)) {
      const step = /<step>(.)<\/step>/.exec(note)?.[1] as Step | undefined;
      if (!step) continue;
      const line = `${step}${/<octave>(\d)/.exec(note)![1]}`;
      const stored = Number(/<alter>(-?\d)<\/alter>/.exec(note)?.[1] ?? 0);
      const sign = /<accidental>(.*?)<\/accidental>/.exec(note)?.[1];
      let read: number;
      if (note.includes('<tied type="stop"/>')) {
        if (!open.has(line)) wrong.push(`bar ${mi + 1}: a tie ends on ${line} but none started`);
        read = open.get(line) ?? stored;
        open.delete(line);
      } else {
        if (sign) state.set(line, ALTER[sign]!);
        read = state.get(line) ?? keyAlter({ fifths, mode: 'major' }, step);
      }
      if (read !== stored) wrong.push(`bar ${mi + 1}: ${line} reads as ${read} but sounds as ${stored}`);
      if (note.includes('<tied type="start"/>')) open.set(line, read);
    }
  });
  if (open.size > 0 && !xml.split('</measure>').at(-2)!.includes('<tied type="start"/>')) wrong.push(`ties with no end: ${[...open.keys()].join(', ')}`);
  open = new Map();
  return wrong;
}

const shape = (s: Score) => s.measures.map((m) => (m.voices[KEY] ?? []).map((e) => `${e.duration.base}.${e.duration.dots}:${e.pitches.map(toMidi).join('+')}`).join(' '));

describe('random editing', () => {
  it('keeps the bars full, and what is drawn, what is stored and what is heard in step', () => {
    const problems: string[] = [];
    for (let seed = 1; seed <= 150 && problems.length === 0; seed++) {
      const pick = random(seed);
      const nextId = createSequentialIds();
      const fifths = pick([-4, -2, -1, 0, 1, 2, 4]);
      const time = pick([{ beats: 4, beatType: 4 }, { beats: 3, beatType: 4 }, { beats: 6, beatType: 8 }] as const);
      let s = createScore({ parts: [{ id: 'S1', name: 'S', clefs: ['treble'] }], measures: 3, time, key: { fifths, mode: 'major' } }, nextId);
      const done: string[] = [];
      for (let n = 0; n < 40 && problems.length === 0; n++) {
        const op = pick(['place', 'place', 'place', 'place', 'tie', 'tie', 'dot', 'length', 'delete', 'slur'] as const);
        const notes = events(s).filter((e) => e.pitches.length > 0);
        let command: Command | undefined;
        try {
          if (op === 'place') {
            const measure = pick(s.measures);
            const step = pick(['C', 'D', 'E'] as const);
            const pitch: Pitch = { step, octave: pick([5, 5, 4]), alter: keyAlter({ fifths, mode: 'major' }, step) + pick([0, 0, 0, 1, -1]) as Pitch['alter'] };
            command = placeEventAcross(s, { measureId: measure.id, voice: { part: 'S1', staff: 0, voice: 1 }, startTicks: pick([0, 1, 2, 3, 4, 5, 6, 8]) * 480, duration: dur(pick(['half', 'quarter', 'quarter', 'eighth', 'eighth', '16th'])), pitches: [pitch] }, nextId);
          } else if (notes.length > 0) {
            const e = pick(notes);
            if (op === 'tie') command = toggleTie(s, e.id);
            else if (op === 'dot') command = setDots(s, e.id, e.duration.dots ? 0 : 1, nextId);
            else if (op === 'length') command = setEventDuration(s, e.id, dur(pick(['half', 'quarter', 'eighth'])), nextId);
            else if (op === 'delete') command = deleteToRest(s, e.id);
            else command = toggleSlur(s, e.id, pick(notes).id);
          }
          if (command) s = applyCommand(s, command);
        } catch (error) {
          if (!(error instanceof CommandError)) throw error;
          continue;
        }
        done.push(op);
        const fail = (what: string) => problems.push(`seed ${seed} after ${done.length} steps (${done.slice(-4).join(', ')}): ${what}`);
        const invalid = validateScore(s);
        if (invalid.length > 0) fail(JSON.stringify(invalid[0]));
        const xml = writeMusicXml(s);
        for (const w of misread(xml, fifths)) fail(w);
        let openSlur = 0;
        for (const m of xml.matchAll(/<slur type="(start|stop)" number="1"/g)) {
          openSlur += m[1] === 'start' ? 1 : -1;
          if (openSlur < 0 || openSlur > 1) break;
        }
        if (openSlur !== 0) fail('a slur is drawn with one end');
        const heard = buildPlayback(s).notes.map((x) => `${x.startTick}-${x.endTick}:${x.midi}`);
        if (heard.join() !== expected(s).join()) fail(`heard ${heard.join(' ')} but written ${expected(s).join(' ')}`);
        const reopened = parseMusicXml(xml, createSequentialIds()).score;
        if (shape(reopened).join('|') !== shape(s).join('|')) fail(`saved and reopened as ${shape(reopened).join('|')} instead of ${shape(s).join('|')}`);
      }
    }
    expect(problems).toEqual([]);
  }, 60000);
});
