import { applyCommand, applyNotation, createScore, createSequentialIds, harmonise, textToKey } from '@allegroscore/core';
import type { Score } from '@allegroscore/core';

/**
 * Quick listening tests. A person hears two versions of a short phrase that differ in one musical technique, and answers a few multiple-choice or 1-5
 * questions that are the same every time, so a session takes a few minutes and results from different people and days can be added together.
 * Some trials are controls with a known right answer, to tell whether the listener was paying attention. All of this is plain data and pure functions:
 * the app plays the stimuli and shows the questions, and a hosted version can reuse it unchanged.
 */

export type Choice = 'A' | 'B' | 'same';

export interface Stimulus {
  id: string;
  label: string;
  /** Key name such as `C major`. */
  key: string;
  bars: number;
  /** AllegroScore notation with `m1`, `m2`... lines and the four voices S, A, T, B. */
  notation: string;
  bpm: number;
}

/** What the library's effect text predicts for a question, so survey results can be checked against it. */
export interface Claim {
  question: 'tense' | 'finished' | 'preference';
  expect: Choice;
  /** Where the prediction comes from (technique id and wording). */
  from: string;
}

export interface ListeningPair {
  id: string;
  title: string;
  /** Technique(s) the second version uses or changes. */
  techniques: string[];
  a: Stimulus;
  b: Stimulus;
  claims: Claim[];
}

export interface ControlTrial {
  id: string;
  title: string;
  a: Stimulus;
  b: Stimulus;
  question: string;
  options: { id: string; label: string }[];
  /** The only right answer. */
  correct: string;
}

export interface Question {
  id: 'tense' | 'finished' | 'preference' | 'mood' | 'intensity';
  prompt: string;
  type: 'choice' | 'scale';
  options?: { id: string; label: string }[];
  /** Scale ends (for `scale`). */
  scale?: { min: number; max: number; low: string; high: string };
  /** Asks about version B only. */
  aboutB?: boolean;
}

const AB = [{ id: 'A', label: 'Version A' }, { id: 'B', label: 'Version B' }, { id: 'same', label: 'No difference' }];

/** The same questions are asked after every pair, in the same order. */
export const QUESTIONS: Question[] = [
  { id: 'tense', prompt: 'Which version feels more tense?', type: 'choice', options: AB },
  { id: 'finished', prompt: 'Which version sounds more finished, as if the music has arrived?', type: 'choice', options: AB },
  { id: 'preference', prompt: 'Which do you prefer?', type: 'choice', options: [AB[0]!, AB[1]!, { id: 'same', label: 'No preference' }] },
  { id: 'mood', prompt: 'Which word fits version B best?', type: 'choice', aboutB: true, options: [{ id: 'calm', label: 'a) calm' }, { id: 'sad', label: 'b) sad' }, { id: 'bright', label: 'c) bright' }, { id: 'tense', label: 'd) tense' }, { id: 'unsure', label: 'e) unsettled' }] },
  { id: 'intensity', prompt: 'How strong was the feeling in version B? (1 = barely noticed, 5 = very strong)', type: 'scale', aboutB: true, scale: { min: 1, max: 5, low: 'barely', high: 'very strong' } },
];

/* ---- stimuli ---- */

const BPM = 72;

/** Builds a four-voice stimulus: the melody is given, the library's harmoniser writes alto, tenor and bass to the chords asked for. */
function harmonised(id: string, label: string, key: string, melody: string[], chords: string[]): Stimulus {
  const [tonic, mode] = key.split(' ') as [string, string];
  const k = textToKey(tonic, mode)!;
  let s = createScore({ parts: ['S', 'A', 'T', 'B'].map((p, i) => ({ id: p, name: ['Soprano', 'Alto', 'Tenor', 'Bass'][i]!, clefs: [p === 'B' ? 'bass' : p === 'T' ? 'treble8vb' : 'treble'] as never, sound: 'choir' })), measures: melody.length, tempoBpm: BPM }, createSequentialIds());
  s = applyCommand(s, { type: 'setKey', measureId: s.measures[0]!.id, key: k });
  const staves = s.parts.map((p) => ({ part: p.id, staff: 0 }));
  const r = applyNotation(s, `#allegro 0.2\n${melody.map((m, i) => `m${i + 1}\nS: ${m}`).join('\n')}`, { nextId: createSequentialIds(100), range: { fromMeasure: 0, toMeasure: melody.length - 1, staves: [staves[0]!] } });
  if (r.errors.length > 0) throw new Error(`${id}: ${r.errors.join('; ')}`);
  s = applyCommand(s, { type: 'batch', commands: r.commands });
  const h = harmonise(s, { melody: staves[0]!, targets: [staves[1]!, staves[2]!, staves[3]!], fromMeasure: 0, toMeasure: melody.length - 1, forceChords: chords });
  if ('error' in h) throw new Error(`${id}: ${h.error}`);
  // add the melody line to each bar of the harmoniser's notation
  const bars = h.notation.split(/\n(?=m\d+)/).slice(0);
  const lines = bars.map((b, i) => (i === 0 ? b.replace('#allegro 0.2\n', '') : b)).map((b) => b.replace(/^(m(\d+))\n/, (_m, head: string, n: string) => `${head}\nS: ${melody[Number(n) - 1]}\n`));
  return { id, label, key, bars: melody.length, notation: lines.join('\n'), bpm: BPM };
}

/** Each half note of the melody is held for two beats, so each chord is listed twice. */
const twice = (chords: string[]): string[] => chords.flatMap((c) => [c, c]);

/** Hand-written stimulus (no harmoniser), for things the harmoniser does not write, such as a suspension. */
function written(id: string, label: string, key: string, bars: string[][], bpm = BPM): Stimulus {
  // bars[i] is the four voice lines of bar i
  return { id, label, key, bars: bars.length, notation: bars.map((b, i) => `m${i + 1}\n${b.join('\n')}`).join('\n'), bpm };
}

const PHRASE = ['E5h F5h', 'D5h C5h'];
const PLAIN_CHORDS = twice(['I', 'IV', 'V', 'I']);

let cache: { pairs: ListeningPair[]; controls: ControlTrial[] } | undefined;

function build(): { pairs: ListeningPair[]; controls: ControlTrial[] } {
  const base = harmonised('base', 'Plain phrase', 'C major', PHRASE, PLAIN_CHORDS);
  const pairs: ListeningPair[] = [
    {
      id: 'authentic-deceptive', title: 'Final chord: expected or surprising', techniques: ['harmony.cadence.authentic', 'harmony.cadence.deceptive'],
      a: base, b: harmonised('deceptive', 'Deceptive ending', 'C major', PHRASE, twice(['I', 'IV', 'V', 'vi'])),
      claims: [{ question: 'finished', expect: 'A', from: 'harmony.cadence.deceptive: delays the expected close' }],
    },
    {
      id: 'authentic-half', title: 'Ending on the home chord or on the dominant', techniques: ['harmony.cadence.authentic', 'harmony.cadence.half'],
      a: base, b: harmonised('half', 'Half-cadence ending', 'C major', ['E5h F5h', 'D5h D5h'], twice(['I', 'IV', 'V', 'V'])),
      claims: [{ question: 'finished', expect: 'A', from: 'harmony.cadence.half: sounds unfinished, like a question' }, { question: 'tense', expect: 'B', from: 'harmony.cadence.half: leaves tension unresolved' }],
    },
    {
      id: 'authentic-plagal', title: 'Strong close or gentle "amen" close', techniques: ['harmony.cadence.authentic', 'harmony.cadence.plagal'],
      a: harmonised('auth-g', 'Dominant to tonic', 'C major', ['G5h F5h', 'D5h C5h'], twice(['I', 'IV', 'V', 'I'])),
      b: harmonised('plagal', 'Subdominant to tonic', 'C major', ['G5h D5h', 'C5h C5h'], twice(['I', 'V', 'IV', 'I'])),
      claims: [{ question: 'tense', expect: 'A', from: 'harmony.cadence.plagal: gentler, less driving than the authentic cadence' }],
    },
    {
      id: 'triad-seventh', title: 'Plain dominant chord or dominant seventh', techniques: ['harmony.seventh-chords'],
      a: base, b: harmonised('seventh', 'Dominant seventh', 'C major', PHRASE, twice(['I', 'IV', 'V7', 'I'])),
      claims: [{ question: 'tense', expect: 'B', from: 'harmony.seventh-chords: the added dissonance raises tension until it resolves' }],
    },
    {
      id: 'major-minor', title: 'Major or minor', techniques: [],
      a: base, b: harmonised('minor', 'Minor version', 'C minor', ['Eb5h F5h', 'D5h C5h'], twice(['i', 'iv', 'V', 'i'])),
      claims: [{ question: 'tense', expect: 'B', from: 'cadences in minor are rated less positive than in major (Smit et al. 2020, read as a summary)' }, { question: 'preference', expect: 'same', from: 'no prediction: taste varies' }],
    },
    {
      id: 'picardy', title: 'Minor ending on a minor or a major chord', techniques: ['harmony.picardy-third'],
      a: harmonised('minor-end', 'Ends on minor', 'A minor', ['C5h D5h', 'B4h A4h'], twice(['i', 'iv', 'V', 'i'])),
      b: harmonised('picardy', 'Ends on major (Picardy third)', 'A minor', ['C5h D5h', 'B4h A4h'], twice(['i', 'iv', 'V', 'I'])),
      claims: [{ question: 'finished', expect: 'B', from: 'harmony.picardy-third: a bright, resolved close' }],
    },
    {
      id: 'suspension', title: 'Plain resolution or with a suspension', techniques: ['suspension.4-3'],
      a: written('susp-plain', 'No suspension', 'C major', [['S: C5w', 'A: G4w', 'T: E4w', 'B: C3w'], ['S: B4h C5h', 'A: G4h G4h', 'T: D4h E4h', 'B: G2h C3h']]),
      b: written('susp', 'With a 4-3 suspension', 'C major', [['S: C5w~', 'A: G4w', 'T: E4w', 'B: C3w'], ['S: C5q B4q C5h', 'A: G4h G4h', 'T: D4h E4h', 'B: G2h C3h']]),
      claims: [{ question: 'tense', expect: 'B', from: 'suspension.4-3: dissonance then release' }],
    },
  ];
  const controls: ControlTrial[] = [
    { id: 'control-same', title: 'Are these the same?', a: base, b: base, question: 'Do the two versions sound the same?', options: [{ id: 'yes', label: 'Yes, the same' }, { id: 'no', label: 'No, different' }], correct: 'yes' },
    {
      id: 'control-loud', title: 'Which is louder?',
      a: written('quiet', 'Quiet', 'C major', [['S: !pp E5h F5h', 'A: C5h C5h', 'T: G4h A4h', 'B: C3h F3h'], ['S: D5h C5h', 'A: B4h G4h', 'T: G4h E4h', 'B: G2h C3h']]),
      b: written('loud', 'Loud', 'C major', [['S: !ff E5h F5h', 'A: !ff C5h C5h', 'T: !ff G4h A4h', 'B: !ff C3h F3h'], ['S: D5h C5h', 'A: B4h G4h', 'T: G4h E4h', 'B: G2h C3h']]),
      question: 'Which version is louder?', options: [{ id: 'A', label: 'Version A' }, { id: 'B', label: 'Version B' }], correct: 'B',
    },
    {
      id: 'control-higher', title: 'Which is higher?', a: base,
      b: written('octave', 'An octave higher', 'C major', [['S: E6h F6h', 'A: C5h C5h', 'T: G4h A4h', 'B: C3h F3h'], ['S: D6h C6h', 'A: B4h G4h', 'T: G4h E4h', 'B: G2h C3h']]),
      question: 'Which version has the higher top line?', options: [{ id: 'A', label: 'Version A' }, { id: 'B', label: 'Version B' }], correct: 'B',
    },
  ];
  return { pairs, controls };
}

export const listeningPairs = (): ListeningPair[] => (cache ??= build()).pairs;
export const listeningControls = (): ControlTrial[] => (cache ??= build()).controls;

/** A stimulus as a one-voice-per-part score ready to play. */
export function stimulusScore(s: Stimulus): Score {
  const [tonic, mode] = s.key.split(' ') as [string, string];
  let sc = createScore({ parts: ['S', 'A', 'T', 'B'].map((p, i) => ({ id: p, name: ['Soprano', 'Alto', 'Tenor', 'Bass'][i]!, clefs: [p === 'B' ? 'bass' : p === 'T' ? 'treble8vb' : 'treble'] as never, sound: 'choir' })), measures: s.bars, tempoBpm: s.bpm }, createSequentialIds());
  sc = applyCommand(sc, { type: 'setKey', measureId: sc.measures[0]!.id, key: textToKey(tonic, mode)! });
  const r = applyNotation(sc, `#allegro 0.2\n${s.notation}`, { nextId: createSequentialIds(100), range: { fromMeasure: 0, toMeasure: s.bars - 1, staves: sc.parts.map((p) => ({ part: p.id, staff: 0 })) } });
  if (r.errors.length > 0) throw new Error(`${s.id}: ${r.errors.join('; ')}`);
  return applyCommand(sc, { type: 'batch', commands: r.commands });
}

/* ---- sessions and answers ---- */

export interface Trial {
  kind: 'pair' | 'control';
  id: string;
  /** True if versions A and B were swapped for this listener (to cancel any bias for the first or second version). */
  flipped: boolean;
}

export interface Session {
  id: string;
  seed: number;
  trials: Trial[];
}

/** A small seeded generator so a session can be recreated from its seed. */
function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

/** Picks `pairs` of the pairs and `controls` controls, shuffled together, each randomly flipped. */
export function buildSession(seed: number, options: { pairs?: number; controls?: number } = {}): Session {
  const r = rng(seed);
  const shuffle = <T,>(xs: T[]): T[] => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; };
  const pairs = shuffle(listeningPairs()).slice(0, options.pairs ?? 5).map((p): Trial => ({ kind: 'pair', id: p.id, flipped: r() < 0.5 }));
  const controls = shuffle(listeningControls()).slice(0, options.controls ?? 2).map((c): Trial => ({ kind: 'control', id: c.id, flipped: false }));
  // controls go in the second and fourth places (never first, never last) so they are not obviously grouped
  const trials = [...pairs];
  controls.forEach((c, i) => trials.splice(Math.min(trials.length, 1 + i * 2), 0, c));
  return { id: `s${seed}`, seed, trials };
}

export type Answers = Record<string, string | number>;

export interface TrialResult {
  kind: 'pair' | 'control';
  id: string;
  flipped: boolean;
  /** For pairs: answers as the listener gave them (A and B as they heard them). */
  answers: Answers;
}

export interface SessionResult {
  session: string;
  participant: string;
  at: string;
  trials: TrialResult[];
}

/** Controls passed out of controls asked. */
export function controlScore(r: SessionResult): { passed: number; asked: number } {
  const controls = listeningControls();
  const items = r.trials.filter((t) => t.kind === 'control');
  return { passed: items.filter((t) => controls.find((c) => c.id === t.id)?.correct === t.answers['answer']).length, asked: items.length };
}

/** A session counts only if every control was answered correctly (and at least one was asked). */
export const sessionCounts = (r: SessionResult): boolean => { const s = controlScore(r); return s.asked > 0 && s.passed === s.asked; };

/** Answers put back in terms of the pair's own A and B (undoing any flip). */
export function canonical(t: TrialResult): Answers {
  const swap = (v: string | number | undefined): string | number | undefined => (t.flipped ? (v === 'A' ? 'B' : v === 'B' ? 'A' : v) : v);
  const out: Answers = {};
  for (const [k, v] of Object.entries(t.answers)) out[k] = k === 'tense' || k === 'finished' || k === 'preference' ? swap(v)! : v;
  return out;
}

export interface PairSummary {
  pair: string;
  responses: number;
  counts: Record<'tense' | 'finished' | 'preference', Record<Choice, number>>;
  mood: Record<string, number>;
  intensityMean: number | undefined;
  claims: { question: string; expect: Choice; from: string; share: number; verdict: 'supports' | 'contradicts' | 'inconclusive' }[];
}

/** Adds up results across sessions (only sessions that passed their controls), per pair, and checks each prediction. */
export function summarise(results: SessionResult[], options: { minResponses?: number } = {}): PairSummary[] {
  const min = options.minResponses ?? 5;
  const counted = results.filter(sessionCounts);
  return listeningPairs().map((p) => {
    const trials = counted.flatMap((r) => r.trials.filter((t) => t.kind === 'pair' && t.id === p.id)).map(canonical);
    const tally = (q: 'tense' | 'finished' | 'preference') => { const c: Record<Choice, number> = { A: 0, B: 0, same: 0 }; for (const a of trials) if (a[q] === 'A' || a[q] === 'B' || a[q] === 'same') c[a[q] as Choice]++; return c; };
    const counts = { tense: tally('tense'), finished: tally('finished'), preference: tally('preference') };
    const mood: Record<string, number> = {};
    for (const a of trials) if (typeof a['mood'] === 'string') mood[a['mood']] = (mood[a['mood']] ?? 0) + 1;
    const scale = trials.map((a) => a['intensity']).filter((v): v is number => typeof v === 'number');
    return {
      pair: p.id, responses: trials.length, counts, mood,
      intensityMean: scale.length ? scale.reduce((x, y) => x + y, 0) / scale.length : undefined,
      claims: p.claims.map((c) => {
        const n = Object.values(counts[c.question]).reduce((x, y) => x + y, 0);
        const share = n ? counts[c.question][c.expect] / n : 0;
        const top = Math.max(...Object.values(counts[c.question]));
        const verdict: 'supports' | 'contradicts' | 'inconclusive' = n < min ? 'inconclusive' : counts[c.question][c.expect] === top && share > 0.5 ? 'supports' : share < 0.34 ? 'contradicts' : 'inconclusive';
        return { question: c.question, expect: c.expect, from: c.from, share, verdict };
      }),
    };
  });
}
