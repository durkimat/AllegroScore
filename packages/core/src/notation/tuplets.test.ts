import { describe, expect, it } from 'vitest';
import {
  ScoreDocument, applyNotation, createScore, createSequentialIds, eventTicks, eventToText, isSupportedTuplet, parseMusicXml, parseNotation,
  serializeNotation, validateScore, voiceKey, writeMusicXml,
} from '../index';
import type { ParsedEvent } from '../index';

const S1 = voiceKey({ part: 'S1', staff: 0, voice: 1 });
const range = { fromMeasure: 0, toMeasure: 0, staves: [{ part: 'S1', staff: 0 }] };
const blank = () => createScore({ parts: [{ id: 'S1', name: 'S', clefs: ['treble'] }], measures: 1 }, createSequentialIds());
const parse = (voice: string) => parseNotation(`#allegro 0.2\nm1\nS1: ${voice}`);

describe('tuplet ratios and ticks', () => {
  it('computes sounding length from the written value and ratio', () => {
    expect(eventTicks({ duration: { base: 'eighth', dots: 0 }, tuplet: { actual: 3, normal: 2 } })).toBe(320);
    expect(eventTicks({ duration: { base: 'quarter', dots: 0 }, tuplet: { actual: 3, normal: 2 } })).toBe(640);
    expect(eventTicks({ duration: { base: 'eighth', dots: 0 }, tuplet: { actual: 5, normal: 4 } })).toBe(384);
    expect(eventTicks({ duration: { base: 'quarter', dots: 0 } })).toBe(960);
  });
  it('accepts ratios whose members are whole ticks and rejects the rest', () => {
    for (const [a, n] of [[3, 2], [5, 4], [6, 4], [2, 3], [4, 3]] as const) expect(isSupportedTuplet({ actual: a, normal: n })).toBe(true);
    for (const [a, n] of [[7, 4], [9, 8], [1, 1], [3, 3], [3, 0]] as const) expect(isSupportedTuplet({ actual: a, normal: n })).toBe(false);
  });
});

describe('tuplets in the notation', () => {
  it('parses a triplet group, marking start, stop and the shared ratio', () => {
    const r = parse('C5q 3:2< D5e E5e F5e > G5h');
    expect(r.errors).toEqual([]);
    const ev = r.doc.measures[0]!.voices[0]!.events;
    expect(ev.map((e) => e.tuplet?.actual)).toEqual([undefined, 3, 3, 3, undefined]);
    expect([ev[1]!.tupletStart, ev[2]!.tupletStart, ev[3]!.tupletStop]).toEqual([true, undefined, true]);
  });

  it('serialises back to the same text and re-parses identically', () => {
    const src = '3:2< C5e D5e E5e > F5q G5h.';
    const first = parse(src).doc.measures[0]!.voices[0]!.events;
    const printed = first.map((e: ParsedEvent) => eventToText({ id: 'x', ...e })).join(' ');
    expect(printed).toBe(src);
  });

  it('reports malformed tuplets in a prompt-ready form', () => {
    expect(parse('3:2< C5e D5e').errors).toEqual(["m1 S1: tuplet '3:2<' is never closed with '>'"]);
    expect(parse('C5e >').errors).toEqual(["m1 S1: '>' closes a tuplet that was not opened"]);
    expect(parse('3:2< >').errors).toEqual(['m1 S1: empty tuplet']);
    expect(parse('3:2< C5e 3:2< D5e > >').errors[0]).toMatch(/cannot be nested/);
    expect(parse('7:4< C5e >').errors[0]).toMatch(/tuplet 7:4 is not supported/);
  });

  it('counts tuplet members by sounding length in the bar-duration check', () => {
    const doc = new ScoreDocument(blank());
    // q + triplet(q q q written as eighths = 1 beat) ... a 4/4 bar: q (1) + 3 eighth-triplets (1) + h (2)
    const good = applyNotation(doc.score, '#allegro 0.2\nm1\nS1: C5q 3:2< D5e E5e F5e > G5h', { nextId: createSequentialIds(100), range });
    expect(good.errors).toEqual([]);
    doc.execute({ type: 'batch', commands: good.commands });
    expect(validateScore(doc.score)).toEqual([]);
    const bad = applyNotation(blank(), '#allegro 0.2\nm1\nS1: C5q 3:2< D5e E5e > G5h', { nextId: createSequentialIds(100), range });
    expect(bad.errors).toEqual(['m1 S1: duration 3.6666666666666665 beats (quarter=1), expected 4']);
  });

  it('a changed ratio counts as a change in the diff', () => {
    const doc = new ScoreDocument(blank());
    const a = applyNotation(doc.score, '#allegro 0.2\nm1\nS1: 3:2< C5q D5q E5q > G5h', { nextId: createSequentialIds(100), range });
    doc.execute({ type: 'batch', commands: a.commands });
    const same = applyNotation(doc.score, '#allegro 0.2\nm1\nS1: 3:2< C5q D5q E5q > G5h', { nextId: createSequentialIds(200), range });
    expect(same.commands).toEqual([]);
    const quint = applyNotation(doc.score, '#allegro 0.2\nm1\nS1: 5:4< C5e D5e E5e F5e G5e > G5h', { nextId: createSequentialIds(200), range });
    expect(quint.errors).toEqual([]);
    expect(quint.diff.changed.length + quint.diff.added.length).toBeGreaterThan(0);
  });
});

describe('tuplets in MusicXML', () => {
  it('round-trips triplets and quintuplets exactly', () => {
    const doc = new ScoreDocument(blank());
    const r = applyNotation(doc.score, '#allegro 0.2\nm1\nS1: 3:2< C5q D5q E5q > 5:4< F5e G5e A5e B5e C6e >', { nextId: createSequentialIds(100), range });
    expect(r.errors).toEqual([]);
    doc.execute({ type: 'batch', commands: r.commands });
    expect(validateScore(doc.score)).toEqual([]);
    const xml = writeMusicXml(doc.score);
    expect(xml).toContain('<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>');
    expect(xml).toContain('<tuplet type="start" number="1" bracket="yes"/>');
    expect(xml).toContain('<duration>640</duration>'); // triplet quarter
    const back = parseMusicXml(xml, createSequentialIds(1000));
    expect(back.warnings).toEqual([]);
    expect(back.score.measures[0]!.voices[S1]).toEqual(doc.score.measures[0]!.voices[S1]);
    expect(writeMusicXml(back.score)).toBe(xml);
  });

  it('imports a triplet written by another program', () => {
    const xml = `<score-partwise version="3.1"><part-list><score-part id="P1"><part-name>V</part-name></score-part></part-list>
      <part id="P1"><measure number="1"><attributes><divisions>3</divisions><time><beats>1</beats><beat-type>4</beat-type></time></attributes>
      ${['C', 'D', 'E'].map((s, i) => `<note><pitch><step>${s}</step><octave>4</octave></pitch><duration>1</duration><type>eighth</type><time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>${i === 0 ? '<notations><tuplet type="start"/></notations>' : i === 2 ? '<notations><tuplet type="stop"/></notations>' : ''}</note>`).join('')}
      </measure></part></score-partwise>`;
    const { score, warnings } = parseMusicXml(xml, createSequentialIds());
    expect(warnings).toEqual([]);
    const ev = Object.values(score.measures[0]!.voices)[0]!;
    expect(ev.map((e) => e.duration.base)).toEqual(['eighth', 'eighth', 'eighth']);
    expect(ev[0]).toMatchObject({ tuplet: { actual: 3, normal: 2 }, tupletStart: true });
    expect(ev[2]).toMatchObject({ tupletStop: true });
    expect(validateScore(score)).toEqual([]);
  });

  it('still fails loudly on tuplet ratios it cannot represent', () => {
    const xml = `<score-partwise version="3.1"><part-list><score-part id="P1"><part-name>V</part-name></score-part></part-list>
      <part id="P1"><measure number="1"><attributes><divisions>7</divisions></attributes>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><type>eighth</type><time-modification><actual-notes>7</actual-notes><normal-notes>4</normal-notes></time-modification></note></measure></part></score-partwise>`;
    expect(() => parseMusicXml(xml, createSequentialIds())).toThrow(/Unsupported tuplet 7:4/);
  });
});

describe('serialising tuplets from a score', () => {
  it('writes the group tokens', () => {
    const doc = new ScoreDocument(blank());
    const r = applyNotation(doc.score, '#allegro 0.2\nm1\nS1: 3:2< C5q D5q E5q > G5h', { nextId: createSequentialIds(100), range });
    doc.execute({ type: 'batch', commands: r.commands });
    expect(serializeNotation(doc.score, { fromMeasure: 0, toMeasure: 0 })).toMatch(/^S1: 3:2< C5q D5q E5q > G5h$/m);
  });
});
