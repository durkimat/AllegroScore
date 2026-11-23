import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { IdGenerator } from '../ids';
import type { Score } from '../model';
import { parseMusicXml, MusicXmlImportError } from './import';
import type { ImportResult } from './import';
import { writeMusicXml } from './export';
import type { WriteOptions } from './export';
import { child, childrenNamed, parseXml } from './xml';

/** Largest decompressed entry we will read. Protects against zip bombs when opening untrusted files. */
export const MAX_MXL_ENTRY_BYTES = 64 * 1024 * 1024;

const isZip = (b: Uint8Array): boolean => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b;

/** Returns the MusicXML text inside a compressed `.mxl` file (via META-INF/container.xml). Throws MusicXmlImportError on bad input. */
export function extractMxl(bytes: Uint8Array): string {
  if (!isZip(bytes)) throw new MusicXmlImportError('Not a compressed MusicXML (.mxl) file: missing zip signature');
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter: (f) => f.originalSize <= MAX_MXL_ENTRY_BYTES });
  } catch (e) {
    throw new MusicXmlImportError(`Could not read .mxl archive: ${(e as Error).message}`);
  }
  const container = files['META-INF/container.xml'];
  if (!container) throw new MusicXmlImportError('.mxl archive has no META-INF/container.xml (or it is too large)');
  const rootfiles = childrenNamed(child(parseXml(strFromU8(container)), 'rootfiles') ?? { name: '', attrs: {}, children: [], text: '' }, 'rootfile');
  const preferred = rootfiles.find((r) => (r.attrs['media-type'] ?? '').includes('musicxml')) ?? rootfiles[0];
  const path = preferred?.attrs['full-path'];
  if (!path) throw new MusicXmlImportError('container.xml names no rootfile');
  const data = files[path];
  if (!data) throw new MusicXmlImportError(`.mxl rootfile '${path}' is missing or too large`);
  return strFromU8(data);
}

/** Opens MusicXML from either plain text/bytes or a compressed `.mxl`. */
export function parseMusicXmlFile(input: string | Uint8Array, nextId: IdGenerator): ImportResult {
  if (typeof input === 'string') return parseMusicXml(input, nextId);
  return parseMusicXml(isZip(input) ? extractMxl(input) : strFromU8(input), nextId);
}

/** Writes a compressed `.mxl` (container.xml plus score.musicxml). */
export function writeMxl(score: Score, options: WriteOptions = {}): Uint8Array {
  const container =
    '<?xml version="1.0" encoding="UTF-8"?>\n<container><rootfiles><rootfile full-path="score.musicxml" media-type="application/vnd.recordare.musicxml+xml"/></rootfiles></container>';
  return zipSync({
    'META-INF/container.xml': strToU8(container),
    'score.musicxml': strToU8(writeMusicXml(score, options)),
  });
}
