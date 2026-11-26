/**
 * Adds the comparison pieces ("anchors") to the pilot's manifest, after the model runs have finished: for each tune a strong one (a respected human arrangement) and
 * a plain one (one held I, IV or V chord per bar). A listener's scale can then be checked: if these two are not far apart, the ratings say little. No model is used.
 *   PILOT_ANCHORS=1 npx vitest run packages/ai/src/pilot-anchors.test.ts
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_RULE_SETTINGS, applyCommand, applyNotation, checkScoreRules, createSequentialIds, eventTicks, keyAt, measureLength, parseMusicXml, parseMusicXmlFile, soundOf, writeMusicXml } from '@allegroscore/core';
import type { Score } from '@allegroscore/core';

const OUT = 'benchmarks/pilot-2026-11';
interface Entry { id: string; task: string; condition: string; startFile: string; [k: string]: unknown }

function counts(score: Score) {
  const problems = checkScoreRules(score, { fromMeasure: 0, toMeasure: score.measures.length - 1 }, DEFAULT_RULE_SETTINGS).problems;
  const vocal = new Set(score.parts.filter((p) => soundOf(p) !== 'piano').map((p) => p.id));
  let sung = 0, sungShort = 0, piano = 0, pianoShort = 0;
  for (const m of score.measures) for (const [k, events] of Object.entries(m.voices)) for (const e of events) {
    if (e.pitches.length === 0) continue;
    const short = ['eighth', '16th', '32nd'].includes(e.duration.base);
    if (vocal.has(k.split(':')[0]!)) { sung++; if (short) sungShort++; } else { piano++; if (short) pianoShort++; }
  }
  const share = (a: number, b: number) => (b ? Math.round((a / b) * 100) / 100 : 0);
  return { ruleErrors: problems.filter((p) => p.severity === 'error').length, ruleWarnings: problems.filter((p) => p.severity !== 'error').length, sungNotes: sung, sungShortShare: share(sungShort, sung), pianoNotes: piano, pianoShortShare: share(pianoShort, piano) };
}

/**
 * As plain as an accompaniment gets: under each bar of the tune, one held chord (I, IV or V of the key, whichever shares most of the bar's melody), the same voicing
 * every time, no piano. (The app's harmoniser cannot do 6/8 with a pick-up, so both tunes use this.)
 */
const STEPS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const LENGTHS: Record<number, string> = { 3840: 'w', 2880: 'h.', 1920: 'h', 1440: 'q.', 960: 'q', 480: 'e' };
function plain(start: Score): Score {
  const key = keyAt(start, 0);
  // the tonic's letter: up four letters for every fifth, three down to the relative minor's tonic
  const major = (((key.fifths * 4) % 7) + 7) % 7;
  const tonic = key.mode === 'minor' ? (major + 5) % 7 : major;
  const SHARPS = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
  const signature = (letter: string) => (key.fifths > 0 && SHARPS.indexOf(letter) < key.fifths ? '#' : key.fifths < 0 && 6 - SHARPS.indexOf(letter) < -key.fifths ? 'b' : '');
  const chord = (degree: number) => [0, 2, 4].map((third) => STEPS[(tonic + degree + third) % 7]!);
  // in a minor key the V chord takes the raised leading note
  const spell = (letter: string, degree: number) => `${letter}${degree === 4 && key.mode === 'minor' && letter === STEPS[(tonic + 6) % 7] ? (signature(letter) === 'b' ? '' : '#') : signature(letter)}`;
  const inOctave = (letter: string, lowest: number) => { let n = 7 * 1 + STEPS.indexOf(letter); while (n < lowest) n += 7; return Math.floor(n / 7); };
  const lines = start.measures.map((m, bar) => {
    const melody = (m.voices['S:0:1'] ?? []).filter((e) => e.pitches.length > 0);
    const weight = (degree: number) => melody.reduce((sum, e) => sum + (chord(degree).includes(e.pitches[0]!.step) ? eventTicks(e) : 0), 0);
    const degree = bar === start.measures.length - 1 ? 0 : [0, 4, 3].map((d) => ({ d, w: weight(d) })).sort((x, y) => y.w - x.w)[0]!.d;
    const [root, third, fifth] = chord(degree) as [string, string, string];
    // a bar that no single note value fills (a short last bar) takes tied notes, longest first
    const lengths: string[] = [];
    let left = measureLength(start, bar);
    for (const [ticks, letter] of Object.entries(LENGTHS).map(([t, l]) => [Number(t), l] as const).sort((x, y) => y[0] - x[0])) {
      while (left >= ticks) { lengths.push(letter); left -= ticks; }
    }
    if (left !== 0) throw new Error(`bar ${bar + 1} cannot be filled with plain note values`);
    // bass the root from G2, tenor the fifth from E3, alto the third from B3: counted as (octave * 7 + letter)
    const note = (letter: string, lowest: number) => lengths.map((l, i) => `${spell(letter, degree)}${inOctave(letter, lowest)}${l}${i < lengths.length - 1 ? '~' : ''}`).join(' ');
    return `m${bar + 1}\nA: ${note(third, 7 * 3 + 6)}\nT: ${note(fifth, 7 * 3 + 2)}\nB: ${note(root, 7 * 2 + 4)}`;
  });
  const range = { fromMeasure: 0, toMeasure: start.measures.length - 1, staves: ['A', 'T', 'B'].map((part) => ({ part, staff: 0 })) };
  const applied = applyNotation(start, `#allegro 0.2\n${lines.join('\n')}`, { nextId: createSequentialIds(60_000), range });
  expect(applied.errors).toEqual([]);
  return applyCommand(start, { type: 'batch', commands: applied.commands });
}

const TUNES = [
  { task: 'L1', strong: { file: 'anchors/brahms-wiegenlied-original.mxl', title: "Brahms's own setting (voice and piano)", about: "Brahms, Wiegenlied Op. 49 No. 4, as he wrote it for voice and piano (OpenScore Lieder Corpus, CC0)" } },
  { task: 'L2', strong: { file: 'anchors/greensleeves-hymn-satb.musicxml', title: 'A published hymn setting (four voices)', about: 'Greensleeves as a four-part hymn, Mutopia piece 1247 (public domain)' } },
];

describe.skipIf(!process.env.PILOT_ANCHORS)('pilot anchors', () => {
  it('adds a strong and a plain comparison piece for each tune the model wrote for', () => {
    const path = `${OUT}/manifest.json`;
    const manifest = JSON.parse(readFileSync(path, 'utf8')) as { entries: Entry[] };
    mkdirSync(`${OUT}/outputs`, { recursive: true });
    const added: Entry[] = [];
    for (const tune of TUNES) {
      const sample = manifest.entries.find((e) => e.task === tune.task && e.condition !== 'start' && !e.condition.startsWith('anchor'));
      if (!sample) continue;
      const start = parseMusicXml(readFileSync(`${OUT}/${sample.startFile}`), createSequentialIds(1)).score;
      const strong = parseMusicXmlFile(new Uint8Array(readFileSync(`${OUT}/${tune.strong.file}`)), createSequentialIds(1)).score;
      for (const [condition, score, title, method] of [
        ['anchor-strong', strong, tune.strong.title, `Comparison piece, no model: ${tune.strong.about}`],
        ['anchor-plain', plain(start), 'Plain held chords', 'Comparison piece, no model: one held I, IV or V chord under each bar, no piano'],
      ] as const) {
        const id = `${tune.task}-P1__${condition}`;
        const file = `outputs/${id}.musicxml`;
        writeFileSync(`${OUT}/${file}`, writeMusicXml({ ...score, title: `${tune.task} comparison` }, { extended: true }));
        added.push({ ...sample, id, condition, method, model: null, option: 'A', title, explanation: '', techniques: [], brief: undefined as never, file, metrics: counts(score), melodyIntact: undefined as never, run: { requests: 0, promptTokens: 0, completionTokens: 0, thinkingTokens: 0, seconds: 0, optionsOffered: 1, optionsDropped: 0, droppedWhy: [] }, at: new Date().toISOString() });
      }
    }
    const ids = new Set(added.map((e) => e.id));
    writeFileSync(path, JSON.stringify({ ...manifest, entries: [...manifest.entries.filter((e) => !ids.has(e.id)), ...added] }, null, 2));
    expect(added.length).toBeGreaterThan(0);
  });
});
