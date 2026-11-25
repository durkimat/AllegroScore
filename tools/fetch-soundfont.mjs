// Downloads the MuseScore General sound bank (MIT) into the app's public folder so the app can play General MIDI instruments with real samples.
// Run by the docker build (compose.yaml) and by hand: node tools/fetch-soundfont.mjs. It never fails the build: without the file the app uses its built-in sounds.
import { createWriteStream, existsSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { get } from 'node:https';

const URL_ = 'https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/MuseScore_General.sf3';
const DIR = 'packages/app/public/packs/musescore-general';
const FILE = `${DIR}/MuseScore_General.sf3`;
const EXPECT = 39_900_972; // size of version 0.2 (10 July 2020)

mkdirSync(DIR, { recursive: true });
if (existsSync(FILE) && statSync(FILE).size === EXPECT) { console.log('sound bank already present'); process.exit(0); }
const tmp = `${FILE}.part`;
get(URL_, (res) => {
  if (res.statusCode !== 200) { console.log(`sound bank not fetched (HTTP ${res.statusCode}); the app will use its built-in sounds`); process.exit(0); }
  const out = createWriteStream(tmp);
  res.pipe(out);
  out.on('finish', () => {
    const size = statSync(tmp).size;
    if (size !== EXPECT) { console.log(`sound bank not kept: got ${size} bytes, expected ${EXPECT}`); process.exit(0); }
    renameSync(tmp, FILE);
    console.log(`sound bank fetched (${(size / 1e6).toFixed(1)} MB)`);
  });
}).on('error', (e) => { console.log(`sound bank not fetched (${e.message}); the app will use its built-in sounds`); process.exit(0); });
