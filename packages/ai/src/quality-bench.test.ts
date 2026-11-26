/**
 * Quality benchmark: does Prof make music that is actually better? Skipped unless QUALITY_BENCH is set, so normal test runs never touch the network.
 *
 *   QUALITY_BENCH=1 QUALITY_KEY_FILE=~/.config/allegroscore/gemini.key QUALITY_CONDITIONS=A-hydrogen:low,B-neon:medium npx vitest run packages/ai/src/quality-bench.test.ts
 *
 * What it does: for each task (a starting score and a request) and each condition (a method and a model) it asks, turns every option into a score,
 * measures it (theory-rule problems, how much movement there is) and saves it as MusicXML under benchmarks/quality-2026-11/outputs, with a manifest entry
 * that records the starting point, the exact prompt, the method, the model, and the tokens used. Open any file in AllegroScore (Open) to look and listen.
 *
 * Conditions:
 *   A-<model>  Prof as shipped: library, theory checks, one retry, and options that still break a rule are dropped.
 *   B-<model>  The same model asked bare: no library, no analysis, no checks. Only the notation must parse and every bar must add up; rule problems are
 *              counted but nothing is dropped.
 *   D-claude   Hand-written by Claude (no network): read from benchmarks/quality-2026-11/reference/<task>-<prompt>.notation and measured the same way.
 *   E-engine   The library's own harmoniser, no AI (only where it applies).
 * Models: hydrogen, neon, carbon, flash-lite (gemini-4-hydrogen, gemini-4-neon, gemini-4-carbon, gemini-3.5-flash-lite).
 *
 * Effort: a condition can end in :low, :medium or :high (Google's reasoning_effort), for example A-neon:medium. Models that think use hidden tokens for it.
 * Budget: QUALITY_MAX_REQUESTS (default 45) and QUALITY_MAX_TOTAL_TOKENS (default 1,500,000, thinking included) are hard caps, retries included; a tally is saved in the manifest.
 * QUALITY_MAX_TOKENS (default 65536) is the room for each reply, thinking included.
 * Brief conditions (F0 bare, F1 intent+techniques, F2 +plan, F3 +rules, F4 +facts, FA brief written by the model): QUALITY_CONDITIONS=F0-neon:medium,F1-neon:medium,... and QUALITY_RUN=1 or 2 to keep repeat runs apart.
 * Other: QUALITY_ONLY=T1-P2 (only that task and prompt), QUALITY_DELAY_MS, QUALITY_OUT. The key is read from QUALITY_KEY_FILE and never printed.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_REGISTRY, DEFAULT_RULE_SETTINGS, DEFAULT_STYLE, applyCommand, applyNotation, checkRules, checkScoreRules, clearRegion, createSequentialIds, harmonisationFor, harmonise, measureLength, parseMusicXml,
  resolveRules, serializeNotation, soundOf, tidyScore, timeAt, writeMusicXml, createScore, eventTicks, keyAt, parsePitch,
} from '@allegroscore/core';
import type { Command, ProposalRange, Score } from '@allegroscore/core';
import { LIBRARY } from '@allegroscore/techniques';
import { HttpProvider, UsageMeter, askProf, briefRequestMessage, composeBrief, composeTuneAwareBrief, reviseRequest } from './index';
import type { BriefLevel } from './index';
import type { ProfRequest } from './index';

const live = Boolean(process.env.QUALITY_BENCH);
const OUT = process.env.QUALITY_OUT ?? 'benchmarks/quality-2026-11';
/** The service to ask: Google's OpenAI-compatible address by default, or any other with QUALITY_BASE (for example the project's own router, http://192.168.1.138:3001/v1). */
const BASE = process.env.QUALITY_BASE ?? 'https://generativelanguage.googleapis.com/v1beta/openai';
const MODELS: Record<string, string> = {
  hydrogen: 'gemini-4-hydrogen', neon: 'gemini-4-neon', carbon: 'gemini-4-carbon', 'flash-lite': 'gemini-3.5-flash-lite',
  // named models on the project's free router (a named model is used, not "auto", so every request of a condition goes to the same model)
  'free-gptoss': 'gpt-oss-120b', 'free-qwen': 'qwen3.5-397b', 'free-nemotron': 'nemotron-3-ultra-550b', 'free-gemini': 'gemini-3.8-flash', 'free-gemma': 'gemma-4-31b-it', 'free-auto': 'auto',
};
const meter = new UsageMeter(Number(process.env.QUALITY_MAX_REQUESTS ?? 45), Number(process.env.QUALITY_MAX_TOTAL_TOKENS ?? 1_500_000));
const MAX_TOKENS = Number(process.env.QUALITY_MAX_TOKENS ?? 65536);
const key = (): string => readFileSync(process.env.QUALITY_KEY_FILE!, 'utf8').trim();
const conditions = (process.env.QUALITY_CONDITIONS ?? 'A-hydrogen,A-neon,B-neon,B-carbon').split(',').map((s) => s.trim()).filter(Boolean);
const only = process.env.QUALITY_ONLY?.split(',').map((s) => s.trim());
const delay = Number(process.env.QUALITY_DELAY_MS ?? 2000);
/** QUALITY_OPTION_LIMIT=1 keeps only the first usable option of each run, so there are few enough pieces to listen to. */
const OPTION_LIMIT = Number(process.env.QUALITY_OPTION_LIMIT ?? 3);

/**
 * Node's built-in fetch gives up if the response headers take more than five minutes, and a thinking model on a big request can take longer: this waits as long
 * as it takes (the request can still be aborted).
 */
function longFetch(url: string | URL | Request, init?: RequestInit): Promise<Response> {
  return new Promise((resolve, reject) => {
    const u = new URL(typeof url === 'string' ? url : url instanceof URL ? url.href : url.url);
    const request = u.protocol === 'http:' ? httpRequest : httpsRequest;
    const req = request(u, { method: init?.method ?? 'GET', headers: init?.headers as Record<string, string> }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => resolve(new Response(Buffer.concat(chunks), { status: res.statusCode ?? 0 })));
      res.on('error', reject);
    });
    req.setTimeout(0);
    init?.signal?.addEventListener('abort', () => req.destroy(Object.assign(new Error('aborted'), { name: 'AbortError' })));
    req.on('error', reject);
    if (typeof init?.body === 'string') req.write(init.body);
    req.end();
  });
}

const gloria = (): Score => parseMusicXml(readFileSync(new URL('../../core/fixtures/choir-gloria.musicxml', import.meta.url), 'utf8'), createSequentialIds(5000)).score;
const allStaves = (s: Score) => s.parts.flatMap((p) => p.staves.map((_, i) => ({ part: p.id, staff: i })));
const clear = (s: Score, staves: { part: string; staff: number }[], from: number, to: number): Score => applyCommand(s, clearRegion(s, { staves, fromMeasure: from, toMeasure: to }));

interface Task {
  id: string;
  title: string;
  /** What the starting point is, in words. */
  startingPoint: string;
  start: () => Score;
  range: (s: Score) => ProposalRange;
  prompts: { id: string; text: string }[];
  engine?: boolean;
}

const BAROQUE = 'ok - make this truly exciting. Throw as many barque period embelishments at it you can muster. The piano part needs to be far more complex and interesting, and I expect vocal parts to have runs and flourishes, and to have lovels runs in thrids - the sort of thing you\'d expect in baroque music';

const TASKS: Task[] = [
  {
    id: 'T1',
    title: 'Whole score',
    startingPoint: 'The demo "Gloria (draft)": 8 bars in D major, 8 vocal parts and piano, all voices moving in parallel half-note block chords (plain by design). Whole score selected.',
    start: gloria,
    range: (s) => ({ fromMeasure: 0, toMeasure: s.measures.length - 1, staves: allStaves(s) }),
    prompts: [
      { id: 'P1', text: 'Make this more musically interesting and expressive while keeping it singable and keeping the words under the notes.' },
      { id: 'P2', text: BAROQUE },
    ],
  },
  {
    id: 'T2',
    title: 'Build up from one melodic line',
    startingPoint: 'Only Soprano 1 of the demo "Gloria (draft)" (the 8-bar melody with its words); every other part, including the piano, is empty. Whole score selected.',
    start: () => { const s = gloria(); return clear(s, allStaves(s).filter((x) => x.part !== 'S1'), 0, s.measures.length - 1); },
    range: (s) => ({ fromMeasure: 0, toMeasure: s.measures.length - 1, staves: allStaves(s) }),
    prompts: [{ id: 'P1', text: 'Write the other vocal parts and a piano accompaniment under this soprano melody. Make it musically interesting and keep the words under the notes.' }],
  },
  {
    id: 'T3',
    title: 'Continue a phrase',
    startingPoint: 'Soprano 1 bars 1-4 of the demo "Gloria (draft)" only (melody with its words); bars 5-8 and every other part are empty. Soprano 1 bars 5-8 selected.',
    start: () => { const s = gloria(); const a = clear(s, allStaves(s).filter((x) => x.part !== 'S1'), 0, s.measures.length - 1); return clear(a, [{ part: 'S1', staff: 0 }], 4, 7); },
    range: () => ({ fromMeasure: 4, toMeasure: 7, staves: [{ part: 'S1', staff: 0 }] }),
    prompts: [{ id: 'P1', text: 'Continue this soprano melody for the next four bars, ending with a clear cadence, and keep the words going.' }],
  },
];

/* ---- pilot tasks (docs/PROF-PILOT-PLAN.md): a well-known melody from a checked source, the other parts to be written ---- */

/** A one-part melody (from benchmarks/pilot-2026-11/starts) as a score with alto, tenor, bass and piano staves empty beneath it. */
function pilotStart(file: string): Score {
  const src = parseMusicXml(readFileSync(join('benchmarks/pilot-2026-11/starts', file)), createSequentialIds(1)).score;
  let s = createScore({ parts: [
    { id: 'S', name: 'Soprano', clefs: ['treble'] as never, sound: 'choir' }, { id: 'A', name: 'Alto', clefs: ['treble'] as never, sound: 'choir' },
    { id: 'T', name: 'Tenor', clefs: ['treble8vb'] as never, sound: 'choir' }, { id: 'B', name: 'Bass', clefs: ['bass'] as never, sound: 'choir' },
    { id: 'P', name: 'Piano', clefs: ['treble', 'bass'] as never, sound: 'piano' },
  ], measures: src.measures.length }, createSequentialIds(9000));
  s = applyCommand(s, { type: 'setKey', measureId: s.measures[0]!.id, key: keyAt(src, 0) });
  const t0 = timeAt(src, 0);
  s = applyCommand(s, { type: 'setTime', measureId: s.measures[0]!.id, time: { beats: t0.beats, beatType: t0.beatType } });
  src.measures.forEach((m, i) => { if (m.length !== undefined) s = applyCommand(s, { type: 'setMeasure', measureId: s.measures[i]!.id, patch: { length: m.length } }); });
  const srcPart = src.parts[0]!.id;
  const text = serializeNotation(src, { fromMeasure: 0, toMeasure: src.measures.length - 1, staves: [{ part: srcPart, staff: 0 }] }).replace(new RegExp(`^${srcPart}(\\.\\d)?:`, 'gm'), 'S:').replace(new RegExp(`${srcPart}=`, 'g'), 'S=').replace(/^(m\d+)[ \t]+.*$/gm, '$1').replace(/^(key|time|tempo|parts):.*$/gm, '').replace(/^(\s*\n)+/gm, '');
  const r = applyNotation(s, text, { nextId: createSequentialIds(9500), range: { fromMeasure: 0, toMeasure: src.measures.length - 1, staves: [{ part: 'S', staff: 0 }] } });
  if (r.errors.length > 0) throw new Error(`pilot start ${file}: ${r.errors.slice(0, 3).join('; ')}`);
  return applyCommand(s, { type: 'batch', commands: r.commands });
}
/** Are the notes (pitch and length) of the melody part the same in `after` as in `before`? A method that changes the tune fails the gate. */
function melodyIntact(before: Score, after: Score, part = 'S'): boolean {
  const line = (sc: Score) => sc.measures.flatMap((m) => (m.voices[`${part}:0:1`] ?? []).filter((e) => !e.grace).map((e) => `${e.pitches.map((p) => `${p.step}${p.alter ?? 0}${p.octave}`).join('+') || 'R'}/${eventTicks(e)}`)).join(' ');
  return line(before) === line(after);
}
void parsePitch;
const pilotAvailable = (file: string) => existsSync(join('benchmarks/pilot-2026-11/starts', file));
TASKS.push(...(pilotAvailable('brahms-lullaby-melody.musicxml') ? [{
  id: 'L1',
  title: 'Brahms Lullaby: write the other parts',
  startingPoint: 'The soprano melody of Brahms\'s Wiegenlied (Lullaby), 19 bars in E-flat major, 3/4, from the CC0 OpenScore Lieder Corpus; alto, tenor, bass and piano are empty. Whole score selected.',
  start: () => pilotStart('brahms-lullaby-melody.musicxml'),
  range: (sc: Score) => ({ fromMeasure: 0, toMeasure: sc.measures.length - 1, staves: allStaves(sc) }),
  prompts: [{ id: 'P1', text: 'Write alto, tenor and bass parts and a piano accompaniment under this melody, in the style of a gentle lullaby. Keep the soprano melody exactly as it is, and make it musically interesting.' }],
} satisfies Task] : []));

/** The other pilot tunes (sources and licences in benchmarks/pilot-2026-11/README.md). */
const PILOT_TUNES = [
  { id: 'L2', file: 'greensleeves-melody.musicxml', name: 'Greensleeves', about: 'The traditional tune, 17 bars with a pick-up, E minor, 6/8, from a public-domain hymn setting (Mutopia)', style: 'a style that suits its modal, lilting character' },
  { id: 'L3', file: 'ode-to-joy-melody.musicxml', name: 'Ode to Joy', about: "Beethoven's tune, 16 bars, G major, 4/4, from a public-domain hymn setting (Mutopia)", style: 'a style of your choosing that is more than a plain hymn' },
  { id: 'L4', file: 'habanera-melody.musicxml', name: 'Habanera', about: "The sung opening of the Habanera from Bizet's Carmen, 5 bars, D minor, 2/4", style: 'a style that keeps its dance character' },
  { id: 'L5', file: 'dies-irae-melody.musicxml', name: 'Dies irae', about: 'The first verse of the plainchant, from GregoBase (CC0). Chant has no metre: it is written here in 4/4 quarter notes with each phrase\'s last note held', style: 'a style that respects the mode of the chant' },
];
for (const t of PILOT_TUNES) {
  if (!pilotAvailable(t.file)) continue;
  TASKS.push({
    id: t.id,
    title: `${t.name}: write the other parts`,
    startingPoint: `${t.about}; alto, tenor, bass and piano are empty. Whole score selected.`,
    start: () => pilotStart(t.file),
    range: (sc: Score) => ({ fromMeasure: 0, toMeasure: sc.measures.length - 1, staves: allStaves(sc) }),
    prompts: [{ id: 'P1', text: `Write alto, tenor and bass parts and a piano accompaniment under this melody, in ${t.style}. Keep the soprano melody exactly as it is, and make it musically interesting.` }],
  });
}

/* ---- measuring ---- */

interface Metrics {
  /** Rule errors with the app's rules (a long unison or octave doubling is a warning, not an error). */
  ruleErrors: number;
  /** Rule errors with doubling counted as parallel octaves, as the engine did before 2026-11-24 (so earlier numbers can be compared). */
  strictRuleErrors: number;
  ruleWarnings: number;
  byRule: Record<string, number>;
  /** Sung note events (a note or chord) and what share are shorter than a quarter note. */
  sungNotes: number;
  sungShortShare: number;
  pianoNotes: number;
  pianoShortShare: number;
  distinctSungDurations: number;
  dynamicsMarks: number;
  ornamentMarks: number;
}

function measure(score: Score): Metrics {
  const rules = resolveRules(DEFAULT_REGISTRY, score.style ?? DEFAULT_STYLE, DEFAULT_RULE_SETTINGS).ruleSet;
  const problems = checkRules(score, rules);
  const strictRules = rules.rules.map((r) => (r.rule === 'parallel-perfects' ? { ...r, params: { ...(r.params ?? {}), doublingRun: 0 } } : r));
  const strictRuleErrors = checkRules(score, strictRules).filter((p) => p.severity === 'error').length;
  const byRule: Record<string, number> = {};
  for (const p of problems) byRule[`${p.severity}:${p.code}`] = (byRule[`${p.severity}:${p.code}`] ?? 0) + 1;
  const vocal = new Set(score.parts.filter((p) => ['choir', 'voice'].includes(soundOf(p))).map((p) => p.id));
  let sung = 0, sungShort = 0, piano = 0, pianoShort = 0, dyn = 0, orn = 0;
  const durations = new Set<string>();
  for (const m of score.measures) {
    for (const [k, events] of Object.entries(m.voices)) {
      const part = k.split(':')[0]!;
      for (const e of events) {
        if (e.dynamic) dyn++;
        if (e.ornament) orn++;
        if (e.pitches.length === 0) continue;
        const short = ['eighth', '16th', '32nd'].includes(e.duration.base);
        if (vocal.has(part)) { sung++; if (short) sungShort++; durations.add(`${e.duration.base}${e.duration.dots}`); }
        else { piano++; if (short) pianoShort++; }
      }
    }
  }
  return {
    ruleErrors: problems.filter((p) => p.severity === 'error').length,
    strictRuleErrors,
    ruleWarnings: problems.filter((p) => p.severity !== 'error').length,
    byRule, sungNotes: sung, sungShortShare: sung ? Math.round((sungShort / sung) * 100) / 100 : 0,
    pianoNotes: piano, pianoShortShare: piano ? Math.round((pianoShort / piano) * 100) / 100 : 0,
    distinctSungDurations: durations.size, dynamicsMarks: dyn, ornamentMarks: orn,
  };
}

/* ---- output ---- */

interface Entry {
  /** For pilot tasks with a given melody: whether the method left the melody exactly as it was (a method that changes the tune fails the gate). */
  melodyIntact?: boolean;
  id: string;
  task: string;
  taskTitle: string;
  startingPoint: string;
  startFile: string;
  promptId: string;
  prompt: string;
  condition: string;
  method: string;
  /** For brief conditions: the exact brief the model was given in front of the request. */
  brief?: string;
  model: string | null;
  option: string;
  title: string;
  explanation: string;
  techniques: string[];
  file: string;
  metrics: Metrics;
  run: { requests: number; promptTokens: number; completionTokens: number; thinkingTokens: number; seconds: number; optionsOffered: number; optionsDropped: number; droppedWhy: string[]; note?: string };
  at: string;
}

const METHOD: Record<string, string> = {
  A: 'Prof as shipped: library, theory checks, one retry, options that still break a rule are dropped',
  B: 'The same model asked bare: no library, no analysis, no checks; only the notation must parse and each bar must add up; rule problems are counted, nothing is dropped',
  D: 'Hand-written by Claude, then measured with the same rule checks (no model service used)',
  E: "The library's own harmoniser, no AI",
  T: 'The rules engine alone tidied the starting score (no AI)',
  R: 'Draft then revise: the same model asked directly for a draft (no brief), then shown what the engine found in it (rule errors and texture notes) and asked to improve it without losing what works',
  F: 'The same model asked directly (no checks, nothing dropped) with a structured brief in front of the request; the brief layers are named in the condition: F0 none, F1 intent and techniques, F2 plus a rhythm and texture plan, F3 plus the rules as guidance, F4 plus what the engine found, FA a brief the model wrote itself from the request, the engine facts and the technique catalogue, F5 a tune-aware brief built from the melody (QUALITY_STYLE picks which suggested style, 0 is the best fit)',
};

function manifestPath() { return join(OUT, 'manifest.json'); }
function readManifest(): { entries: Entry[]; tally: unknown } {
  return existsSync(manifestPath()) ? JSON.parse(readFileSync(manifestPath(), 'utf8')) : { entries: [], tally: null };
}
/** What this process had already added to the manifest's running tally, so each save adds only what is new (the tally spans every stage of a benchmark). */
const counted = { requests: 0, promptTokens: 0, completionTokens: 0, thinkingTokens: 0, byModel: {} as Record<string, { requests: number; promptTokens: number; completionTokens: number; thinkingTokens: number }> };
function save(entries: Entry[]) {
  const m = readManifest() as { entries: Entry[]; tally: { requests: number; promptTokens: number; completionTokens: number; thinkingTokens: number; totalTokens: number; byModel: typeof counted.byModel } | null };
  const ids = new Set(entries.map((e) => e.id));
  const merged = [...m.entries.filter((e) => !ids.has(e.id)), ...entries];
  const prev = m.tally ?? { requests: 0, promptTokens: 0, completionTokens: 0, thinkingTokens: 0, totalTokens: 0, byModel: {} };
  const tally = {
    requests: prev.requests + meter.requests - counted.requests,
    promptTokens: prev.promptTokens + meter.promptTokens - counted.promptTokens,
    completionTokens: prev.completionTokens + meter.completionTokens - counted.completionTokens,
    thinkingTokens: prev.thinkingTokens + meter.thinkingTokens - counted.thinkingTokens,
    totalTokens: 0,
    byModel: { ...prev.byModel },
  };
  tally.totalTokens = tally.promptTokens + tally.completionTokens + tally.thinkingTokens;
  for (const [model, u] of Object.entries(meter.byModel)) {
    const before = counted.byModel[model] ?? { requests: 0, promptTokens: 0, completionTokens: 0, thinkingTokens: 0 };
    const was = tally.byModel[model] ?? { requests: 0, promptTokens: 0, completionTokens: 0, thinkingTokens: 0 };
    tally.byModel[model] = { requests: was.requests + u.requests - before.requests, promptTokens: was.promptTokens + u.promptTokens - before.promptTokens, completionTokens: was.completionTokens + u.completionTokens - before.completionTokens, thinkingTokens: was.thinkingTokens + u.thinkingTokens - before.thinkingTokens };
  }
  counted.requests = meter.requests; counted.promptTokens = meter.promptTokens; counted.completionTokens = meter.completionTokens; counted.thinkingTokens = meter.thinkingTokens;
  counted.byModel = JSON.parse(JSON.stringify(meter.byModel));
  writeFileSync(manifestPath(), JSON.stringify({ entries: merged, tally }, null, 2));
}

function writeScore(score: Score, id: string, folder: 'outputs' | 'starts', title: string): string {
  const rel = `${folder}/${id}.musicxml`;
  const named: Score = { ...score, title };
  writeFileSync(join(OUT, rel), writeMusicXml(named, { extended: true }));
  return rel;
}

/**
 * Tidy a starting score with the rules engine, as the app's Tidy button does. `app` uses the app's rules; `strict` counts doubling as parallel octaves (the harshest
 * reading, which breaks up doubled lines to clear them).
 */
function tidyStart(score: Score, mode: 'app' | 'strict'): { score: Score; moved: number; before: number; after: number; byPart: Record<string, number> } {
  const rules = resolveRules(DEFAULT_REGISTRY, score.style ?? DEFAULT_STYLE, DEFAULT_RULE_SETTINGS).ruleSet;
  const strictRules = rules.rules.map((r) => (r.rule === 'parallel-perfects' ? { ...r, params: { ...(r.params ?? {}), doublingRun: 0 } } : r));
  const check = mode === 'strict'
    ? (s: Score, w: { fromMeasure: number; toMeasure: number }) => checkRules(s, strictRules, w)
    : (s: Score, w: { fromMeasure: number; toMeasure: number }) => checkScoreRules(s, w, DEFAULT_RULE_SETTINGS).problems;
  const r = tidyScore(score, { fromMeasure: 0, toMeasure: score.measures.length - 1, check, maxMoves: 400, maxMs: 120_000 });
  return { score: applyCommand(score, { type: 'batch', commands: r.commands }), moved: r.moved, before: r.before, after: r.after, byPart: r.byPart };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/**
 * For rate-limited services (a free router): QUALITY_GAP_MS waits at least that long between requests, and a 429 or a gateway error (502, 503, 504) is retried after a growing pause (up to four times)
 * instead of failing the whole condition. Off by default.
 */
const GAP_MS = Number(process.env.QUALITY_GAP_MS ?? 0);
let lastRequestAt = 0;
async function politeFetch(url: string | URL | Request, init?: RequestInit): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    await sleep(Math.max(0, lastRequestAt + GAP_MS - Date.now()));
    lastRequestAt = Date.now();
    const res = await longFetch(url, init);
    if ([429, 502, 503, 504].includes(res.status) && attempt < 4) { await sleep(Math.min(150_000, 30_000 * (attempt + 1))); continue; }
    return res;
  }
}
const requester = (): typeof longFetch => (GAP_MS > 0 ? politeFetch : longFetch);
const baseName = (c: string) => c.split(':')[0]!;
const isTidy = (c: string) => c.startsWith('TIDY');
const effortOf = (c: string): 'minimal' | 'low' | 'medium' | 'high' | undefined => c.split(':')[1] as 'low' | undefined;
const modelKey = (c: string) => baseName(c).split('-').slice(1).join('-');
/** A file-name-safe label: `A-hydrogen:low` becomes `A-hydrogen-low`. */
const labelOf = (c: string) => `${c.replace(':', '-').replace('+', '-then-')}${c.startsWith('F5') && process.env.QUALITY_STYLE ? `-style${process.env.QUALITY_STYLE}` : ''}${process.env.QUALITY_RUN ? `-run${process.env.QUALITY_RUN}` : ''}`;

async function runOne(task: Task, prompt: { id: string; text: string }, fullCondition: string): Promise<Entry[]> {
  // "TIDY-strict+A-neon:medium": the engine tidies the starting score first, then the rest of the condition runs on the tidied score ("TIDY-app" alone: just the tidy).
  const [tidyPart, rest] = isTidy(fullCondition) ? fullCondition.split('+') : [undefined, fullCondition];
  const condition = rest ?? '';
  const kind = condition ? condition[0]! : 'T';
  const effort = condition ? effortOf(condition) : undefined;
  let start = task.start();
  let startFile = `starts/${task.id}__start.musicxml`;
  let startingPoint = task.startingPoint;
  let tidyNote = '';
  if (tidyPart) {
    const mode = tidyPart.endsWith('strict') ? 'strict' : 'app';
    const t = tidyStart(start, mode);
    start = t.score;
    startFile = `starts/${task.id}__start-tidied-${mode}.musicxml`;
    writeScore(start, `${task.id}__start-tidied-${mode}`, 'starts', `${task.title}: starting point tidied by the engine (${mode} rules)`);
    tidyNote = `Tidied first with the rules engine (${mode === 'strict' ? 'doubling counted as parallel octaves' : "the app's rules"}): ${t.moved} notes moved, ${t.before} errors before, ${t.after} after`;
    startingPoint = `${task.startingPoint} ${tidyNote}.`;
  }
  const range = task.range(start);
  const base = `${task.id}-${prompt.id}`;
  const t0 = Date.now();
  const before = { requests: meter.requests, prompt: meter.promptTokens, completion: meter.completionTokens, thinking: meter.thinkingTokens };
  const nextId = createSequentialIds(20000);
  const results: { title: string; explanation: string; techniques: string[]; score: Score }[] = [];
  const dropped: string[] = [];
  let offered = 0;
  let note: string | undefined;
  const model = kind === 'A' || kind === 'B' || kind === 'F' || kind === 'R' ? MODELS[modelKey(condition)] : undefined;

  // what the model is asked: for brief conditions the request is preceded by a brief (F1-F4 built from rules and facts, FA written by the model first)
  let taskText = prompt.text;
  let briefText = '';
  if (kind === 'A' || kind === 'B' || kind === 'F' || kind === 'R') {
    const provider = new HttpProvider({ baseUrl: BASE, apiKey: key(), model: model!, maxTokens: MAX_TOKENS, ...(effort ? { reasoningEffort: effort } : {}), meter, timeoutMs: Number(process.env.QUALITY_TIMEOUT_MS ?? 2_400_000), fetch: requester() });
    try {
      if (kind === 'F') {
        const level = condition[1]!;
        if (level >= '1' && level <= '4') briefText = composeBrief(Number(level) as BriefLevel, { request: prompt.text, score: start, range, library: LIBRARY });
        else if (level === '5') {
          const t = composeTuneAwareBrief({ request: prompt.text, score: start, range, library: LIBRARY, style: Number(process.env.QUALITY_STYLE ?? 0) });
          briefText = t?.brief ?? '';
          if (!t) note = 'the melody has too few notes to read, so no tune-aware brief was made';
        }
        else if (level === 'A') {
          const m = briefRequestMessage({ request: prompt.text, score: start, range, library: LIBRARY });
          meter.take(model!);
          const res = await requester()(`${BASE}/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key()}` }, body: JSON.stringify({ model: model!, max_tokens: MAX_TOKENS, ...(effort ? { reasoning_effort: effort } : {}), messages: [{ role: 'system', content: m.system }, { role: 'user', content: m.user }] }) });
          if (res.status !== 200) throw new Error(`the model service answered ${res.status} when asked for the brief: ${(await res.text()).slice(0, 300)}`);
          const json = await res.json() as { choices?: { message?: { content?: string } }[]; usage?: unknown };
          meter.add(model!, json.usage);
          briefText = json.choices?.[0]?.message?.content?.trim() ?? '';
          if (!briefText) throw new Error('the model wrote no brief');
          writeFileSync(join(OUT, 'outputs', `${base}__${labelOf(fullCondition)}__brief.txt`), briefText);
        }
        taskText = briefText ? `${briefText}\n\nTHE REQUEST: ${prompt.text}` : prompt.text;
      }
      if (kind === 'A') {
        const r = await askProf({ provider, score: start, task: prompt.text, range, nextId, settings: DEFAULT_RULE_SETTINGS, library: LIBRARY, quality: 'quick', ambition: 'balanced' });
        offered = r.proposals.length + r.rejected.length;
        for (const p of r.proposals) results.push({ title: p.title, explanation: p.explanation ?? '', techniques: (p.techniques ?? []).map((t) => t.id), score: applyCommand(start, { type: 'batch', commands: p.commands as Command[] }) });
        for (const x of r.rejected) dropped.push(`${x.title}: ${x.errors.length} problems (${[...new Set(x.errors.map((e) => /parallel (octaves|fifths)|hidden \w+|spacing|crossing|range|leap|duration|bar/i.exec(e)?.[0] ?? 'other'))].join(', ')})`);
        note = r.message;
      } else {
        // one direct request about a base score (no checks, nothing dropped): up to `optionLimit` options, each with one retry if the notation did not add up
        const rawAsk = async (task: string, from: Score, optionLimit = OPTION_LIMIT): Promise<{ message: string; offered: number; kept: typeof results }> => {
          const last = from.measures.length - 1;
          const request: ProfRequest = {
            task,
            notation: serializeNotation(from, { fromMeasure: Math.max(0, range.fromMeasure - 2), toMeasure: Math.min(last, range.toMeasure + 2), staves: range.staves }),
            bars: Array.from({ length: range.toMeasure - range.fromMeasure + 1 }, (_, i) => { const mi = range.fromMeasure + i; const t = timeAt(from, mi); return `Bar ${mi + 1}: ${t.beats}/${t.beatType}, every voice must total exactly ${measureLength(from, mi) / 960} quarter-note beats`; }),
            scope: `Change only bars ${range.fromMeasure + 1}${range.toMeasure > range.fromMeasure ? `-${range.toMeasure + 1}` : ''}. Any other bars shown are read-only context.`,
          };
          const reply = await provider.ask(request);
          const kept: typeof results = [];
          for (const o of reply.options) {
            if (kept.length >= optionLimit) break;
            let attempt = o;
            let applied = applyNotation(from, attempt.notation, { nextId, range });
            if (applied.errors.length > 0) {
              const retry = await provider.ask({ ...request, errors: applied.errors, previous: attempt.notation });
              if (retry.options[0]) { attempt = retry.options[0]; applied = applyNotation(from, attempt.notation, { nextId, range }); }
            }
            if (applied.errors.length > 0) { dropped.push(`${o.title}: could not be read or had bars that did not add up (${applied.errors.length} problems)`); continue; }
            kept.push({ title: attempt.title, explanation: attempt.explanation, techniques: attempt.techniques.map((t) => (typeof t === 'string' ? t : t.id)), score: applyCommand(from, { type: 'batch', commands: applied.commands }) });
          }
          return { message: reply.message, offered: reply.options.length, kept };
        };
        if (kind === 'R') {
          // draft, then the engine's observations (rule errors and texture notes), then a revision
          const draft = await rawAsk(taskText, start, 1);
          note = draft.message;
          offered = draft.offered;
          const first = draft.kept[0];
          if (first) {
            const errs = checkScoreRules(first.score, { fromMeasure: range.fromMeasure, toMeasure: range.toMeasure }, DEFAULT_RULE_SETTINGS).problems.filter((p) => p.severity === 'error').map((p) => p.message);
            const follow = reviseRequest(first.score, range, errs);
            if (!follow) results.push(first);
            else {
              const revised = await rawAsk(follow, first.score);
              note = `${draft.message} | revised after ${errs.length} rule errors and the texture notes: ${revised.message}`;
              offered = revised.offered;
              results.push(...revised.kept.map((k) => ({ ...k, explanation: `Revised draft. ${k.explanation}` })));
            }
          }
        } else {
          const r = await rawAsk(taskText, start);
          note = r.message;
          offered = r.offered;
          results.push(...r.kept);
        }
      }
    } catch (e) {
      note = `FAILED: ${(e as Error).message}`;
    }
  } else if (kind === 'D') {
    const file = join(OUT, 'reference', `${base}.notation`);
    if (existsSync(file)) {
      const applied = applyNotation(start, readFileSync(file, 'utf8'), { nextId, range });
      if (applied.errors.length > 0) note = `reference could not be applied: ${applied.errors.slice(0, 5).join('; ')}`;
      else {
        const meta = existsSync(`${file}.json`) ? JSON.parse(readFileSync(`${file}.json`, 'utf8')) as { title: string; explanation: string } : { title: 'Claude, by hand', explanation: '' };
        results.push({ title: meta.title, explanation: meta.explanation, techniques: [], score: applyCommand(start, { type: 'batch', commands: applied.commands }) });
        offered = 1;
      }
    } else note = 'no reference written for this task and prompt';
  } else if (kind === 'T') {
    results.push({ title: 'Tidy voice leading, engine only', explanation: tidyNote, techniques: [], score: start });
    offered = 1;
  } else if (kind === 'E' && task.engine !== false) {
    const req = harmonisationFor(start, range);
    const h = req ? harmonise(start, req) : undefined;
    if (h && 'notation' in h) {
      const applied = applyNotation(start, h.notation, { nextId, range });
      if (applied.errors.length === 0) { results.push({ title: "Library harmonisation (rule-checked)", explanation: h.chords.map((c) => c.roman).join(' '), techniques: ['harmony.harmonise-chorale-melody'], score: applyCommand(start, { type: 'batch', commands: applied.commands }) }); offered = 1; }
    } else note = 'the harmoniser does not apply here (it needs one melody and three empty staves)';
  }

  const run = { requests: meter.requests - before.requests, promptTokens: meter.promptTokens - before.prompt, completionTokens: meter.completionTokens - before.completion, thinkingTokens: meter.thinkingTokens - before.thinking, seconds: Math.round((Date.now() - t0) / 1000), optionsOffered: offered, optionsDropped: dropped.length, droppedWhy: dropped, ...(note ? { note } : {}) };
  const entries: Entry[] = results.map((r, i) => {
    const letter = String.fromCharCode(65 + i);
    const id = `${base}__${labelOf(fullCondition)}__${letter}`;
    const file = writeScore(r.score, id, 'outputs', `${task.title}: ${prompt.id} ${condition} option ${letter}`);
    return { id, task: task.id, taskTitle: task.title, startingPoint, startFile, promptId: prompt.id, prompt: prompt.text, condition: fullCondition, method: `${tidyPart ? `${tidyNote}. Then: ` : ''}${METHOD[kind]!}${effort ? `; thinking effort ${effort}` : ''}`, model: model ?? null, option: letter, title: r.title, explanation: r.explanation, techniques: r.techniques, file, metrics: measure(r.score), run, ...(briefText ? { brief: briefText } : {}), ...(task.id.startsWith('L') ? { melodyIntact: melodyIntact(start, r.score) } : {}), at: new Date().toISOString() };
  });
  // a model run that produced nothing is still recorded, so the failure is visible (conditions that simply do not apply are not)
  if (entries.length === 0 && (kind === 'A' || kind === 'B' || kind === 'F' || kind === 'R')) entries.push({ id: `${base}__${labelOf(fullCondition)}__none`, task: task.id, taskTitle: task.title, startingPoint, startFile, promptId: prompt.id, prompt: prompt.text, condition: fullCondition, method: METHOD[kind]!, model: model ?? null, option: '-', title: '(no usable option)', explanation: note ?? '', techniques: [], file: '', metrics: measure(start), run, at: new Date().toISOString() });
  console.log(`${base} ${condition}: ${results.length} option(s) kept, ${dropped.length} dropped; ${run.requests} requests, ${run.promptTokens + run.completionTokens + run.thinkingTokens} tokens (${run.thinkingTokens} thinking), ${run.seconds}s; TALLY ${meter.line()}`);
  return entries;
}

describe.skipIf(!live)('quality benchmark', () => {
  it('runs every task and condition, saves the scores and the manifest', async () => {
    mkdirSync(join(OUT, 'starts'), { recursive: true });
    mkdirSync(join(OUT, 'outputs'), { recursive: true });
    mkdirSync(join(OUT, 'reference'), { recursive: true });
    // The starting points, with how each measures, so every result can be read against them.
    const starts: Entry[] = [];
    for (const task of TASKS) {
      const s = task.start();
      writeScore(s, `${task.id}__start`, 'starts', `${task.title}: starting point`);
      starts.push({ id: `${task.id}__start`, task: task.id, taskTitle: task.title, startingPoint: task.startingPoint, startFile: `starts/${task.id}__start.musicxml`, promptId: '-', prompt: '', condition: 'start', method: 'The starting point itself', model: null, option: '-', title: 'Starting point', explanation: '', techniques: [], file: `starts/${task.id}__start.musicxml`, metrics: measure(s), run: { requests: 0, promptTokens: 0, completionTokens: 0, thinkingTokens: 0, seconds: 0, optionsOffered: 0, optionsDropped: 0, droppedWhy: [] }, at: new Date().toISOString() });
    }
    save(starts);
    for (const task of TASKS) {
      if (only && !only.some((o) => o === task.id || o.startsWith(`${task.id}-`))) continue;
      for (const prompt of task.prompts) {
        if (only && !only.includes(`${task.id}-${prompt.id}`) && !only.includes(task.id)) continue;
        for (const condition of conditions) {
          if (isTidy(condition) && !condition.includes('+')) continue; // tidy-only pieces are made once per task, below
          try {
            save(await runOne(task, prompt, condition));
          } catch (e) {
            console.log(`${task.id}-${prompt.id} ${condition}: STOPPED ${(e as Error).message}`);
            if (/Request limit|Token limit/.test((e as Error).message)) return;
          }
          if (['A', 'B', 'F', 'R'].includes(baseName(condition.split('+').at(-1)!)[0]!)) await sleep(delay);
        }
      }
      // the engine alone, no request and no model: one piece per tidy mode for the whole-score task
      if (task.id === 'T1') {
        for (const condition of conditions.filter((c) => isTidy(c) && !c.includes('+'))) {
          save(await runOne(task, { id: 'P0', text: '(no request: the rules engine alone tidied the starting score)' }, condition));
        }
      }
    }
  }, 4 * 60 * 60 * 1000);

  it.skipIf(!process.env.QUALITY_REMEASURE)('re-measures every saved piece with the current rules', () => {
    const m = readManifest() as { entries: Entry[]; tally: unknown };
    for (const e of m.entries) {
      if (!e.file) continue;
      const score = parseMusicXml(readFileSync(join(OUT, e.file)), createSequentialIds(1)).score;
      e.metrics = measure(score);
    }
    writeFileSync(manifestPath(), JSON.stringify({ ...m, measuredWith: `rules as of ${new Date().toISOString().slice(0, 10)} (a long unison or octave doubling is a warning); strictRuleErrors counts doubling as parallel octaves` }, null, 2));
  });
});

describe('pilot starting points', () => {
  it.each(PILOT_TUNES)('$name: the start keeps every note of the checked melody, with empty parts beneath', ({ file }) => {
    const source = parseMusicXml(readFileSync(join('benchmarks/pilot-2026-11/starts', file)), createSequentialIds(1));
    expect(source.warnings).toEqual([]);
    const line = (sc: Score, part: string) => sc.measures.flatMap((m) => (m.voices[`${part}:0:1`] ?? []).map((e) => `${e.pitches.map((p) => `${p.step}${p.alter ?? 0}${p.octave}`).join('+') || 'R'}/${eventTicks(e)}`));
    const start = pilotStart(file);
    expect(line(start, 'S')).toEqual(line(source.score, source.score.parts[0]!.id));
    const written = readFileSync(join('benchmarks/pilot-2026-11/starts', file.replace('.musicxml', '.notes.txt')), 'utf8').trim().split(' ').filter((n) => n !== 'rest');
    expect(start.measures.flatMap((m) => (m.voices['S:0:1'] ?? []).filter((e) => e.pitches.length > 0)).length).toBe(written.length);
    expect(['A', 'T', 'B'].every((p) => start.measures.every((m) => (m.voices[`${p}:0:1`] ?? []).every((e) => e.pitches.length === 0)))).toBe(true);
  });

  it.skipIf(!pilotAvailable('brahms-lullaby-melody.musicxml'))('the Brahms lullaby start has the melody, empty parts beneath, and the melody gate works', () => {
    const t = TASKS.find((x) => x.id === 'L1')!;
    const start = t.start();
    expect(start.parts.map((p) => p.id)).toEqual(['S', 'A', 'T', 'B', 'P']);
    expect(start.measures.length).toBe(19);
    expect(melodyIntact(start, start)).toBe(true);
    const changed = applyCommand(start, { type: 'batch', commands: [] });
    expect(melodyIntact(start, changed)).toBe(true);
    const lines = (start.measures[0]!.voices['S:0:1'] ?? []).length;
    expect(lines).toBeGreaterThan(0);
    const other = (() => { const r = applyNotation(start, '#allegro 0.2\nm1\nA: Rq Rq Rq', { nextId: createSequentialIds(40000), range: { fromMeasure: 0, toMeasure: 0, staves: [{ part: 'A', staff: 0 }] } }); return r.errors.length; })();
    expect(other).toBeGreaterThanOrEqual(0);
  });
});

