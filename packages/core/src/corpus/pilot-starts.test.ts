/**
 * Makes starting points for the pilot benchmark from MuseScore files (OpenScore Lieder, CC0): the sung line of a song as a one-part score. Not part of the normal test run.
 *   PILOT_STARTS_DIR=/tmp/lieder PILOT_OUT=benchmarks/pilot-2026-11/starts npx vitest run packages/core/src/corpus/pilot-starts.test.ts
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { writeMusicXml } from '../index';
import { lineScoreFromMscx, readMscx } from './index';

const dir = process.env.PILOT_STARTS_DIR;
const out = process.env.PILOT_OUT ?? 'benchmarks/pilot-2026-11/starts';

describe.skipIf(!dir)('pilot starting points', () => {
  it('turns the Brahms Wiegenlied soprano line into a one-part start', () => {
    const piece = readMscx(readFileSync(`${dir}/brahms49-4.mscx`, 'utf8'))!;
    const { score, notes } = lineScoreFromMscx(piece, { title: 'Brahms: Wiegenlied (Lullaby), soprano line' });
    mkdirSync(out, { recursive: true });
    writeFileSync(`${out}/brahms-lullaby-melody.musicxml`, writeMusicXml({ ...score, title: 'Brahms: Wiegenlied (Lullaby), melody' }, { extended: true }));
    writeFileSync(`${out}/brahms-lullaby-melody.notes.txt`, notes + '\n');
    expect(score.measures.length).toBe(19);
    expect(notes.startsWith('G4 G4 Bb4 G4 G4 Bb4')).toBe(true);
  });
});
