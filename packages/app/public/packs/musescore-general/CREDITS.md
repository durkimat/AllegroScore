# MuseScore General (sound bank)

The file `MuseScore_General.sf3` is **not stored in this repository**. `tools/fetch-soundfont.mjs` downloads it from the MuseScore project's
mirror (https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/) when the app is built, and the app plays without it if it is missing.

Licence: **MIT**, as stated in the bank's own `MuseScore_General_License.md` (version 0.2, 13 May 2020). The licence requires that the following
acknowledgements and copyright notices be included in any derivative work, so this file must be kept and shown to users (the Setup dialog does):

- FluidR3 (original version) by Frank Wen, Copyright (c) 2000-02
- Mono conversion (FluidR3Mono) by Michael Cowgill, Copyright (c) 2014-17
- Adaptation for MuseScore_General.sf2 by S. Christian Collins, Copyright (c) 2018-19
- Temple Blocks instrument provided by Ethan Winer, Copyright (c) 2002
- Drumline Cymbals provided by Michael Schorsch, Copyright (c) 2016
- FluidR3 itself was released by Frank Wen under the MIT licence, and was built partly from public-domain samples and recordings contributed by
  Suren M. Seron, Scott Hanan, Steve Aupperle, Chris Gillman, Alex Taubr, Chris Prola, Andrew Klenk, Winfried Hubbe, Dylan, Tim, Gort,
  Uros Katic and Ethan Winer.

Full licence text and sample sources: see `MuseScore_General_License.md` and `MuseScore_General_Sample_Sources.csv` with the original download.

Played with **SpessaSynth** (`spessasynth_lib`, Apache-2.0), https://github.com/spessasus/spessasynth_lib, and for audio export with its core, `spessasynth_core` (Apache-2.0), https://github.com/spessasus/spessasynth_core.

Choir sounds (General MIDI "Choir Aahs" and "Voice Oohs") in this bank come from FluidR3. They are a sustained recording, not a modern choir library, so
expect a clear improvement on the built-in synthesiser but not a real choir.
