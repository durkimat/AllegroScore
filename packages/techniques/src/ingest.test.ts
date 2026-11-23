/**
 * Ingest: decides which drafted technique entries may join the library. Skipped unless INGEST_DIR is set.
 *
 *   INGEST_DIR=/tmp/tech-drafts INGEST_REPORT=/tmp/ingest-report.json npx vitest run packages/techniques/src/ingest.test.ts
 *
 * Each draft is assembled into a full entry and must pass the schema validator and every example check (examples apply, "good" ones pass the
 * entry's own rules, "bad" ones break one, and anything it says the analysis recognises really is recognised). Passing entries are written into
 * `library/` as drafts; the rest are listed with their problems in the report, for a second drafting pass. Nothing here ever marks an entry reviewed.
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import { checkExample } from './example-harness';
import { LIBRARY } from './library';
import type { Technique } from './schema';
import { validateLibrary, validateTechnique } from './validate';

const dir = process.env.INGEST_DIR;
const TODAY = new Date().toISOString().slice(0, 10);

interface Draft {
  spec: { id: string; name: string; category: string; level: string; prerequisites: string[]; styles: string[]; key?: string; detects: string[] };
  draft: Record<string, unknown> & { examples?: Technique['examples']; effect?: Technique['effect'] };
}

describe.skipIf(!dir)('ingest drafted techniques', () => {
  it('checks every draft and admits the sound ones', () => {
    const files = readdirSync(dir!).filter((f) => f.endsWith('.json'));
    const known = new Set([...LIBRARY.map((t) => t.id), ...files.map((f) => f.replace(/\.json$/, ''))]);
    const report: Record<string, { ok: boolean; errors: string[] }> = {};
    for (const f of files) {
      const { spec, draft } = JSON.parse(readFileSync(join(dir!, f), 'utf8')) as Draft;
      const d = draft as Record<string, unknown>;
      const examples = (draft.examples ?? []).map((x) => ({ ...x, ...(x.key ? {} : spec.key ? { key: spec.key } : {}) }));
      // the first good example carries the detections the spec asks for
      const firstGood = examples.find((x) => x.kind === 'good');
      if (firstGood && spec.detects.length > 0) firstGood.detects = [...new Set([...(firstGood.detects ?? []), ...spec.detects])];
      for (const x of examples) if (x.detects?.length === 0) delete x.detects;
      const t = {
        id: spec.id, version: 1, name: spec.name, category: spec.category,
        summary: d.summary, description: d.description, whenToUse: d.whenToUse, howToApply: d.howToApply, impact: d.impact,
        constraints: d.constraints ?? [], examples, styles: spec.styles,
        levels: [{ curriculum: 'allegroscore', level: spec.level, role: 'introduced', skills: [] }],
        prerequisites: spec.prerequisites.filter((p) => known.has(p)), related: [], tags: d.tags ?? [],
        sources: [{ kind: 'original', citation: 'AllegroScore draft: written by a language model from a short brief and our own notes, then machine-checked. Not cross-checked against published sources or reviewed by a music theorist.', licence: 'original', use: 'content' }],
        status: 'draft', authors: ['AllegroScore (model-assisted draft)'], reviews: [], createdAt: TODAY, updatedAt: TODAY,
        ...(draft.effect ? { effect: { ...draft.effect, sources: (draft.effect.sources ?? []).map((s) => ({ ...s, use: 'reference', note: 'Seen through its abstract and a search summary only; full text not yet read.' })) } } : {}),
      } as unknown as Technique;
      const errors: string[] = [];
      try {
        errors.push(...validateTechnique(t));
        if (!examples.some((x) => x.kind === 'good')) errors.push('needs at least one "good" example');
        if (!examples.some((x) => x.kind === 'bad')) errors.push('needs at least one "bad" example');
        if (errors.length === 0 || errors.every((e) => !/does not parse/.test(e))) for (const x of examples) errors.push(...checkExample(t, x));
        if (!t.effect) errors.push('needs an effect block');
        // an effect may only claim research if the fact sheet backed it; anything else is practice or draft
        if (t.effect && t.effect.basis === 'research' && (t.effect.sources ?? []).length === 0) t.effect.basis = 'practice';
      } catch (e) {
        errors.push(`could not be checked: ${(e as Error).message}`);
      }
      report[spec.id] = { ok: errors.length === 0, errors };
      if (errors.length === 0) writeFileSync(join('packages/techniques/library', `${spec.id}.json`), JSON.stringify(t, null, 2) + '\n');
    }
    const problems = validateLibrary([...LIBRARY, ...Object.entries(report).filter(([, r]) => r.ok).map(([id]) => JSON.parse(readFileSync(join('packages/techniques/library', `${id}.json`), 'utf8')) as Technique)]);
    if (process.env.INGEST_REPORT) writeFileSync(process.env.INGEST_REPORT, JSON.stringify({ ...report, _library: { problems, drafts: files.length, admitted: Object.values(report).filter((r) => r.ok).length } }, null, 2));
  });
});
