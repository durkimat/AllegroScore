/**
 * Compares real songs with Prof's pieces, with the same measures on both. Not part of the normal test run.
 *   CORPUS_DIR=/tmp/lieder/mscx npx vitest run packages/core/src/corpus/corpus-stats.test.ts
 * Writes docs/coverage/corpus-gap-report.md and .json. The songs are read for statistics only; nothing from them is kept.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { createSequentialIds, parseMusicXml, parseMusicXmlFile } from '../index';
import { averageFeatures, eventsFromScore, pieceFeatures, readMscx } from './index';
import type { PieceFeatures } from './index';

const dir = process.env.CORPUS_DIR;
const choralDir = process.env.CORPUS_CHORAL_DIR;
const BENCH = 'benchmarks/quality-2026-11';

const csv = (l: string): string[] => { const o: string[] = []; let c = ''; let q = false; for (let i = 0; i < l.length; i++) { const ch = l[i]!; if (q) { if (ch === '"' && l[i + 1] === '"') { c += '"'; i++; } else if (ch === '"') q = false; else c += ch; } else if (ch === '"') q = true; else if (ch === ',') { o.push(c); c = ''; } else c += ch; } o.push(c); return o; };
const pct = (x: number | undefined) => (x === undefined ? '-' : `${(x * 100).toFixed(1)}%`);

describe.skipIf(!dir)('corpus statistics', () => {
  it('compares songs with Prof pieces', () => {
    const corpus: PieceFeatures[] = [];
    let unreadable = 0;
    for (const f of readdirSync(dir!).filter((x) => x.endsWith('.mscx'))) {
      const piece = readMscx(readFileSync(`${dir}/${f}`, 'utf8'));
      if (!piece) { unreadable++; continue; }
      corpus.push(pieceFeatures(piece));
    }
    const songs = corpus.filter((f) => f.voiceParts > 0 && f.keysDensity !== undefined);

    const rated = new Map<string, number>();
    for (const file of ['ratings-matthew.csv', 'ratings-matthew-2.csv']) {
      const lines = readFileSync(`${BENCH}/${file}`, 'utf8').trim().split('\n');
      const h = csv(lines[0]!);
      for (const l of lines.slice(1)) { const c = csv(l); rated.set(c[h.indexOf('file')]!, Number(c[h.indexOf('interest_1to5')])); }
    }
    const prof: PieceFeatures[] = [];
    const profGood: PieceFeatures[] = [];
    const outputs = readdirSync(`${BENCH}/outputs`).filter((f) => f.endsWith('.musicxml') && /^T1-/.test(f) && !/TIDY-(app|strict)__A/.test(f) && !/__D-claude/.test(f));
    for (const f of outputs) {
      const feats = pieceFeatures(eventsFromScore(parseMusicXml(readFileSync(`${BENCH}/outputs/${f}`), createSequentialIds(1)).score));
      prof.push(feats);
      if ((rated.get(`outputs/${f}`) ?? 0) >= 4) profGood.push(feats);
    }

    const choral: PieceFeatures[] = [];
    let choralUnreadable = 0;
    if (choralDir) {
      for (const f of readdirSync(choralDir).filter((x) => /\.(mxl|xml)$/.test(x))) {
        try { choral.push(pieceFeatures(eventsFromScore(parseMusicXmlFile(new Uint8Array(readFileSync(`${choralDir}/${f}`)), createSequentialIds(1)).score, { allVoices: true }))); } catch { choralUnreadable++; }
      }
    }
    const A = averageFeatures(songs);
    const D = averageFeatures(choral);
    const B = averageFeatures(prof);
    const C = averageFeatures(profGood);
    const rows: { key: string; label: string; pct: boolean }[] = [
      { key: 'tupletBars', label: 'Bars containing a triplet or other tuplet', pct: true },
      { key: 'tupletAttacks', label: 'Notes that are in a tuplet', pct: true },
      { key: 'long', label: 'Notes a half note or longer', pct: true },
      { key: 'quarter', label: 'Quarter notes', pct: true },
      { key: 'eighth', label: 'Eighth notes', pct: true },
      { key: 'short', label: 'Notes shorter than an eighth', pct: true },
      { key: 'dotted', label: 'Dotted notes', pct: true },
      { key: 'offBeat', label: 'Notes starting between beats', pct: true },
      { key: 'tiedOverBar', label: 'Bars with a note tied across the barline', pct: true },
      { key: 'keysIndependence', label: 'Keyboard notes that do not start with a singer', pct: true },
      { key: 'keysBroken', label: 'Keyboard bars built from broken chords or figures', pct: true },
      { key: 'keysRepeatedChords', label: 'Keyboard bars of repeated chords', pct: true },
      { key: 'keysDensity', label: 'Keyboard notes per beat', pct: false },
      { key: 'voiceRhythmVariety', label: 'Different note lengths per vocal part', pct: false },
      { key: 'voiceLockstep', label: 'Moments where the voices all start together (block chords)', pct: true },
      { key: 'voiceSpread', label: 'How unevenly busy the voices are (0 = equal)', pct: false },
    ];
    const fmt = (v: number | undefined, p: boolean) => (v === undefined ? '-' : p ? pct(v) : v.toFixed(2));
    const table = rows.map((r) => `| ${r.label} | ${fmt(A[r.key], r.pct)} | ${fmt(D[r.key], r.pct)} | ${fmt(B[r.key], r.pct)} | ${fmt(C[r.key], r.pct)} |`).join('\n');
    const md = `# Real songs against Prof's pieces (${new Date().toISOString().slice(0, 10)})

Same measures, taken by the same code, on **${songs.length} real songs** (a random sample of the OpenScore Lieder Corpus, CC0 per its repository: 19th-century voice and piano songs; ${unreadable} files could not be read: they are in the older MuseScore 1.0 format, which the reader does not handle) and on **${choral.length} choral pieces** (100 Bach chorales and 40 Monteverdi madrigals from the music21 corpus, a cappella; ${choralUnreadable} unreadable; read for statistics only, since the corpus's encodings carry varied licences) and on **${prof.length} of Prof's whole-score pieces** from the benchmark, of which **${profGood.length}** were rated 4 or 5 for interest. Songs are read for statistics only.

| Measure | Real songs (voice and piano) | Real choral (Bach chorales, Monteverdi madrigals) | Prof, all | Prof, rated 4-5 |
|---|---|---|---|---|
${table}

How to read it: where Prof's figure is far from the real music's, Prof is not doing something real composers do (or does far more of it). The keyboard columns only apply to the songs (the chorales and madrigals have no keyboard). Prof's pieces are an eight-part choir with piano, the songs have one singer, and the choral pieces have four or five parts, so the voice figures differ partly for that reason; the rhythm figures (tuplets, ties, note lengths, off-beat starts) compare directly. Two samples of two repertoires, not the whole of music.
`;
    writeFileSync('docs/coverage/corpus-gap-report.md', md);
    writeFileSync('docs/coverage/corpus-gap-report.json', JSON.stringify({ choral: choral.length, realChoral: D, songs: songs.length, unreadable, prof: prof.length, profGood: profGood.length, realSongs: A, profAll: B, profRated4to5: C }, null, 2));
  });
});
