// Builds dist/index.html: an interactive mockup with real Verovio-rendered notation embedded.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import createVerovioModule from 'verovio/wasm';
import { VerovioToolkit } from 'verovio/esm';
import { buildXml } from './score.mjs';

const M = await createVerovioModule();
const tk = new VerovioToolkit(M);

// Canned Prof options for Soprano 1, bars 5-6 (midi; dur: h=16, q=8, e=4). syl = lyric syllable index.
const OPTIONS = {
  base: null,
  A: { 5: [{ midi: 71, dur: 8, syl: 8 }, { midi: 74, dur: 8 }, { midi: 78, dur: 8, syl: 9 }, { midi: 76, dur: 4 }, { midi: 74, dur: 4 }],
       6: [{ midi: 79, dur: 8, syl: 10 }, { midi: 78, dur: 4 }, { midi: 76, dur: 4 }, { midi: 73, dur: 8, syl: 11 }, { midi: 76, dur: 8 }] },
  B: { 5: [{ midi: 71, dur: 16, syl: 8 }, { midi: 78, dur: 16, syl: 9 }],
       6: [{ midi: 79, dur: 16, syl: 10 }, { midi: 74, dur: 8, syl: 11 }, { midi: 73, dur: 8 }] },
  C: { 5: [{ midi: 74, dur: 16, syl: 8 }, { midi: 78, dur: 16, syl: 9 }],
       6: [{ midi: 76, dur: 16, syl: 10 }, { midi: 73, dur: 16, syl: 11 }] },
};

const VIEWS = {
  full: { opts: { pageWidth: 2300, pageHeight: 60000, scale: 36 }, xml: (o) => buildXml({ overrides: o }),
          bars: [1, 8], staves: ['S1', 'S2', 'A1', 'A2', 'T1', 'T2', 'B1', 'B2', 'Pno RH', 'Pno LH'] },
  focus: { opts: { pageWidth: 1500, pageHeight: 60000, scale: 46 }, xml: (o) => buildXml({ overrides: o, only: ['S1', 'S2', 'A1', 'PNO'], bars: [4, 7] }),
          bars: [4, 7], staves: ['S1', 'S2', 'A1', 'Pno RH', 'Pno LH'] },
};

const data = { views: {} };
for (const [name, v] of Object.entries(VIEWS)) {
  data.views[name] = { bars: v.bars, staves: v.staves, svg: {} };
  for (const [key, ov] of Object.entries(OPTIONS)) {
    tk.setOptions({ ...v.opts, adjustPageHeight: true, svgViewBox: true, breaks: 'auto', footer: 'none', header: 'none' });
    if (!tk.loadData(v.xml(ov ? { S1: ov } : {}))) throw new Error(`Verovio failed to load ${name}/${key}`);
    if (tk.getPageCount() !== 1) throw new Error(`${name}/${key}: expected 1 page, got ${tk.getPageCount()}`);
    data.views[name].svg[key] = tk.renderToSVG(1);
  }
  console.log(name, Object.entries(data.views[name].svg).map(([k, s]) => `${k}:${(s.length / 1024).toFixed(0)}KB`).join(' '));
}
mkdirSync('dist', { recursive: true });
const html = readFileSync(new URL('./template.html', import.meta.url), 'utf8').replace('"__DATA__"', () => JSON.stringify(data));
writeFileSync('dist/index.html', html);
console.log('wrote dist/index.html', (html.length / 1024).toFixed(0) + 'KB');
