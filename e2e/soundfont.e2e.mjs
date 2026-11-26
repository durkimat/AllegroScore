// Checks the sound bank path in a real browser: the bank downloads, the synthesiser starts, and playing the demo produces sound through it.
// Needs the app served with the bank present (node tools/fetch-soundfont.mjs, then build and preview). Usage: APP_URL=http://localhost:4173/ node e2e/soundfont.e2e.mjs
import { chromium } from 'playwright';
const url = process.env.APP_URL ?? 'http://localhost:4173/';
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) process.exitCode = 1; };
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => {
  // listen to everything that reaches the speakers
  window.__peak = 0;
  const orig = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (dest, ...rest) {
    if (dest instanceof AudioDestinationNode && !this.__tapped) {
      this.__tapped = true;
      const an = this.context.createAnalyser();
      an.fftSize = 2048;
      orig.call(this, an);
      const buf = new Float32Array(an.fftSize);
      setInterval(() => { an.getFloatTimeDomainData(buf); for (const v of buf) window.__peak = Math.max(window.__peak, Math.abs(v)); }, 30);
    }
    return orig.call(this, dest, ...rest);
  };
});
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto(url);
await p.waitForSelector('.sheet svg', { timeout: 30000 });
await p.waitForFunction(() => typeof __model !== 'undefined');
check('the build has the sound bank', await p.evaluate(async () => { await __model.soundfont.available().then((ok) => { __model.soundfontAvailable = ok; }); return __model.soundfontAvailable; }));
await p.evaluate(() => { __model.setUseSamples(true); });
await p.getByTestId('play').click();
await p.waitForFunction(() => __model.soundfont.status === 'ready' || __model.soundfont.status === 'failed', { timeout: 120000 });
const st = await p.evaluate(() => ({ status: __model.soundfont.status, error: __model.soundfont.error }));
check('the sound bank loaded and the synthesiser started', st.status === 'ready', JSON.stringify(st));
await p.evaluate(() => { window.__peak = 0; window.__bankNotes = 0; const o = __model.soundfont.instrument.bind(__model.soundfont); __model.soundfont.instrument = (s) => { const i = o(s); if (i) window.__bankNotes++; return i; }; });
await p.evaluate(() => { __model.player.stop(); });
await p.waitForTimeout(500);
await p.getByTestId('play').click();
await p.waitForTimeout(4000);
const peak = await p.evaluate(() => window.__peak);
check('playing the demo through the sound bank is audible and does not clip', peak > 0.1 && peak < 0.98, `peak ${peak.toFixed(3)}`);
check('the notes were played by the sound bank, not the built-in synthesiser', (await p.evaluate(() => window.__bankNotes)) > 20, `notes ${await p.evaluate(() => window.__bankNotes)}`);
// the listening screens have their own players: after the editor has played, a choir-only piece there must still be heard
await p.evaluate(() => { __model.player.stop(); });
await p.waitForTimeout(800);
await p.getByTestId('file-listening').click();
await p.getByTestId('lt-benchmark').click();
await p.waitForSelector('[data-testid="bm"]', { timeout: 20000 });
check('the listening screen says the sampled instruments are in use', (await p.getByTestId('bm-sounds').textContent()).startsWith('Sounds: sampled instruments (the choir'));
await p.evaluate(() => { window.__peak = 0; });
await p.getByTestId('bm-play-start').click(); // the starting point of a pilot piece: the tune alone, sung by the choir
await p.waitForTimeout(12000);
const pilotPeak = await p.evaluate(() => window.__peak);
check('a choir-only piece is heard at a useful level on the listening screen after the editor has played', pilotPeak > 0.08, `peak ${pilotPeak.toFixed(3)}`);
// the fault this guards against: after a pause with nothing connected, the choir came back silent
await p.getByTestId('bm-play-start').click();
await p.waitForTimeout(6000);
await p.evaluate(() => { window.__peak = 0; });
await p.getByTestId('bm-play-start').click();
await p.waitForTimeout(12000);
const again = await p.evaluate(() => window.__peak);
check('and again after Stop and a pause', again > 0.08, `peak ${again.toFixed(3)}`);
check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
await b.close();
