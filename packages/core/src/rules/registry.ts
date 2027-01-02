import { certaintyLevel } from '../knowledge';
import type { CertaintyLevel } from '../knowledge';
import { BUILTIN_CHECKS, BUILTIN_NEEDS } from './builtin';
import doubledLeadingTone from './meta/doubled-leading-tone.json';
import hiddenPerfects from './meta/hidden-perfects.json';
import leadingTone from './meta/leading-tone.json';
import melodicLeap from './meta/melodic-leap.json';
import pianoFastRun from './meta/piano-fast-run.json';
import pianoHandCollision from './meta/piano-hand-collision.json';
import pianoHandJump from './meta/piano-hand-jump.json';
import pianoHandStretch from './meta/piano-hand-stretch.json';
import pianoNotesPerHand from './meta/piano-notes-per-hand.json';
import pianoRepeatedNotes from './meta/piano-repeated-notes.json';
import parallelPerfects from './meta/parallel-perfects.json';
import staticLine from './meta/static-line.json';
import suspensionResolution from './meta/suspension-resolution.json';
import voiceCrossing from './meta/voice-crossing.json';
import voiceRange from './meta/voice-range.json';
import voiceSpacing from './meta/voice-spacing.json';
import type { RuleDefinition, RuleMeta } from './types';

const ID_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

/** Problems with a rule's metadata (empty = fine). Used when registering and in tests. */
export function validateRuleMeta(m: RuleMeta): string[] {
  const e: string[] = [];
  const at = (msg: string) => e.push(`${m.id}: ${msg}`);
  if (!ID_RE.test(m.id ?? '')) at('id must be lower-case words joined by hyphens');
  for (const f of ['name', 'passed', 'summary', 'description'] as const) if (typeof m[f] !== 'string' || m[f].trim() === '') at(`${f} is required`);
  if (!Array.isArray(m.applies) || m.applies.length === 0) at('applies must list at least one style');
  if (!m.evidence || !Array.isArray(m.evidence.sources) || m.evidence.sources.length === 0) at('evidence needs at least one source (use kind "original" for our own writing)');
  if (m.evidence && !['recognised-theory', 'learned', 'heuristic'].includes(m.evidence.basis)) at(`evidence.basis '${m.evidence.basis}' is not recognised-theory, learned or heuristic`);
  for (const r of m.evidence?.reviews ?? []) if (!r.reviewer || !r.qualification || !r.date || !['approve', 'changes', 'reject'].includes(r.verdict)) at('every review needs reviewer, qualification, date and verdict');
  for (const a of m.applies ?? []) if (!['rule', 'guideline', 'tendency'].includes(a.strength)) at(`bad strength '${a.strength}' for style '${a.style}'`);
  for (const p of m.params ?? []) if (typeof p.default !== typeof (p.type === 'number' ? 0 : true)) at(`parameter '${p.key}' default does not match its type`);
  return e;
}

/**
 * All the rules the engine knows. A rule is a definition (metadata as data, plus its check code) registered by ID, so new rules can be added
 * without touching the engine, and a rule's trust level changes when its metadata gains a review or a citation.
 */
export class RuleRegistry {
  #rules = new Map<string, RuleDefinition>();

  constructor(defs: RuleDefinition[] = []) {
    for (const d of defs) this.register(d);
  }

  register(def: RuleDefinition): this {
    const problems = validateRuleMeta(def.meta);
    if (problems.length > 0) throw new Error(`Invalid rule: ${problems.join('; ')}`);
    if (this.#rules.has(def.meta.id)) throw new Error(`Rule '${def.meta.id}' is already registered`);
    this.#rules.set(def.meta.id, def);
    return this;
  }

  has(id: string): boolean {
    return this.#rules.has(id);
  }
  get(id: string): RuleDefinition {
    const d = this.#rules.get(id);
    if (!d) throw new Error(`Unknown rule '${id}'`);
    return d;
  }
  list(): RuleDefinition[] {
    return [...this.#rules.values()];
  }
  levelOf(id: string): CertaintyLevel {
    return certaintyLevel(this.get(id).meta.evidence);
  }
}

const BUILTIN_META = [parallelPerfects, hiddenPerfects, voiceRange, melodicLeap, voiceSpacing, voiceCrossing, staticLine, leadingTone, doubledLeadingTone, suspensionResolution, pianoHandStretch, pianoNotesPerHand, pianoHandJump, pianoRepeatedNotes, pianoHandCollision, pianoFastRun] as unknown as RuleMeta[];

/** A registry of the built-in rules. Extra rules can be registered on a copy: `new RuleRegistry([...DEFAULT_REGISTRY.list(), mine])`. */
export function createDefaultRegistry(): RuleRegistry {
  const ids = new Set(BUILTIN_META.map((m) => m.id));
  for (const id of Object.keys(BUILTIN_CHECKS)) if (!ids.has(id)) throw new Error(`Rule '${id}' has code but no metadata`);
  return new RuleRegistry(
    BUILTIN_META.map((meta) => {
      const check = BUILTIN_CHECKS[meta.id];
      if (!check) throw new Error(`Rule '${meta.id}' has metadata but no code`);
      const needs = BUILTIN_NEEDS[meta.id];
      return { meta, check, ...(needs ? { needs } : {}) };
    }),
  );
}

export const DEFAULT_REGISTRY = createDefaultRegistry();
