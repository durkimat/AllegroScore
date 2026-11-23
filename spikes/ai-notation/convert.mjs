// Spike: parse the draft notation (v0.1), emit MusicXML, render with Verovio, compare sizes.
// Run: node convert.mjs [file]   (throwaway code: the real parser will live in packages/core)
import { readFileSync } from 'node:fs';
import createVerovioModule from 'verovio/wasm';
import { VerovioToolkit } from 'verovio/esm';

const DUR = { w: [32, 'whole'], h: [16, 'half'], q: [8, 'quarter'], e: [4, 'eighth'], s: [2, '16th'], t: [1, '32nd'] };
const FIFTHS = { C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, F: -1, Bb: -2, Eb: -3, Ab: -4 };
const MINOR_OFFSET = -3; // A minor = C major, etc. (relative major's fifths)
const NOTE_RE = /^([A-G])(##|bb|#|b|n)?(\d)(w|h|q|e|s|t)(\.{0,2})(~?)$/;

export function parse(text) {
  const errors = [];
  const score = { key: 'C major', time: [4, 4], parts: [], measures: [] };
  let cur = null;
  text.split('\n').forEach((raw, i) => {
    const line = raw.replace(/\/\/.*$/, '').trim();
    if (!line || line.startsWith('#')) return;
    const at = `line ${i + 1}`;
    let m;
    if ((m = line.match(/^key:\s*(.+)$/))) score.key = m[1];
    else if ((m = line.match(/^time:\s*(\d+)\/(\d+)$/))) score.time = [+m[1], +m[2]];
    else if (line.startsWith('tempo:')) score.tempo = line.slice(6).trim();
    else if ((m = line.match(/^parts:\s*(.+)$/))) score.parts = m[1].split(/\s+/).map((p) => { const [id, clef] = p.split('='); return { id, clef }; });
    else if ((m = line.match(/^m(\d+)$/))) { cur = { number: +m[1], voices: {} }; score.measures.push(cur); }
    else if ((m = line.match(/^([A-Za-z]+)(?:\.(\d))?:\s*(.*)$/))) {
      if (!cur) { errors.push(`${at}: voice line before any measure`); return; }
      if (!score.parts.some((p) => p.id === m[1])) { errors.push(`m${cur.number}: unknown part '${m[1]}'`); return; }
      cur.voices[m[1]] = parseEvents(m[3], `m${cur.number} ${m[1]}`, errors);
    } else errors.push(`${at}: cannot parse '${line}'`);
  });
  // Duration check per voice per measure.
  const expected = score.time[0] * (32 / score.time[1]);
  for (const me of score.measures) for (const p of score.parts) {
    const ev = me.voices[p.id];
    if (!ev) { errors.push(`m${me.number} ${p.id}: voice missing`); continue; }
    const sum = ev.filter((e) => e.kind !== 'dyn').reduce((a, e) => a + e.dur, 0);
    if (sum !== expected) errors.push(`m${me.number} ${p.id}: duration ${sum / 8} beats (quarter=1), expected ${expected / 8}`);
  }
  return { score, errors };
}

function parseEvents(src, where, errors) {
  const events = [];
  const re = /\[([^\]]+)\](w|h|q|e|s|t)(\.{0,2})(~?)|\S+/g;
  let m;
  while ((m = re.exec(src))) {
    let tok = m[0];
    if (m[1] !== undefined) { // chord
      const pitches = m[1].trim().split(/\s+/).map((p) => parsePitch(p, where, errors));
      const [base, name] = DUR[m[2]];
      events.push({ kind: 'chord', pitches, dur: dotted(base, m[3]), name, dots: m[3].length, tie: m[4] === '~' });
      continue;
    }
    if (tok.startsWith('!')) { events.push({ kind: 'dyn', value: tok.slice(1), dur: 0 }); continue; }
    let slurStart = false, slurEnd = false;
    if (tok.startsWith('(')) { slurStart = true; tok = tok.slice(1); }
    if (tok.endsWith(')')) { slurEnd = true; tok = tok.slice(0, -1); }
    const r = tok.match(/^R(w|h|q|e|s|t)(\.{0,2})$/);
    if (r) { events.push({ kind: 'rest', dur: dotted(DUR[r[1]][0], r[2]), name: DUR[r[1]][1], dots: r[2].length }); continue; }
    const n = tok.match(NOTE_RE);
    if (!n) { errors.push(`${where}: bad token '${tok}'`); continue; }
    events.push({
      kind: 'chord', pitches: [{ step: n[1], acc: n[2] ?? '', oct: +n[3] }],
      dur: dotted(DUR[n[4]][0], n[5]), name: DUR[n[4]][1], dots: n[5].length, tie: n[6] === '~', slurStart, slurEnd,
    });
  }
  return events;
}
function parsePitch(p, where, errors) {
  const n = p.match(/^([A-G])(##|bb|#|b|n)?(\d)$/);
  if (!n) { errors.push(`${where}: bad chord pitch '${p}'`); return { step: 'C', acc: '', oct: 4 }; }
  return { step: n[1], acc: n[2] ?? '', oct: +n[3] };
}
const dotted = (base, dots) => (dots === '' ? base : dots === '.' ? base * 1.5 : base * 1.75);

const ALTER = { '#': 1, '##': 2, b: -1, bb: -2, n: 0, '': null };
const CLEF = { treble: ['G', 2, ''], bass: ['F', 4, ''], treble8vb: ['G', 2, '<clef-octave-change>-1</clef-octave-change>'] };

export function toMusicXml(score) {
  const [tonic, mode] = score.key.split(' ');
  const fifths = (FIFTHS[tonic] ?? 0) + (mode === 'minor' ? MINOR_OFFSET : 0);
  let x = `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="3.1"><part-list>`;
  for (const p of score.parts) x += `<score-part id="${p.id}"><part-name>${p.id}</part-name></score-part>`;
  x += `</part-list>`;
  for (const p of score.parts) {
    x += `<part id="${p.id}">`;
    const tiePending = new Set();
    for (const me of score.measures) {
      x += `<measure number="${me.number}">`;
      if (me === score.measures[0]) {
        const [sign, line, extra] = CLEF[p.clef];
        x += `<attributes><divisions>8</divisions><key><fifths>${fifths}</fifths></key><time><beats>${score.time[0]}</beats><beat-type>${score.time[1]}</beat-type></time><clef><sign>${sign}</sign><line>${line}</line>${extra}</clef></attributes>`;
      }
      let idx = 0;
      for (const ev of me.voices[p.id]) {
        if (ev.kind === 'dyn') { x += `<direction placement="below"><direction-type><dynamics><${ev.value}/></dynamics></direction-type></direction>`; continue; }
        idx++;
        const id = `m${me.number}-${p.id}-${idx}`;
        const dots = '<dot/>'.repeat(ev.dots);
        if (ev.kind === 'rest') { x += `<note id="${id}"><rest/><duration>${ev.dur}</duration><type>${ev.name}</type>${dots}</note>`; continue; }
        ev.pitches.forEach((pt, k) => {
          const key = `${pt.step}${pt.acc}${pt.oct}`;
          const stop = tiePending.has(key);
          const alter = ALTER[pt.acc];
          const notations = [];
          if (stop) notations.push('<tied type="stop"/>');
          if (ev.tie) notations.push('<tied type="start"/>');
          if (k === 0 && ev.slurStart) notations.push('<slur type="start" number="1"/>');
          if (k === 0 && ev.slurEnd) notations.push('<slur type="stop" number="1"/>');
          x += `<note id="${id}${k ? '-' + k : ''}">${k ? '<chord/>' : ''}<pitch><step>${pt.step}</step>${alter !== null ? `<alter>${alter}</alter>` : ''}<octave>${pt.oct}</octave></pitch><duration>${ev.dur}</duration>${stop ? '<tie type="stop"/>' : ''}${ev.tie ? '<tie type="start"/>' : ''}<type>${ev.name}</type>${dots}${notations.length ? `<notations>${notations.join('')}</notations>` : ''}</note>`;
          if (ev.tie) tiePending.add(key); else tiePending.delete(key);
        });
      }
      x += `</measure>`;
    }
    x += `</part>`;
  }
  return x + `</score-partwise>`;
}

// ---- main ----
const file = process.argv[2] ?? new URL('./example.score', import.meta.url);
const text = readFileSync(file, 'utf8');
const { score, errors } = parse(text);
if (errors.length) { console.log('PARSE ERRORS:\n' + errors.join('\n')); process.exitCode = 1; }
else {
  const xml = toMusicXml(score);
  const noteCount = [...xml.matchAll(/<note /g)].length;
  const M = await createVerovioModule();
  const tk = new VerovioToolkit(M);
  tk.setOptions({ pageWidth: 2100, pageHeight: 2970, scale: 40 });
  const ok = tk.loadData(xml);
  const svg = ok ? tk.renderToSVG(1) : '';
  const svgNotes = [...svg.matchAll(/<g id="([^"]+)" class="note"/g)].map((m) => m[1]);
  console.log(`parsed OK: ${score.measures.length} measures x ${score.parts.length} parts`);
  console.log(`notation:  ${text.length} chars (${text.replace(/\/\/.*$/gm, '').trim().length} without comments)`);
  console.log(`MusicXML:  ${xml.length} chars  -> ${(xml.length / text.replace(/\/\/.*$/gm, '').trim().length).toFixed(1)}x larger`);
  console.log(`Verovio loadData: ${ok}; <note> in xml: ${noteCount}; note groups in SVG: ${svgNotes.length}`);
  console.log(`IDs preserved (sample): ${svgNotes.slice(0, 4).join(', ')}`);
}
