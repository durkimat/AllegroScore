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

let requests = 0;
const requestsLeft = () => max - requests;

// What we have actually read (open-access studies), in our own words. The model may cite these and nothing else.
const FACTS = `S1 - Smit and colleagues, 2020, Music & Science (open access): listeners rated the arousal and valence of cadences (authentic, plagal, half, deceptive) in major and minor. Cadences in major were rated clearly more positive than in minor. A single dissonant chord added a small negative effect on valence. Arousal hardly changed except with the pitch height of the music.
S2 - Lahdelma and Eerola, 2016, Psychology of Music: 269 listeners rated 14 chords (triads, dominant sevenths, major and minor sevenths) played on piano and strings. Chords differed in the emotions they conveyed; seventh chords, especially on strings, conveyed nostalgia or longing.
S3 - Arthurs, doctoral thesis, University of Sheffield: consonance and dissonance relate to pleasantness, stability and tension-relaxation; experiments on tension in IV-V-I progressions.`;
const SOURCES = {
  S1: { kind: 'study', citation: 'Smit, E. A. et al. (2020). Perceived Emotions of Harmonic Cadences. Music & Science.', url: 'https://doaj.org/article/9041f87fab5c4cba9ecc598010345820', licence: 'unknown', use: 'reference' },
  S2: { kind: 'study', citation: 'Lahdelma, I. & Eerola, T. (2016). Single chords convey distinct emotional qualities to both naive and expert listeners. Psychology of Music.', url: 'https://jyx.jyu.fi/jyx/Record/jyx_123456789_48313', licence: 'unknown', use: 'reference' },
  S3: { kind: 'study', citation: 'Arthurs, Y. Doctoral thesis on context and the perception of consonance and tension. University of Sheffield.', url: 'https://etheses.whiterose.ac.uk/id/eprint/12392/1/PhDthesis_Y.Arthurs.pdf', licence: 'unknown', use: 'reference' },
};


// ---- techniques mode: draft whole new technique entries from a spec list, for the ingest tests to accept or refuse ----
const specsArg = process.argv.indexOf('--specs');
if (specsArg > 0) {
  const specs = JSON.parse(readFileSync(process.argv[specsArg + 1], 'utf8'));
  const retryArg = process.argv.indexOf('--retry');
  const report = retryArg > 0 ? JSON.parse(readFileSync(process.argv[retryArg + 1], 'utf8')) : undefined;
  const { mkdirSync, existsSync } = await import('node:fs');
  mkdirSync(out, { recursive: true });
  const have = new Set(readdirSync('packages/techniques/library').filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, '')));
  const NOTATION = `Notation: lines "S: C5q D5q E5h" (labels S, A, T, B for soprano, alto, tenor, bass). Pitch = letter + accidental + octave (C4 is middle C; F#4, Bb3). Durations: w whole, h half, q quarter, e eighth, s sixteenth, dot after the letter (q.), tie ~ after a note. Rests Rq, Rw. Chords [C4 E4 G4]h. Every voice line must add up to the SAME total length. No bar lines inside an example: an example is one stretch of music. Soprano C5-G5, alto G4-D5, tenor C4-G4 (sounding), bass E2-C4 are comfortable.`;
  const RULES = `Rule ids you may name in "constraints" (the engine checks them): parallel-perfects (no parallel fifths/octaves), hidden-perfects (no hidden fifths/octaves in the outer voices), voice-range, melodic-leap (no awkward leaps), voice-spacing, voice-crossing, leading-tone (leading tone must not leap away), doubled-leading-tone, suspension-resolution (a held dissonance resolves down by step).`;
  const DETECT = `"detects" may list things the analysis engine can recognise in an example (use only these forms, only if it really is there): cadence:authentic | cadence:plagal | cadence:deceptive | cadence:half ; nct:passing | nct:neighbour | nct:suspension | nct:appoggiatura ; chord:<Roman numeral in the example's key> such as chord:I, chord:V, chord:V7, chord:I64, chord:I6, chord:ii, chord:vi, chord:iv, chord:V7/V, chord:bII6. Chords are found beat by beat from ALL voices, so examples need all four voices S, A, T, B to be analysed. Use [] if the engine cannot recognise the technique.`;
  let made = 0;
  for (const spec of specs) {
    if (have.has(spec.id)) continue;
    const prior = report?.[spec.id];
    if (report && (!prior || prior.ok)) continue;
    if (requestsLeft() <= 0) break;
    const draftPath = `${out}/${spec.id}.json`;
    if (!report && existsSync(draftPath)) continue;
    requests++;
    const retry = prior && existsSync(draftPath) ? `\n\nYOUR PREVIOUS DRAFT WAS REJECTED by the automatic checks. Fix every problem and reply with the whole corrected JSON object.\nProblems:\n- ${prior.errors.join('\n- ')}\nPrevious draft:\n${readFileSync(draftPath, 'utf8')}` : '';
    const prompt = `Write a music-theory technique entry for a composition library, in your own words (never copy a textbook). Technique: ${spec.name}.\nIdea: ${spec.brief}\nLevel: ${spec.level}. Styles: ${spec.styles.join(', ')}. ${spec.key ? `Write the examples in ${spec.key} and set "key": "${spec.key}" on each example.` : 'Write the examples in C major unless you need another key (then set "key", for example "A minor").'}\nChecks suggested for this technique: ${spec.rules.join(', ')}.\n\n${NOTATION}\n${RULES}\n${DETECT}\n${spec.detects.length ? `For the main good example the engine must recognise: ${spec.detects.join(', ')}.` : ''}\n\nFACT SHEET (the only studies you may cite): \n${FACTS}\n\nReply with ONE JSON object only:\n{"summary": "<one sentence>", "description": "<3-5 sentences>", "whenToUse": "<1-2 sentences>", "howToApply": ["<4-6 concrete steps>"], "impact": "<what it does to the listener and why>", "tags": ["<6-8 lower-case keywords a composer might search for>"], "constraints": [{"rule": "<rule id>", "severity": "error|warning"}], "examples": [{"title": "", "kind": "good", "notation": "S: ...\\nA: ...\\nT: ...\\nB: ...", "commentary": "", "detects": [], "key": ""}, {"title": "", "kind": "bad", "notation": "...", "commentary": "<what is wrong>"}], "effect": {"reason": "<mechanism>", "emotions": [{"emotion": "", "valence": "positive|negative|mixed", "arousal": "low|medium|high", "note": ""}], "dependsOn": [""], "basis": "draft|practice|research", "sourceIds": []}}\nRequirements: at least one good example and one bad example. The good example must satisfy every check you list (so list only checks it passes); the bad example must break at least one of them. Examples are 4-8 beats long, written with all four voices. Be musically correct: count the beats of every voice.${retry}`;
    const res = await fetch(`${base.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, max_tokens: 8000, temperature: 0.4, messages: [{ role: 'system', content: 'You are a careful music theory teacher building a composition library. Reply with one JSON object only.' }, { role: 'user', content: prompt }] }),
    });
    const body = await res.json().catch(() => ({}));
    const text = body.choices?.[0]?.message?.content ?? '';
    console.log(`TALLY requests ${requests}/${max}, prompt ${body.usage?.prompt_tokens ?? '?'}, completion ${body.usage?.completion_tokens ?? '?'} (${spec.id}: ${res.status})`);
    try {
      const json = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
      const sourceIds = json.effect?.sourceIds ?? [];
      if (json.effect) { json.effect.sources = sourceIds.map((id) => SOURCES[id]).filter(Boolean); delete json.effect.sourceIds; }
      writeFileSync(draftPath, JSON.stringify({ spec, draft: json }, null, 2));
      made++;
    } catch (e) {
      console.log(`  could not read the reply for ${spec.id}: ${e.message} (finish: ${body.choices?.[0]?.finish_reason ?? '?'}, ${text.length} characters)`);
      writeFileSync(`${out}/${spec.id}.raw.txt`, text);
    }
    await new Promise((r) => setTimeout(r, 1200));
  }
  console.log(`Wrote ${made} drafts to ${out}`);
  process.exit(0);
}

const dir = 'packages/techniques/library';
const techniques = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8'))).filter((t) => !t.effect);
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
