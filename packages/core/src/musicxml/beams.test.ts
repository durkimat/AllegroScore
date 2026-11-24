import { describe, expect, it } from 'vitest';
import { beamPlan } from './beams';
import { applyCommand, applyNotation, createScore, createSequentialIds, voiceKey, writeMusicXml } from '../index';
import type { ScoreEvent } from '../index';

const ev = (base: ScoreEvent['duration']['base'], pitched = true, over: Partial<ScoreEvent> = {}, dots: 0 | 1 = 0): ScoreEvent => ({ id: `e${Math.random()}`, duration: { base, dots }, pitches: pitched ? [{ step: 'C', alter: 0, octave: 5 }] : [], tieToNext: false, lyrics: {}, ...over });
const words = (plan: string[]) => plan.map((p) => [...p.matchAll(/number="(\d)">([a-z ]+)</g)].map((m) => `${m[1]}${m[2]![0]}${m[2]!.includes('hook') ? 'h' : ''}`).join(''));
const QUARTER = 960;

describe('beaming', () => {
  it('beams four sixteenths in a beat, with a second beam', () => {
    expect(words(beamPlan([ev('16th'), ev('16th'), ev('16th'), ev('16th')], QUARTER))).toEqual(['1b2b', '1c2c', '1c2c', '1e2e']);
  });
  it('beams two eighths in a beat but not across a beat', () => {
    expect(words(beamPlan([ev('eighth'), ev('eighth'), ev('eighth'), ev('eighth')], QUARTER))).toEqual(['1b', '1e', '1b', '1e']);
    expect(words(beamPlan([ev('quarter'), ev('eighth'), ev('eighth'), ev('quarter')], QUARTER))).toEqual(['', '1b', '1e', '']);
    // an eighth rest, then two eighths that fall in different beats, then a rest: nothing to beam
    expect(words(beamPlan([ev('eighth', false), ev('eighth'), ev('eighth'), ev('eighth', false)], QUARTER))).toEqual(['', '', '', '']);
  });
  it('a dotted eighth with a sixteenth gets a backward hook on the sixteenth', () => {
    expect(words(beamPlan([ev('eighth', true, {}, 1), ev('16th')], QUARTER))).toEqual(['1b', '1e2bh']);
  });
  it('a rest ends a group', () => {
    expect(words(beamPlan([ev('eighth'), ev('eighth', false), ev('eighth'), ev('eighth')], QUARTER))).toEqual(['', '', '1b', '1e']);
  });
  it('in a sung line each new syllable starts a new group, so a run on one syllable is beamed together', () => {
    const syl = (t: string): Partial<ScoreEvent> => ({ lyrics: { 1: { text: t, syllabic: 'single' } } });
    expect(words(beamPlan([ev('16th', true, syl('Glo')), ev('16th'), ev('16th'), ev('16th', true, syl('ri'))], QUARTER))).toEqual(['1b2b', '1c2c', '1e2e', '']);
  });
  it('compound time beams three eighths', () => {
    expect(words(beamPlan([ev('eighth'), ev('eighth'), ev('eighth'), ev('eighth'), ev('eighth'), ev('eighth')], 1440))).toEqual(['1b', '1c', '1e', '1b', '1c', '1e']);
  });
  it('tuplets and grace notes are left alone', () => {
    expect(words(beamPlan([ev('eighth', true, { tuplet: { actual: 3, normal: 2 } }), ev('eighth', true, { tuplet: { actual: 3, normal: 2 } }), ev('eighth')], QUARTER))).toEqual(['', '', '']);
  });
});

describe('exported MusicXML carries the beams', () => {
  it('writes them in the right place in the note, after the staff and before the notations', () => {
    let s = createScore({ parts: [{ id: 'S', name: 'S', clefs: ['treble'] }], measures: 1 }, createSequentialIds());
    const r = applyNotation(s, '#allegro 0.2\nm1\nS: C5s D5s E5s F5s G5q A5h', { nextId: createSequentialIds(100), range: { fromMeasure: 0, toMeasure: 0, staves: [{ part: 'S', staff: 0 }] } });
    expect(r.errors).toEqual([]);
    s = applyCommand(s, { type: 'batch', commands: r.commands });
    expect(s.measures[0]!.voices[voiceKey({ part: 'S', staff: 0, voice: 1 })]).toHaveLength(6);
    const xml = writeMusicXml(s);
    expect((xml.match(/<beam number="1">begin<\/beam>/g) ?? []).length).toBe(1);
    expect(xml).toContain('<beam number="2">continue</beam>');
    expect(xml).toMatch(/<type>16th<\/type><beam number="1">begin<\/beam><beam number="2">begin<\/beam>/);
  });
});
