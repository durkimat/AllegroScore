import { describe, expect, it } from 'vitest';
import {
  ScoreDocument, addGraceNote, applyCommand, applyNotation, copyRegion, createScore, createSequentialIds, deleteToRest, dur, enterLyric, eventTicks, nextSingableEvent,
  parseMusicXml, parseNotation, parsePitch, pasteClip, placeEvent, serializeNotation, setEventDuration, setOrnament, toggleChordPitch, toggleTie, validateScore, voiceKey, writeMusicXml, eventToText,
} from './index';
import type { Score } from './index';

const V = { part: 'S1', staff: 0, voice: 1 };
const nextId = createSequentialIds(7000);
const bar4 = (): Score => {
  let s = createScore({ parts: [{ id: 'S1', name: 'S', clefs: ['treble'] }], measures: 2 }, createSequentialIds());
  for (const [i, p] of ['C5', 'D5', 'E5', 'F5'].entries()) {
    s = applyCommand(s, placeEvent(s, { measureId: s.measures[0]!.id, voice: V, startTicks: i * 960, duration: dur('quarter'), pitches: [parsePitch(p)] }, nextId));
  }
  return s;
};
const evs = (s: Score, m = 0) => s.measures[m]!.voices[voiceKey(V)] ?? [];
const range = { fromMeasure: 0, toMeasure: 1, staves: [{ part: 'S1', staff: 0 }] };

describe('ornaments', () => {
  it('sets and clears an ornament, only on notes', () => {
    let s = bar4();
    const id = evs(s)[0]!.id;
    s = applyCommand(s, setOrnament(s, id, 'trill'));
    expect(evs(s)[0]!.ornament).toBe('trill');
    s = applyCommand(s, setOrnament(s, id, null));
    expect(evs(s)[0]!.ornament).toBeUndefined();
    expect(() => setOrnament(s, evs(s, 1)[0]?.id ?? 'x', 'turn')).toThrow();
  });

  it('round-trips through MusicXML and the notation, and the diff sees it', () => {
    let s = bar4();
    for (const [i, o] of (['trill', 'mordent', 'inverted-mordent', 'turn'] as const).entries()) s = applyCommand(s, setOrnament(s, evs(s)[i]!.id, o));
    const xml = writeMusicXml(s);
    expect(xml).toContain('<ornaments><trill-mark/></ornaments>');
    expect(xml).toContain('<ornaments><inverted-mordent/></ornaments>');
    const back = parseMusicXml(xml, createSequentialIds(1));
    expect(back.warnings).toEqual([]);
    expect(back.score.measures[0]!.voices).toEqual(s.measures[0]!.voices);
    const text = serializeNotation(s, { fromMeasure: 0, toMeasure: 0, staves: [{ part: 'S1', staff: 0 }] });
    expect(text).toContain('!trill C5q !mord D5q !imord E5q !turn F5q');
    expect(applyNotation(s, text, { nextId, range }).commands).toEqual([]);
    const changed = applyNotation(s, text.replace('!trill ', ''), { nextId, range });
    expect(changed.diff.changed).toHaveLength(1);
  });

  it('arpeggio (rolled chord) and tremolo (1-3 slashes) round-trip through MusicXML and the notation', () => {
    let s = bar4();
    s = applyCommand(s, toggleChordPitch(s, evs(s)[0]!.id, parsePitch('E5')));
    s = applyCommand(s, setOrnament(s, evs(s)[0]!.id, 'arpeggio'));
    s = applyCommand(s, setOrnament(s, evs(s)[1]!.id, 'tremolo2'));
    s = applyCommand(s, setOrnament(s, evs(s)[2]!.id, 'tremolo3'));
    const xml = writeMusicXml(s);
    expect(xml).toContain('<arpeggiate/>');
    expect(xml).toContain('<tremolo type="single">2</tremolo>');
    const back = parseMusicXml(xml, createSequentialIds(1));
    expect(back.warnings).toEqual([]);
    expect(back.score.measures[0]!.voices).toEqual(s.measures[0]!.voices);
    const text = serializeNotation(s, { fromMeasure: 0, toMeasure: 0, staves: [{ part: 'S1', staff: 0 }] });
    expect(text).toContain('!arp');
    expect(text).toContain('!trem2 D5q !trem3 E5q');
    expect(applyNotation(s, text, { nextId, range }).commands).toEqual([]);
  });

  it('warns about ornaments it does not know instead of dropping them silently', () => {
    const xml = `<score-partwise version="3.1"><part-list><score-part id="P1"><part-name>V</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions></attributes>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type><notations><ornaments><schleifer/></ornaments></notations></note></measure></part></score-partwise>`;
    expect(parseMusicXml(xml, createSequentialIds()).warnings.map((w) => w.message)).toEqual(['Ornament <schleifer> is not imported yet']);
  });
});

describe('grace notes', () => {
  it('adds a grace note that takes no time, so the bar stays valid', () => {
    let s = bar4();
    const target = evs(s)[1]!.id;
    s = applyCommand(s, addGraceNote(s, target, parsePitch('C#5'), 'acciaccatura', nextId));
    s = applyCommand(s, addGraceNote(s, target, parsePitch('E5'), 'appoggiatura', nextId));
    const e = evs(s);
    expect(e.map((x) => x.grace ?? (x.pitches[0]!.step))).toEqual(['C', 'acciaccatura', 'appoggiatura', 'D', 'E', 'F']);
    expect(eventTicks(e[1]!)).toBe(0);
    expect(validateScore(s)).toEqual([]);
    expect(() => addGraceNote(s, e[1]!.id, parsePitch('A4'), 'acciaccatura', nextId)).toThrow(/before a normal note/);
  });

  it('placing a note over the main note keeps its grace notes in front', () => {
    let s = bar4();
    s = applyCommand(s, addGraceNote(s, evs(s)[1]!.id, parsePitch('C#5'), 'acciaccatura', nextId));
    s = applyCommand(s, placeEvent(s, { measureId: s.measures[0]!.id, voice: V, startTicks: 960, duration: dur('quarter'), pitches: [parsePitch('G5')] }, nextId));
    expect(evs(s).map((x) => x.grace ?? x.pitches[0]!.step)).toEqual(['C', 'acciaccatura', 'G', 'E', 'F']);
    expect(validateScore(s)).toEqual([]);
  });

  it('deleting a grace note removes it (no rest left); its duration and tie cannot be edited; lyrics skip it', () => {
    let s = bar4();
    s = applyCommand(s, addGraceNote(s, evs(s)[1]!.id, parsePitch('C#5'), 'acciaccatura', nextId));
    const grace = evs(s)[1]!;
    expect(() => setEventDuration(s, grace.id, dur('half'), nextId)).toThrow(/no duration to change/);
    expect(() => toggleTie(s, grace.id)).toThrow(/cannot be tied/);
    expect(nextSingableEvent(s, evs(s)[0]!.id)!.id).toBe(evs(s)[2]!.id); // skips the grace
    expect(() => enterLyric(s, grace.id, 1, 'la')).not.toThrow(); // allowed directly, but never offered as the "next" note
    const after = applyCommand(s, deleteToRest(s, grace.id));
    expect(evs(after).map((x) => x.pitches[0]!.step)).toEqual(['C', 'D', 'E', 'F']);
    expect(validateScore(after)).toEqual([]);
  });

  it('MusicXML: grace notes have no duration, slash for acciaccatura; round trip is exact', () => {
    let s = bar4();
    s = applyCommand(s, addGraceNote(s, evs(s)[1]!.id, parsePitch('C#5'), 'acciaccatura', nextId));
    s = applyCommand(s, addGraceNote(s, evs(s)[3]!.id, parsePitch('D5'), 'appoggiatura', nextId, dur('16th')));
    const xml = writeMusicXml(s);
    expect(xml).toMatch(/<grace slash="yes"\/><pitch><step>C<\/step><alter>1<\/alter><octave>5<\/octave><\/pitch><voice>1<\/voice><type>eighth<\/type>/);
    expect(xml).toMatch(/<grace\/><pitch><step>D<\/step><octave>5<\/octave><\/pitch><voice>1<\/voice><type>16th<\/type>/);
    const back = parseMusicXml(xml, createSequentialIds(1));
    expect(back.warnings).toEqual([]);
    expect(back.score.measures[0]!.voices).toEqual(s.measures[0]!.voices);
    expect(validateScore(back.score)).toEqual([]);
  });

  it('notation: !grace and !appog before a note; bar sums ignore them; diff sees them', () => {
    const doc = new ScoreDocument(bar4());
    const reply = '#allegro 0.2\nm1\nS1: C5q !grace C#5e D5q !appog D5s E5q F5q';
    const r = applyNotation(doc.score, reply, { nextId, range });
    expect(r.errors).toEqual([]);
    expect(r.diff.added).toHaveLength(2);
    doc.execute({ type: 'batch', commands: r.commands });
    const text = serializeNotation(doc.score, { fromMeasure: 0, toMeasure: 0, staves: [{ part: 'S1', staff: 0 }] });
    expect(text).toMatch(/^S1: C5q !grace C#5e D5q !appog D5s E5q F5q$/m);
    expect(applyNotation(doc.score, text, { nextId, range }).commands).toEqual([]);
    expect(parseNotation('#allegro 0.2\nm1\nS1: C5w !grace').errors).toEqual(['m1 S1: a !mark at the end of the bar has no note to attach to']);
    expect(eventToText({ id: 'x', duration: dur('eighth'), pitches: [parsePitch('D5')], tieToNext: false, lyrics: {}, grace: 'appoggiatura' })).toBe('!appog D5e');
  });

  it('copy and paste carry grace notes along', () => {
    let s = bar4();
    s = applyCommand(s, addGraceNote(s, evs(s)[1]!.id, parsePitch('C#5'), 'acciaccatura', nextId));
    const clip = copyRegion(s, { staves: [{ part: 'S1', staff: 0 }], fromMeasure: 0, toMeasure: 0 });
    const pasted = applyCommand(s, pasteClip(s, clip, { staff: { part: 'S1', staff: 0 }, measure: 1 }, nextId));
    expect(evs(pasted, 1).map((x) => x.grace ?? x.pitches[0]!.step)).toEqual(['C', 'acciaccatura', 'D', 'E', 'F']);
    expect(validateScore(pasted)).toEqual([]);
  });
});
