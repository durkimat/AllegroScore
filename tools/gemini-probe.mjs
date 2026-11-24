// A few small requests to check that model names work and to see how many hidden "thinking" tokens each setting uses.
// The key is read from a file and never printed.
// Usage: node tools/gemini-probe.mjs <key-file> <model>[:<effort>] ...   (effort: minimal | low | medium | high)
// Set PROBE_PROMPT to ask something other than "Reply with the single word: ok".
import { readFileSync } from 'node:fs';
const [keyFile, ...specs] = process.argv.slice(2);
if (!keyFile || specs.length === 0) { console.error('usage: node tools/gemini-probe.mjs <key-file> <model>[:<effort>]...'); process.exit(2); }
const key = readFileSync(keyFile, 'utf8').trim();
const prompt = process.env.PROBE_PROMPT ?? 'Reply with the single word: ok';
let failed = false;
for (const spec of specs) {
  const [model, effort] = spec.split(':');
  const t0 = Date.now();
  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, max_tokens: 32000, ...(effort ? { reasoning_effort: effort } : {}), messages: [{ role: 'user', content: prompt }] }),
    });
    const text = await res.text();
    if (!res.ok) { failed = true; console.log(`${spec}: HTTP ${res.status} ${text.slice(0, 200).replace(/\s+/g, ' ')}`); continue; }
    const body = JSON.parse(text);
    const u = body.usage ?? {};
    const thinking = (u.total_tokens ?? 0) - (u.prompt_tokens ?? 0) - (u.completion_tokens ?? 0);
    console.log(`${spec}: ${Math.round((Date.now() - t0) / 1000)}s, finish ${body.choices?.[0]?.finish_reason}, prompt ${u.prompt_tokens}, visible reply ${u.completion_tokens}, hidden thinking ${thinking}, total ${u.total_tokens}, reply length ${(body.choices?.[0]?.message?.content ?? '').length} chars`);
  } catch (e) { failed = true; console.log(`${spec}: ${e.message} ${e.cause?.message ?? ''}`); }
}
process.exit(failed ? 1 : 0);
