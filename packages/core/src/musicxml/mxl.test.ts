import { readFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { MusicXmlImportError, createSequentialIds, extractMxl, parseMusicXml, parseMusicXmlFile, writeMusicXml, writeMxl } from '../index';

const xml = readFileSync(new URL('../../fixtures/choir-gloria.musicxml', import.meta.url), 'utf8');
const score = () => parseMusicXml(xml, createSequentialIds(5000)).score;

describe('compressed MusicXML (.mxl)', () => {
  it('writes and reads back the same score, and the archive is smaller than the XML', () => {
    const bytes = writeMxl(score());
    expect(bytes.length).toBeLessThan(writeMusicXml(score()).length / 3);
    const back = parseMusicXmlFile(bytes, createSequentialIds(9000));
    expect(back.warnings).toEqual([]);
    expect(writeMusicXml(back.score)).toBe(writeMusicXml(score()));
  });

  it('opens plain XML, XML bytes and .mxl through one entry point', () => {
    const nextId = () => createSequentialIds(5000);
    const a = parseMusicXmlFile(xml, nextId());
    const b = parseMusicXmlFile(new TextEncoder().encode(xml), nextId());
    const c = parseMusicXmlFile(writeMxl(score()), nextId());
    expect(writeMusicXml(b.score)).toBe(writeMusicXml(a.score));
    expect(writeMusicXml(c.score)).toBe(writeMusicXml(a.score));
  });

  it('reads files from other programs: rootfile named by container.xml, not a fixed name', () => {
    const container = '<container><rootfiles><rootfile full-path="OEBPS/piece.xml" media-type="application/vnd.recordare.musicxml+xml"/></rootfiles></container>';
    const bytes = zipSync({ 'META-INF/container.xml': strToU8(container), 'OEBPS/piece.xml': strToU8(xml), 'mimetype': strToU8('application/vnd.recordare.musicxml') });
    expect(extractMxl(bytes)).toBe(xml);
  });

  it('fails loudly on bad input', () => {
    expect(() => extractMxl(new TextEncoder().encode('not a zip'))).toThrow(MusicXmlImportError);
    expect(() => extractMxl(zipSync({ 'a.txt': strToU8('x') }))).toThrow(/container\.xml/);
    expect(() => extractMxl(zipSync({ 'META-INF/container.xml': strToU8('<container><rootfiles/></container>') }))).toThrow(/no rootfile/);
    const missing = '<container><rootfiles><rootfile full-path="nope.xml"/></rootfiles></container>';
    expect(() => extractMxl(zipSync({ 'META-INF/container.xml': strToU8(missing) }))).toThrow(/'nope.xml' is missing/);
  });

  it('refuses oversized entries (zip bomb protection)', () => {
    const big = new Uint8Array(65 * 1024 * 1024); // compresses to a few KB
    const container = '<container><rootfiles><rootfile full-path="big.xml"/></rootfiles></container>';
    const bytes = zipSync({ 'META-INF/container.xml': strToU8(container), 'big.xml': big });
    expect(bytes.length).toBeLessThan(200_000);
    expect(() => extractMxl(bytes)).toThrow(/missing or too large/);
  });
});
