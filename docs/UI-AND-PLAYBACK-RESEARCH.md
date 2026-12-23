# UI polish, feature gaps and playback: research notes (2026-12-22)

Status: the research as first written is below; the figures and gaps in it describe the app **before** the work listed here.

## Done since (2026-12-22)

- 45 instrument sounds from the bank already shipped (was 20), grouped, each with a part that can be added.
- Mixer (volume, left/right, room sound), metronome, count-in, and audio export to WAV.
- Pizzicato/arco on strings and con sord./senza sord. on trumpet follow the words written above a note.
- Typing notes on the computer keyboard, a right-click menu, and a Ctrl+K command search.
- A composer field, printed with the title.
- Breath marks and caesuras; segno, coda, Fine and D.C./D.S. jumps, followed in playback.
- Notes can be played in from a MIDI keyboard. The browser only allows this over https or on `localhost`, so not on the home server as it is now.

Then, the same day: the mixer is saved with the score; a long press opens the score menu; octave lines, glissando, cue notes, stem and beam control; a read-only page view; dark mode; https on the home server ([HTTPS.md](HTTPS.md)); and `npm run test:e2e` runs every browser check.

Still open from the lists below: editing in page view, better orchestral samples (someone needs to listen), offline install and cloud save (hosting: see [HOSTING-OPTIONS.md](HOSTING-OPTIONS.md)), and tuplets the score model cannot hold.
- Clipped palette tabs and "Adventurous" button fixed; the speed control is labelled.
- **The proposed layout, built** (approved 2026-12-22): one-row top bar with a File menu, playback floating over the score, tools listed by name with their keys, the score on a page with title and composer, problems as a count with marks off until asked, Prof / Problems / Properties tabs, and a tablet layout. Differences from the mock-up: there is no Page/Continuous switch (the page is one long sheet; real page breaks are only in print), and "My part" is still the "Focus" button.

## How this was done

- **Our app:** screenshots of the built app at 1440×900, 1180×820 and 820×1180, and searches of the code for each suspected gap.
- **Other editors:** mostly my own knowledge of MuseScore, Dorico, Sibelius, Flat and Noteflight. Web search gave little detail beyond [MuseScore Studio 4.6](https://musescore.org/en/4.6), so treat the comparison as informed opinion, not a checked feature matrix. I did not use any of those programs.
- **Sound libraries:** licence statements read on each project's own page. Audio was not listened to.

## Where we are ahead

Prof's options drawn on the score with cited techniques, live rule checking, per-part difficulty grades, and passages with a decision journal. I know of no mainstream editor with this combination. Polish should not bury it.

## UI problems seen in the screenshots

| # | Problem | Seen at |
|---|---|---|
| 1 | **Tablet portrait is unusable:** the score is unreadably small while the Prof panel takes almost half the width. Tablets are a target. | 820 px |
| 2 | The top bar wraps onto two or three rows. | all sizes |
| 3 | Two controls read "100%" side by side (playback speed and zoom). | all sizes |
| 4 | Text is cut off: the "Arrange" tab, and "Adventurous". | all sizes |
| 5 | The palette is a grid of unexplained glyphs ("gr/", "3×"), with a paragraph of instructions taking permanent space. | all sizes |
| 6 | The first screen shows red and orange underlines on almost every staff (29 errors, 35 warnings on the demo). It reads as "broken". | desktop |
| 7 | The score is one endless sheet: no page view, no title or composer on screen, no choir brackets, and the last system is left short (one bar in the demo). | desktop |
| 8 | Most top-bar buttons are icons with no visible label. | all sizes |

Suggested direction: one-row top bar; transport in its own strip; Prof as a collapsible drawer (a bottom sheet in portrait); a right-click and long-press menu on notes and bars; a searchable command box ("add crescendo"); a properties panel for the selected item; page view; problem marks off until asked, or a single count.

## Feature gaps (confirmed absent in the code)

**Entry and editing (the biggest difference in daily use)**
- Note entry by **computer keyboard letters** (A to G, numbers for length). SPEC.md lists it as a later accelerator.
- **MIDI keyboard** input.
- Context menu, command search, properties panel.
- Beam and stem-direction control.

**Notation**
- Octave lines (8va), glissando, breath marks and caesuras.
- D.C., D.S., coda and segno (repeats and numbered endings exist).
- Only five articulations (staccato, accent, tenuto, marcato, fermata). No bowing, pizzicato/arco, mutes, fingering or string numbers, which the grade feature would benefit from.
- No cue notes; no 7:4 and similar tuplets.

**Layout and output**
- Page view and layout control (staff size on screen, margins, system spacing, hide empty staves).
- Title, composer, lyricist and copyright on the page.
- Audio export (WAV or MP3). The offline renderer exists but has no button.

**Files and platform**
- No cloud or file-system save: work lives in the browser's storage until exported.
- No service worker, so it is not installable or offline, although SPEC.md calls it a PWA.
- No dark mode. iPad Safari has never been tested.

## Playback

### Now
- A 40 MB General MIDI bank (MuseScore General, MIT) plus a small sampled piano, with a synthesiser fallback.
- We offer **20 sounds**. The bank holds the full General MIDI set, so piccolo, cor anglais, harp, timpani, mallets, pizzicato and tremolo strings and muted trumpet are **likely already in the file we ship** and simply not offered. I have not checked each one.
- Staccato, accents, slurs, hairpins, ornaments and fermatas are applied. There is no metronome or count-in, no pan or stage placement, no user reverb control, no swing, and no change of sound for pizzicato or mutes.

### Sound libraries

| Library | Licence as stated | Use for us |
|---|---|---|
| [VSCO 2 CE](https://versilian-studios.com/vsco-community/) | CC0 | **Best candidate.** Orchestral, about 3 GB, SFZ and WAV. Needs cutting down and converting. No saxophone or choir confirmed. |
| [VCSL](https://github.com/sgossner/VCSL) | CC0 | Good for percussion and extra instruments. |
| [University of Iowa](https://theremin.music.uiowa.edu/MIS.html) | "without restrictions" | Includes soprano and alto saxophone. Raw single notes, so more work to prepare. |
| [Virtual Playing Orchestra](https://virtualplaying.com/virtual-playing-orchestra/) | Mixed CC licences; author objects to sale | Good ready-made mapping, but conditions are complicated. |
| [Sonatina](https://github.com/peastman/sso) | CC Sampling Plus 1.0 (text not read) | Avoid until the licence is read; its README says some sample origins are unknown. |
| [Philharmonia](https://philharmonia.co.uk/resources/sound-samples/) | Not to be offered "as is" | Avoid: unclear whether a web player counts. |
| [Muse Sounds](https://sounds.musescore.org/) | Made for MuseScore Studio; terms page not readable | Do not use. |

Engine: we already use [SpessaSynth](https://github.com/spessasus/spessasynth_lib) (Apache-2.0), which plays SF2 and SF3, so a better bank can replace the current one without a new engine. [smplr](https://github.com/danigb/smplr) (MIT) is an alternative that can stream VCSL; its own notes mark that support as partial.

### Choir
This matters most for the first use case and is the weakest. The bank has a sustained "aah" and "ooh" only. I found no free library that sings syllables. Muse Sounds and Cantai do, but not for us. Options:
1. Drive our own synthesiser's vowel from the lyric (a, e, i, o, u). Cheap, still synthetic, but follows the text.
2. Record or commission a small vowel set. Better sound, needs singers.
3. Look for a paid singing-voice service. Cost, licence and privacy need study first.

## Suggested order

Sizes are relative (S, M, L).

1. **Polish pass (M):** top bar, truncated text, duplicate 100%, quieter problem marks, labels. Mock-up first.
2. **Tablet layout (M).**
3. **Offer the instruments already in the bank; metronome, count-in, mixer with pan and reverb; audio export (S to M).**
4. **Keyboard letter entry, context menu, command search (M).**
5. **Page view, titles, layout control (L).**
6. **Better orchestral samples from VSCO 2 CE and VCSL, downloaded per instrument (L).** Listen to a trial of three or four instruments before committing.
7. **More notation:** pizzicato/arco and mutes (with playback), 8va, D.C. and coda, breath marks (M).
8. **Choir vowels from lyrics (M).** Built: the built-in choir sings a, e, i, o or u from the first verse, holds it over a melisma, and a voice with no words stays on "aah". The vowel is read from the spelling: right for Latin, a first guess for English. No consonants. Not yet judged by ear.
