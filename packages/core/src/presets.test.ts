import { describe, expect, it } from 'vitest';
import {
  PART_PRESETS, SCORE_TEMPLATES, ScoreDocument, addPartFromPreset, applyCommand, createScoreFromTemplate, createSequentialIds, dur, makeEvent, parseMusicXml, parsePitch,
  placeEvent, staffList, uniquePartId, validateScore, voiceKey, writeMusicXml, clefAt,
} from './index';

describe('templates and presets', () => {
  it('builds every template into a valid, renderable-shaped score with unique part ids', () => {
    for (const t of SCORE_TEMPLATES) {
      const s = createScoreFromTemplate(t.key, { title: t.name, bars: 4 }, createSequentialIds());
      expect(s.measures).toHaveLength(4);
      expect(new Set(s.parts.map((p) => p.id)).size).toBe(s.parts.length);
      expect(validateScore(s)).toEqual([]);
      const back = parseMusicXml(writeMusicXml(s), createSequentialIds(900));
      expect(back.score.parts.map((p) => p.id)).toEqual(s.parts.map((p) => p.id));
    }
  });
  it('numbers repeated instruments and gives piano two staves', () => {
    const s = createScoreFromTemplate('ssaattbb-piano', { bars: 2, key: { fifths: 2, mode: 'major' }, time: { beats: 3, beatType: 4 } }, createSequentialIds());
    expect(s.parts.map((p) => p.name)).toEqual(['Soprano 1', 'Soprano 2', 'Alto 1', 'Alto 2', 'Tenor 1', 'Tenor 2', 'Bass 1', 'Bass 2', 'Piano']);
    expect(s.parts.map((p) => p.id).slice(0, 3)).toEqual(['S', 'S2', 'A']);
    expect(staffList(s)).toHaveLength(10);
    expect(s.measures[0]!.time).toEqual({ beats: 3, beatType: 4 });
    expect(clefAt(s, 'T', 0, 0)).toBe('treble8vb');
  });
  it('rejects unknown templates and instruments; every preset has a clef per staff', () => {
    expect(() => createScoreFromTemplate('nope', {}, createSequentialIds())).toThrow(/Unknown template/);
    expect(() => addPartFromPreset(createScoreFromTemplate('melody', {}, createSequentialIds()), 'kazoo')).toThrow(/Unknown instrument/);
    expect(PART_PRESETS.every((p) => p.clefs.length >= 1)).toBe(true);
  });
});

describe('part and title commands', () => {
  const base = () => createScoreFromTemplate('satb', { bars: 2, title: 'T' }, createSequentialIds());

  it('adds an instrument with a unique id and numbered name, in one undo step', () => {
    const doc = new ScoreDocument(base());
    doc.execute(addPartFromPreset(doc.score, 'soprano'));
    doc.execute(addPartFromPreset(doc.score, 'piano'));
    expect(doc.score.parts.map((p) => p.id)).toEqual(['S', 'A', 'T', 'B', 'S2', 'Pno']);
    expect(doc.score.parts[4]!.name).toBe('Soprano 2');
    expect(doc.score.parts[5]!.staves).toHaveLength(2);
    expect(uniquePartId(doc.score, 'S')).toBe('S3');
    expect(doc.undo()).toBe(true);
    expect(doc.score.parts).toHaveLength(5);
  });

  it('removes a part with its music and clef changes, but never the last part', () => {
    let s = base();
    s = applyCommand(s, { type: 'insertEvent', measureId: s.measures[0]!.id, voice: { part: 'A', staff: 0, voice: 1 }, event: makeEvent(createSequentialIds(50), dur('whole'), [parsePitch('C5')]) });
    s = applyCommand(s, { type: 'setMeasure', measureId: s.measures[1]!.id, patch: { clefs: { 'A:0': 'bass', 'B:0': 'treble' } } });
    const after = applyCommand(s, { type: 'removePart', partId: 'A' });
    expect(after.parts.map((p) => p.id)).toEqual(['S', 'T', 'B']);
    expect(Object.keys(after.measures[0]!.voices)).toEqual([]);
    expect(after.measures[1]!.clefs).toEqual({ 'B:0': 'treble' });
    const only = createScoreFromTemplate('melody', {}, createSequentialIds());
    expect(() => applyCommand(only, { type: 'removePart', partId: 'Mel' })).toThrow(/at least one part/);
    expect(() => applyCommand(s, { type: 'removePart', partId: 'nope' })).toThrow(/Unknown part/);
  });

  it('renames parts and sets the title, refusing empty part names', () => {
    let s = applyCommand(base(), { type: 'renamePart', partId: 'S', name: '  Soprano solo ' });
    expect(s.parts[0]!.name).toBe('Soprano solo');
    expect(() => applyCommand(s, { type: 'renamePart', partId: 'S', name: ' ' })).toThrow(/needs a name/);
    s = applyCommand(s, { type: 'setTitle', title: ' Gloria ' });
    expect(s.title).toBe('Gloria');
    expect(applyCommand(s, { type: 'setTitle', title: '  ' }).title).toBe('Untitled');
  });

  it('a new part can be written to immediately', () => {
    let s = applyCommand(base(), addPartFromPreset(base(), 'piano'));
    const id = s.parts.at(-1)!.id;
    s = applyCommand(s, placeEvent(s, { measureId: s.measures[0]!.id, voice: { part: id, staff: 1, voice: 1 }, startTicks: 0, duration: dur('quarter'), pitches: [parsePitch('C3')] }, createSequentialIds(70)));
    expect(s.measures[0]!.voices[voiceKey({ part: id, staff: 1, voice: 1 })]!.length).toBeGreaterThan(1);
  });
});
