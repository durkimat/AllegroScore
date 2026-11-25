// Turns benchmarks/<run>/manifest.json into README.md (what everything is and how it measured) and ratings.csv (a sheet to fill in).
// Usage: node tools/bench-report.mjs benchmarks/quality-2026-11
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir) { console.error('usage: node tools/bench-report.mjs <benchmark folder>'); process.exit(2); }
const { entries, tally, measuredWith } = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
const starts = entries.filter((e) => e.condition === 'start');
const runs = entries.filter((e) => e.condition !== 'start');
const fmt = (n) => Number(n).toLocaleString('en-GB');
const pct = (x) => `${Math.round(x * 100)}%`;
const byTask = [...new Set(runs.map((e) => `${e.task}-${e.promptId}`))].sort();

const METHODS = {
  A: 'Prof as shipped: the theory library, the rule checks, one retry, and options that still break a rule are dropped.',
  B: 'The same model asked bare: no library, no analysis, no checks. Only the notation has to parse and each bar has to add up; rule problems are counted, nothing is dropped.',
  F: 'The same model asked directly (no checks, nothing dropped) with a structured brief in front of the request. F0 no brief, F1 intent and techniques, F2 plus a rhythm and texture plan, F3 plus the rules as guidance, F4 plus what the engine found in the score, FA a brief the model wrote itself. The exact brief is stored with each piece and shown in the app after rating.',
  T: 'The rules engine alone tidied the starting score (no AI): it moved the notes involved in rule errors a step or two where that left fewer errors. "TIDY-app" uses the app\'s rules (a long unison or octave doubling is a warning); "TIDY-strict" counts doubling as parallel octaves, the harshest reading, which breaks up doubled lines to clear them.',
  D: 'Hand-written by Claude (no model service used). Claude chose the soprano melody, chords, texture, dynamics and piano; the library harmoniser wrote alto, tenor and bass under those chords; Claude wrote bar 8. See reference/ for the notation.',
};

const lines = [];
lines.push(`# Quality benchmark: is Prof's music actually better?`);
lines.push('');
lines.push(`Generated from \`manifest.json\` on ${new Date().toISOString().slice(0, 10)}. Everything here can be opened in AllegroScore (Open) to look at and listen to. File names say what each one is: \`<task>-<prompt>__<method>-<model>[-<effort>]__<option>.musicxml\`.`);
lines.push('');
lines.push('## Starting points');
lines.push('');
lines.push('| id | what it is | rule errors | strict | rule warnings |');
lines.push('|---|---|---|---|---|');
for (const s of starts) lines.push(`| \`${s.file}\` | ${s.startingPoint} | ${s.metrics.ruleErrors} | ${s.metrics.strictRuleErrors ?? '-'} | ${s.metrics.ruleWarnings} |`);
lines.push('');
lines.push('## Prompts (exact words)');
lines.push('');
for (const key of byTask) { const e = runs.find((r) => `${r.task}-${r.promptId}` === key); lines.push(`- **${key}** (${e.taskTitle}): "${e.prompt}"`); }
lines.push('');
lines.push('## Methods');
lines.push('');
for (const [k, v] of Object.entries(METHODS)) lines.push(`- **${k}**: ${v}`);
lines.push('- **TIDY-...+A-...**: the starting score is tidied by the engine first (see T), then Prof as shipped (A) is asked the same request about the tidied score. This tests whether fixing the rule errors first makes Prof\'s results better.');
lines.push('- Models: `hydrogen` = gemini-4-hydrogen (fast), `neon` = gemini-4-neon (deeper), `carbon` = gemini-4-carbon (deepest). The suffix (`low`, `medium`, `high`) is the thinking effort; none means the model default.');
lines.push('');
lines.push('## How each result measured');
lines.push('');
lines.push(`"Rule errors" is how many times the app's voice-leading rules were broken in the whole score (compare with the starting point above). A long unison or octave doubling counts as a warning, not an error${measuredWith ? ' (every number here was re-measured with the current rules)' : ''}. "Strict" is the same count with doubling treated as parallel octaves, as the engine did before 2026-11-24, so earlier numbers can still be compared. "Sung short" is the share of sung notes shorter than a quarter note and "piano short" the same for the piano: crude measures of movement. They say nothing about whether the music is good: that is what the ratings are for. Tokens (thinking included) and seconds are for the whole run that produced the options, so every option from one run shows the same figure. In the whole-score tasks the raw (B) runs often write many more notes than the starting point.`);
lines.push('');
for (const key of byTask) {
  const group = runs.filter((e) => `${e.task}-${e.promptId}` === key);
  const start = starts.find((s) => s.task === group[0].task);
  lines.push(`### ${key}: ${group[0].taskTitle}`);
  lines.push('');
  lines.push(`Starting point: ${start.startingPoint} (start: ${start.metrics.ruleErrors} rule errors (${start.metrics.strictRuleErrors ?? '-'} strict), ${start.metrics.ruleWarnings} warnings, ${start.metrics.sungNotes} sung notes, ${start.metrics.pianoNotes} piano notes)`);
  lines.push('');
  lines.push('| file | method | model | option | rule errors | strict | warnings | sung notes | sung short | piano notes | piano short | marks (dyn/orn) | tokens | secs |');
  lines.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const e of group) {
    const m = e.metrics;
    const tokens = e.run.promptTokens + e.run.completionTokens + e.run.thinkingTokens;
    const label = e.file ? `\`${e.file.replace('outputs/', '')}\`` : '(nothing usable)';
    lines.push(`| ${label} | ${e.condition} | ${e.model ?? 'Claude'} | ${e.option} ${e.title.replace(/\|/g, '/')} | ${m.ruleErrors} | ${m.strictRuleErrors ?? '-'} | ${m.ruleWarnings} | ${m.sungNotes} | ${pct(m.sungShortShare)} | ${m.pianoNotes} | ${pct(m.pianoShortShare)} | ${m.dynamicsMarks}/${m.ornamentMarks} | ${e.run.requests ? fmt(tokens) : '-'} | ${e.run.requests ? e.run.seconds : '-'} |`);
  }
  lines.push('');
  const seen = new Set();
  for (const e of group) {
    const k = `${e.condition}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const r = e.run;
    const bits = [];
    if (r.optionsDropped) bits.push(`${r.optionsDropped} option(s) dropped: ${r.droppedWhy.join('; ')}`);
    if (r.note) bits.push(String(r.note).slice(0, 300));
    if (bits.length) lines.push(`- ${k}: ${bits.join(' | ')}`);
  }
  lines.push('');
}
lines.push('## Cost of the model runs');
lines.push('');
lines.push(`Requests ${tally.requests}, sent ${fmt(tally.promptTokens)} tokens, visible replies ${fmt(tally.completionTokens)}, hidden thinking ${fmt(tally.thinkingTokens ?? 0)}, total ${fmt(tally.totalTokens ?? 0)}. (An earlier attempt before the harness handled thinking and long waits used 2 more requests that returned nothing.) The API key cannot read spend: check the provider's usage page for money.`);
lines.push('');
lines.push('## Rating them');
lines.push('');
lines.push('Open `ratings.csv`, give each file a score from 1 to 5 for **interest** (is it exciting?) and **musicality** (does it sound good and singable?), and say whether you would keep it. Nothing here is hidden, so compare with the starting point as you go.');
writeFileSync(join(dir, 'README.md'), lines.join('\n') + '\n');

const csv = ['file,task,method,model,option,interest_1to5,musicality_1to5,would_keep_y_n,notes'];
for (const e of runs.filter((x) => x.file)) csv.push([e.file, `${e.task}-${e.promptId}`, e.condition, e.model ?? 'Claude', e.option, '', '', '', ''].join(','));
writeFileSync(join(dir, 'ratings.csv'), csv.join('\n') + '\n');
console.log(`wrote ${join(dir, 'README.md')} and ${join(dir, 'ratings.csv')} (${runs.filter((x) => x.file).length} rateable files)`);
