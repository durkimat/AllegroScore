/**
 * Writes the "what is going on here?" cards and the backlog for every score in benchmarks/learning/scores. Not part of the normal test run. Re-running keeps comments.
 *   LEARNING_REPORT=1 npx vitest run packages/core/src/corpus/passages-report.test.ts
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { createSequentialIds, parseMusicXmlFile } from '../index';
import { backlogItems, backlogReport, interestingPassages, mergeBacklog } from './passages';
import type { BacklogItem } from './passages';

const DIR = 'benchmarks/learning';

describe.skipIf(!process.env.LEARNING_REPORT)('learning-from-music report', () => {
  it('writes the backlog and the cards', () => {
    const songs = JSON.parse(readFileSync(`${DIR}/songs.json`, 'utf8')) as { file: string; piece: string }[];
    const fresh = songs.flatMap((s) => backlogItems(s.piece, s.file, interestingPassages(parseMusicXmlFile(new Uint8Array(readFileSync(`${DIR}/scores/${s.file}`)), createSequentialIds(1)).score)));
    const path = `${DIR}/backlog.json`;
    const items = mergeBacklog(existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as BacklogItem[]) : [], fresh);
    writeFileSync(path, JSON.stringify(items, null, 2) + '\n');
    writeFileSync(`${DIR}/cards.md`, backlogReport(items));
  });
});
