// Packs the composer skill as a zip for upload to Claude (claude.ai or Claude Desktop skills page): node tools/pack-skill.mjs -> dist/allegro-composer-skill.zip
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';

const skill = readFileSync('.claude/skills/allegro-composer/SKILL.md', 'utf8');
// uploaded skills accept only a few front-matter keys: check ours before packing
const front = /^---\n([\s\S]*?)\n---/.exec(skill)?.[1] ?? '';
const keys = [...front.matchAll(/^([a-z-]+):/gm)].map((m) => m[1]);
const allowed = ['name', 'description', 'license', 'compatibility', 'metadata', 'allowed-tools'];
const bad = keys.filter((k) => !allowed.includes(k));
if (bad.length > 0) throw new Error(`Front matter keys that an upload does not accept: ${bad.join(', ')}`);
mkdirSync('dist', { recursive: true });
writeFileSync('dist/allegro-composer-skill.zip', zipSync({ 'allegro-composer/SKILL.md': strToU8(skill) }));
console.log('Wrote dist/allegro-composer-skill.zip');
