/**
 * Accuracy test, version 2: harder items, because gemini-4-neon scored at the top on version 1 with and without grounding (docs/ACCURACY-TEST-PLAN.md).
 *  - hidden faults: eight-bar four-part passages with none, one or two faults; the answer must name each fault and its bar, and nothing else;
 *  - hard chords: applied chords, chromatic roots, inverted sevenths and changes between beats, in real songs;
 *  - composing to several demands: harmonise an eight-bar melody with cadences (and sometimes a suspension) at named bars, every demand checked on its own.
 */
import { analyse, applyCommand, applyNotation, createScore, createSequentialIds, textToKey } from '@allegroscore/core';
import type { Score } from '@allegroscore/core';
import { scoreFor } from '@allegroscore/techniques';
import type { Technique } from '@allegroscore/techniques';
import { FAULTS, answerLine, chordItems, everything, problemsOf } from './accuracy';
import type { Item, Song } from './accuracy';

const seeded = (seed: number) => {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
};

/* ---- four-part scores of several bars ---- */

const VOICES = [['S', 'Soprano', 'treble'], ['A', 'Alto', 'treble'], ['T', 'Tenor', 'treble8vb'], ['B', 'Bass', 'bass']] as const;

export function choirScore(bars: number, key: string): Score {
  let s = createScore({ parts: VOICES.map(([id, name, clef]) => ({ id, name, clefs: [clef] as never, sound: 'choir' })), measures: bars }, createSequentialIds(1));
  const [tonic, mode] = key.split(' ');
  s = applyCommand(s, { type: 'setKey', measureId: s.measures[0]!.id, key: textToKey(tonic!, mode!)! });
  return s;
}

/** One notation string per bar ("S: ...\nA: ..."), or undefined if any of it does not apply cleanly. */
export function fromBars(bars: string[], key: string): Score | undefined {
  const s = choirScore(bars.length, key);
  const r = applyNotation(s, `#allegro 0.2\n${bars.map((b, i) => `m${i + 1}\n${b}`).join('\n')}`, { nextId: createSequentialIds(2000), range: everything(s) });
  return r.errors.length > 0 ? undefined : applyCommand(s, { type: 'batch', commands: r.commands });
}

/* ---- hidden faults ---- */

interface Fault { rule: string; bar: number }
const faultsIn = (s: Score): Fault[] => {
  const seen = new Map<string, Fault>();
  for (const p of problemsOf(s)) seen.set(`${p.code}@${p.measureNumber}`, { rule: p.code, bar: p.measureNumber });
  return [...seen.values()].sort((a, b) => a.bar - b.bar || a.rule.localeCompare(b.rule));
};
const faultText = (f: Fault) => `${FAULTS[f.rule] ?? f.rule} in bar ${f.bar}`;

const STEPS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
/** A copy of `bars` with one note of bar `at` moved by scale steps so that exactly the new fault (that rule, in that bar) appears, on top of the ones already there. */
function plantAt(bars: string[], key: string, at: number, rule: string, random: () => number): string[] | undefined {
  const existing = faultsIn(fromBars(bars, key)!).map(faultText);
  const alone = (b: string) => { const s = fromBars([b], key); return s ? faultsIn(s) : undefined; };
  const bar = bars[at]!;
  const tokens = [...bar.matchAll(/(?<![A-Za-z])([A-G])(#|b)?(\d)(?=[whqest\]\s]|$)/g)];
  const moves = [1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 7, -7, 9, -9];
  const choices = tokens.flatMap((t) => moves.map((move) => ({ t, move }))).map((c) => ({ ...c, order: Math.abs(c.move) + random() * 3 })).sort((a, b) => a.order - b.order);
  for (const { t, move } of choices) {
    const to = STEPS.indexOf(t[1]!) + 7 * Number(t[3]) + move;
    const changed = `${bar.slice(0, t.index)}${STEPS[((to % 7) + 7) % 7]}${Math.floor(to / 7)}${bar.slice(t.index + t[0].length)}`;
    const next = bars.map((b, i) => (i === at ? changed : b));
    const score = fromBars(next, key);
    if (!score) continue;
    const now = faultsIn(score).map(faultText);
    // exactly one new entry, the wanted one; it must show within the bar by itself, so that no one has to judge which side of a barline it belongs to
    if (now.length === existing.length + 1 && now.includes(faultText({ rule, bar: at + 1 })) && existing.every((e) => now.includes(e)) && alone(changed)?.some((f) => f.rule === rule)) return next;
  }
  return undefined;
}

const LIMITS = 'Judge only these four faults. Parallel fifths or octaves: two voices a perfect fifth (or an octave or unison) apart both move in the same direction and are the same kind of interval apart again; for this question, fifths or octaves reached by voices moving in opposite directions do not count. Voice crossing: a voice goes above the voice that should be higher. Voices spaced too far apart: more than an octave between soprano and alto, or between alto and tenor. A note outside its voice\'s range: soprano C4-G5, alto G3-D5, tenor C3-G4, bass E2-D4.';

/** Eight-bar passages built from clean one-bar library examples in one key, joined only where the join stays clean; then 0, 1 or 2 faults are hidden in them. */
export function hiddenFaultItems(library: Technique[], plan: number[] = [1, 2, 1, 2, 0, 1, 2, 1, 2, 0], key = 'C major'): Item[] {
  const seen = new Set<string>();
  const pool = library.flatMap((t) => t.examples.filter((x) => x.kind === 'good' && x.key === key && ['S:', 'A:', 'T:', 'B:'].every((v) => x.notation.includes(v)) && !/R[whqest]|~|:\d|<|\[/.test(x.notation)))
    .map((x) => x.notation.trim())
    .filter((n) => { if (seen.has(n)) return false; seen.add(n); const r = scoreFor(n, key); return !r.error && r.score.measures[0]!.time === undefined ? true : !r.error; })
    .filter((n) => { const s = fromBars([n], key); return s !== undefined && faultsIn(s).length === 0; });
  const random = seeded(20261126);
  const items: Item[] = [];
  const rules = Object.keys(FAULTS);
  let nextRule = 0;
  for (let attempt = 0; items.length < plan.length && attempt < plan.length * 12; attempt++) {
    const shuffled = [...pool].map((n) => ({ n, at: random() })).sort((a, b) => a.at - b.at).map((x) => x.n);
    const bars: string[] = [];
    for (const candidate of shuffled) {
      if (bars.length === 8) break;
      const s = fromBars([...bars, candidate], key);
      if (s && faultsIn(s).length === 0) bars.push(candidate);
    }
    if (bars.length < 8) continue;
    const wanted = plan[items.length]!;
    let planted: string[] | undefined = bars;
    const used: number[] = [];
    for (let k = 0; k < wanted && planted; k++) {
      const rule = rules[(nextRule + k) % rules.length]!;
      let done: string[] | undefined;
      const start = 1 + Math.floor(random() * 6);
      for (let step = 0; step < 8 && !done; step++) {
        const at = (start + step) % 8;
        if (used.some((u) => Math.abs(u - at) < 2)) continue;
        done = plantAt(planted, key, at, rule, random);
        if (done) used.push(at);
      }
      planted = done;
    }
    if (!planted) continue;
    nextRule += wanted;
    const score = fromBars(planted, key)!;
    const found = faultsIn(score);
    if (found.length !== wanted) continue;
    const n = items.length;
    items.push({
      id: `hidden-${String(n + 1).padStart(2, '0')}`, kind: 'hidden-faults', heldOut: n % 3 === 2, score, range: everything(score),
      expect: found.length ? found.map(faultText).join('; ') : 'none',
      task: `Question only, do not rewrite the music. This eight-bar four-part passage may contain no voice-leading faults, one, or several. ${LIMITS} List every fault with its bar. End your message with one line in exactly this form: ANSWER: <fault> in bar <number>; <fault> in bar <number> (using the names ${Object.values(FAULTS).map((f) => `"${f}"`).join(', ')}), or ANSWER: none`,
    });
  }
  return items;
}

export interface FaultMark { exact: boolean; found: number; missed: number; invented: number }

export function markHidden(item: Item, reply: string): FaultMark {
  const parse = (text: string) => new Set([...text.toLowerCase().matchAll(/([a-z' ]+?)\s+in bar (\d+)/g)].map((m) => `${m[1]!.trim()}@${m[2]}`));
  const want = item.expect === 'none' ? new Set<string>() : parse(item.expect);
  const line = answerLine(reply);
  if (line === undefined) return { exact: false, found: 0, missed: want.size, invented: 0 };
  const got = parse(line);
  const found = [...want].filter((w) => got.has(w)).length;
  const invented = [...got].filter((g) => !want.has(g)).length;
  const saidNone = /^none$/i.test(line);
  return { exact: want.size === 0 ? saidNone : found === want.size && invented === 0, found, missed: want.size - found, invented };
}

/* ---- hard chords ---- */

/** The same question as version 1, restricted to labels that are harder to read: applied chords, chromatic roots, inverted sevenths, changes between beats. */
export function hardChordItems(songs: Song[], limit = 10): Item[] {
  const hard = songs.map((song) => ({ ...song, labels: song.labels.filter((l) => l.roman.includes('/') || /^[b#]/.test(l.roman) || /(65|43|42)/.test(l.roman) || !Number.isInteger(l.beat)) }));
  return chordItems(songs, limit * 2, (_, i) => hard[i]!.labels, true).slice(0, limit).map((item, n) => ({ ...item, id: `hardchord-${String(n + 1).padStart(2, '0')}`, kind: 'hard-chord' as const, heldOut: n % 3 === 2 }));
}

/* ---- composing to several demands ---- */

export interface Demand { kind: 'cadence' | 'suspension'; name?: string; bar: number }

const MELODIES: { key: string; melody: string[]; demands: Demand[] }[] = [
  { key: 'C major', melody: ['E5q D5q C5q D5q', 'E5q F5q G5h', 'G5q G5q F5q E5q', 'E5h D5h', 'E5q D5q C5q E5q', 'F5q E5q D5q C5q', 'A4q C5q D5q B4q', 'C5w'], demands: [{ kind: 'cadence', name: 'half', bar: 4 }, { kind: 'cadence', name: 'authentic', bar: 8 }] },
  { key: 'G major', melody: ['B4q C5q D5h', 'E5q D5q C5q B4q', 'C5q B4q A4q B4q', 'B4h A4h', 'D5q E5q D5q B4q', 'C5q E5q D5q C5q', 'B4q C5q A4h', 'G4w'], demands: [{ kind: 'cadence', name: 'half', bar: 4 }, { kind: 'suspension', bar: 7 }, { kind: 'cadence', name: 'authentic', bar: 8 }] },
  { key: 'D minor', melody: ['A4q D5q D5q E5q', 'F5q E5q D5h', 'C5q D5q E5q C5q', 'D5h C#5h', 'D5q E5q F5q A4q', 'Bb4q D5q C5q Bb4q', 'A4q D5q D5q C#5q', 'D5w'], demands: [{ kind: 'cadence', name: 'half', bar: 4 }, { kind: 'cadence', name: 'authentic', bar: 8 }] },
  { key: 'F major', melody: ['A4q Bb4q C5h', 'D5q C5q Bb4q A4q', 'Bb4q A4q G4q A4q', 'G4h A4h', 'C5q D5q C5q A4q', 'Bb4q D5q C5q Bb4q', 'A4q G4q A4q G4q', 'F4w'], demands: [{ kind: 'cadence', name: 'deceptive', bar: 4 }, { kind: 'cadence', name: 'authentic', bar: 8 }] },
  { key: 'A minor', melody: ['A4q B4q C5h', 'D5q C5q B4q C5q', 'A4q C5q B4q A4q', 'C5h B4h', 'C5q D5q E5q D5q', 'B4h C5h', 'D5q C5q B4q G#4q', 'A4w'], demands: [{ kind: 'cadence', name: 'half', bar: 4 }, { kind: 'cadence', name: 'deceptive', bar: 6 }, { kind: 'cadence', name: 'authentic', bar: 8 }] },
  { key: 'Bb major', melody: ['D5q C5q Bb4q C5q', 'D5q Eb5q F5h', 'G5q F5q Eb5q D5q', 'D5h C5h', 'D5q Eb5q D5q C5q', 'C5h Bb4h', 'Bb4h Bb4h', 'Bb4w'], demands: [{ kind: 'cadence', name: 'half', bar: 4 }, { kind: 'cadence', name: 'authentic', bar: 6 }, { kind: 'cadence', name: 'plagal', bar: 8 }] },
];

const sayDemand = (d: Demand) => (d.kind === 'suspension' ? `a prepared suspension that resolves down by step in bar ${d.bar}` : `${d.name === 'authentic' ? 'an' : 'a'} ${d.name} cadence in bar ${d.bar}`);

export function composeItems(): Item[] {
  return MELODIES.map((m, n) => {
    const blank = choirScore(8, m.key);
    const r = applyNotation(blank, `#allegro 0.2\n${m.melody.map((b, i) => `m${i + 1}\nS: ${b}`).join('\n')}`, { nextId: createSequentialIds(3000), range: everything(blank) });
    if (r.errors.length > 0) throw new Error(`melody ${n + 1}: ${r.errors.join('; ')}`);
    const score = applyCommand(blank, { type: 'batch', commands: r.commands });
    return {
      id: `compose-${String(n + 1).padStart(2, '0')}`, kind: 'compose' as const, heldOut: n % 3 === 2, score, range: everything(score), demands: m.demands,
      expect: m.demands.map(sayDemand).join('; '),
      task: `Write alto, tenor and bass under this soprano melody in ${m.key}, keeping the soprano exactly as it is and all four voices singing in every bar. It must have ${m.demands.map(sayDemand).join(', and ')}.`,
    };
  });
}

export interface DemandResult { demand: string; met: boolean }

/** Each demand checked on its own: the tune untouched, every voice in every bar, no rule errors, and each cadence or suspension at its bar by the engine's reading. */
export function markComposed(item: Item, written: Score): DemandResult[] {
  const line = (s: Score) => s.measures.map((m) => (m.voices['S:0:1'] ?? []).map((e) => `${e.pitches.map((p) => `${p.step}${p.alter ?? 0}${p.octave}`).join('+')}:${e.duration.base}${e.duration.dots}`).join(' ')).join('|');
  const results: DemandResult[] = [
    { demand: 'the soprano is unchanged', met: line(written) === line(item.score) },
    { demand: 'alto, tenor and bass sing in every bar', met: written.measures.every((m) => ['A', 'T', 'B'].every((v) => (m.voices[`${v}:0:1`] ?? []).some((e) => e.pitches.length > 0))) },
    { demand: 'no voice-leading errors', met: problemsOf(written).every((p) => p.severity !== 'error') },
  ];
  for (const d of item.demands ?? []) {
    // a half cadence is only recognised where the analysed stretch ends, so analyse up to the bar asked about
    const a = analyse(written, { fromMeasure: 0, toMeasure: d.bar - 1 });
    const met = d.kind === 'suspension' ? a.nonChordTones.some((t) => t.kind === 'suspension' && t.bar === d.bar - 1) : a.cadences.some((c) => c.bar === d.bar - 1 && c.kind.split(' ')[0] === d.name);
    results.push({ demand: sayDemand(d), met });
  }
  return results;
}
