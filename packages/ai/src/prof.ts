import { DEFAULT_REGISTRY, ProposalStore, applyCommand, applyNotation, checkRules, checkScoreRules, describeRulesForPrompt, describeSegmentsForPrompt, passagesAt, pinnedTechniques, reportRules, reportSegments, analyse, analysisToPrompt, harmonisationFor, harmonise, instrumentFacts, measureLength, selectionEvents, serializeNotation, timeAt } from '@allegroscore/core';
import type { Command, IdGenerator, NewProposal, Problem, ProposalRange, ResolvedRules, StaffRef, RuleSet, RuleSettings, Score, ValidationOptions } from '@allegroscore/core';
import type { Technique } from '@allegroscore/techniques';
import { constraintsOf, renderForPrompt, selectTechniques } from '@allegroscore/techniques';
import { annotateDurationErrors, padShortBars } from './durations';
import { groundingTags } from './grounding';
import { pickTechniques } from './pick';
import { chooseTier } from './router';
import type { Quality, Tier } from './router';
import { repairErrors } from './repair';
import type { Judgement } from './repair';
import type { Ambition, HistoryTurn, ProfOption, ProfProvider, ProfReply, ProfRequest } from './provider';

export interface AskProfOptions {
  provider: ProfProvider;
  score: Score;
  task: string;
  range: ProposalRange;
  /**
   * Several separate regions to work on (all of them are "the selection"). `range` is then their bounding box; Prof is told which places it may change and
   * any option that alters anything else is rejected.
   */
  regions?: ProposalRange[];
  /** Cancels the question: nothing more is sent and `askProf` throws "Cancelled". */
  signal?: AbortSignal;
  /** Called as the work moves along ("Asking the model…", "Checking 3 options…"), so the app can say what is happening during a long wait. */
  onProgress?: (note: string) => void;
  /** Earlier questions and answers about this passage, so the new question can build on them. */
  history?: HistoryTurn[];
  /** How far from the existing music the options should go. */
  ambition?: Ambition;
  /**
   * Music from another open score to work from. Only the notation is sent; it is never changed. At most `SOURCE_BAR_LIMIT` bars are sent, from the start of the range.
   */
  source?: { score: Score; title: string; fromMeasure: number; toMeasure: number; staves?: StaffRef[] };
  /** Bars of read-only context to include before and after the selection. */
  contextBars?: number;
  nextId: IdGenerator;
  validation?: ValidationOptions;
  /**
   * The checks in force for this score's style and the user's trust settings (from `resolveRules`). Every option is checked against them, and the
   * model is told the style and which checks apply. Only problems an option *introduces* count against it.
   */
  resolved?: ResolvedRules;
  /**
   * The user's trust settings. Preferred over `resolved`: the checks are then chosen per stretch of bars, because passages can set their own
   * style, and techniques pinned to passages are always offered.
   */
  settings?: RuleSettings;
  /** A fixed rule set instead of `resolved` (for tests and simple use). */
  rules?: RuleSet;
  /** The technique library. Relevant entries are put in the prompt, and citations are checked against it. */
  library?: Technique[];
  /**
   * How library entries are chosen (the app asks for `model`): `words` (default) by word matching; `model` has the model pick from a word-matched shortlist, one extra short request.
   * Falls back to `words` if the provider cannot do that or the answer is unusable.
   */
  retrieval?: 'words' | 'model';
  /** How much effort: `quick` always uses the fast model, `careful` the strong one, `auto` (default) chooses by the task and escalates if the fast model fails. */
  quality?: Quality;
  /** Give the model the library's rules, techniques and the engine's analysis (default true). `false` asks the bare question, for measuring what the library adds; every option is still checked the same way. */
  grounding?: boolean;
  /** Let the rules engine try to fix a broken rule itself before the model is asked again (default true). */
  repair?: boolean;
}

export interface RejectedOption {
  title: string;
  errors: string[];
  /**
   * The option itself, when its notes could be read and only the checks failed: the composer may choose to hear it. Of the first attempt and the retry, the one
   * with fewer errors (a retry can come back worse).
   */
  playable?: Omit<NewProposal, 'id'>;
}

export interface AskProfResult {
  message: string;
  proposals: Omit<NewProposal, 'id'>[];
  /** Options that still failed validation after the one retry. Shown to the user as "Prof couldn't make this work". */
  rejected: RejectedOption[];
  /** Technique IDs the model cited that are not in the library; they were removed from the proposals. */
  unknownCitations: string[];
  /** The technique IDs that were offered to the model. */
  offeredTechniques: string[];
  /** Which model tier answered, why, and whether a fast answer failed and the strong model was asked instead. */
  tier: Tier;
  tierReason: string;
  escalated: boolean;
}

const key = (p: Problem) => `${p.code}|${p.message}`;

/**
 * Asks Prof for options and turns each reply into a validated proposal:
 * the notation must parse and fit the range and bar lengths; the voice-leading rules must find no new errors; citations must exist.
 * Options that fail get exactly one retry with the complaints; if they still fail they are reported, never shown as proposals.
 */
/** The smallest rectangle (bars and staves, staves in score order) that holds every region. */
export function boundingRange(score: Score, regions: ProposalRange[]): ProposalRange {
  const order = score.parts.flatMap((p) => p.staves.map((_, i) => ({ part: p.id, staff: i })));
  const used = order.filter((o) => regions.some((r) => r.staves.some((s) => s.part === o.part && s.staff === o.staff)));
  return { fromMeasure: Math.min(...regions.map((r) => r.fromMeasure)), toMeasure: Math.max(...regions.map((r) => r.toMeasure)), staves: used };
}

const regionText = (score: Score, r: ProposalRange): string => {
  const names = r.staves.map((s) => score.parts.find((p) => p.id === s.part)?.name ?? s.part);
  const who = names.length === 1 ? names[0] : `${names[0]} to ${names.at(-1)}`;
  return `${who}, ${r.fromMeasure === r.toMeasure ? `bar ${r.fromMeasure + 1}` : `bars ${r.fromMeasure + 1}-${r.toMeasure + 1}`}`;
};

/** The most source bars sent in one question (the rest would swamp the model and the checks). */
export const SOURCE_BAR_LIMIT = 16;

export async function askProf(input: AskProfOptions): Promise<AskProfResult> {
  const multi = input.regions !== undefined && input.regions.length > 1;
  const opts: AskProfOptions = multi ? { ...input, range: boundingRange(input.score, input.regions!) } : input;
  const { score, range } = opts;
  const quality = opts.quality ?? 'auto';
  const empty = selectionEvents(score, { staves: range.staves, fromMeasure: range.fromMeasure, toMeasure: range.toMeasure }).length === 0;
  const choice = chooseTier({ text: opts.task, bars: range.toMeasure - range.fromMeasure + 1, staves: range.staves.length, empty, quality });
  const tiers = opts.provider.tiers === true;
  const first = tiers ? choice.tier : 'fast';
  let result: AskProfResult | undefined;
  let failure: unknown;
  try {
    result = await askProfWith(opts, first, tiers ? choice.reason : 'single model');
  } catch (e) {
    failure = e;
  }
  if (opts.signal?.aborted) throw new Error('Cancelled');
  const failed = failure !== undefined || (result !== undefined && result.proposals.length === 0 && result.rejected.length > 0);
  if (tiers && first === 'fast' && quality !== 'quick' && failed) {
    opts.onProgress?.('The fast model could not make this work: asking the careful model…');
    try {
      const second = await askProfWith(opts, 'strong', 'the fast model could not make this work');
      return { ...second, escalated: true };
    } catch (e) {
      if (result) return result;
      throw e;
    }
  }
  if (failure !== undefined) throw failure;
  return result!;
}

async function askProfWith(opts: AskProfOptions, tier: Tier, tierReason: string): Promise<AskProfResult> {
  const { score, range } = opts;
  const multi = opts.regions !== undefined && opts.regions.length > 1;
  const settings = opts.settings;
  const rules: RuleSet | undefined = settings ? undefined : opts.resolved?.ruleSet ?? opts.rules;
  const ctx = opts.contextBars ?? 2;
  const from = Math.max(0, range.fromMeasure - ctx);
  const to = Math.min(score.measures.length - 1, range.toMeasure + ctx);
  // Selection staves only; surrounding bars are context but the AI may only change the selection (applyNotation enforces it).
  const notation = serializeNotation(score, { fromMeasure: from, toMeasure: to, staves: range.staves });

  // Problems already in the selection: reported so an option is judged only on what it adds, and used to find relevant techniques.
  const rangeForRules = { fromMeasure: Math.max(0, range.fromMeasure), toMeasure: range.toMeasure, staves: range.staves };
  const scored = settings ? checkScoreRules(score, rangeForRules, settings) : undefined;
  const existing = scored ? scored.problems : rules ? checkRules(score, rules, rangeForRules) : [];
  const style = scored ? (scored.segments.length === 1 ? scored.segments[0]!.style : undefined) : opts.resolved?.style;
  const strict = scored ? scored.segments.length === 1 : Boolean(opts.resolved);
  const grounded = opts.grounding !== false;
  const analysis = grounded ? analyse(score, { fromMeasure: from, toMeasure: to, staves: range.staves }) : undefined;
  const partName = (id: string) => score.parts.find((p) => p.id === id)?.name ?? id;
  const library = grounded ? (opts.library ?? []) : [];
  const pinned = scored ? pinnedTechniques(score, rangeForRules).flatMap((id) => library.filter((t) => t.id === id)) : [];
  const query = { text: `${opts.task} ${existing.map((p) => p.message).join(' ')}`, tags: groundingTags(analysis, existing, opts.task), ...(style ? { style, ...(strict ? { strictStyle: true } : {}) } : {}) };
  let found: Technique[] = [];
  if (library.length > 0) {
    if (opts.retrieval === 'model' && opts.provider.complete) {
      opts.onProgress?.('Choosing techniques from the library…');
      found = (await pickTechniques((system, user, signal) => opts.provider.complete!(system, user, signal), library, query, 3, opts.signal)).techniques;
    } else found = selectTechniques(library, query, 3).map((r) => r.technique);
  }
  const offered = [...pinned, ...found.filter((t) => !pinned.some((x) => x.id === t.id))];
  const known = new Set((opts.library ?? []).map((t) => t.id));
  const techniques = offered.length > 0 ? offered.map(renderForPrompt).join('\n\n') : undefined;
  const checks = !grounded ? undefined : scored ? describeSegmentsForPrompt(scored.segments) : opts.resolved ? describeRulesForPrompt(opts.resolved) : rules?.rules.map((r) => DEFAULT_REGISTRY.get(r.rule).meta.name);
  // What the composer has written down about the bars in question travels with the request.
  const notes = scored && grounded
    ? passagesAt(score, range.fromMeasure, range.staves).concat(passagesAt(score, range.toMeasure, range.staves)).filter((p, i, a) => a.indexOf(p) === i && p.notes.trim()).map((p) => `${p.title}: ${p.notes.trim()}`)
    : [];
  const styleText = scored && scored.segments.length > 1 ? scored.segments.map((x) => x.style).join(' / ') : style;
  const instruments = grounded ? [...new Set(range.staves.map((st) => st.part))].map((id) => score.parts.find((p) => p.id === id)).flatMap((p) => (p ? [instrumentFacts(p)] : [])).filter((l): l is string => !!l) : [];
  let source: ProfRequest['source'];
  if (opts.source) {
    const sc = opts.source.score;
    const last = Math.min(opts.source.toMeasure, sc.measures.length - 1, opts.source.fromMeasure + SOURCE_BAR_LIMIT - 1);
    const cut = last < Math.min(opts.source.toMeasure, sc.measures.length - 1);
    source = {
      title: opts.source.title,
      where: `bars ${opts.source.fromMeasure + 1}-${last + 1}${cut ? ` (the first ${SOURCE_BAR_LIMIT} of the ${opts.source.toMeasure - opts.source.fromMeasure + 1} bars chosen)` : ''}`,
      notation: serializeNotation(sc, { fromMeasure: opts.source.fromMeasure, toMeasure: last, ...(opts.source.staves ? { staves: opts.source.staves } : {}) }),
    };
  }
  const base = {
    task: opts.task,
    notation,
    bars: Array.from({ length: range.toMeasure - range.fromMeasure + 1 }, (_, i) => {
      const mi = range.fromMeasure + i;
      const t = timeAt(score, mi);
      const beats = measureLength(score, mi) / 960;
      return `Bar ${mi + 1}: ${t.beats}/${t.beatType}, every voice must total exactly ${beats} quarter-note beats`;
    }),
    tier,
    ...(opts.signal ? { signal: opts.signal } : {}),
    ...(opts.ambition ? { ambition: opts.ambition } : {}),
    ...(opts.history && opts.history.length > 0 ? { history: opts.history } : {}),
    scope: multi
      ? `Change only these places: ${opts.regions!.map((r) => regionText(score, r)).join('; ')}. Everything else shown is read-only context: if you write it out, copy it exactly. Treat the places as parts of one piece of music, not as separate exercises.`
      : `Change only bars ${range.fromMeasure + 1}${range.toMeasure > range.fromMeasure ? `-${range.toMeasure + 1}` : ''}. Any other bars shown are read-only context.`,
    ...(styleText && grounded ? { style: styleText } : {}),
    ...(analysis ? { analysis: analysisToPrompt(analysis, partName) } : {}),
    ...(techniques ? { techniques } : {}),
    ...(checks && checks.length > 0 ? { checks } : {}),
    ...(notes.length > 0 ? { notes } : {}),
    ...(instruments.length > 0 ? { instruments } : {}),
    ...(source ? { source } : {}),
  };

  // The engine's own harmonisation (no AI): offered as an option and also given to the model as a draft to improve on.
  const harmRequest = grounded && !multi && /harmoni[sz]e/i.test(opts.task) ? harmonisationFor(score, { fromMeasure: range.fromMeasure, toMeasure: range.toMeasure, staves: range.staves }) : undefined;
  const harmResult = harmRequest ? harmonise(score, harmRequest) : undefined;
  const engine = harmResult && 'notation' in harmResult ? harmResult : undefined;
  const engineOption: ProfOption | undefined = engine
    ? {
        title: 'Library harmonisation (rule-checked)',
        explanation: `The library's harmoniser chose the chords from the melody (${[...new Set(engine.chords.map((c) => c.bar))].map((bar) => `m${bar + 1} ${engine.chords.filter((c) => c.bar === bar).map((c) => c.roman).join(' ')}`).join('; ')}) and voiced alto, tenor and bass so the rules in force hold. Built by search, not by an AI model: a sound starting point to refine.`,
        techniques: [{ id: 'harmony.harmonise-chorale-melody', applied: 'whole passage' }],
        notation: engine.notation,
      }
    : undefined;
  const withDraft = engine ? { ...base, draft: engine.notation } : base;

  let reply: ProfReply;
  opts.onProgress?.(`Asking the ${opts.provider.tiers === true ? (tier === 'strong' ? 'careful ' : 'fast ') : ''}model…`);
  try {
    reply = await opts.provider.ask(withDraft);
  } catch (e) {
    if (!engineOption) throw e;
    reply = { message: `The model could not be reached (${(e as Error).message}), but the library's harmoniser built this.`, options: [] };
  }
  const proposals: AskProfResult['proposals'] = [];
  const rejected: RejectedOption[] = [];
  const unknownCitations: string[] = [];

  const before = new Set(existing.map(key));

  /** Judges a set of commands against the rules in force: the errors it introduces, and a report line per rule. */
  const judge = (commands: Command[]): Judgement & { report: ReturnType<typeof reportRules> } => {
    if (!(rules || settings)) return { errors: [], problems: [], report: [] };
    const preview = applyCommand(score, { type: 'batch', commands });
    if (settings) {
      const after = checkScoreRules(preview, rangeForRules, settings);
      const added = after.problems.filter((p) => !before.has(key(p)));
      const bad = added.filter((p) => p.severity === 'error');
      return { errors: bad.map((p) => p.message), problems: bad, report: reportSegments(after.segments, added) };
    }
    const added = checkRules(preview, rules!, rangeForRules).filter((p) => !before.has(key(p)));
    const bad = added.filter((p) => p.severity === 'error');
    return { errors: bad.map((p) => p.message), problems: bad, report: reportRules(rules!, added) };
  };

  opts.onProgress?.(`Checking ${reply.options.length} option${reply.options.length === 1 ? '' : 's'} against the theory rules…`);
  for (const option of engineOption ? [engineOption, ...reply.options] : reply.options) {
    if (opts.signal?.aborted) throw new Error('Cancelled');
    const isEngine = option === engineOption;
    let attempt: ProfOption = option;
    let errors: string[] = [];
    let best: { errors: string[]; playable: Omit<NewProposal, 'id'> } | undefined;
    for (let tries = 0; tries < (isEngine ? 1 : 2); tries++) {
      const r = applyNotation(score, attempt.notation, { nextId: opts.nextId, range, ...(multi ? { regions: opts.regions! } : {}), ...(opts.validation ? { validation: opts.validation } : {}) });
      errors = r.errors;
      let padNote = '';
      // A bar that is merely too short can be completed with silence without a second trip to the model.
      const padded = errors.length > 0 ? padShortBars(attempt.notation, errors) : undefined;
      if (padded) {
        const r2 = applyNotation(score, padded.notation, { nextId: opts.nextId, range, ...(multi ? { regions: opts.regions! } : {}), ...(opts.validation ? { validation: opts.validation } : {}) });
        if (r2.errors.length === 0) {
          Object.assign(r, r2);
          errors = [];
          padNote = ` (Prof's notation was short in ${padded.padded.join(', ')}, so rests were added to fill the bar.)`;
        }
      }
      let commands = r.commands;
      let report: ReturnType<typeof reportRules> = [];
      const readable = errors.length === 0;
      if (readable) {
        let judged = judge(commands);
        // The rules engine tries its own fix before the model is asked again.
        if (judged.errors.length > 0 && !isEngine && commands.length > 0 && opts.repair !== false) {
          const fix = repairErrors(score, commands, new Set([...r.diff.changed, ...r.diff.added]), judge);
          if (fix) {
            padNote += ` (The rules engine moved ${fix.moved} note${fix.moved > 1 ? 's' : ''} to fix: ${judged.errors.slice(0, 2).join('; ')}.)`;
            commands = fix.commands;
            judged = judge(commands);
          }
        }
        errors = judged.errors;
        report = judged.report;
      }
      // A technique the option cites brings its own checks: the rules its entry names must hold, whatever the style settings say.
      if (errors.length === 0 && attempt.techniques.length > 0 && (opts.library ?? []).length > 0) {
        const citedTechniques = attempt.techniques.flatMap((c) => (opts.library ?? []).filter((t) => t.id === c.id));
        // what the composer has set for a rule (off, or how serious) holds here too: a cited technique does not overrule them
        const constraints = constraintsOf(citedTechniques).flatMap((c): ReturnType<typeof constraintsOf> => {
          const mine = settings?.overrides[c.rule] ?? 'default';
          // (a technique knows only errors and warnings: anything milder than an error does not reject)
          return mine === 'default' ? [c] : mine === 'off' ? [] : [{ ...c, severity: mine === 'error' ? 'error' : 'warning' }];
        });
        if (constraints.length > 0) {
          const techRules: RuleSet = {
            id: 'technique', name: 'Technique checks',
            rules: constraints.map((c) => ({ rule: c.rule, severity: c.severity ?? 'warning', params: { ...Object.fromEntries(DEFAULT_REGISTRY.get(c.rule).meta.params.map((p) => [p.key, p.default])), ...(c.params ?? {}) } })),
          };
          const preview = applyCommand(score, { type: 'batch', commands });
          const had = new Set(checkRules(score, techRules, rangeForRules).map(key));
          const added = checkRules(preview, techRules, rangeForRules).filter((p) => !had.has(key(p)));
          const techErrors = added.filter((p) => p.severity === 'error').map((p) => `${p.message} (required by the technique you cited)`);
          errors = techErrors;
          {
            for (const x of reportRules(techRules, added)) {
              const entry = { ...x, label: `Technique: ${x.label}` };
              const i = report.findIndex((y) => y.rule === x.rule);
              if (i < 0) report = [...report, entry];
              else if (x.status !== 'pass' && report[i]!.status === 'pass') report = report.map((y, j) => (j === i ? entry : y));
            }
          }
        }
      }
      if (errors.length === 0) {
        const cited = attempt.techniques.filter((t) => known.size === 0 || known.has(t.id));
        for (const t of attempt.techniques) if (known.size > 0 && !known.has(t.id)) unknownCitations.push(t.id);
        proposals.push({ title: attempt.title, explanation: attempt.explanation + padNote, techniques: cited, source: isEngine ? 'library' : 'prof', range, commands, checks: report });
        break;
      }
      // keep the best readable version, in case none passes
      if (!isEngine && readable && commands.length > 0 && (!best || errors.length < best.errors.length)) {
        const cited = attempt.techniques.filter((t) => known.size === 0 || known.has(t.id));
        best = { errors, playable: { title: attempt.title, explanation: attempt.explanation + padNote, techniques: cited, source: 'prof', range, commands, checks: report } };
      }
      if (isEngine) break;
      if (tries === 0) {
        opts.onProgress?.(`"${option.title}" broke ${errors.length} check${errors.length === 1 ? '' : 's'}: asking again to fix ${errors.length === 1 ? 'it' : 'them'}…`);
        const retry: ProfReply = await opts.provider.ask({ ...withDraft, errors: annotateDurationErrors(attempt.notation, errors), previous: attempt.notation });
        const fixed = retry.options[0];
        if (!fixed) break;
        attempt = fixed;
      }
    }
    if (errors.length > 0 && !isEngine) rejected.push(best ? { title: best.playable.title, errors: best.errors, playable: best.playable } : { title: option.title, errors });
  }
  return { message: reply.message, proposals, rejected, unknownCitations, offeredTechniques: offered.map((t) => t.id), tier, tierReason, escalated: false };
}

/** Convenience for the UI: add every proposal from a result to the store with sequential letters A, B, C... */
export function addProposals(store: ProposalStore, result: AskProfResult, prefix = ''): string[] {
  return result.proposals.map((p, i) => {
    const id = `${prefix}${String.fromCharCode(65 + i)}`;
    store.add({ ...p, id });
    return id;
  });
}
