// Spike part 2: stable IDs from MusicXML, and incremental edit + redoLayout latency.
import createVerovioModule from 'verovio/wasm';
import { VerovioToolkit } from 'verovio/esm';

const STEPS = ['C','D','E','F','G','A','B'];
function score(parts, measures, withIds) {
  let s = 1, r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  let x = `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="3.1"><part-list>`;
  for (let p = 1; p <= parts; p++) x += `<score-part id="P${p}"><part-name>P${p}</part-name></score-part>`;
  x += `</part-list>`;
  for (let p = 1; p <= parts; p++) {
    x += `<part id="P${p}">`;
    for (let m = 1; m <= measures; m++) {
      x += `<measure number="${m}">`;
      if (m === 1) x += `<attributes><divisions>2</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>`;
      for (let n = 0; n < 8; n++) {
        const id = withIds ? ` id="n-${p}-${m}-${n}"` : '';
        x += `<note${id}><pitch><step>${STEPS[Math.floor(r()*7)]}</step><octave>4</octave></pitch><duration>1</duration><type>eighth</type></note>`;
      }
      x += `</measure>`;
    }
    x += `</part>`;
  }
  return x + `</score-partwise>`;
}
const M = await createVerovioModule();
const tk = new VerovioToolkit(M);
tk.setOptions({ pageWidth: 2100, pageHeight: 2970, scale: 40 });

// 1) Are ids stable / preserved?
tk.loadData(score(1, 4, false));
const a = tk.renderToSVG(1).match(/<g id="([^"]+)" class="note"/)[1];
tk.loadData(score(1, 4, false));
const b = tk.renderToSVG(1).match(/<g id="([^"]+)" class="note"/)[1];
console.log('no ids in XML  -> first note id across two loads:', a, b, a === b ? '(stable)' : '(UNSTABLE)');
tk.loadData(score(1, 4, true));
const c = tk.renderToSVG(1).match(/<g id="([^"]+)" class="note"/)[1];
console.log('ids in XML     -> first note id:', c);

// 2) Incremental edit through Verovio's MEI edit API + redoLayout.
for (const [parts, measures] of [[4, 64], [4, 200], [12, 100]]) {
  tk.loadData(score(parts, measures, true));
  tk.renderToSVG(1);
  const mei = tk.getMEI({ removeIds: false });
  tk.loadData(mei);                         // now an MEI-backed doc
  const ids = [...tk.renderToSVG(1).matchAll(/<g id="([^"]+)" class="note"/g)].map(m => m[1]);
  const target = ids[5];
  const times = [];
  for (let i = 0; i < 5; i++) {
    const t0 = performance.now();
    const ok = tk.edit({ action: 'set', param: { elementId: target, attribute: 'accid', value: i % 2 ? 's' : 'f' } });
    tk.redoLayout();
    tk.renderToSVG(1);
    times.push(performance.now() - t0);
    if (!ok && i === 0) console.log('  edit returned false');
  }
  console.log(`${parts}x${measures}: edit+redoLayout+render p1 (ms):`, times.map(v => v.toFixed(0)).join(' '));
}
