// Builds the one-part pilot melodies from fetched sources (never typed from memory) and checks them.
//   node tools/make-pilot-starts.mjs <folder with greensleeves.ly/.mid, ode.ly/.mid, Habanera_(aria).wiki, gb/csv/chants.csv>
// Sources and licences: benchmarks/pilot-2026-11/README.md.
import { readFileSync, writeFileSync } from 'node:fs';

const dir = process.argv[2];
if (!dir) throw new Error('usage: node tools/make-pilot-starts.mjs <source folder>');
const OUT = 'benchmarks/pilot-2026-11/starts';
const DIV = 24; // divisions per quarter note: divisible by 3 (triplets) and 8 (sixteenths)
const STEPS = ['c', 'd', 'e', 'f', 'g', 'a', 'b'];
const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midiOf = (n) => 12 * (n.octave + 1) + SEMI[n.step] + n.alter;
const name = (n) => (n.step ? `${n.step}${{ 1: '#', '-1': 'b', 0: '' }[n.alter]}${n.octave}` : 'rest');

/** The small part of LilyPond these melodies use: notes, rests, durations that carry over, dots, \times 2/3 groups, and absolute or relative octaves. */
function lilyNotes(source, { relativeTo, shift = 0 } = {}) {
  const notes = [];
  let value = 4;
  let dots = 0;
  let prev = relativeTo;
  let triplet = 0;
  const tokens = source.replace(/\\times\s+2\/3\s*\{/g, ' T{ ').replace(/\\(key\s+\S+\s+\\\w+|time\s+\S+|partial\s+\d+|autoBeamOff|tupletUp|bar\s+"[^"]*"|voiceOne|accidentalStyle\s+\S+)/g, ' ')
    .replace(/[()[\]~]/g, ' ').replace(/\|/g, ' ').replace(/([{}])/g, ' $1 ').replace(/T \{/g, 'T{').split(/\s+/).filter(Boolean);
  for (const t of tokens) {
    if (t === 'T{') { triplet = 1; continue; }
    if (t === '}') { triplet = 0; continue; }
    if (t === '{') continue;
    const m = /^([a-grsR])(is|es)?([',]*)(\d+)?(\.*)$/.exec(t);
    if (!m) throw new Error(`unreadable token ${t}`);
    const [, letter, acc, marks, dur, dot] = m;
    if (dur) { value = Number(dur); dots = dot.length; } else if (dot) dots = dot.length;
    const ticks = ((DIV * 4) / value) * (dots ? 1.5 : 1) * (triplet ? 2 / 3 : 1);
    const base = { ticks, value, dots, triplet: Boolean(triplet) };
    if ('rsR'.includes(letter)) { notes.push(base); continue; }
    const up = (marks.match(/'/g) ?? []).length - (marks.match(/,/g) ?? []).length;
    const i = STEPS.indexOf(letter);
    let octave;
    if (relativeTo) {
      // relative mode: the octave nearest the previous note (within a fourth), then any ' or , marks
      const options = [prev.octave - 1, prev.octave, prev.octave + 1];
      octave = options.find((o) => Math.abs(o * 7 + i - (prev.octave * 7 + STEPS.indexOf(prev.step.toLowerCase()))) <= 3) + up;
    } else octave = 3 + up; // absolute mode: c is C3, c' is middle C
    const n = { ...base, step: letter.toUpperCase(), alter: acc === 'is' ? 1 : acc === 'es' ? -1 : 0, octave };
    prev = n;
    notes.push({ ...n, octave: octave + shift });
  }
  return notes;
}

/** Every note start in a MIDI file (time in quarter notes, note number): used to check the conversions against Mutopia's own MIDI. */
function midiOnsets(buf) {
  let p = 14;
  const onsets = [];
  const division = buf.readUInt16BE(12);
  while (p < buf.length) {
    const len = buf.readUInt32BE(p + 4);
    let q = p + 8;
    const end = q + len;
    let time = 0;
    let status = 0;
    const vlq = () => { let v = 0; let b; do { b = buf[q++]; v = (v << 7) | (b & 127); } while (b & 128); return v; };
    while (q < end) {
      time += vlq();
      if (buf[q] & 128) status = buf[q++];
      if (status === 255) { q++; const l = vlq(); q += l; }
      else if (status === 240 || status === 247) { const l = vlq(); q += l; }
      else {
        const kind = status & 240;
        const a = buf[q++];
        const b = kind === 192 || kind === 208 ? 0 : buf[q++];
        if (kind === 144 && b > 0) onsets.push({ t: time / division, n: a });
      }
    }
    p = end;
  }
  return onsets;
}

/** Note numbers of the highest-sounding line, in order of onset. */
function midiTopLine(buf) {
  const at = new Map();
  for (const o of midiOnsets(buf)) at.set(o.t, Math.max(at.get(o.t) ?? 0, o.n));
  return [...at].sort((a, b) => a[0] - b[0]);
}

function checkAgainstMidi(label, notes, file) {
  const top = midiTopLine(readFileSync(`${dir}/${file}`));
  let t = 0;
  let checked = 0;
  const wrong = [];
  for (const n of notes) {
    if (n.step) {
      // find the MIDI onset at the same time (in quarter notes); every note of the melody must be the top note there
      const hit = top.find(([when]) => Math.abs(when - t) < 0.02);
      if (!hit || hit[1] !== midiOf(n)) wrong.push(`${name(n)} at beat ${t}: MIDI has ${hit ? hit[1] : 'nothing'}`);
      checked++;
    }
    t += n.ticks / DIV;
  }
  if (wrong.length) throw new Error(`${label}: ${wrong.length} of ${checked} notes disagree with the MIDI file:\n${wrong.slice(0, 8).join('\n')}`);
  console.log(`${label}: ${checked} notes agree with ${file} in pitch and timing`);
}

const TYPE = { 1: 'whole', 2: 'half', 4: 'quarter', 8: 'eighth', 16: '16th' };
const CLEFS = { Soprano: '<sign>G</sign><line>2</line>', Alto: '<sign>G</sign><line>2</line>', Tenor: '<sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change>', Bass: '<sign>F</sign><line>4</line>' };
function write(file, { title, notes, voices, fifths, mode, beats, beatType, pickup = 0, dir: outDir = OUT }) {
  const parts = (voices ?? [['Soprano', notes]]).map(([voiceName, line], index) => ({ voiceName, id: `P${index + 1}`, body: partBody(file, line, voiceName, { fifths, mode, beats, beatType, pickup }) }));
  writeFileSync(`${outDir}/${file}.musicxml`, `<?xml version="1.0" encoding="UTF-8"?>\n<score-partwise version="3.1"><work><work-title>${title}</work-title></work><part-list>${parts.map((q) => `<score-part id="${q.id}"><part-name>${q.voiceName}</part-name></score-part>`).join('')}</part-list>\n${parts.map((q) => `<part id="${q.id}">\n${q.body}\n</part>`).join('\n')}\n</score-partwise>\n`);
  if (!voices) writeFileSync(`${outDir}/${file}.notes.txt`, notes.map((n) => name(n)).join(' ') + '\n');
  console.log(`${file}: ${parts.length} part(s)`);
}

function partBody(file, notes, voiceName, { fifths, mode, beats, beatType, pickup }) {
  const barTicks = (DIV * 4 * beats) / beatType;
  const bars = [[]];
  let room = pickup || barTicks;
  for (const n of notes) {
    if (room <= 0.001) { bars.push([]); room = barTicks; }
    if (n.ticks > room + 0.001) throw new Error(`${file}: a note crosses a barline in bar ${bars.length}`);
    bars.at(-1).push(n);
    room -= n.ticks;
  }
  const xmlNote = (n, i, bar) => {
    const first = n.triplet && !bar[i - 1]?.triplet;
    const run = (() => { let sum = 0; let k = i; while (k >= 0 && bar[k].triplet) sum += bar[k--].ticks; return sum; })();
    const closes = n.triplet && (!bar[i + 1]?.triplet || run % (DIV / 2) === 0);
    const tuplet = n.triplet ? `<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>` : '';
    const notation = first || closes ? `<notations>${first ? '<tuplet type="start"/>' : ''}${closes ? '<tuplet type="stop"/>' : ''}</notations>` : '';
    const pitch = n.step ? `<pitch><step>${n.step}</step>${n.alter ? `<alter>${n.alter}</alter>` : ''}<octave>${n.octave}</octave></pitch>` : '<rest/>';
    return `<note>${pitch}<duration>${Math.round(n.ticks)}</duration><voice>1</voice><type>${TYPE[n.value]}</type>${'<dot/>'.repeat(n.dots)}${tuplet}${notation}</note>`;
  };
  return bars.map((bar, b) => `<measure number="${pickup ? b : b + 1}"${pickup && b === 0 ? ' implicit="yes"' : ''}>${b === 0 ? `<attributes><divisions>${DIV}</divisions><key><fifths>${fifths}</fifths><mode>${mode}</mode></key><time><beats>${beats}</beats><beat-type>${beatType}</beat-type></time><clef>${CLEFS[voiceName]}</clef></attributes>` : ''}${bar.map(xmlNote).join('')}</measure>`).join('\n');
}

// Greensleeves: the soprano of Mutopia's public-domain hymn setting
const green = lilyNotes(/Soprano = \{[^{]*\{ \\key g \\major (.*?)\\bar/s.exec(readFileSync(`${dir}/greensleeves.ly`, 'utf8'))[1].replace(/\}\s*$/, ''));
checkAgainstMidi('Greensleeves', green, 'greensleeves.mid');
// the final "s8" only fills out the last bar against the pick-up
write('greensleeves-melody', { title: 'Greensleeves, melody', notes: green.slice(0, -1), fifths: 1, mode: 'minor', beats: 6, beatType: 8, pickup: DIV / 2 });

// The whole four-part hymn setting, used as a comparison piece in the pilot (a human arrangement, not a starting point). Each voice is checked against the MIDI file:
// at each note's time the file must be sounding that pitch in some track.
{
  const ly = readFileSync(`${dir}/greensleeves.ly`, 'utf8');
  const sounding = midiOnsets(readFileSync(`${dir}/greensleeves.mid`));
  const voices = ['Soprano', 'Alto', 'Tenor', 'Bass'].map((voice) => {
    const line = new RegExp(`${voice} = \\{.*?\\\\key g \\\\major (.*?)\\\\bar`, 's').exec(ly)[1].replace(/\}\s*$/, '');
    const notes = lilyNotes(line);
    let t = 0;
    const missing = [];
    for (const n of notes) {
      if (n.step && !sounding.some((o) => Math.abs(o.t - t) < 0.02 && o.n === midiOf(n))) missing.push(`${name(n)} at beat ${t}`);
      t += n.ticks / DIV;
    }
    if (missing.length) console.log(`  ${voice}: ${missing.length} notes not found as new notes in the MIDI file: ${missing.slice(0, 6).join(', ')}`);
    else console.log(`  ${voice}: every note agrees with the MIDI file`);
    // the closing spacer rest only fills the last bar against the pick-up
    return [voice, notes.slice(0, -1)];
  });
  write('greensleeves-hymn-satb', { title: 'Greensleeves, hymn setting', voices, fifths: 1, mode: 'minor', beats: 6, beatType: 8, pickup: DIV / 2, dir: 'benchmarks/pilot-2026-11/anchors' });
}

// Ode to Joy: the soprano of Mutopia's public-domain hymn setting (written an octave low inside \transpose c c')
const ode = lilyNotes(/sop =\s+\\transpose c c'\{\s*\\voiceOne(.*?)\n\}/s.exec(readFileSync(`${dir}/ode.ly`, 'utf8'))[1].replace(/\\bar "\|\|"/g, ' '), { shift: 1 });
checkAgainstMidi('Ode to Joy', ode, 'ode.mid');
write('ode-to-joy-melody', { title: 'Beethoven: Ode to Joy, melody', notes: ode, fifths: 1, mode: 'major', beats: 4, beatType: 4 });

// Habanera: the sung opening in Wikipedia's score block (the three bars of rest before the voice enters are left out)
const wiki = readFileSync(`${dir}/Habanera_(aria).wiki`, 'utf8');
const hab = lilyNotes(/R2 R2 R2 \\relative d'' \{ \\autoBeamOff(.*?)\n\s*\}\s*\n\s*\}/s.exec(wiki)[1], { relativeTo: { step: 'D', octave: 5 } });
write('habanera-melody', { title: 'Bizet: Habanera (Carmen), opening of the voice line', notes: [...hab, { ticks: DIV * 1.5, value: 4, dots: 1 }], fifths: -1, mode: 'minor', beats: 2, beatType: 4 });

// Dies irae: the first verse from GregoBase (CC0). Chant has no metre: here every note is a quarter and each phrase's last note is held to fill whole bars of 4/4 (our choice, not the chant's).
const csv = readFileSync(`${dir}/gb/csv/chants.csv`, 'utf8');
const row = csv.slice(csv.search(/^"?1198"?,/m));
const gabc = row.slice(row.indexOf('(c4)'), row.indexOf('(::)'));
const phrases = gabc.slice(4).split('(;)').map((ph) => [...ph.matchAll(/\(([^)]*)\)/g)].flatMap((m) => [...m[1].replace(/\[[^\]]*\]/g, '').replace(/[^a-m]/g, '')]));
const chant = [];
for (const ph of phrases) {
  ph.forEach((letter, i) => {
    // with a C clef on the top line ("c4"), the letter j is C; A and B sit below middle C's D
    const step = 'CDEFGAB'[(((letter.charCodeAt(0) - 106) % 7) + 7) % 7];
    const quarters = i === ph.length - 1 ? 4 - ((ph.length - 1) % 4) : 1;
    chant.push({ ticks: DIV * quarters, value: { 1: 4, 2: 2, 3: 2, 4: 1 }[quarters], dots: quarters === 3 ? 1 : 0, step, alter: 0, octave: step === 'A' || step === 'B' ? 3 : 4 });
  });
}
write('dies-irae-melody', { title: 'Dies irae (plainchant), first verse', notes: chant, fifths: 0, mode: 'minor', beats: 4, beatType: 4 });
