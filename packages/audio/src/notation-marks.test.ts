import { describe, expect, it } from 'vitest';
import { applyCommand, applyNotation, createScoreFromTemplate, createSequentialIds, octaveLineAt, parseMusicXml, setBeam, setStem, toMidi, toggleCue, toggleGlissando, toggleOttava, validateScore, writeMusicXml } from '@allegroscore/core';
import type { Command, Score } from '@allegroscore/core';
import { buildPlayback } from './playback';

function tune(): { s: Score; ids: string[] } {
  let s = createScoreFromTemplate('melody', { title: 'N', bars: 2, time: { beats: 4, beatType: 4 }, key: { fifths: 0, mode: 'major' }, tempoBpm: 120 }, createSequentialIds());
  const part = s.parts[0]!.id;
  const r = applyNotation(s, `#allegro 0.2\nm1\n${part}: C5e D5e E5e F5e G5h\nm2\n${part}: A5h B5h`, { nextId: createSequentialIds(50), range: { fromMeasure: 0, toMeasure: 1, staves: [{ part, staff: 0 }] } });
  s = applyCommand(s, { type: 'batch', commands: r.commands });
  return { s, ids: s.measures.flatMap((m) => Object.values(m.voices).flat()).map((e) => e.id) };
}
const run = (s: Score, ...cmds: ((x: Score) => Command)[]) => cmds.reduce((x, c) => applyCommand(x, c(x)), s);
const events = (s: Score) => s.measures.flatMap((m) => Object.values(m.voices).flat());

describe('stems, beams, cue notes, glissando and octave lines', () => {
  it('are written to MusicXML and read back from our own files', () => {
    const { s, ids } = tune();
    const marked = run(s, (x) => setStem(x, ids[0]!, 'down'), (x) => setBeam(x, ids[2]!, 'break'), (x) => toggleCue(x, ids[3]!), (x) => toggleGlissando(x, ids[4]!), (x) => toggleOttava(x, ids[5]!, ids[6]!, '8va'));
    expect(validateScore(marked)).toEqual([]);
    const xml = writeMusicXml(marked, { extended: true });
    expect(xml).toContain('<stem>down</stem>');
    expect(xml).toContain('<type size="cue">');
    expect(xml).toContain('<glissando type="start"');
    expect(xml).toContain('<glissando type="stop"');
    expect(xml).toContain('<octave-shift type="down" size="8"/>');
    expect(xml).toContain('<octave-shift type="stop" size="8"/>');
    const back = parseMusicXml(xml, createSequentialIds(900));
    expect(back.warnings).toEqual([]);
    const pick = (x: Score) => events(x).map((e) => [e.stem, e.beam, e.cue, e.gliss, e.ottava, e.ottavaStop, e.pitches.map(toMidi).join()]);
    expect(pick(back.score)).toEqual(pick(marked));
  });
  it('a beam break ends the group, and no-beam gives a flag', () => {
    const { s, ids } = tune();
    const beams = (x: Score) => (writeMusicXml(x).match(/<beam number="1">[^<]+<\/beam>/g) ?? []).map((b) => b.replace(/<[^>]+>/g, ''));
    expect(beams(s)).toEqual(['begin', 'end', 'begin', 'end']);
    expect(beams(run(s, (x) => setBeam(x, ids[1]!, 'break')))).toEqual(['begin', 'end']); // D on its own start: C alone has no beam
    expect(beams(run(s, (x) => setBeam(x, ids[2]!, 'none')))).toEqual(['begin', 'end']);
  });
  it('plays a glissando as a chromatic run into the next note, and leaves cue notes silent', () => {
    const { s, ids } = tune();
    const plain = buildPlayback(s).notes;
    const slid = buildPlayback(run(s, (x) => toggleGlissando(x, ids[4]!))).notes;
    expect(slid.filter((n) => n.eventId === ids[4]).map((n) => n.midi)).toEqual([79, 80]); // G5 to A5: one step between
    expect(slid.length).toBe(plain.length + 1);
    expect(buildPlayback(run(s, (x) => toggleCue(x, ids[0]!))).notes.length).toBe(plain.length - 1);
  });
  it('knows which positions lie under an octave line, and takes the line off again', () => {
    const { s, ids } = tune();
    const part = s.parts[0]!.id;
    const lined = run(s, (x) => toggleOttava(x, ids[4]!, ids[5]!, '8va'));
    expect([octaveLineAt(lined, part, 0, 0, 0), octaveLineAt(lined, part, 0, 0, 1920), octaveLineAt(lined, part, 0, 1, 0), octaveLineAt(lined, part, 0, 1, 1920)]).toEqual([0, 1, 1, 0]);
    expect(events(run(lined, (x) => toggleOttava(x, ids[4]!, ids[4]!, '8va'))).some((e) => e.ottava || e.ottavaStop)).toBe(false);
    expect(octaveLineAt(run(s, (x) => toggleOttava(x, ids[0]!, ids[0]!, '8vb')), part, 0, 0, 0)).toBe(-1);
  });
});
