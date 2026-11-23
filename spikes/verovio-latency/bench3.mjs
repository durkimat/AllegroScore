// Spike part 3: can we keep edits fast on big scores by laying out only a window of measures?
import createVerovioModule from 'verovio/wasm';
import { VerovioToolkit } from 'verovio/esm';
const STEPS = ['C','D','E','F','G','A','B'];
function score(parts, measures) {
  let s = 1, r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  let x = `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="3.1"><part-list>`;
  for (let p = 1; p <= parts; p++) x += `<score-part id="P${p}"><part-name>P${p}</part-name></score-part>`;
  x += `</part-list>`;
  for (let p = 1; p <= parts; p++) {
    x += `<part id="P${p}">`;
    for (let m = 1; m <= measures; m++) {
      x += `<measure number="${m}">`;
      if (m === 1) x += `<attributes><divisions>2</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>`;
      for (let n = 0; n < 8; n++) x += `<note id="n-${p}-${m}-${n}"><pitch><step>${STEPS[Math.floor(r()*7)]}</step><octave>4</octave></pitch><duration>1</duration><type>eighth</type></note>`;
      x += `</measure>`;
    }
    x += `</part>`;
  }
  return x + `</score-partwise>`;
}
const M = await createVerovioModule();
const tk = new VerovioToolkit(M);
tk.setOptions({ pageWidth: 2100, pageHeight: 2970, scale: 40 });
const t = (f) => { const t0 = performance.now(); const v = f(); return [performance.now() - t0, v]; };

for (const [parts, measures] of [[4, 200], [12, 100]]) {
  const xml = score(parts, measures);
  const [tFull] = t(() => { tk.loadData(xml); return tk.renderToSVG(1); });
  // Window of 8 measures around a cursor at measure 50; select() re-lays out only that range.
  const runs = [];
  for (let i = 0; i < 5; i++) {
    const [ms] = t(() => { tk.loadData(xml); tk.select({ measureRange: '46-53' }); tk.redoLayout(); return tk.renderToSVG(1); });
    runs.push(ms);
  }
  const [msSel, svg] = t(() => { tk.select({ measureRange: '46-53' }); tk.redoLayout(); return tk.renderToSVG(1); });
  const hasId = svg.includes('n-1-50-0');
  console.log(`${parts}x${measures}: full load+render ${tFull.toFixed(0)} ms | load+select(8 meas)+render: ${runs.map(v=>v.toFixed(0)).join(' ')} ms | select+redo+render only (already loaded): ${msSel.toFixed(0)} ms | window svg ${(svg.length/1024).toFixed(0)}KB, contains measure 50 note id: ${hasId}`);
}
