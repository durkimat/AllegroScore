import { describe, expect, it } from 'vitest';
import {
  ScoreDocument, applyNotation, createScore, createSequentialIds, eventToText, parseMusicXml, parseNotation, serializeNotation, voiceKey, writeMusicXml,
} from '../index';
import type { ParsedEvent } from '../index';

const S1 = voiceKey({ part: 'S1', staff: 0, voice: 1 });
const range = { fromMeasure: 0, toMeasure: 0, staves: [{ part: 'S1', staff: 0 }] };
const empty = () => createScore({ parts: [{ id: 'S1', name: 'S', clefs: ['treble'] }], measures: 2 }, createSequentialIds());
const events = (text: string): ParsedEvent[] => {
  const r = parseNotation(`#allegro 0.2\nm1\nS1: ${text}`);
  expect(r.errors).toEqual([]);
  return r.doc.measures[0]!.voices[0]!.events;
};

describe('dynamics, hairpins and slurs in the notation', () => {
  it('parses marks onto the next event and slur marks around events', () => {
    const [a, b, c, d] = events('!p (C4q D4q) !cresc E4q !end !f F4q{la}');
    expect(a).toMatchObject({ dynamic: 'p', slurStart: true });
    expect(b).toMatchObject({ slurStop: true });
    expect(b!.dynamic).toBeUndefined();
    expect(c).toMatchObject({ hairpin: 'cresc' });
    expect(d).toMatchObject({ hairpin: 'stop', dynamic: 'f', lyrics: { 1: { text: 'la', syllabic: 'single' } } });
  });

  it('does not mistake a closing bracket inside a lyric for a slur', () => {
    const [a] = events('C4q{a)b}');
    expect(a!.slurStop).toBeUndefined();
    expect(a!.lyrics[1]!.text).toBe('a)b');
  });

  it('serialises and re-parses to identical events (round trip of text)', () => {
    const src = '!cresc !mf (C4q{Glo-} [D4 F4]q~) !end E4h';
    const first = events(src);
    const printed = first.map((e) => eventToText({ id: 'x', ...e })).join(' ');
    expect(printed).toBe(src);
    expect(events(printed)).toEqual(first);
  });

  it('applyNotation sees a changed dynamic as a change, and clears marks that are omitted', () => {
    const doc = new ScoreDocument(empty());
    const start = applyNotation(doc.score, '#allegro 0.2\nm1\nS1: !p (C5h D5h)', { nextId: createSequentialIds(100), range });
    expect(start.errors).toEqual([]);
    doc.execute({ type: 'batch', commands: start.commands });
    const same = applyNotation(doc.score, '#allegro 0.2\nm1\nS1: !p (C5h D5h)', { nextId: createSequentialIds(200), range });
    expect(same.commands).toEqual([]);
    const louder = applyNotation(doc.score, '#allegro 0.2\nm1\nS1: !f (C5h D5h)', { nextId: createSequentialIds(200), range });
    expect(louder.diff.changed).toHaveLength(1);
    const plain = applyNotation(doc.score, '#allegro 0.2\nm1\nS1: C5h D5h', { nextId: createSequentialIds(200), range });
    expect(plain.diff.changed).toHaveLength(2);
    doc.execute({ type: 'batch', commands: plain.commands });
    expect(doc.score.measures[0]!.voices[S1]!.every((e) => e.dynamic === undefined && !e.slurStart && !e.slurStop)).toBe(true);
  });

  it('serialises marks from the score', () => {
    const doc = new ScoreDocument(empty());
    const r = applyNotation(doc.score, '#allegro 0.2\nm1\nS1: !mp (C5h D5h)', { nextId: createSequentialIds(100), range });
    doc.execute({ type: 'batch', commands: r.commands });
    expect(serializeNotation(doc.score, { fromMeasure: 0, toMeasure: 0 })).toMatch(/^S1: !mp \(C5h D5h\)$/m);
  });
});

describe('dynamics, hairpins and slurs in MusicXML', () => {
  it('round-trips through export and import, including on a multi-staff part', () => {
    const nextId = createSequentialIds();
    let doc = new ScoreDocument(
      createScore({ parts: [{ id: 'S1', name: 'S', clefs: ['treble'] }, { id: 'PNO', name: 'Piano', clefs: ['treble', 'bass'] }], measures: 1 }, nextId),
    );
    const r = applyNotation(doc.score, '#allegro 0.2\nm1\nS1: !pp (C5h D5h)\nPNO@1: !cresc E4h !end !ff F4h\nPNO@2: !sfz (C3w)', {
      nextId: createSequentialIds(100),
      range: { fromMeasure: 0, toMeasure: 0, staves: [{ part: 'S1', staff: 0 }, { part: 'PNO', staff: 0 }, { part: 'PNO', staff: 1 }] },
    });
    expect(r.errors).toEqual([]);
    doc.execute({ type: 'batch', commands: r.commands });
    const xml = writeMusicXml(doc.score);
    expect(xml).toContain('<dynamics><pp/></dynamics>');
    expect(xml).toContain('<wedge type="crescendo"/>');
    expect(xml).toContain('<slur type="start" number="1"/>');
    const back = parseMusicXml(xml, createSequentialIds(1000));
    expect(back.warnings).toEqual([]);
    expect(back.score.measures[0]!.voices).toEqual(doc.score.measures[0]!.voices);
    doc = new ScoreDocument(back.score);
    expect(writeMusicXml(doc.score)).toBe(xml);
  });

  it('imports dynamics and slurs written by other programs (direction before note, slur numbers)', () => {
    const xml = `<score-partwise version="3.1"><part-list><score-part id="P1"><part-name>V</part-name></score-part></part-list>
      <part id="P1"><measure number="1"><attributes><divisions>1</divisions></attributes>
      <direction placement="below"><direction-type><dynamics><mf/></dynamics></direction-type></direction>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><type>half</type><notations><slur type="start" number="1"/></notations></note>
      <note><pitch><step>D</step><octave>4</octave></pitch><duration>2</duration><type>half</type><notations><slur type="stop" number="1"/></notations></note></measure></part></score-partwise>`;
    const { score, warnings } = parseMusicXml(xml, createSequentialIds());
    expect(warnings).toEqual([]);
    const [a, b] = Object.values(score.measures[0]!.voices)[0]!;
    expect(a).toMatchObject({ dynamic: 'mf', slurStart: true });
    expect(b).toMatchObject({ slurStop: true });
  });

  it('warns about dynamics it cannot represent instead of dropping them silently', () => {
    const xml = `<score-partwise version="3.1"><part-list><score-part id="P1"><part-name>V</part-name></score-part></part-list>
      <part id="P1"><measure number="1"><attributes><divisions>1</divisions></attributes>
      <direction><direction-type><dynamics><rfz/></dynamics></direction-type></direction>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note></measure></part></score-partwise>`;
    expect(parseMusicXml(xml, createSequentialIds()).warnings.map((w) => w.message)).toEqual(['Dynamic <rfz> is not imported yet']);
  });
});

describe('articulations and fermata', () => {
  const rangeA = { fromMeasure: 0, toMeasure: 0, staves: [{ part: 'S1', staff: 0 }] };

  it('parse, serialise and re-parse identically, in canonical order regardless of input order', () => {
    const [a, b] = events('!ferm !stacc !acc C5h !ten D5h');
    expect(a!.articulations).toEqual(['staccato', 'accent', 'fermata']);
    expect(b!.articulations).toEqual(['tenuto']);
    const printed = [a!, b!].map((e) => eventToText({ id: 'x', ...e })).join(' ');
    expect(printed).toBe('!stacc !acc !ferm C5h !ten D5h');
    expect(events(printed)).toEqual([a, b]);
  });

  it('diff sees a changed articulation, and they survive MusicXML round trip and render', () => {
    const doc = new ScoreDocument(empty());
    const first = applyNotation(doc.score, '#allegro 0.2\nm1\nS1: !stacc C5h !marc !ferm D5h', { nextId: createSequentialIds(100), range: rangeA });
    expect(first.errors).toEqual([]);
    doc.execute({ type: 'batch', commands: first.commands });
    const none = applyNotation(doc.score, '#allegro 0.2\nm1\nS1: !stacc C5h !marc !ferm D5h', { nextId: createSequentialIds(200), range: rangeA });
    expect(none.commands).toEqual([]);
    const changed = applyNotation(doc.score, '#allegro 0.2\nm1\nS1: !acc C5h !marc !ferm D5h', { nextId: createSequentialIds(200), range: rangeA });
    expect(changed.diff.changed).toHaveLength(1);

    const xml = writeMusicXml(doc.score);
    expect(xml).toContain('<articulations><staccato/></articulations>');
    expect(xml).toContain('<articulations><strong-accent/></articulations><fermata/>');
    const back = parseMusicXml(xml, createSequentialIds(1000));
    expect(back.warnings).toEqual([]);
    expect(back.score.measures[0]!.voices).toEqual(doc.score.measures[0]!.voices);
  });

  it('rejects a mark with nothing to attach to', () => {
    expect(parseNotation('#allegro 0.2\nm1\nS1: C5w !ferm').errors).toEqual(['m1 S1: a !mark at the end of the bar has no note to attach to']);
  });
});
