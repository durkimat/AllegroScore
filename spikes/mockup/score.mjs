// Generates an illustrative 8-part choir + piano MusicXML score (D major, 4/4, 8 bars) with lyrics.
// Not musically vetted: it exists to give the mockup realistic density. IDs are positional: m<bar>-<part>-<n>.
export const BARS = 8;
const PARTS = [
  { id: 'S1', name: 'Soprano 1', clef: ['G', 2], centre: 76 }, { id: 'S2', name: 'Soprano 2', clef: ['G', 2], centre: 71 },
  { id: 'A1', name: 'Alto 1', clef: ['G', 2], centre: 67 }, { id: 'A2', name: 'Alto 2', clef: ['G', 2], centre: 64 },
  { id: 'T1', name: 'Tenor 1', clef: ['G', 2, -1], centre: 60 }, { id: 'T2', name: 'Tenor 2', clef: ['G', 2, -1], centre: 55 },
  { id: 'B1', name: 'Bass 1', clef: ['F', 4], centre: 50 }, { id: 'B2', name: 'Bass 2', clef: ['F', 4], centre: 43 },
];
// Chords as pitch classes (D major: F#, C# sharp). Two chords per bar (half notes).
const D = 2, E = 4, Fs = 6, G = 7, A = 9, B = 11, Cs = 1;
const CHORDS = [
  [D, Fs, A], [G, B, D], [A, Cs, E], [D, Fs, A],
  [B, D, Fs], [E, G, B], [A, Cs, E], [A, Cs, G],
  [G, B, D], [D, Fs, A], [E, G, B], [A, Cs, E],
  [B, D, Fs], [G, B, D], [A, Cs, E], [D, Fs, A],
];
const SYL = ['Glo', 'ri', 'a', 'in', 'ex', 'cel', 'sis', 'De', 'o', 'Glo', 'ri', 'a', 'in', 'ex', 'cel', 'sis'];
const SYLLABIC = ['begin', 'middle', 'end', 'single', 'begin', 'middle', 'end', 'begin', 'end', 'begin', 'middle', 'end', 'single', 'begin', 'middle', 'end'];
const NAMES = { 0: ['C', 0], 1: ['C', 1], 2: ['D', 0], 4: ['E', 0], 6: ['F', 1], 7: ['G', 0], 9: ['A', 0], 11: ['B', 0] };

const nearest = (pc, centre, min) => {
  let best = null;
  for (let m = centre - 12; m <= centre + 12; m++) if (((m % 12) + 12) % 12 === pc && m >= min && (best === null || Math.abs(m - centre) < Math.abs(best - centre))) best = m;
  return best ?? min + ((pc - min) % 12 + 12) % 12;
};
const pitch = (m) => { const [step, alter] = NAMES[((m % 12) + 12) % 12]; return { step, alter, octave: Math.floor(m / 12) - 1, midi: m }; };

/** voicing[c][v] = midi for chord c, voice index v (0 = S1 .. 7 = B2), low voices first for ordering. */
export function voicing() {
  return CHORDS.map((chord) => {
    const out = new Array(8);
    let floor = 0;
    for (let v = 7; v >= 0; v--) {
      const pc = v === 7 ? chord[0] : chord[(7 - v) % 3];
      const m = nearest(pc, PARTS[v].centre, v === 7 ? 0 : floor);
      out[v] = m; floor = m;
    }
    return out;
  });
}

const xmlPitch = (p) => `<pitch><step>${p.step}</step>${p.alter ? `<alter>${p.alter}</alter>` : ''}<octave>${p.octave}</octave></pitch>`;
const lyric = (c) => `<lyric><syllabic>${SYLLABIC[c]}</syllabic><text>${SYL[c]}</text></lyric>`;

/**
 * overrides: { [partId]: { [bar]: [ {midi, dur(q=8,e=4), lyric?:bool} ... ] } } replaces that part's bar content.
 * only: array of part ids to include (for focus view); bars: [from, to] inclusive.
 */
export function buildXml({ overrides = {}, only = null, bars = [1, BARS] } = {}) {
  const v = voicing();
  const parts = PARTS.filter((p) => !only || only.includes(p.id));
  const typeOf = { 16: 'half', 8: 'quarter', 4: 'eighth' };
  let x = `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="3.1"><part-list>`;
  const choir = parts.filter((p) => p.id !== 'PNO');
  x += `<part-group type="start" number="1"><group-symbol>bracket</group-symbol></part-group>`;
  for (const p of choir) x += `<score-part id="${p.id}"><part-name>${p.name}</part-name><part-abbreviation>${p.id}</part-abbreviation></score-part>`;
  x += `<part-group type="stop" number="1"/>`;
  const withPiano = !only || only.includes('PNO');
  if (withPiano) x += `<score-part id="PNO"><part-name>Piano</part-name></score-part>`;
  x += `</part-list>`;
  const attrs = (clef, staves) => `<attributes><divisions>4</divisions><key><fifths>2</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time>${staves ? `<staves>${staves}</staves>` : ''}${staves
    ? `<clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>`
    : `<clef><sign>${clef[0]}</sign><line>${clef[1]}</line>${clef[2] ? `<clef-octave-change>${clef[2]}</clef-octave-change>` : ''}</clef>`}</attributes>`;
  for (let pi = 0; pi < PARTS.length; pi++) {
    const p = PARTS[pi];
    if (only && !only.includes(p.id)) continue;
    x += `<part id="${p.id}">`;
    for (let bar = bars[0]; bar <= bars[1]; bar++) {
      x += `<measure number="${bar}">`;
      if (bar === bars[0]) x += attrs(p.clef, 0);
      const ov = overrides[p.id]?.[bar];
      const events = ov ?? [0, 1].map((h) => ({ midi: v[(bar - 1) * 2 + h][pi], dur: 8 * 2, lyric: true }));
      events.forEach((e, n) => {
        const c = (bar - 1) * 2 + (ov ? 0 : n);
        x += `<note id="m${bar}-${p.id}-${n + 1}">${xmlPitch(pitch(e.midi))}<duration>${e.dur / 2}</duration><type>${typeOf[e.dur]}</type>${ov ? (e.syl !== undefined ? lyric(e.syl) : '') : lyric(c)}</note>`;
      });
      x += `</measure>`;
    }
    x += `</part>`;
  }
  if (withPiano) {
    x += `<part id="PNO">`;
    for (let bar = bars[0]; bar <= bars[1]; bar++) {
      x += `<measure number="${bar}">`;
      if (bar === bars[0]) x += attrs(null, 2);
      for (let h = 0; h < 2; h++) {
        const chord = CHORDS[(bar - 1) * 2 + h];
        [chord[2], chord[1], chord[0]].forEach((pc, k) => {
          const m = nearest(pc, 69 - k * 4, 60);
          x += `<note>${k ? '<chord/>' : ''}${xmlPitch(pitch(m))}<duration>8</duration><type>half</type><staff>1</staff></note>`;
        });
      }
      x += `<backup><duration>16</duration></backup>`;
      for (let h = 0; h < 2; h++) {
        const chord = CHORDS[(bar - 1) * 2 + h];
        [chord[0], chord[0]].forEach((pc, k) => {
          const m = nearest(pc, k ? 43 : 55, 36);
          x += `<note>${k ? '<chord/>' : ''}${xmlPitch(pitch(m))}<duration>8</duration><type>half</type><staff>2</staff></note>`;
        });
      }
      x += `</measure>`;
    }
    x += `</part>`;
  }
  return x + `</score-partwise>`;
}
export { PARTS, pitch };
