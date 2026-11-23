// Spike: how fast is Verovio (WASM) at load + layout + SVG, and can we map SVG elements back to notes?
// Run: node bench.mjs
import createVerovioModule from 'verovio/wasm';
import { VerovioToolkit } from 'verovio/esm';

const STEPS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

// Deterministic pseudo-random so runs are comparable.
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

/** Synthetic MusicXML: `parts` parts x `measures` measures of 4/4, eighth notes (8 per measure). */
function makeScore(parts, measures, { alter = null } = {}) {
  const r = rng(42);
  let x = `<?xml version="1.0" encoding="UTF-8"?>\n<score-partwise version="3.1"><part-list>`;
  for (let p = 1; p <= parts; p++) x += `<score-part id="P${p}"><part-name>Part ${p}</part-name></score-part>`;
  x += `</part-list>`;
  for (let p = 1; p <= parts; p++) {
    x += `<part id="P${p}">`;
    for (let m = 1; m <= measures; m++) {
      x += `<measure number="${m}">`;
      if (m === 1) x += `<attributes><divisions>2</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>`;
      for (let n = 0; n < 8; n++) {
        const step = STEPS[Math.floor(r() * 7)];
        const octave = 4 + (p % 2);
        let a = '';
        if (alter && alter.part === p && alter.measure === m && alter.note === n) a = '<alter>1</alter>';
        x += `<note><pitch><step>${step}</step>${a}<octave>${octave}</octave></pitch><duration>1</duration><type>eighth</type></note>`;
      }
      x += `</measure>`;
    }
    x += `</part>`;
  }
  return x + `</score-partwise>`;
}

const ms = (t0) => (performance.now() - t0).toFixed(1).padStart(8) + ' ms';

const VerovioModule = await createVerovioModule();
const tk = new VerovioToolkit(VerovioModule);
console.log('Verovio', tk.getVersion());

for (const [parts, measures] of [[1, 32], [4, 64], [4, 200], [12, 100]]) {
  const xml = makeScore(parts, measures);
  tk.setOptions({ pageWidth: 2100, pageHeight: 2970, scale: 40, adjustPageHeight: false, svgViewBox: true });

  let t = performance.now();
  tk.loadData(xml);
  const tLoad = ms(t);
  const pages = tk.getPageCount();

  t = performance.now();
  const svg = tk.renderToSVG(1);
  const tRender1 = ms(t);

  // "Edit" = change one note's accidental, then reload + render page 1 (worst-case naive path).
  const edited = makeScore(parts, measures, { alter: { part: 1, measure: 3, note: 2 } });
  t = performance.now();
  tk.loadData(edited);
  tk.renderToSVG(1);
  const tEdit = ms(t);

  const noteIds = [...svg.matchAll(/class="note"[^>]*id="([^"]+)"|id="([^"]+)"[^>]*class="note"/g)].length;
  console.log(
    `${String(parts).padStart(2)} parts x ${String(measures).padStart(3)} measures | ${pages} pages |`,
    `load${tLoad} | render p1${tRender1} | edit(reload+render)${tEdit} | svg ${(svg.length / 1024).toFixed(0)} KB, ${noteIds} note groups on p1`
  );
}

// ID mapping: do SVG note elements carry ids we can map back, and can Verovio tell us about them?
tk.loadData(makeScore(1, 4));
const svg = tk.renderToSVG(1);
const m = svg.match(/<g id="([^"]+)" class="note"/);
console.log('\nsample note group:', m ? m[0] : '(no match — inspect SVG)');
if (m) {
  console.log('getElementAttr:', JSON.stringify(tk.getElementAttr(m[1])));
  console.log('getTimeForElement(ms):', tk.getTimeForElement(m[1]));
  console.log('pageOf:', tk.getPageWithElement(m[1]));
}
// Do repeated runs get faster once warm?
const big = makeScore(4, 64);
const runs = [];
for (let i = 0; i < 10; i++) {
  const t0 = performance.now();
  tk.loadData(big);
  tk.renderToSVG(1);
  runs.push(performance.now() - t0);
}
console.log('\n4x64 warm load+render runs (ms):', runs.map((v) => v.toFixed(0)).join(' '));
