import { describe, expect, it } from 'vitest';
import { SOUNDS, addPartFromPreset, applyCommand, createScoreFromTemplate, createSequentialIds, parseMusicXml, soundForProgram, soundInfo, soundOf, writeMusicXml } from './index';

describe('sounds', () => {
  it('guesses a sound from the part name, and honours an explicit choice', () => {
    expect(soundOf({ name: 'Soprano 1' })).toBe('choir');
    expect(soundOf({ name: 'Bassoon' })).toBe('bassoon');
    expect(soundOf({ name: 'Violoncello' })).toBe('cello');
    expect(soundOf({ name: 'Kazoo' })).toBe('piano'); // unknown names fall back safely
    expect(soundOf({ name: 'Cello' })).toBe('cello');
    expect(soundOf({ name: 'Flute', sound: 'organ' })).toBe('organ');
    expect(soundOf({ name: 'x', sound: 'nonsense' })).toBe('piano');
  });
  it('maps General MIDI programs, exactly and by family', () => {
    expect(soundForProgram(41)).toBe('violin');
    expect(soundForProgram(49)).toBe('strings');
    expect(soundForProgram(6)).toBe('piano'); // a second electric piano -> piano family
    expect(soundForProgram(5)).toBe('electric-piano');
    expect(soundForProgram(46)).toBe('pizzicato-strings');
    expect(soundForProgram(51)).toBe('strings'); // synth strings -> strings family
    expect(soundForProgram(120)).toBeUndefined();
    expect(SOUNDS.every((s) => soundInfo(s.key) === s && s.program >= 1 && s.program <= 128)).toBe(true);
  });
  it('templates and added instruments carry sounds, which survive MusicXML', () => {
    let s = createScoreFromTemplate('satb-piano', { bars: 2 }, createSequentialIds());
    s = applyCommand(s, addPartFromPreset(s, 'cello'));
    expect(s.parts.map((p) => p.sound)).toEqual(['choir', 'choir', 'choir', 'choir', 'piano', 'cello']);
    const xml = writeMusicXml(s);
    expect(xml).toContain('<midi-program>53</midi-program>');
    expect(xml).toContain('<midi-program>43</midi-program>');
    expect(xml).not.toContain('<midi-channel>10</midi-channel>');
    const back = parseMusicXml(xml, createSequentialIds(1));
    expect(back.warnings).toEqual([]);
    expect(back.score.parts.map((p) => p.sound)).toEqual(s.parts.map((p) => p.sound));
    expect(writeMusicXml(back.score)).toBe(xml);
  });
  it('files without MIDI info leave the sound unset (guessed at playback)', () => {
    const xml = `<score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions></attributes></measure></part></score-partwise>`;
    expect(parseMusicXml(xml, createSequentialIds()).score.parts[0]!.sound).toBeUndefined();
  });
});

describe('setPartSound', () => {
  it('changes a part sound (undoable) and it survives MusicXML', async () => {
    const { ScoreDocument } = await import('./index');
    const doc = new ScoreDocument(createScoreFromTemplate('satb', { bars: 1 }, createSequentialIds()));
    doc.execute({ type: 'setPartSound', partId: 'S', sound: 'flute' });
    expect(doc.score.parts[0]!.sound).toBe('flute');
    expect(parseMusicXml(writeMusicXml(doc.score), createSequentialIds(1)).score.parts[0]!.sound).toBe('flute');
    expect(() => doc.execute({ type: 'setPartSound', partId: 'nope', sound: 'flute' })).toThrow(/Unknown part/);
    doc.undo();
    expect(doc.score.parts[0]!.sound).toBe('choir');
  });
});
