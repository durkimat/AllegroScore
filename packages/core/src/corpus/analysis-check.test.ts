/**
 * Does the analysis engine agree with human analysts? For each song in a folder (NNN.mxl score, NNN.txt RomanText analysis) it runs the engine, then compares the root of the engine's
 * chord with the root of the human's chord at each label. Not part of the normal test run.
 *   CORPUS_ANALYSIS_DIR=/tmp/wir npx vitest run packages/core/src/corpus/analysis-check.test.ts
 * Writes docs/coverage/detector-check.md and .json. The analyses (When in Rome) are read for checking only; nothing from them is kept beyond the figures.
 */
import { appendFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { analyse, beatTicks } from '../analysis';
import { pathSettings } from '../analysis/analyse';
import { createSequentialIds, measureLength, parseMusicXmlFile } from '../index';
import { barStarts } from '../rules/context';
import { parseRomanText } from './romantext';

const dir = process.env.CORPUS_ANALYSIS_DIR;
const pct = (n: number, d: number) => (d === 0 ? '-' : `${((100 * n) / d).toFixed(1)}%`);

describe.skipIf(!dir)('analysis engine against human analyses', () => {
  it('compares chord roots', () => {
    // CHORD_WEIGHTS='{"inKey":0.2}' tries other settings (merged over the defaults) and prints the figure without rewriting the report; CHORD_WEIGHTS=off turns the chord-path search off
    const sweep = process.env.CHORD_WEIGHTS;
    if (process.env.CHORD_DIVIDE) pathSettings.divide = Number(process.env.CHORD_DIVIDE);
    if (process.env.CHORD_COMPOUND) pathSettings.compoundDivide = Number(process.env.CHORD_COMPOUND);
    if (sweep === 'off') pathSettings.weights = undefined;
    else if (sweep) pathSettings.weights = { ...pathSettings.weights!, ...JSON.parse(sweep) };
    const stats = { pieces: 0, skipped: 0, labels: 0, parsed: 0, engineChord: 0, onsetMatch: 0, spanMatch: 0, shifted: 0 };
    const by: Record<string, { n: number; hit: number }> = {};
    const bump = (k: string, hit: boolean) => { const x = (by[k] ??= { n: 0, hit: 0 }); x.n++; if (hit) x.hit++; };
    const interval: Record<number, number> = {};
    const names = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
    const confusions: Record<string, number> = {};
    for (const f of readdirSync(dir!).filter((x) => x.endsWith('.mxl')).sort()) {
      try {
        const score = parseMusicXmlFile(new Uint8Array(readFileSync(`${dir}/${f}`)), createSequentialIds(1)).score;
        const human = parseRomanText(readFileSync(`${dir}/${f.replace('.mxl', '.txt')}`, 'utf8'));
        if (human.length === 0) { stats.skipped++; continue; }
        const { starts } = barStarts(score);
        const pickup = measureLength(score, 0) < Math.max(...score.measures.map((_, i) => measureLength(score, i)));
        const a = analyse(score, { fromMeasure: 0, toMeasure: score.measures.length - 1 });
        // Human bar numbers and ours can differ by one (a pick-up bar counted differently), so the offset that agrees best over the whole song is used: this checks the chords, not the numbering.
        const hits = (shift: number) => {
          let n = 0;
          for (const l of human) {
            if (l.root === undefined) continue;
            const bi = (pickup ? l.bar : l.bar - 1) + shift;
            if (bi < 0 || bi >= score.measures.length) continue;
            const t = starts[bi]! + (l.beat - 1) * beatTicks(score, bi);
            if (a.harmony.find((h) => h.startTick <= t && t < h.endTick)?.chord?.root === l.root) n++;
          }
          return n;
        };
        const shift = [0, -1, 1].map((x) => ({ x, n: hits(x) })).sort((p, q) => q.n - p.n)[0]!.x;
        if (shift !== 0) stats.shifted++;
        const index = (bar: number) => (pickup ? bar : bar - 1) + shift;
        const order = human.map((l, i) => ({ l, i })).sort((x, y) => x.l.bar - y.l.bar || x.l.beat - y.l.beat);
        stats.pieces++;
        for (let k = 0; k < order.length; k++) {
          const { l } = order[k]!;
          stats.labels++;
          if (l.root === undefined) continue;
          const bi = index(l.bar);
          if (bi < 0 || bi >= score.measures.length) continue;
          stats.parsed++;
          const t = starts[bi]! + (l.beat - 1) * beatTicks(score, bi);
          const nxt = order[k + 1]?.l;
          const tEnd = nxt && index(nxt.bar) >= 0 && index(nxt.bar) < score.measures.length ? starts[index(nxt.bar)]! + (nxt.beat - 1) * beatTicks(score, index(nxt.bar)) : t + beatTicks(score, bi);
          const here = a.harmony.find((h) => h.startTick <= t && t < h.endTick);
          const inSpan = a.harmony.filter((h) => h.startTick < Math.max(tEnd, t + 1) && h.endTick > t && h.chord);
          const kind = l.roman.includes('/') ? 'applied (secondary) chord' : /^[b#-]/.test(l.roman) ? 'chromatic root (flat or sharp)' : l.seventh ? 'seventh chord' : /(6|64)$/.test(l.roman) ? 'triad in inversion' : 'triad, root position';
          if (here?.chord) {
            stats.engineChord++;
            const hit = here.chord.root === l.root;
            if (hit) stats.onsetMatch++;
            bump(kind, hit);
            if (!hit) { const d = (((here.chord.root - l.root) % 12) + 12) % 12; interval[d] = (interval[d] ?? 0) + 1; if (confusions[`${l.roman} (${names[l.root]}) vs ${names[here.chord.root]}`] === undefined) confusions[`${l.roman} (${names[l.root]}) vs ${names[here.chord.root]}`] = 0; confusions[`${l.roman} (${names[l.root]}) vs ${names[here.chord.root]}`]!++; }
          } else bump(kind, false);
          if (inSpan.some((h) => h.chord!.root === l.root)) stats.spanMatch++;
        }
      } catch { stats.skipped++; }
    }
    if (sweep) { appendFileSync('/tmp/sweep.txt', `SWEEP ${sweep} => ${pct(stats.onsetMatch, stats.parsed)}\n`); return; }
    const rows = Object.entries(by).sort((x, y) => y[1].n - x[1].n).map(([k, v]) => `| ${k} | ${v.n} | ${pct(v.hit, v.n)} |`).join('\n');
    const ivNames = ['same root', 'a semitone above', 'a whole tone above', 'a minor third above', 'a major third above', 'a fourth above', 'a tritone away', 'a fifth above', 'a minor sixth above', 'a major sixth above', 'a minor seventh above', 'a major seventh above'];
    const ivRows = Object.entries(interval).sort((x, y) => y[1] - x[1]).slice(0, 6).map(([d, n]) => `| ${ivNames[Number(d)]} | ${n} |`).join('\n');
    const md = `# Does the analysis engine agree with human analysts? (${new Date().toISOString().slice(0, 10)})

The engine's chord at each human Roman-numeral label, compared by **root note** (the key and Roman numeral give the human root). ${stats.pieces} songs from the OpenScore Lieder Corpus with the When in Rome human analyses (read for checking only); ${stats.skipped} could not be used.

| | Count | Share |
|---|---|---|
| Human chord labels | ${stats.labels} | |
| Labels with a single root we could compare (augmented sixths and similar left out) | ${stats.parsed} | ${pct(stats.parsed, stats.labels)} of labels |
| Engine found a chord at that moment | ${stats.engineChord} | ${pct(stats.engineChord, stats.parsed)} |
| **Engine's chord has the same root as the human's** | ${stats.onsetMatch} | **${pct(stats.onsetMatch, stats.parsed)}** of comparable labels |
| Engine has the human's root somewhere in the same span | ${stats.spanMatch} | ${pct(stats.spanMatch, stats.parsed)} |

## By kind of chord
| Kind of human label | Count | Same root as the engine |
|---|---|---|
${rows}

## When they differ, how
| The engine's root is | Count |
|---|---|
${ivRows}

## What was tried, and what it showed
Measured the same way each time: the best bar offset per song (a pick-up bar is counted differently in a few songs), root agreement at each human label.
| Version | Agreement |
|---|---|
| Original: one chord per beat, best single chord for the notes | 68.0% |
| + choose the whole run of chords at once, with a prior for chords that belong to the key, for common progressions, and for staying on a chord | about 68.7% |
| + look at half-beats, not whole beats (humans often change chord mid-beat) | 73.7% |
| + read a diminished seventh as the leading note of a main chord, not whichever of its four notes sounds lowest | **${pct(stats.onsetMatch, stats.parsed)}** (this report) |

- **The size of the time step mattered most** (about 5 points). A third of a beat, or a quarter, was worse than half a beat: thin slices have too few notes to name a chord.
- **The key prior and progression bonuses are worth under one point.** Many settings were tried (0 to 0.6 for each weight); the result stays inside a point. Choosing runs of chords had not helped before for the same reason: the limit is how the notes are read, not how chords follow each other.
- **A stronger weight for the bass note** moves it under half a point: in piano songs the lowest note is often a pedal or a passing note.
- **Still weak:** chords that need the next chord to be understood (secondary dominants, 55%), chromatic chords (48%) and sevenths with decoration (68%). Passing and decorative notes are the main cause. A model that first removes non-chord notes, or one trained on the human analyses, is the next step; the second needs the analyses used as training data, which their licence has not been checked for.
- One of the 58 songs still cannot be read by our MusicXML importer (a 7-in-the-time-of-one tuplet, which the score model cannot represent).
- Set \`CHORD_WEIGHTS\` (a JSON object over the defaults, or \`off\`), \`CHORD_DIVIDE\` and \`CHORD_COMPOUND\` to try other settings; the run then appends one line to /tmp/sweep.txt and leaves this report alone.

## Reading this
The engine labels each beat from the notes sounding in it, so it sees passing notes, decoration and thin textures that a human analyst reads through. Songs for voice and piano are full of arpeggios, passing notes and pedals, which makes the comparison harder than for plain chorales. The root is a lenient test (it ignores quality and inversion), so the real agreement on the full label is lower. A human label can also cover several beats where the engine changes chord. Treat the figures as a baseline to improve on, and the list of kinds as where to look first.
`;
    writeFileSync('docs/coverage/detector-check.md', md);
    writeFileSync('docs/coverage/detector-check.json', JSON.stringify({ stats, by, interval, topConfusions: Object.entries(confusions).sort((x, y) => y[1] - x[1]).slice(0, 25) }, null, 2));
  });
});
