import type { Technique } from '@allegroscore/techniques';
import { selectTechniques } from '@allegroscore/techniques';
import type { Query } from '@allegroscore/techniques';

/**
 * Two-stage retrieval: word matching draws up a shortlist, and a model picks from it. Word matching puts an acceptable entry in its top 20 far more often than first
 * (docs/RETRIEVAL-QUALITY.md), so a reader of meaning has room to do better. Any failure falls back to the word ranking.
 */
export const SHORTLIST = 20;

/** A plain text question to a model: no score, no options. */
export type Complete = (system: string, user: string, signal?: AbortSignal) => Promise<string>;

const clip = (text: string, n: number): string => (text.length > n ? `${text.slice(0, n - 1).trimEnd()}…` : text);

export function pickMessage(request: string, candidates: Technique[], limit: number, style?: string): { system: string; user: string } {
  // listed alphabetically, so the word ranker's order does not steer the choice
  const list = [...candidates].sort((a, b) => a.id.localeCompare(b.id)).map((t) => `${t.id}: ${t.name}. ${clip(t.summary, 140)} Use when: ${clip(t.whenToUse, 140)}`);
  return {
    system: 'You choose which entries of a music-technique library best answer a composer\'s request. Composers describe effects in everyday words: think about what each technique does to the sound. Reply with one JSON object and nothing else: {"ids": ["<id>", ...]}, best first, using only ids from the list.',
    user: [`REQUEST: ${request}`, ...(style ? [`STYLE OF THE SCORE: ${style}`] : []), `Choose up to ${limit}. If fewer are relevant, choose fewer.`, 'ENTRIES:', ...list].join('\n'),
  };
}

/** The ids in a reply that are really on the shortlist, in the model's order, without repeats. */
export function parsePick(reply: string, candidates: Technique[], limit: number): Technique[] {
  const body = /\{[\s\S]*\}/.exec(reply.replace(/<think>[\s\S]*?<\/think>/gi, ''))?.[0];
  if (!body) return [];
  let ids: unknown;
  try {
    ids = (JSON.parse(body) as { ids?: unknown }).ids;
  } catch {
    return [];
  }
  if (!Array.isArray(ids)) return [];
  const byId = new Map(candidates.map((t) => [t.id, t]));
  const picked = ids.filter((x): x is string => typeof x === 'string').map((x) => byId.get(x.trim().replace(/^\[|\]$/g, '').replace(/@\d+$/, ''))).filter((t): t is Technique => t !== undefined);
  return [...new Set(picked)].slice(0, limit);
}

export interface Picked {
  techniques: Technique[];
  /** `model` when the model chose; `words` when its answer could not be used or it was not asked. */
  by: 'model' | 'words';
  /** Why the model's choice was not used. */
  note?: string;
}

export async function pickTechniques(complete: Complete, library: Technique[], query: Query, limit = 3, signal?: AbortSignal): Promise<Picked> {
  const candidates = selectTechniques(library, query, SHORTLIST).map((r) => r.technique);
  const words = (note: string): Picked => ({ techniques: candidates.slice(0, limit), by: 'words', note });
  if (candidates.length <= 1) return words('nothing to choose between');
  const m = pickMessage(query.text ?? '', candidates, limit, query.style);
  try {
    const picked = parsePick(await complete(m.system, m.user, signal), candidates, limit);
    return picked.length > 0 ? { techniques: picked, by: 'model' } : words('the model named no entry on the shortlist');
  } catch (e) {
    if (signal?.aborted) throw new Error('Cancelled', { cause: e });
    return words((e as Error).message);
  }
}
