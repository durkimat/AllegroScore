/** Loads analysed songs for the chord items from a local folder (NNN.mxl + NNN.txt). Named as a test file because it needs Node, which the package's build does not allow. */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { createSequentialIds, parseMusicXmlFile, parseRomanText } from '@allegroscore/core';
import { chordItems } from './accuracy';
import type { Song } from './accuracy';

/** Every eleventh song from the sixth, so the choice is fixed and spread across composers. */
export function loadSongs(dir: string, max = 40): Song[] {
  const songs: Song[] = [];
  const files = readdirSync(dir).filter((f) => f.endsWith('.mxl')).sort();
  for (let i = 5; i < files.length && songs.length < max; i += 11) {
    try {
      const score = parseMusicXmlFile(new Uint8Array(readFileSync(`${dir}/${files[i]}`)), createSequentialIds(1)).score;
      songs.push({ name: files[i]!, score, labels: parseRomanText(readFileSync(`${dir}/${files[i]!.replace('.mxl', '.txt')}`, 'utf8')) });
    } catch {
      // a score the importer cannot read is skipped
    }
  }
  return songs;
}

const local = `${homedir()}/.cache/allegro-sources/wir`;

describe.skipIf(!existsSync(local))('chord items from the local copies of the analysed songs', () => {
  it('makes ten, one per song, each with a root and quality', { timeout: 60_000 }, () => {
    const items = chordItems(loadSongs(local));
    expect(items).toHaveLength(10);
    expect(items.every((i) => /^[A-G](#|b)? (major|minor|diminished|augmented)$/.test(i.expect))).toBe(true);
  });
});
