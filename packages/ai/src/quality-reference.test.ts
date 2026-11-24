/**
 * Writes the "D-claude" reference pieces for the quality benchmark (no network, no model service): benchmarks/quality-2026-11/reference/<task>-<prompt>.notation.
 * Skipped unless QUALITY_REFERENCE is set.   QUALITY_REFERENCE=1 npx vitest run packages/ai/src/quality-reference.test.ts
 *
 * How they are made (this is what the manifest calls "D-claude"): Claude chose the soprano melody, the chords, the texture, the dynamics and the piano
 * figuration by hand, and the library's harmoniser wrote alto, tenor and bass under those chords (so the inner voices obey the theory rules). The
 * cadence in bar 8 and the sung words under every voice are written here too. Nothing else is generated. It is a reference for what a good writer can do
 * with the same checks, and also a test of the idea that the model should choose the musical ideas while the engine makes them correct.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { applyCommand, applyNotation, clearRegion, createSequentialIds, harmonise, parseMusicXml } from '@allegroscore/core';
import type { Score } from '@allegroscore/core';

const OUT = join(process.env.QUALITY_OUT ?? 'benchmarks/quality-2026-11', 'reference');
const gloria = (): Score => parseMusicXml(readFileSync(new URL('../../core/fixtures/choir-gloria.musicxml', import.meta.url), 'utf8'), createSequentialIds(5000)).score;
const staves = (s: Score) => s.parts.flatMap((p) => p.staves.map((_, i) => ({ part: p.id, staff: i })));

/* ---- the plan, shared by every version ---- */

/** One chord for each of the 28 beats of bars 1-7 (4/4, D major). Bar 8 is written by hand. */
const CHORDS = ['I', 'I', 'IV', 'IV', 'V', 'V', 'I', 'I', 'vi', 'vi', 'ii', 'ii', 'V', 'V', 'V', 'V', 'IV', 'IV', 'I', 'I', 'ii', 'ii', 'V', 'V', 'vi', 'vi', 'IV', 'IV'];
/** The words, as the original: two syllables per bar, on beats 1 and 3. */
const WORDS: [string, string][] = [['Glo-', '-ri-'], ['-a', 'in'], ['ex-', '-cel-'], ['-sis', 'De-'], ['-o', 'Glo-'], ['-ri-', '-a'], ['in', 'ex-'], ['-cel-', '-sis']];

/** Soprano 1 tokens, one string per bar; the words are put on beats 1 and 3 by `withWords`. */
const MELODY_PLAIN = [
  'F#5q. E5e G5q D5q',
  'C#5q. D5e F#5q A5q',
  'D5q. F#5e G5q E5q',
  'C#5q. D5e E5q C#5q',
  'B4q. A4e F#5q D5q',
  'G5q. F#5e E5q C#5q',
  'D5q. C#5e B4q D5q',
  'D5q. C#5e D5h',
];
const MELODY_BAROQUE = [
  'F#5q. E5e G5e A5e G5s F#5s E5s D5s',
  'C#5q. D5e F#5e A5e A5s G5s F#5s E5s',
  'D5q. F#5e G5q E5s D5s C#5s B4s',
  'C#5q. D5e E5q !trill C#5q',
  'B4q. A4e F#5e A5e D5s E5s F#5s G5s',
  'G5q. F#5e E5q C#5s B4s C#5s D5s',
  'D5q. C#5e B4q G5s F#5s E5s D5s',
  'D5q. C#5e !trill D5h',
];

/** Original soprano of the demo piece, for the "build up from one line" task. */
const MELODY_ORIGINAL = ['F#5h B4h', 'C#5h F#5h', 'D5h G5h', 'C#5h C#5h', 'B4h F#5h', 'G5h C#5h', 'D5h B4h', 'C#5h F#5h'];
const CHORDS_ORIGINAL = ['I', 'I', 'IV', 'IV', 'V', 'V', 'I', 'I', 'vi', 'vi', 'ii', 'ii', 'V', 'V', 'V7', 'V7', 'IV', 'IV', 'I', 'I', 'ii', 'ii', 'V', 'V', 'vi', 'vi', 'IV', 'IV', 'V', 'V', 'I', 'I'];

/* ---- small helpers ---- */

const BEATS: Record<string, number> = { w: 4, h: 2, q: 1, e: 0.5, s: 0.25, t: 0.125 };
const dur = (code: string): number => BEATS[code[0]!]! * (code.endsWith('.') ? 1.5 : 1);
const codeFor = (beats: number): string => {
  for (const c of ['w', 'h.', 'h', 'q.', 'q', 'e.', 'e', 's']) if (Math.abs(dur(c) - beats) < 1e-9) return c;
  throw new Error(`no note value for ${beats} beats`);
};

interface Tok { text: string; mark: string; pitch: string | null; code: string }
/** Splits a line of notation into notes (with any marks before them). */
function parse(line: string): Tok[] {
  const out: Tok[] = [];
  let mark = '';
  for (const t of line.trim().split(/\s+/)) {
    if (t.startsWith('!') || t === '(' || t === ')') { mark += `${t} `; continue; }
    const m = /^(\[[^\]]+\]|[A-G][#b]*\d|R)([whqest]\.?)(\{.*\})?$/.exec(t);
    if (!m) throw new Error(`cannot read token '${t}' in '${line}'`);
    out.push({ text: t, mark, pitch: m[1]!, code: m[2]! });
    mark = '';
  }
  return out;
}
const render = (toks: Tok[]): string => toks.map((t) => `${t.mark}${t.pitch}${t.code}${(t as Tok & { lyric?: string }).lyric ? `{${(t as Tok & { lyric?: string }).lyric}}` : ''}`).join(' ');

/** Puts the bar's two syllables on the notes that start on beats 1 and 3; a note that runs across beat 3 is split there so the second word has a note. */
function withWords(line: string, words: [string, string], notes = true): string {
  const toks = parse(line);
  const out: (Tok & { lyric?: string })[] = [];
  let at = 0;
  for (const t of toks) {
    const len = dur(t.code);
    if (t.pitch !== 'R' && at < 2 && at + len > 2 + 1e-9) {
      out.push({ ...t, code: codeFor(2 - at) });
      out.push({ ...t, mark: '', code: codeFor(at + len - 2) });
    } else out.push({ ...t });
    at += len;
  }
  let pos = 0;
  for (const t of out) {
    if (notes && t.pitch !== 'R' && Math.abs(pos) < 1e-9) t.lyric = words[0];
    if (notes && t.pitch !== 'R' && Math.abs(pos - 2) < 1e-9) t.lyric = words[1];
    pos += dur(t.code);
  }
  return render(out);
}

/* ---- scale helpers for thirds below (D major) ---- */
// Names in pitch order: ... B4 C#5 D5 E5 F#5 G5 A5 B5 C#6 ... (the octave number changes at C#, the first note of this list, as it does at C).
const SC = ['C#', 'D', 'E', 'F#', 'G', 'A', 'B'];
const idx = (p: string): number => { const m = /^([A-G][#b]*)(\d)$/.exec(p)!; return Number(m[2]) * 7 + SC.indexOf(m[1]!); };
const name = (i: number): string => { const o = Math.floor(i / 7); return `${SC[i - o * 7]!}${o}`; };
const thirdBelow = (p: string): string => name(idx(p) - 2);

/** Soprano 2 rests for two beats, then sings the rest of the bar a third below Soprano 1 (so the sopranos run in thirds where Soprano 2 does not collide with the alto). */
function thirdsFromBeat3(line: string, bar: number): string {
  if (bar === 7) return 'Rh A4h';
  if (![0, 1, 4, 6].includes(bar)) return 'Rw'; // bars 3, 4 and 6 are left out: there Soprano 2 would sit on top of the alto
  const toks = parse(line);
  let at = 0;
  const tail: string[] = [];
  for (const t of toks) {
    if (at >= 2 - 1e-9) tail.push(`${t.mark}${t.pitch}${t.code}`);
    at += dur(t.code);
  }
  return `Rh ${thirdsBelow(tail.join(' '))}`;
}

/** Soprano 2 sings the same rhythm and words a third below Soprano 1. */
function thirdsBelow(line: string): string {
  return line.replace(/(\[[^\]]+\]|[A-G][#b]*\d)(?=[whqest]\.?)/g, (p) => (p.startsWith('[') ? p : thirdBelow(p)));
}

/* ---- the inner voices: alto, tenor, bass from the harmoniser ---- */

function innerVoices(score: Score, melodyLines: string[], chords: string[], lastBar: number): { A1: string[]; T1: string[]; B1: string[] } {
  const base = clearAll(score);
  const text = `#allegro 0.2\n${melodyLines.slice(0, lastBar + 1).map((l, i) => `m${i + 1}\nS1: ${l}`).join('\n')}`;
  const applied = applyNotation(base, text, { nextId: createSequentialIds(40000), range: { fromMeasure: 0, toMeasure: lastBar, staves: [{ part: 'S1', staff: 0 }] } });
  expect(applied.errors).toEqual([]);
  const scored = applyCommand(base, { type: 'batch', commands: applied.commands });
  const h = harmonise(scored, { melody: { part: 'S1', staff: 0 }, targets: [{ part: 'A1', staff: 0 }, { part: 'T1', staff: 0 }, { part: 'B1', staff: 0 }], fromMeasure: 0, toMeasure: lastBar, forceChords: chords });
  if ('error' in h) throw new Error(h.error);
  const out: Record<'A1' | 'T1' | 'B1', string[]> = { A1: [], T1: [], B1: [] };
  let bar = -1;
  for (const raw of h.notation.split('\n')) {
    const m = /^m(\d+)/.exec(raw);
    if (m) { bar = Number(m[1]) - 1; continue; }
    const v = /^(A1|T1|B1):\s*(.*)$/.exec(raw);
    if (v && bar >= 0) out[v[1] as 'A1']![bar] = v[2]!;
  }
  return out;
}
function clearAll(score: Score): Score {
  return applyCommand(score, clearRegion(score, { staves: staves(score), fromMeasure: 0, toMeasure: score.measures.length - 1 }));
}

/* ---- the piano ---- */

const VOICING: Record<string, [string, string, string]> = { I: ['D4', 'F#4', 'A4'], IV: ['D4', 'G4', 'B4'], V: ['C#4', 'E4', 'A4'], V7: ['C#4', 'E4', 'G4'], vi: ['D4', 'F#4', 'B4'], ii: ['E4', 'G4', 'B4'] };
const ROOT: Record<string, string> = { I: 'D', IV: 'G', V: 'A', V7: 'A', vi: 'B', ii: 'E' };
const half = (chords: string[], bar: number, h: 0 | 1) => chords[bar * 4 + h * 2]!;

/** Right hand: broken chords in eighths (baroque version: sixteenths, up and down); left hand: the root in octaves. */
function piano(chords: string[], bars: number, style: 'plain' | 'baroque'): { rh: string[]; lh: string[] } {
  const rh: string[] = [];
  const lh: string[] = [];
  for (let b = 0; b < bars; b++) {
    const rhBar: string[] = [];
    const lhBar: string[] = [];
    for (const h of [0, 1] as const) {
      const c = half(chords, b, h);
      const [l, m, hi] = VOICING[c]!;
      if (style === 'plain') rhBar.push(`${l}e ${m}e ${hi}e ${m}e`);
      else rhBar.push(`${l}s ${m}s ${hi}s ${m}s ${hi}s ${m}s ${l}s ${m}s`);
      const r = ROOT[c]!;
      lhBar.push(style === 'plain' ? `[${r}3 ${r}2]h` : `${r}2q ${r}3e ${r}2e`);
    }
    rh.push(rhBar.join(' '));
    lh.push(lhBar.join(' '));
  }
  return { rh, lh };
}

/* ---- assembling a whole piece ---- */

interface Piece {
  /** Notation text for the whole range, ready for `applyNotation`. */
  text: string;
  meta: { title: string; explanation: string };
}

function assemble(opts: { melody: string[]; chords: string[]; style: 'plain' | 'baroque'; thirds: boolean; title: string; explanation: string; includeS1: boolean }): Piece {
  const score = gloria();
  const inner = innerVoices(score, opts.melody, opts.chords, 6);
  const pn = piano(opts.chords, 7, opts.style);
  const bars: string[] = [];
  for (let b = 0; b < 8; b++) {
    const lines: string[] = [];
    const w = WORDS[b]!;
    const dyn = b === 0 ? '!mp ' : b === 4 ? '!mf ' : b === 6 ? '!f ' : '';
    const s1 = withWords(opts.melody[b]!, w);
    if (opts.includeS1) lines.push(`S1: ${dyn}${s1}`);
    lines.push(`S2: ${opts.thirds ? withWords(thirdsFromBeat3(opts.melody[b]!, b), w) : 'Rw'}`);
    if (b < 7) {
      lines.push(`A1: ${withWords(inner.A1[b]!, w)}`);
      lines.push('A2: Rw');
      lines.push(`T1: ${withWords(inner.T1[b]!, w)}`);
      lines.push('T2: Rw');
      lines.push(`B1: ${withWords(inner.B1[b]!, w)}`);
      lines.push('B2: Rw');
      lines.push(`PNO@1: ${dyn}${pn.rh[b]}`);
      lines.push(`PNO@2: ${pn.lh[b]}`);
    } else {
      // bar 8: V with a 4-3 suspension in the soprano, then the final chord
      lines.push(`A1: E4h{${w[0]}} F#4h{${w[1]}}`);
      lines.push('A2: Rw');
      lines.push(`T1: C#4h{${w[0]}} A3h{${w[1]}}`);
      lines.push('T2: Rw');
      lines.push(`B1: A2h{${w[0]}} D3h{${w[1]}}`);
      lines.push('B2: Rw');
      lines.push(opts.style === 'plain' ? 'PNO@1: C#4e E4e A4e E4e [D4 F#4 A4 D5]h' : 'PNO@1: C#4s E4s A4s E4s C#4s E4s A4s E4s [D4 F#4 A4 D5]h');
      lines.push(opts.style === 'plain' ? 'PNO@2: [A3 A2]h [D3 D2]h' : 'PNO@2: A2q A3e A2e [D3 D2]h');
    }
    bars.push(`m${b + 1}\n${lines.join('\n')}`);
  }
  return { text: `#allegro 0.2\n${bars.join('\n')}\n`, meta: { title: opts.title, explanation: opts.explanation } };
}

function write(name: string, piece: Piece) {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, `${name}.notation`), piece.text);
  writeFileSync(join(OUT, `${name}.notation.json`), JSON.stringify(piece.meta, null, 2));
}

describe.skipIf(!process.env.QUALITY_REFERENCE)('reference pieces by Claude', () => {
  it('writes T1-P1 (more interesting, singable), T1-P2 (baroque), T2-P1 (build up from the melody) and T3-P1 (continue the phrase)', () => {
    const t1p1 = assemble({
      melody: MELODY_PLAIN, chords: CHORDS, style: 'plain', thirds: false, includeS1: true,
      title: 'Claude by hand: clearer lines, a half cadence and a 4-3 suspension',
      explanation: 'Soprano 1 is rewritten with dotted rhythms and passing notes, building from a half cadence in bar 4 to a climax in bar 6 and a 4-3 suspension at the final cadence. The eight parts of block chords become four real voices (the other four rest), with the piano as flowing broken chords. Dynamics grow from mp to f. Alto, tenor and bass come from the library harmoniser under chords chosen by Claude.',
    });
    write('T1-P1', t1p1);
    const t1p2 = assemble({
      melody: MELODY_BAROQUE, chords: CHORDS, style: 'baroque', thirds: true, includeS1: true,
      title: 'Claude by hand: baroque runs in thirds, trills, busy piano',
      explanation: 'Soprano 1 has sixteenth-note scale runs that lead into each next bar, and trills at the half cadence and the end. Soprano 2 joins for the second half of bars 1, 2, 5 and 7, a third below Soprano 1, so the sopranos run in parallel thirds. The piano plays sixteenth-note figuration over a bass that moves in quavers. Alto, tenor and bass come from the library harmoniser under chords chosen by Claude; bar 8 ends on a 4-3 suspension.',
    });
    write('T1-P2', t1p2);
    const t2 = assemble({
      melody: MELODY_ORIGINAL, chords: CHORDS_ORIGINAL.filter((_, i) => i < 28), style: 'plain', thirds: false, includeS1: false,
      title: 'Claude: other parts and piano under the original melody',
      explanation: 'The soprano melody is left exactly as it was. Alto, tenor and bass are written by the library harmoniser under the chords the melody implies; the other four voices rest and the piano plays flowing broken chords. Dynamics grow from mp to f.',
    });
    write('T2-P1', t2); // the original melody ends C#5 F#5, which the bar-8 V-I voicing also fits
    // task 3: only Soprano 1 bars 5-8
    const t3 = `#allegro 0.2\n${[4, 5, 6, 7].map((b) => `m${b + 1}\nS1: ${(b === 4 ? '!mf ' : b === 6 ? '!f ' : '')}${withWords(MELODY_PLAIN[b]!, WORDS[b]!)}`).join('\n')}\n`;
    write('T3-P1', { text: t3, meta: { title: 'Claude by hand: a rising answer, a climax in bar 6 and a suspension at the end', explanation: 'Bars 5-8 answer the first phrase (which ends on a half cadence) with a higher entry, a climb to G5 in bar 6, and a close on D with a 4-3 suspension, keeping the words going.' } });
    expect(existsSync(join(OUT, 'T3-P1.notation'))).toBe(true);
  });
});
