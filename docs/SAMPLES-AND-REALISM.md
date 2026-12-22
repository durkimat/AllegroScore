# Sampled instruments and realism (review)

Status: **review and options, no decisions.** Playback today (`packages/audio`) uses a built-in synthesiser. This note covers how to get much more realistic sound, what content is available
under what licence, what the web platform allows, and which techniques separate "a sampler" from "sounds like a real performance". Facts come from web searches on 2026-11-23 (links at the end);
*general knowledge* items need checking.

## Status (built)
- **Sampler** (`packages/audio/src/sampler.ts`): pack manifest (`pack.json`: zones with key and velocity ranges, recorded level, optional loop, release time, licence and credit), zone selection with round robin, loudness from velocity and recorded level, release tail. It implements `Instrument`, so the player and the offline renderer treat it like the synthesiser.
- **Progressive loading**: `SampleLibrary` downloads and decodes a pack the first time a sound that has one is played; until it is ready (or if the download fails) the built-in synthesiser plays. Settings > Sound has a switch (default on; off by default on small screens) and shows progress and the credit.
- **First pack**: Salamander Grand Piano V3 (CC BY 3.0), reduced by `tools/build-piano-pack.mjs` to every minor third, two velocity layers, 22.05 kHz mono 16-bit WAV, decay trimmed: 56 files, 8.4 MB, in `packages/app/public/packs/salamander-piano/` with its CREDITS.md. Verified in the browser: right pitches in time, audible, different from the synthesiser.
- **General MIDI sound bank** (2026-11-25): `SoundfontEngine` (`packages/audio/src/soundfont.ts`) plays MuseScore General (MIT, 39.9 MB `.sf3`) through SpessaSynth (Apache-2.0) in an AudioWorklet, with a start time on every note so it fits the player's schedule-ahead design. Every sound in the sound list gets its own MIDI channel and General MIDI program (choir is "Choir Aahs", solo voice "Voice Oohs", strings, winds, brass, organ, guitar). Order of preference when playing: the sample pack if ready (the Salamander piano), then the sound bank, then the built-in synthesiser. The bank is **not committed**: `tools/fetch-soundfont.mjs` downloads it when the app is built (the docker compose command runs it; it never fails the build), `packages/app/public/packs/musescore-general/CREDITS.md` holds the required MIT notices, and Settings > Sound shows its status and credit. A build without the file keeps the built-in sounds. Checked in a real browser (`e2e/soundfont.e2e.mjs`): the bank downloads, the synthesiser starts, the demo plays through it and is audible. The choir in this bank comes from FluidR3 and is a sustained recording, so expect a clear step up from the built-in synthesiser but not a modern choir library. Not yet heard by a person.
- **Not done**: other instruments (strings, winds, brass from VSCO 2 CE), a compressed format (Ogg/Opus would roughly halve the size), legato and articulation samples, humanisation, convolution reverb, choir. The choir decision below still stands.
- **Not heard by a person yet**: the checks measure pitch, timing and level, not musical quality.

## 1. What "realistic" takes: techniques
**In the sounds themselves (sample libraries):**
- **Multiple velocity layers**, crossfaded so the tone changes smoothly with loudness (matters most for piano and percussion; strings and winds change character with dynamics too).
- **Round robins**: several recordings of the same note, cycled so repeated notes do not sound identical (three or more, never the same one twice in a row; too many stacked layers can cause audible phasing).
- **Release samples** (the decay of the room or the damped strings when a note stops), ideally chosen by how long the note was held.
- **Legato transitions**: recordings of the *move between* two notes for strings, winds and voices. Naively overlapping notes sounds synthetic. Pitch-shifting recorded vibrato also speeds it up unnaturally, which is a known pitfall.
- **Articulations** (staccato, pizzicato, tremolo, trills, flutter-tongue...) as separate sample sets, switched by articulation markings (in sample-library jargon, "keyswitches").
- **Dynamics control within a note** (*general knowledge*: libraries map expression/volume controllers such as MIDI CC1/CC11 to crossfade layers during a held note), so a crescendo is not just a volume ramp.

**In the performance (what we generate from the score):**
- **Notation-to-articulation mapping**: slurs to legato, staccato and accents to short or strong notes, hairpins to a dynamic curve, trills and grace notes realised. The playback builder already does a basic version.
- **Humanisation** (*general knowledge*): small random variations in timing, velocity and tuning; tighter for ensembles, looser for solo lines; never random enough to sound sloppy.
- **Expressive timing and phrasing**: slight rubato, cadential slowing, phrase-shaped dynamics from melodic contour, agogic accents. This is "performance rendering", and the part where music knowledge (and eventually Prof) helps.
- **Ensemble realism**: sections rather than single players, divisi, stereo positions that match orchestral/choir seating, and consistent room sound.

**In the space and mix:**
- **Convolution reverb** using measured impulse responses of real halls (our current reverb is a synthetic noise tail), with distance and position cues.
- Light EQ/compression on the master, and per-instrument levels balanced as a conductor would.

## 2. Playback engines for the web
| Option | Notes |
|---|---|
| **sfizz** (SFZ engine) with a WebAssembly front-end | Open-source; the core is listed as BSD-2-Clause. The `sfizz-webaudio` demo needs a Chromium-based browser, loads all samples into memory (browsers expose only a virtual file system), and needs the Emscripten toolchain to build. Its dependency licences are mixed (BSD, MIT, Boost, Apache, and LGPL for libsndfile) and must be reviewed. Supports the full SFZ feature set: layers, round robins, release triggers. |
| **A lightweight SFZ player in TypeScript** | A CC0 `sfz-web-player` was found; smaller than WASM, but fewer features. Needs evaluation. |
| **Our own sampler behind the `Instrument` interface** | Zones (key ranges), velocity layers, loops, round robins, release samples, simple legato: a few hundred lines on top of `AudioBuffer`. Most control and no engine licence issues; more work to reach library-grade features. |
| SoundFont (SF2/SF3) players | Well-supported format; many free fonts; fewer expressive features than SFZ. WebAssembly builds exist (*general knowledge*; not evaluated). |
Recommendation: build a **simple in-house sampler first** (velocity layers, round robin, release, loops) so the playback builder and UI are proven with real samples, then evaluate sfizz if we outgrow it.

## 3. Content: what is available and under what licence
| Content | Licence (as found) | Notes |
|---|---|---|
| **VSCO 2 Community Edition** (Versilian Studios chamber orchestra) | **CC0** (public domain) | ~1.9 GB of 24-bit WAV, ~1,950 samples, no ready-made sampler patches. The related **VCSL** library is also CC0. Strings, winds, brass, percussion. |
| **MuseScore_General** | Core **MIT**; credits list parts PD/CC0 and VSCO (CC0) as the main orchestral source | A ready-made General MIDI sound set (SF3). Good baseline for breadth; quality moderate. Keep its credits file. |
| **Sonatina Symphonic Orchestra** | Creative Commons **Sampling Plus 1.0** | Different from MIT/CC0: read its terms (Sampling Plus has conditions) before use. |
| **Salamander Grand Piano V3** (Yamaha C5) | **CC BY 3.0** | 16 velocity layers, 48 kHz/24-bit, ~394 MB in SFZ form. Attribution required. A strong piano option. |
| **Choirs** | **Weak spot** | Found: KBH Real and Swelling Choirs (CC BY 4.0, treble range only, described as harsh), user-labelled soundfonts on Polyphone with unverified licences, free packs with unclear terms (Muse Choir is free to use in compositions but its redistribution terms were not stated). **No clearly licensed, high-quality SATB library turned up.** |
So for the **choral first test piece**, free content will not give a convincing 8-part choir with text. Realistic routes:
1. **Commission or record our own** choir sample set (singers, vowels such as ah/oh/ee/oo, dynamics, legato), with a licence we own. Highest quality ceiling and fully ours; real cost and effort.
2. **Licence a commercial choir library** whose terms allow web distribution (needs negotiation; most consumer licences forbid redistributing samples).
3. **Keep improving the synth choir** (formants, sections, vibrato variation) as a good-enough default.
4. **Neural singing synthesis** (for example DiffSinger-style diffusion models): open source, text-conditioned; its licence was inconsistent across mirrors/forks and no choir/multi-singer support was found. Research option, licence and voice-model rights to be checked; likely heavy for browsers (server-side rendering).
Text (lyrics) is a real extra problem for choirs: samples are usually vowel-based ("ah"); consonants and diphthongs need separate handling.

## 4. Web and mobile constraints
- **Size:** VSCO 2 CE alone is ~1.9 GB as WAV; we cannot ship that. Needs a curated subset, compression (for example Ogg/Opus or AAC), fewer velocity layers on phones, and per-instrument packs.
- **Lazy loading:** fetch only the instruments a score uses and, ideally, only the note ranges it needs; cache in the browser (IndexedDB/service worker) so a second visit is instant.
- **Memory and decode time** on phones; fall back to the synth until samples have loaded, then upgrade (progressive quality).
- **Hosting/bandwidth costs** become real with large sample packs (see `docs/HOSTED-OFFERING.md`).
- Audio start-up rules differ on iOS Safari (user gesture, silent switch); needs real-device testing.

## 5. Licensing practicalities
Keep a **per-pack licence manifest** and a **credits page**; CC BY requires attribution; reject NC/ND; record each pack's source URL and date. Check that "samples inside a product" is allowed (CC0 and MIT: yes; CC BY: yes with credit; Sampling Plus: read; commercial libraries: usually no without a special licence).

## 6. Suggested staged plan
1. **Sampler interface and a simple in-house sampler** with velocity layers, round robin, release samples and loops; instrument packs described by a small JSON manifest; progressive loading with synth fallback.
2. **First content:** Salamander piano (CC BY) and a compressed subset of VSCO 2 CE (CC0) for strings, winds and brass; MuseScore_General (MIT) as a broad fallback.
3. **Performance layer** in the playback builder: legato and articulation events (not just notes), dynamic curves from hairpins, humanisation, phrase-aware timing; tuning options.
4. **Space:** replace the synthetic reverb with convolution using a freely licensed measured hall impulse response (to be sourced and licence-checked).
5. **Choir decision** (commission/record vs licence vs improved synth vs neural), made with a listening test on real phrases.
6. **Evaluate quality** with blind A/B listening (musicians), plus measurable checks: pitch accuracy, loudness consistency across dynamics and registers, no clicks at note joins, latency.

## Sources searched
- [VSCO 2 Community Edition (Versilian Studios)](https://versilian-studios.com/?p=256), [VCSL on GitHub](https://github.com/sgossner/VCSL)
- [MuseScore SoundFonts handbook](https://musescore.org/en/handbook/3/soundfonts-and-sfz-files), [MuseScore General copyright (Debian)](https://people.debian.org/~tg/sf/MuseScore_General_Lite.copyright)
- [Salamander Grand Piano (sfzinstruments)](https://github.com/sfzinstruments/SalamanderGrandPiano)
- [sfizz](https://github.com/sfztools/sfizz), [sfizz-webaudio](https://github.com/sfztools/sfizz-webaudio), [SFZ players directory](https://sfzformat.com/software/players)
- Choir leads: [MuseScore forum thread on choral soundfonts](https://musescore.org/en/node/285707), [Polyphone vocals soundfonts](https://www.polyphone.io/en/soundfonts/vocals/224-choir-choral-aahhs), [Muse Choir](https://www.musehub.com/muse-sounds/muse-choir)
- Techniques: [Sound On Sound: how virtual instruments work](https://soundonsound.com/techniques/how-virtual-instruments-work), [Ask.Audio: getting the best from sampled instruments](https://ask.audio/articles/6-tips-for-getting-the-best-from-sampled-instruments), [Orchestral Tools articulation options](https://orchestraltools.helpscoutdocs.com/article/302-articulation-options)
- Singing synthesis: DiffSinger (the official repository URL is from general knowledge and was not in the search results; mirrors and forks showed MIT and Apache-2.0 labels, so the licence is unresolved)
