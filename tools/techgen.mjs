// Shared writer for the technique batches: turns compact specs into library records. Used by tools/new-techniques-*.mjs.
import { writeFileSync, existsSync } from 'node:fs';
export const DATE = '2026-11-25';
export const SRC_ORIGINAL = [{ kind: 'original', citation: 'AllegroScore draft: written by Claude from standard common-practice theory and the topic lists of public curricula (AP Music Theory, Royal Conservatory, Open Music Theory, Rubin\'s Music Composition & Theory), in our own words, then machine-checked (examples parse and pass the engine). Not reviewed by a music theorist.', licence: 'original', use: 'content' }];
export const P = ['parallel-perfects', 'voice-crossing'];
export function writeBatch(specs, { overwrite = Boolean(process.env.OVERWRITE) } = {}) {
  let wrote = 0;
  for (const s of specs) {
    const rules = s.constraints ?? P;
    const out = { id: s.id, version: s.version ?? 1, name: s.name, category: s.category, summary: s.summary, description: s.description, whenToUse: s.whenToUse, howToApply: s.howToApply, impact: s.impact,
      constraints: rules.map((rule) => ({ rule, severity: 'error' })),
      examples: (s.examples ?? []).map(({ kind, title, notation, commentary, key, detects }) => ({ title, kind, notation, commentary, ...(detects ? { detects } : {}), ...(key ? { key } : {}) })),
      styles: s.styles, levels: [{ curriculum: 'allegroscore', level: s.level, role: 'introduced', skills: [] }], prerequisites: s.prerequisites ?? [], related: s.related ?? [], tags: s.tags, sources: s.sources ?? SRC_ORIGINAL,
      status: 'draft', authors: ['AllegroScore (model-assisted draft)'], reviews: [], createdAt: s.createdAt ?? DATE, updatedAt: DATE };
    const path = `packages/techniques/library/${s.id}.json`;
    if (existsSync(path) && !overwrite) { console.log('exists, skipped', s.id); continue; }
    writeFileSync(path, JSON.stringify(out, null, 2) + '\n'); wrote++;
  }
  console.log(`wrote ${wrote} entries`);
}
