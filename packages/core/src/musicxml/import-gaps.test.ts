import { describe, expect, it } from 'vitest';
import { ScoreDocument, applyCommand, createSequentialIds, eventTicks, parseMusicXml, toMidi, validateScore, writeMusicXml } from '../index';

const doc = (notes: string) => `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>S</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>2</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>${notes}</measure></part></score-partwise>`;
const note = (step: string, dur: number, type: string, voice = 1, extra = '') => `<note>${extra.includes('<grace') || extra.includes('<chord') ? extra : ''}<pitch><step>${step}</step><octave>4</octave></pitch>${dur ? `<duration>${dur}</duration>` : ''}<voice>${voice}</voice><type>${type}</type>${extra.includes('<notations') ? extra : ''}</note>`;
const read = (xml: string) => parseMusicXml(xml, createSequentialIds());
const voices = (r: ReturnType<typeof read>) => Object.values(r.score.measures[0]!.voices).map((ev) => ev.map((e) => `${e.pitches.length ? e.pitches.map(toMidi).join('+') : 'r'}:${eventTicks(e)}`));

describe('MusicXML gaps', () => {
  it('keeps the place of notes after <forward>, and of a second voice that starts late', () => {
    const r = read(doc(`${note('C', 2, 'quarter')}<forward><duration>2</duration></forward>${note('E', 4, 'half')}<backup><duration>8</duration></backup><forward><duration>4</duration></forward>${note('G', 4, 'half', 2)}`));
    expect(validateScore(r.score)).toEqual([]);
    expect(voices(r)).toEqual([['60:960', 'r:960', '64:1920'], ['r:1920', '67:1920']]);
    expect(r.warnings.some((w) => /forward/.test(w.message))).toBe(false);
  });
  it('reads a grace chord', () => {
    const r = read(doc(`${note('D', 0, 'eighth', 1, '<grace slash="yes"/>')}${note('F', 0, 'eighth', 1, '<grace slash="yes"/><chord/>')}${note('C', 8, 'whole')}`));
    expect(voices(r)).toEqual([['62+65:0', '60:3840']]);
  });
  it('shows near-equivalent marks as the ones it has, and says so', () => {
    const r = read(doc(note('C', 8, 'whole', 1, '<notations><articulations><staccatissimo/></articulations><ornaments><inverted-turn/></ornaments></notations>')));
    const e = Object.values(r.score.measures[0]!.voices).flat()[0]!;
    expect(e.articulations).toEqual(['staccato']);
    expect(e.ornament).toBe('turn');
    expect(r.warnings.filter((w) => w.code === 'simplified')).toHaveLength(2);
  });
});

describe('composer', () => {
  it('is kept in the file, printed with the title, and read from other programs', () => {
    const base = read(doc(note('C', 8, 'whole'))).score;
    expect(base.composer).toBeUndefined();
    const named = applyCommand(base, { type: 'setComposer', composer: '  A. Person  ' });
    expect(named.composer).toBe('A. Person');
    expect(parseMusicXml(writeMusicXml(named), createSequentialIds()).score.composer).toBe('A. Person');
    expect(writeMusicXml(named, { credits: true })).toContain('<credit-type>composer</credit-type>');
    expect(applyCommand(named, { type: 'setComposer', composer: '' }).composer).toBeUndefined();
  });
});

describe('mixer settings', () => {
  it('are saved with our own files, survive undo of the music, and are left out of plain exports', () => {
    const doc1 = new ScoreDocument(read(doc(note('C', 8, 'whole'))).score);
    doc1.execute({ type: 'setTitle', title: 'Mixed' });
    doc1.execute({ type: 'setPartMix', partId: 'P1', volume: 0.5 });
    doc1.execute({ type: 'setPartMix', partId: 'P1', pan: -0.5 });
    expect(doc1.score.mix).toEqual({ P1: { volume: 0.5, pan: -0.5 } });
    doc1.undo(); // undoes the title, not the mixer
    expect(doc1.score.mix).toEqual({ P1: { volume: 0.5, pan: -0.5 } });
    expect(doc1.canUndo).toBe(false);
    expect(parseMusicXml(writeMusicXml(doc1.score, { extended: true }), createSequentialIds()).score.mix).toEqual(doc1.score.mix);
    expect(writeMusicXml(doc1.score)).not.toContain('allegroscore-mix');
    doc1.execute({ type: 'setPartMix', partId: 'P1', volume: 1, pan: 0 });
    expect(doc1.score.mix).toBeUndefined();
    const damaged = writeMusicXml({ ...doc1.score, mix: { P1: { volume: 0.5 } } }, { extended: true }).replace(/(allegroscore-mix">)[^<]*/, '$1not json');
    expect(parseMusicXml(damaged, createSequentialIds()).warnings.map((w) => w.code)).toContain('mix-dropped');
  });
});
