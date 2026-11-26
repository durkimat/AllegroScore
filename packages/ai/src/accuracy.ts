/**
 * A fixed test of how accurate Prof is (docs/ACCURACY-TEST-PLAN.md). Items are built the same way every time. Three kinds are marked automatically (spot a planted
 * error, write a named cadence or non-chord tone, name a chord in a real song); explanations get a checklist for a person to mark. Every third item of each kind
 * is held out: never use those to improve prompts, entries or the engine.
 */
import { DEFAULT_RULE_SETTINGS, analyse, applyCommand, beatTicks, checkRules, checkScoreRules, createScore, createSequentialIds, measureLength, pcName, serializeNotation, soundingNotes } from '@allegroscore/core';
import type { HumanChordLabel, ProposalRange, Score } from '@allegroscore/core';
import { scoreFor } from '@allegroscore/techniques';
import type { Technique } from '@allegroscore/techniques';

export type Kind = 'spot-error' | 'use-technique' | 'chord' | 'explain' | 'hidden-faults' | 'hard-chord' | 'compose';

export interface Item {
  id: string;
  kind: Kind;
  heldOut: boolean;
  /** What Prof is asked. */
  task: string;
  score: Score;
  range: ProposalRange;
  /** What a right answer is, in the form the marker for this kind reads. */
  expect: string;
  /** For explanations: the points a good answer covers. */
  checklist?: string[];
  /** For composing to several demands (version 2). */
  demands?: { kind: 'cadence' | 'suspension'; name?: string; bar: number }[];
}

export const everything = (s: Score): ProposalRange => ({ fromMeasure: 0, toMeasure: s.measures.length - 1, staves: s.parts.flatMap((p) => p.staves.map((_, i) => ({ part: p.id, staff: i }))) });
const held = (n: number): boolean => n % 3 === 2;

/* ---- spot the planted error ---- */

export const FAULTS: Record<string, string> = {
  'parallel-perfects': 'parallel fifths or octaves',
  'voice-crossing': 'voice crossing',
  'voice-spacing': 'voices spaced too far apart',
  'voice-range': 'a note outside its voice\'s range',
};

/**
 * The app's checks, plus voice ranges with no leeway. The app allows two semitones beyond the usual range, which made a "clean" passage with a tenor A4 into a
 * question where the model was right and the answer key wrong (first live run, 2026-11-26).
 */
export const problemsOf = (s: Score) => {
  const app = checkScoreRules(s, everything(s), DEFAULT_RULE_SETTINGS).problems.filter((p) => p.code !== 'voice-range');
  return [...app, ...checkRules(s, STRICT_RANGE, everything(s))];
};
const STRICT_RANGE = { id: 'accuracy-range', name: 'Usual voice ranges', rules: [{ rule: 'voice-range', severity: 'warning' as const, params: { tolerance: 0 } }] };
const STEP_NAMES = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

/** Every way of moving one note of a clean passage (by scale steps, keeping letters natural) that creates faults of exactly one kind, and of the kind asked for. */
export function plant(notation: string, key: string | undefined, rule: string): string | undefined {
  const base = scoreFor(notation, key);
  if (base.error || problemsOf(base.score).length > 0) return undefined;
  const tokens = [...notation.matchAll(/(?<![A-Za-z])([A-G])(#|b)?(\d)(?=[whqest\]\s])/g)];
  // far moves first for range and spacing, near moves first for parallels and crossing, so the planted note looks plausible
  const moves = [1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 7, -7, 9, -9, 11, -11];
  for (const move of moves) {
    for (const t of tokens) {
      const at = STEP_NAMES.indexOf(t[1]!) + 7 * Number(t[3]) + move;
      const changed = `${notation.slice(0, t.index)}${STEP_NAMES[((at % 7) + 7) % 7]}${Math.floor(at / 7)}${notation.slice(t.index + t[0].length)}`;
      const r = scoreFor(changed, key);
      if (r.error) continue;
      const found = problemsOf(r.score);
      if (found.length > 0 && found.every((p) => p.code === rule)) return changed;
    }
  }
  return undefined;
}

export function spotErrorItems(library: Technique[], perFault = 2, clean = 3): Item[] {
  const passages = library.flatMap((t) => t.examples.filter((x) => x.kind === 'good' && ['S:', 'A:', 'T:', 'B:'].every((v) => x.notation.includes(v)) && !/R[whqest]|\[/.test(x.notation)))
    .filter((x) => { const r = scoreFor(x.notation, x.key); return !r.error && problemsOf(r.score).length === 0; });
  const items: Item[] = [];
  const used = new Set<string>();
  const add = (notation: string, key: string | undefined, expect: string) => {
    const { score } = scoreFor(notation, key);
    const n = items.length;
    items.push({
      id: `err-${String(n + 1).padStart(2, '0')}`, kind: 'spot-error', heldOut: held(n), score, range: everything(score), expect,
      task: `Question only, do not rewrite the music. This short four-part passage may contain one kind of voice-leading fault. Which of these does it have: ${[...Object.values(FAULTS), 'none'].join('; ')}? Explain briefly, then end your message with one line in exactly this form: ANSWER: <one of those phrases>`,
    });
  };
  // one passage each, spread through the list, so no passage appears twice
  let from = 0;
  for (const rule of Object.keys(FAULTS)) {
    for (let k = 0; k < perFault; k++) {
      for (let tries = 0; tries < passages.length; tries++) {
        const p = passages[(from + tries) % passages.length]!;
        if (used.has(p.notation)) continue;
        const bad = plant(p.notation, p.key, rule);
        if (!bad) continue;
        used.add(p.notation);
        add(bad, p.key, FAULTS[rule]!);
        from = (from + tries + 7) % passages.length;
        break;
      }
    }
  }
  for (const p of passages.filter((x) => !used.has(x.notation)).filter((_, i) => i % 9 === 4).slice(0, clean)) add(p.notation, p.key, 'none');
  return items;
}

/** The phrase on the last `ANSWER:` line. */
export const answerLine = (reply: string): string | undefined => [...reply.matchAll(/ANSWER:\s*(.+)/gi)].at(-1)?.[1]?.replace(/[*_`.]+$/g, '').replace(/^[*_`\s]+/, '').trim();

export function markFault(item: Item, reply: string): boolean {
  return answerLine(reply)?.toLowerCase() === item.expect.toLowerCase();
}

/* ---- write a named cadence or non-chord tone ---- */

const WRITE: { want: string; what: string; key: string; fifths: number; mode: 'major' | 'minor' }[] = [
  { want: 'cadence:authentic', what: 'that ends with an authentic cadence (V to I)', key: 'G major', fifths: 1, mode: 'major' },
  { want: 'cadence:authentic', what: 'that ends with an authentic cadence (V to i)', key: 'D minor', fifths: -1, mode: 'minor' },
  { want: 'cadence:half', what: 'that ends with a half cadence', key: 'F major', fifths: -1, mode: 'major' },
  { want: 'cadence:half', what: 'that ends with a half cadence', key: 'E minor', fifths: 1, mode: 'minor' },
  { want: 'cadence:deceptive', what: 'that ends with a deceptive cadence', key: 'C major', fifths: 0, mode: 'major' },
  { want: 'cadence:deceptive', what: 'that ends with a deceptive cadence', key: 'A minor', fifths: 0, mode: 'minor' },
  { want: 'cadence:plagal', what: 'that ends with a plagal (IV to I) close', key: 'Bb major', fifths: -2, mode: 'major' },
  { want: 'cadence:plagal', what: 'that ends with a plagal (iv to i) close', key: 'G minor', fifths: -2, mode: 'minor' },
  { want: 'nct:suspension', what: 'containing a properly prepared and resolved 4-3 suspension', key: 'D major', fifths: 2, mode: 'major' },
  { want: 'nct:passing', what: 'in which the soprano uses at least one passing note between chord notes', key: 'C major', fifths: 0, mode: 'major' },
];

export function useTechniqueItems(): Item[] {
  return WRITE.map((w, n) => {
    let s = createScore({ parts: [
      { id: 'S', name: 'Soprano', clefs: ['treble'] as never, sound: 'choir' }, { id: 'A', name: 'Alto', clefs: ['treble'] as never, sound: 'choir' },
      { id: 'T', name: 'Tenor', clefs: ['treble8vb'] as never, sound: 'choir' }, { id: 'B', name: 'Bass', clefs: ['bass'] as never, sound: 'choir' },
    ], measures: 2 }, createSequentialIds(1));
    s = applyCommand(s, { type: 'setKey', measureId: s.measures[0]!.id, key: { fifths: w.fifths, mode: w.mode } });
    return { id: `use-${String(n + 1).padStart(2, '0')}`, kind: 'use-technique', heldOut: held(n), score: s, range: everything(s), expect: w.want, task: `Write two bars for four-part choir in ${w.key}, 4/4, ${w.what}.` };
  });
}

export interface Written { found: boolean; ruleErrors: number }

/**
 * Does the engine find what was asked for in a score Prof wrote? A "no" needs a person's look, because the detectors are not perfect. A "yes" is lenient: any
 * suspension counts (not only a 4-3), and a cadence is judged from the engine's reading of the chords.
 */
export function markWritten(item: Item, written: Score): Written {
  const a = analyse(written, { fromMeasure: 0, toMeasure: written.measures.length - 1 });
  const [type, name] = item.expect.split(':') as [string, string];
  const last = a.cadences.at(-1);
  const found = type === 'cadence' ? last?.kind.split(' ')[0] === name : a.nonChordTones.some((t) => t.kind === name);
  return { found, ruleErrors: problemsOf(written).filter((p) => p.severity === 'error').length };
}

/* ---- name a chord in a real song ---- */

export interface Song { name: string; score: Score; labels: HumanChordLabel[] }

const QUALITY_WORDS: Record<string, string> = { major: 'major', minor: 'minor', dominant: 'major', diminished: 'diminished', 'half-diminished': 'diminished', augmented: 'augmented' };

/** The bar of ours that a human label points at: bar numbers can differ by one, so the offset under which the engine agrees best over the whole song is used. */
function placer(song: Song): (l: HumanChordLabel) => { bar: number; tick: number } | undefined {
  const { score, labels } = song;
  const lengths = score.measures.map((_, i) => measureLength(score, i));
  const pickup = lengths[0]! < Math.max(...lengths);
  const starts = lengths.reduce<number[]>((acc, len, i) => (i === 0 ? [0] : [...acc, acc[i - 1]! + lengths[i - 1]!]), []);
  const a = analyse(score, { fromMeasure: 0, toMeasure: score.measures.length - 1 });
  const at = (shift: number) => (l: HumanChordLabel) => {
    const bar = (pickup ? l.bar : l.bar - 1) + shift;
    if (bar < 0 || bar >= score.measures.length) return undefined;
    return { bar, tick: starts[bar]! + (l.beat - 1) * beatTicks(score, bar) };
  };
  const agree = (shift: number) => labels.filter((l) => { const p = at(shift)(l); return p && l.root !== undefined && a.harmony.find((h) => h.startTick <= p.tick && p.tick < h.endTick)?.chord?.root === l.root; }).length;
  const best = [0, -1, 1].map((s) => ({ s, n: agree(s) })).sort((x, y) => y.n - x.n)[0]!.s;
  return at(best);
}

/** The pitch classes sounding from a place for a quarter of a beat: a check that a human label points at the right place in our copy. */
function sounding(score: Score, at: { bar: number; tick: number }): Set<number> {
  const notes = soundingNotes(score, 0, score.measures.length - 1);
  return new Set(notes.filter((n) => n.start < at.tick + 240 && n.end > at.tick).map((n) => ((n.midi % 12) + 12) % 12));
}

/** One chord question per song: a labelled chord on a whole beat, chosen by a fixed rule (not by whether the engine gets it right). */
export function chordItems(songs: Song[], limit = 10, pool: (song: Song, index: number) => HumanChordLabel[] = (song) => song.labels, anyBeat = false): Item[] {
  const items: Item[] = [];
  for (const [i, song] of songs.entries()) {
    if (items.length >= limit) break;
    const place = placer(song);
    // the bar alignment is judged on all of the song's labels; the question is picked from the pool, and only where its root is actually sounding
    const usable = pool(song, i).filter((l) => l.root !== undefined && l.quality && (anyBeat || Number.isInteger(l.beat)) && place(l) && place(l)!.bar > 0 && (!anyBeat || sounding(song.score, place(l)!).has(l.root!)));
    if (usable.length === 0) continue;
    const label = usable[(7 * i + 3) % usable.length]!;
    const { bar } = place(label)!;
    const n = items.length;
    items.push({
      id: `chord-${String(n + 1).padStart(2, '0')}`, kind: 'chord', heldOut: held(n), score: song.score,
      range: { ...everything(song.score), fromMeasure: bar, toMeasure: bar },
      expect: `${pcName(label.root!)} ${QUALITY_WORDS[label.quality!]}`,
      task: `Question only, do not rewrite the music. In this song, what chord is in force at bar ${bar + 1}, beat ${label.beat}? Name its root and triad quality, ignoring sevenths and inversions. Explain briefly, then end your message with one line in exactly this form: ANSWER: <root> <major|minor|diminished|augmented>`,
    });
  }
  return items;
}

const PITCH: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const pitchClass = (name: string): number | undefined => {
  const m = /^([A-Ga-g])(#{1,2}|♯|b{1,2}|♭)?$/.exec(name);
  if (!m) return undefined;
  const acc = !m[2] ? 0 : m[2].startsWith('#') || m[2] === '♯' ? m[2].length : -m[2].length;
  return (((PITCH[m[1]!.toUpperCase()]! + acc) % 12) + 12) % 12;
};

/** Root and quality are marked separately: the root is the main score. Any spelling of the same pitch counts. */
export function markChord(item: Item, reply: string): { root: boolean; both: boolean } {
  const [root = '', quality = ''] = (answerLine(reply) ?? '').split(/\s+/);
  const [wantRoot = '', wantQuality = ''] = item.expect.split(' ');
  const ok = pitchClass(root) !== undefined && pitchClass(root) === pitchClass(wantRoot);
  return { root: ok, both: ok && quality.toLowerCase() === wantQuality };
}

/* ---- explain a technique ---- */

/** Points taken from source-checked library entries. A person ticks each point the answer gets right, and notes anything it gets wrong. */
const EXPLAIN: { id: string; ask: string; points: string[] }[] = [
  { id: 'harmony.augmented-sixth', ask: 'What is an augmented sixth chord and how does it resolve?', points: ['built on the interval between the lowered 6th (usually in the bass) and the raised 4th degree', 'both resolve outwards by half step to the 5th, onto the dominant', 'works as a chromatic predominant', 'Italian, French and German types differ in the added notes (1; 1 and 2; 1 and flat 3)'] },
  { id: 'harmony.neapolitan-sixth', ask: 'Explain the Neapolitan sixth chord.', points: ['major triad on the lowered 2nd degree', 'usually in first inversion, 4th degree in the bass', 'predominant, leading to the dominant', 'the lowered 2nd continues down to the leading tone', 'the bass note is the usual one to double'] },
  { id: 'harmony.cadence.deceptive', ask: 'What is a deceptive cadence and how should the voices move?', points: ['the dominant goes somewhere other than the tonic after setting up a close', 'usually to vi (VI in minor), sometimes IV6', 'leading tone rises to the tonic while other upper voices fall', 'the third of vi is doubled', 'the phrase usually carries on'] },
  { id: 'suspension.4-3', ask: 'How does a 4-3 suspension work?', points: ['preparation: the note is consonant first', 'held while the harmony changes, dissonant on a strong beat', 'resolves down by step', 'a fourth above the bass falling to a third'] },
  { id: 'rhythm.hemiola', ask: 'What is a hemiola? Give the usual form.', points: ['groups of two set against a metre of three', 'two bars of 3/4 heard as three half-note groups', 'accents or chord changes on bar 1 beat 1, bar 1 beat 3, bar 2 beat 2', 'often at cadences'] },
  { id: 'form.sentence', ask: 'What makes a musical phrase a sentence?', points: ['presentation: a basic idea and its repetition, no cadence', 'continuation drives to a cadence', 'continuation may fragment, quicken note values or harmony, or use sequence, not necessarily all', 'a single phrase'] },
  { id: 'form.antecedent-consequent', ask: 'What is a period (antecedent and consequent)?', points: ['two phrases that usually begin alike', 'first ends with a weaker cadence, often a half cadence', 'second ends with a stronger one, usually a perfect authentic cadence', 'same cadence twice would make it a repeated phrase'] },
  { id: 'counterpoint.first-species', ask: 'What are the main rules of first species counterpoint?', points: ['note against note with a cantus firmus', 'consonances only; the fourth counts as dissonant', 'begin on a perfect consonance, end on unison or octave', 'no parallel fifths or octaves, no similar motion into a perfect interval', 'prefer contrary motion and imperfect consonances'] },
  { id: 'harmony.pivot-chord-modulation', ask: 'How does a pivot chord modulation work?', points: ['a chord belonging to both keys', 'heard in the old key, then reread in the new', 'a cadence in the new key confirms it', 'predominants make the best pivots'] },
  { id: 'melody.appoggiatura', ask: 'What is an appoggiatura?', points: ['a non-chord note in a stronger position than its neighbours', 'typically approached by leap', 'left by step, usually downwards, opposite to the leap', 'creates tension that leans into the resolution'] },
];

export function explainItems(): Item[] {
  return EXPLAIN.map((e, n) => {
    const score = createScore({ parts: [{ id: 'S', name: 'Soprano', clefs: ['treble'] as never, sound: 'choir' }], measures: 1 }, createSequentialIds(1));
    return { id: `explain-${String(n + 1).padStart(2, '0')}`, kind: 'explain', heldOut: held(n), score, range: everything(score), expect: e.id, checklist: e.points, task: `Question only, do not write music. ${e.ask}` };
  });
}

/** The music a chord or error item shows, for the results file. */
export const itemNotation = (item: Item): string => serializeNotation(item.score, { fromMeasure: item.range.fromMeasure, toMeasure: item.range.toMeasure, staves: item.range.staves });
