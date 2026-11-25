import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  MusicXmlImportError, applyCommand, createScore, createSequentialIds, dur, makeEvent, parseMusicXml, parsePitch, validateScore,
  voiceKey, writeMusicXml, locateEvent, eventTicks,
} from '../index';
import type { Score } from '../index';

const fixture = (name: string) => readFileSync(new URL(`../../fixtures/${name}`, import.meta.url), 'utf8');

function sampleScore(): Score {
  const nextId = createSequentialIds();
  let s = createScore(
    {
      title: 'Round & trip <test>',
      parts: [{ id: 'S1', name: 'Soprano 1', clefs: ['treble'] }, { id: 'T1', name: 'Tenor 1', clefs: ['treble8vb'] }, { id: 'PNO', name: 'Piano', clefs: ['treble', 'bass'] }],
      measures: 3,
      time: { beats: 4, beatType: 4 },
      key: { fifths: 2, mode: 'major' },
      tempoBpm: 72,
    },
    nextId,
  );
  const m = s.measures.map((x) => x.id);
  const add = (mi: number, voice: { part: string; staff: number; voice: number }, event: ReturnType<typeof makeEvent>) => {
    s = applyCommand(s, { type: 'insertEvent', measureId: m[mi]!, voice, event });
  };
  const n1 = makeEvent(nextId, dur('half'), [parsePitch('F#5')], true);
  n1.lyrics[1] = { text: 'Glo', syllabic: 'begin' };
  n1.lyrics[2] = { text: 'Lux', syllabic: 'single', melisma: true };
  add(0, { part: 'S1', staff: 0, voice: 1 }, n1);
  add(0, { part: 'S1', staff: 0, voice: 1 }, makeEvent(nextId, dur('quarter', 1), [parsePitch('F#5')]));
  add(0, { part: 'S1', staff: 0, voice: 1 }, makeEvent(nextId, dur('eighth')));
  add(1, { part: 'S1', staff: 0, voice: 1 }, makeEvent(nextId, dur('whole'), [parsePitch('Bb4')]));
  add(0, { part: 'T1', staff: 0, voice: 1 }, makeEvent(nextId, dur('whole'), [parsePitch('A3')]));
  // Piano: right hand chord, left hand two voices.
  add(0, { part: 'PNO', staff: 0, voice: 1 }, makeEvent(nextId, dur('whole'), [parsePitch('D4'), parsePitch('F#4'), parsePitch('A4')]));
  add(0, { part: 'PNO', staff: 1, voice: 1 }, makeEvent(nextId, dur('half'), [parsePitch('D2')]));
  add(0, { part: 'PNO', staff: 1, voice: 1 }, makeEvent(nextId, dur('half'), [parsePitch('A2')]));
  add(0, { part: 'PNO', staff: 1, voice: 2 }, makeEvent(nextId, dur('whole'), [parsePitch('D3')]));
  s = applyCommand(s, { type: 'setTime', measureId: m[2]!, time: { beats: 3, beatType: 4 } });
  return s;
}

describe('MusicXML export', () => {
  it('writes escaped, well-formed MusicXML with IDs, lyrics, ties and multi-staff backup', () => {
    const xml = writeMusicXml(sampleScore());
    expect(xml).toContain('<work-title>Round &amp; trip &lt;test&gt;</work-title>');
    expect(xml).toContain('<divisions>960</divisions>');
    expect(xml).toContain('<tie type="start"/>');
    expect(xml).toContain('<syllabic>begin</syllabic><text>Glo</text>');
    expect(xml).toContain('<extend/>');
    expect(xml).toContain('<clef-octave-change>-1</clef-octave-change>');
    expect(xml).toContain('<backup>');
    expect(xml).toContain('<staves>2</staves>');
    expect(xml).toMatch(/<voice>5<\/voice>/); // left hand voice 1 = xml voice 5
  });
});

describe('MusicXML round trip', () => {
  it('export -> import reproduces the score exactly (including IDs, voices, lyrics, chords, ties)', () => {
    const original = sampleScore();
    const { score, warnings } = parseMusicXml(writeMusicXml(original), createSequentialIds(1000));
    expect(warnings).toEqual([]);
    expect(score.title).toBe(original.title);
    expect(score.parts).toEqual(original.parts);
    expect(score.measures.map((m) => m.id)).toEqual(original.measures.map((m) => m.id));
    expect(score.measures.map((m) => ({ time: m.time, key: m.key, tempo: m.tempo }))).toEqual(
      original.measures.map((m) => ({ time: m.time, key: m.key, tempo: m.tempo })),
    );
    for (let i = 0; i < original.measures.length; i++) expect(score.measures[i]!.voices).toEqual(original.measures[i]!.voices);
  });

  it('is stable: export(import(export(x))) === export(x)', () => {
    const once = writeMusicXml(sampleScore());
    const twice = writeMusicXml(parseMusicXml(once, createSequentialIds(1000)).score);
    expect(twice).toBe(once);
  });
});

describe('MusicXML import of external files', () => {
  it('imports the 8-voice choir + piano fixture with lyrics and keeps note ids', () => {
    const { score, warnings } = parseMusicXml(fixture('choir-gloria.musicxml'), createSequentialIds());
    expect(score.parts.map((p) => p.id)).toEqual(['S1', 'S2', 'A1', 'A2', 'T1', 'T2', 'B1', 'B2', 'PNO']);
    expect(score.parts.find((p) => p.id === 'PNO')!.staves.map((s) => s.clef)).toEqual(['treble', 'bass']);
    expect(score.parts.find((p) => p.id === 'T1')!.staves[0]!.clef).toBe('treble8vb');
    expect(score.measures).toHaveLength(8);
    expect(score.measures[0]!.key).toEqual({ fifths: 2, mode: 'major' });
    expect(score.measures[0]!.time).toEqual({ beats: 4, beatType: 4 });
    const s1 = score.measures[0]!.voices[voiceKey({ part: 'S1', staff: 0, voice: 1 })]!;
    expect(s1).toHaveLength(2);
    expect(s1[0]!.id).toBe('m1-S1-1');
    expect(s1[0]!.lyrics[1]).toEqual({ text: 'Glo', syllabic: 'begin' });
    // Piano right hand has three-note chords.
    const rh = score.measures[0]!.voices[voiceKey({ part: 'PNO', staff: 0, voice: 1 })]!;
    expect(rh[0]!.pitches).toHaveLength(3);
    expect(locateEvent(score, 'm5-S1-2')).toBeDefined();
    expect(warnings).toEqual([]);
    expect(validateScore(score)).toEqual([]);
  });

  it('handles a DOCTYPE, entities and comments', () => {
    const xml = `<?xml version="1.0"?><!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
      <score-partwise version="3.1"><movement-title>A &amp; B</movement-title><part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list>
      <part id="P1"><!-- c --><measure number="1"><attributes><divisions>1</divisions><time><beats>3</beats><beat-type>4</beat-type></time></attributes>
      <note><pitch><step>E</step><octave>5</octave></pitch><duration>3</duration><type>half</type><dot/></note></measure></part></score-partwise>`;
    const { score } = parseMusicXml(xml, createSequentialIds());
    expect(score.title).toBe('A & B');
    expect(score.measures[0]!.time).toEqual({ beats: 3, beatType: 4 });
    expect(score.measures[0]!.voices[voiceKey({ part: 'P1', staff: 0, voice: 1 })]![0]!.duration).toEqual({ base: 'half', dots: 1 });
  });

  it('reports unsupported-but-ignorable content as warnings, not silently', () => {
    const xml = `<score-partwise version="3.1"><part-list><score-part id="P1"><part-name>V</part-name></score-part></part-list>
      <part id="P1"><measure number="1"><attributes><divisions>1</divisions></attributes>
      <direction><direction-type><segno/></direction-type></direction>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type><notations><articulations><detached-legato/></articulations></notations></note></measure></part></score-partwise>`;
    const { warnings } = parseMusicXml(xml, createSequentialIds());
    expect(warnings.map((w) => w.code)).toEqual(['ignored-element', 'ignored-element']);
    expect(warnings.map((w) => w.message).join(' ')).toMatch(/Direction <segno>/);
    expect(warnings.map((w) => w.message).join(' ')).toMatch(/Articulation <detached-legato>/);
  });

  it('fails loudly on things it cannot represent', () => {
    const wrap = (note: string, extra = '') =>
      `<score-partwise version="3.1"><part-list><score-part id="P1"><part-name>V</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>3</divisions></attributes>${note}${extra}</measure></part></score-partwise>`;
    const septuplet = wrap('<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><type>eighth</type><time-modification><actual-notes>7</actual-notes><normal-notes>4</normal-notes></time-modification></note>');
    expect(() => parseMusicXml(septuplet, createSequentialIds())).toThrow(/Unsupported tuplet 7:4/);
    const odd = wrap('<note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><type>quarter</type></note>');
    expect(() => parseMusicXml(odd, createSequentialIds())).toThrow(MusicXmlImportError);
    expect(() => parseMusicXml('<score-timewise/>', createSequentialIds())).toThrow(/Timewise/);
    expect(() => parseMusicXml('<foo/>', createSequentialIds())).toThrow(/score-partwise/);
    const micro = wrap('<note><pitch><step>C</step><alter>0.5</alter><octave>4</octave></pitch><duration>3</duration><type>quarter</type></note>');
    expect(() => parseMusicXml(micro, createSequentialIds())).toThrow(/Unsupported pitch/);
  });

  it('generates ids when the file has none or they clash, and never duplicates', () => {
    const xml = `<score-partwise version="3.1"><part-list><score-part id="P1"><part-name>V</part-name></score-part></part-list>
      <part id="P1"><measure number="1"><attributes><divisions>1</divisions></attributes>
      <note id="x"><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><type>half</type></note>
      <note id="x"><pitch><step>D</step><octave>4</octave></pitch><duration>2</duration><type>half</type></note></measure></part></score-partwise>`;
    const { score } = parseMusicXml(xml, createSequentialIds());
    const ids = Object.values(score.measures[0]!.voices)[0]!.map((e) => e.id);
    expect(new Set(ids).size).toBe(2);
  });
});

describe('rests that are not one note value', () => {
  it('imports a whole-bar rest in 5/4 as rests that add up to the bar, with a warning', () => {
    const xml = `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Voice</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>6</divisions><key><fifths>0</fifths></key><time><beats>5</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes><note><rest measure="yes"/><duration>30</duration></note></measure></part></score-partwise>`;
    const r = parseMusicXml(xml, createSequentialIds(1));
    const events = Object.values(r.score.measures[0]!.voices)[0]!;
    expect(events.length).toBeGreaterThan(1);
    expect(events.every((e) => e.pitches.length === 0)).toBe(true);
    expect(events.reduce((a, e) => a + eventTicks(e), 0)).toBe(5 * 960);
    expect(r.warnings.some((w) => w.code === 'split-rest')).toBe(true);
  });
});
