/**
 * Drafts the `effect` block (reason, emotions, what it depends on) for techniques that do not have one, using a model through any OpenAI-compatible
 * endpoint. Output goes to a file for a person to read and merge; nothing is written into the library by this script. Every draft is labelled so.
 *
 *   DRAFT_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai DRAFT_MODEL=gemini-3.5-flash \
 *   DRAFT_KEY_FILE=$HOME/.config/allegroscore/gemini.key node tools/draft-effects.mjs /tmp/effects-draft.json --max 40
 *
 * The key is read from a file and never printed. A hard cap on requests is enforced and the running tally is printed after each one.
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const out = process.argv[2];
if (!out) throw new Error('usage: draft-effects.mjs <out.json> [--max N]');
const max = Number(process.argv[process.argv.indexOf('--max') + 1] || 40);
const base = process.env.DRAFT_BASE_URL;
const model = process.env.DRAFT_MODEL;
if (!base || !model || !process.env.DRAFT_KEY_FILE) throw new Error('set DRAFT_BASE_URL, DRAFT_MODEL and DRAFT_KEY_FILE');
const key = readFileSync(process.env.DRAFT_KEY_FILE, 'utf8').trim();

// What we have actually read (open-access studies), in our own words. The model may cite these and nothing else.
const FACTS = `S1 - Smit and colleagues, 2020, Music & Science (open access): listeners rated the arousal and valence of cadences (authentic, plagal, half, deceptive) in major and minor. Cadences in major were rated clearly more positive than in minor. A single dissonant chord added a small negative effect on valence. Arousal hardly changed except with the pitch height of the music.
S2 - Lahdelma and Eerola, 2016, Psychology of Music: 269 listeners rated 14 chords (triads, dominant sevenths, major and minor sevenths) played on piano and strings. Chords differed in the emotions they conveyed; seventh chords, especially on strings, conveyed nostalgia or longing.
S3 - Arthurs, doctoral thesis, University of Sheffield: consonance and dissonance relate to pleasantness, stability and tension-relaxation; experiments on tension in IV-V-I progressions.`;
const SOURCES = {
  S1: { kind: 'study', citation: 'Smit, E. A. et al. (2020). Perceived Emotions of Harmonic Cadences. Music & Science.', url: 'https://doaj.org/article/9041f87fab5c4cba9ecc598010345820', licence: 'unknown', use: 'reference' },
  S2: { kind: 'study', citation: 'Lahdelma, I. & Eerola, T. (2016). Single chords convey distinct emotional qualities to both naive and expert listeners. Psychology of Music.', url: 'https://jyx.jyu.fi/jyx/Record/jyx_123456789_48313', licence: 'unknown', use: 'reference' },
  S3: { kind: 'study', citation: 'Arthurs, Y. Doctoral thesis on context and the perception of consonance and tension. University of Sheffield.', url: 'https://etheses.whiterose.ac.uk/id/eprint/12392/1/PhDthesis_Y.Arthurs.pdf', licence: 'unknown', use: 'reference' },
};

const dir = 'packages/techniques/library';
const techniques = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8'))).filter((t) => !t.effect);
let requests = 0;
const results = {};
for (const t of techniques) {
  if (requests >= max) {
    console.log(`Request cap of ${max} reached; stopping.`);
    break;
  }
  requests++;
  const prompt = `Technique: ${t.name}\nSummary: ${t.summary}\nDescription: ${t.description}\nWhen to use: ${t.whenToUse}\nExisting note on its impact: ${t.impact}\n\nFACT SHEET (the only studies you may cite):\n${FACTS}\n\nWrite the technique's effect on the listener as ONE JSON object and nothing else:\n{"reason": "<1-2 sentences: the mechanism, in terms of expectation, tension and resolution>", "emotions": [{"emotion": "<plain word>", "valence": "positive|negative|mixed", "arousal": "low|medium|high", "note": "<caveat>"}], "dependsOn": ["<what changes the effect: mode, register, tempo, instrument, preceding chord...>"], "basis": "draft|practice|research", "sourceIds": []}\nRules: 2-4 emotions. Use basis "research" and list sourceIds ONLY if the fact sheet directly supports a specific claim you make (say which in the emotion note); otherwise use "practice" for widely taught effects or "draft" for your own reading, with sourceIds empty. Do not invent studies or numbers. Write in your own words.`;
  const res = await fetch(`${base.replace(/\/+$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, max_tokens: 4000, temperature: 0.3, messages: [{ role: 'system', content: 'You help build a music theory library. Reply with one JSON object only.' }, { role: 'user', content: prompt }] }),
  });
  const body = await res.json().catch(() => ({}));
  const text = body.choices?.[0]?.message?.content ?? '';
  console.log(`TALLY requests ${requests}/${max}, prompt ${body.usage?.prompt_tokens ?? '?'}, completion ${body.usage?.completion_tokens ?? '?'} (${t.id}: ${res.status})`);
  try {
    const json = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    results[t.id] = { ...json, sources: (json.sourceIds ?? []).map((id) => SOURCES[id]).filter(Boolean) };
    delete results[t.id].sourceIds;
  } catch (e) {
    results[t.id] = { error: `could not read the reply: ${e.message}`, raw: text.slice(0, 300) };
  }
  await new Promise((r) => setTimeout(r, 1500));
}
writeFileSync(out, JSON.stringify(results, null, 2));
console.log(`Wrote ${Object.keys(results).length} drafts to ${out}`);
