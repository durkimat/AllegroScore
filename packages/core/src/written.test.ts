import { describe, expect, it } from 'vitest';
import {
  ScoreDocument, applyCommand, createScore, createSequentialIds, dur, makeEvent, parseMusicXml, parsePitch, writeMusicXml, soundingKey, writtenKey, writtenPitch, soundingPitch, PART_PRESETS,
} from './index';
import type { Pitch } from './index';

const name = (p: Pitch) => `${p.step}${p.alter > 0 ? '#'.repeat(p.alter) : 'b'.repeat(-p.alter)}${p.octave}`;
const preset = (key: string) => PART_PRESETS.find((p) => p.key === key)!;

function clarinetScore() {
  const nextId = createSequentialIds();
  let s = createScore({
    title: 'T',
    parts: [{ id: 'CL', name: 'Clarinet', clefs: ['treble'], instrument: 'clarinet', transpose: preset('clarinet').transpose }, { id: 'FL', name: 'Flute', clefs: ['treble'] }],
    measures: 1, time: { beats: 4, beatType: 4 }, key: { fifths: -2, mode: 'major' }, // B-flat major sounding
  }, nextId);
  const m = s.measures[0]!.id;
  s = applyCommand(s, { type: 'insertEvent', measureId: m, voice: { part: 'CL', staff: 0, voice: 1 }, event: makeEvent(nextId, dur('whole'), [parsePitch('Bb4')]) });
  s = applyCommand(s, { type: 'insertEvent', measureId: m, voice: { part: 'FL', staff: 0, voice: 1 }, event: makeEvent(nextId, dur('whole'), [parsePitch('Bb4')]) });
  return s;
}

describe('written and sounding pitch', () => {
  it('B-flat clarinet writes a major second above what sounds', () => {
    const cl = { transpose: preset('clarinet').transpose };
    expect(name(writtenPitch(parsePitch('Bb4'), cl))).toBe('C5');
    expect(name(soundingPitch(parsePitch('C5'), cl))).toBe('Bb4');
  });
  it('alto saxophone, horn in F and double bass', () => {
    expect(name(writtenPitch(parsePitch('G4'), { transpose: preset('alto-sax').transpose }))).toBe('E5');
    expect(name(writtenPitch(parsePitch('C4'), { transpose: preset('horn').transpose }))).toBe('G4');
    expect(name(writtenPitch(parsePitch('C2'), { transpose: preset('double-bass').transpose }))).toBe('C3');
  });
  it('keys move with the part', () => {
    const cl = { transpose: preset('clarinet').transpose };
    expect(writtenKey({ fifths: -2, mode: 'major' }, cl)).toEqual({ fifths: 0, mode: 'major' });
    expect(soundingKey({ fifths: 0, mode: 'major' }, cl)).toEqual({ fifths: -2, mode: 'major' });
  });
});

describe('MusicXML transposing parts', () => {
  it('writes written pitch, written key and <transpose>', () => {
    const xml = writeMusicXml(clarinetScore());
    const clPart = xml.slice(xml.indexOf('<part id="CL">'), xml.indexOf('<part id="FL">'));
    expect(clPart).toContain('<diatonic>-1</diatonic><chromatic>-2</chromatic>');
    expect(clPart).toContain('<fifths>0</fifths>');
    expect(clPart).toContain('<step>C</step><octave>5</octave>');
    const flPart = xml.slice(xml.indexOf('<part id="FL">'));
    expect(flPart).toContain('<fifths>-2</fifths>');
    expect(flPart).not.toContain('<transpose>');
  });
  it('round-trips: the score comes back in concert pitch with the same transposition', () => {
    const back = parseMusicXml(writeMusicXml(clarinetScore()), createSequentialIds(500)).score;
    expect(back.parts[0]!.transpose).toEqual({ steps: -1, semitones: -2 });
    expect(back.parts[1]!.transpose).toBeUndefined();
    expect(back.measures[0]!.key).toEqual({ fifths: -2, mode: 'major' });
    const events = Object.values(back.measures[0]!.voices).flat();
    expect(events.map((e) => name(e.pitches[0]!))).toEqual(['Bb4', 'Bb4']);
  });
  it('reads a MuseScore-style horn in F with octave change', () => {
    const xml = `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Horn</part-name></score-part></part-list>
<part id="P1"><measure number="1"><attributes><divisions>1</divisions><key><fifths>1</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef><transpose><diatonic>-4</diatonic><chromatic>-7</chromatic></transpose></attributes>
<note><pitch><step>G</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note></measure></part></score-partwise>`;
    const { score } = parseMusicXml(xml, createSequentialIds());
    expect(score.parts[0]!.transpose).toEqual({ steps: -4, semitones: -7 });
    expect(name(Object.values(score.measures[0]!.voices).flat()[0]!.pitches[0]!)).toBe('C4');
    expect(score.measures[0]!.key).toEqual({ fifths: 0, mode: 'major' });
  });
  it('reads a piccolo and a double bass written with <octave-change>', () => {
    const mk = (tr: string, step: string, oct: number) => `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>X</part-name></score-part></part-list>
<part id="P1"><measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef>${tr}</attributes>
<note><pitch><step>${step}</step><octave>${oct}</octave></pitch><duration>4</duration><type>whole</type></note></measure></part></score-partwise>`;
    const pic = parseMusicXml(mk('<transpose><diatonic>0</diatonic><chromatic>0</chromatic><octave-change>1</octave-change></transpose>', 'C', 5), createSequentialIds()).score;
    expect(pic.parts[0]!.transpose).toEqual({ steps: 7, semitones: 12 });
    expect(name(Object.values(pic.measures[0]!.voices).flat()[0]!.pitches[0]!)).toBe('C6');
    const bass = parseMusicXml(mk('<transpose><diatonic>0</diatonic><chromatic>0</chromatic><octave-change>-1</octave-change></transpose>', 'C', 3), createSequentialIds()).score;
    expect(name(Object.values(bass.measures[0]!.voices).flat()[0]!.pitches[0]!)).toBe('C2');
    // and it writes the same octave-change back
    expect(writeMusicXml(bass)).toContain('<octave-change>-1</octave-change>');
  });
});

describe('setPartInstrument and locked documents', () => {
  it('changes instrument, transposition and clef without moving the sounding notes', () => {
    const s = clarinetScore();
    const next = applyCommand(s, { type: 'setPartInstrument', partId: 'FL', instrument: 'alto-sax' });
    const fl = next.parts.find((p) => p.id === 'FL')!;
    expect(fl.instrument).toBe('alto-sax');
    expect(fl.sound).toBe('sax');
    expect(fl.transpose).toEqual({ steps: -5, semitones: -9 });
    expect(Object.values(next.measures[0]!.voices).flat().map((e) => name(e.pitches[0]!))).toEqual(['Bb4', 'Bb4']);
    // back to a non-transposing instrument removes the transposition
    expect(applyCommand(next, { type: 'setPartInstrument', partId: 'FL', instrument: 'flute' }).parts.find((p) => p.id === 'FL')!.transpose).toBeUndefined();
    expect(() => applyCommand(s, { type: 'setPartInstrument', partId: 'FL', instrument: 'kazoo' })).toThrow(/Unknown instrument/);
  });
  it('a locked document refuses edits, undo and redo', () => {
    const doc = new ScoreDocument(clarinetScore());
    doc.execute({ type: 'setTitle', title: 'One' });
    doc.lock(true);
    expect(() => doc.execute({ type: 'setTitle', title: 'Two' })).toThrow(/locked source/);
    expect(doc.undo()).toBe(false);
    expect(doc.score.title).toBe('One');
    doc.lock(false);
    expect(doc.undo()).toBe(true);
  });
});
