# Quality benchmark: is Prof's music actually better?

Generated from `manifest.json` on 2026-11-25. Everything here can be opened in AllegroScore (Open) to look at and listen to. File names say what each one is: `<task>-<prompt>__<method>-<model>[-<effort>]__<option>.musicxml`.

## Starting points

| id | what it is | rule errors | strict | rule warnings |
|---|---|---|---|---|
| `starts/T1__start.musicxml` | The demo "Gloria (draft)": 8 bars in D major, 8 vocal parts and piano, all voices moving in parallel half-note block chords (plain by design). Whole score selected. | 29 | 106 | 38 |
| `starts/T2__start.musicxml` | Only Soprano 1 of the demo "Gloria (draft)" (the 8-bar melody with its words); every other part, including the piano, is empty. Whole score selected. | 0 | 0 | 4 |
| `starts/T3__start.musicxml` | Soprano 1 bars 1-4 of the demo "Gloria (draft)" only (melody with its words); bars 5-8 and every other part are empty. Soprano 1 bars 5-8 selected. | 0 | 0 | 2 |

## Prompts (exact words)

- **T1-P0** (Whole score): "(no request: the rules engine alone tidied the starting score)"
- **T1-P1** (Whole score): "Make this more musically interesting and expressive while keeping it singable and keeping the words under the notes."
- **T1-P2** (Whole score): "ok - make this truly exciting. Throw as many barque period embelishments at it you can muster. The piano part needs to be far more complex and interesting, and I expect vocal parts to have runs and flourishes, and to have lovels runs in thrids - the sort of thing you'd expect in baroque music"
- **T2-P1** (Build up from one melodic line): "Write the other vocal parts and a piano accompaniment under this soprano melody. Make it musically interesting and keep the words under the notes."
- **T3-P1** (Continue a phrase): "Continue this soprano melody for the next four bars, ending with a clear cadence, and keep the words going."

## Methods

- **A**: Prof as shipped: the theory library, the rule checks, one retry, and options that still break a rule are dropped.
- **B**: The same model asked bare: no library, no analysis, no checks. Only the notation has to parse and each bar has to add up; rule problems are counted, nothing is dropped.
- **F**: The same model asked directly (no checks, nothing dropped) with a structured brief in front of the request. F0 no brief, F1 intent and techniques, F2 plus a rhythm and texture plan, F3 plus the rules as guidance, F4 plus what the engine found in the score, FA a brief the model wrote itself. The exact brief is stored with each piece and shown in the app after rating.
- **T**: The rules engine alone tidied the starting score (no AI): it moved the notes involved in rule errors a step or two where that left fewer errors. "TIDY-app" uses the app's rules (a long unison or octave doubling is a warning); "TIDY-strict" counts doubling as parallel octaves, the harshest reading, which breaks up doubled lines to clear them.
- **D**: Hand-written by Claude (no model service used). Claude chose the soprano melody, chords, texture, dynamics and piano; the library harmoniser wrote alto, tenor and bass under those chords; Claude wrote bar 8. See reference/ for the notation.
- **TIDY-...+A-...**: the starting score is tidied by the engine first (see T), then Prof as shipped (A) is asked the same request about the tidied score. This tests whether fixing the rule errors first makes Prof's results better.
- Models: `hydrogen` = gemini-4-hydrogen (fast), `neon` = gemini-4-neon (deeper), `carbon` = gemini-4-carbon (deepest). The suffix (`low`, `medium`, `high`) is the thinking effort; none means the model default.

## How each result measured

"Rule errors" is how many times the app's voice-leading rules were broken in the whole score (compare with the starting point above). A long unison or octave doubling counts as a warning, not an error. "Strict" is the same count with doubling treated as parallel octaves, as the engine did before 2026-11-24, so earlier numbers can still be compared. "Sung short" is the share of sung notes shorter than a quarter note and "piano short" the same for the piano: crude measures of movement. They say nothing about whether the music is good: that is what the ratings are for. Tokens (thinking included) and seconds are for the whole run that produced the options, so every option from one run shows the same figure. In the whole-score tasks the raw (B) runs often write many more notes than the starting point.

### T1-P0: Whole score

Starting point: The demo "Gloria (draft)": 8 bars in D major, 8 vocal parts and piano, all voices moving in parallel half-note block chords (plain by design). Whole score selected. (start: 29 rule errors (106 strict), 38 warnings, 128 sung notes, 32 piano notes)

| file | method | model | option | rule errors | strict | warnings | sung notes | sung short | piano notes | piano short | marks (dyn/orn) | tokens | secs |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `T1-P0__TIDY-app__A.musicxml` | TIDY-app | Claude | A Tidy voice leading, engine only | 0 | 57 | 34 | 128 | 0% | 32 | 0% | 0/0 | - | - |
| `T1-P0__TIDY-strict__A.musicxml` | TIDY-strict | Claude | A Tidy voice leading, engine only | 0 | 0 | 25 | 128 | 0% | 32 | 0% | 0/0 | - | - |


### T1-P1: Whole score

Starting point: The demo "Gloria (draft)": 8 bars in D major, 8 vocal parts and piano, all voices moving in parallel half-note block chords (plain by design). Whole score selected. (start: 29 rule errors (106 strict), 38 warnings, 128 sung notes, 32 piano notes)

| file | method | model | option | rule errors | strict | warnings | sung notes | sung short | piano notes | piano short | marks (dyn/orn) | tokens | secs |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `T1-P1__A-hydrogen-low__A.musicxml` | A-hydrogen:low | gemini-4-hydrogen | A Smooth Voice Leading & Cadences | 29 | 84 | 36 | 129 | 0% | 32 | 0% | 0/0 | 8,827 | 23 |
| `T1-P1__A-hydrogen-low__B.musicxml` | A-hydrogen:low | gemini-4-hydrogen | B Flowing Rhythm & Dynamic Shaping | 33 | 82 | 39 | 135 | 0% | 32 | 0% | 4/0 | 8,827 | 23 |
| `T1-P1__A-hydrogen-low__C.musicxml` | A-hydrogen:low | gemini-4-hydrogen | C Antiphonal Choir Texture | 17 | 50 | 27 | 97 | 0% | 32 | 0% | 3/0 | 8,827 | 23 |
| `T1-P1__A-neon-medium__A.musicxml` | A-neon:medium | gemini-4-neon | A Clean Antiphonal Voice Leading | 0 | 0 | 0 | 64 | 0% | 45 | 0% | 20/0 | 59,471 | 381 |
| `T1-P1__A-neon-medium__B.musicxml` | A-neon:medium | gemini-4-neon | B Antiphonal choirs with dotted lilt | 0 | 0 | 20 | 77 | 13% | 47 | 0% | 18/0 | 59,471 | 381 |
| `T1-P1__A-neon-medium__C.musicxml` | A-neon:medium | gemini-4-neon | C Lyrical Contrapuntal Setting with Suspensions | 0 | 0 | 0 | 69 | 0% | 77 | 78% | 19/0 | 59,471 | 381 |
| `T1-P1__B-neon-medium__A.musicxml` | B-neon:medium | gemini-4-neon | A Lyrical Voice-Leading & Flowing Piano | 32 | 44 | 11 | 144 | 3% | 75 | 75% | 36/0 | 34,232 | 201 |
| `T1-P1__B-neon-medium__B.musicxml` | B-neon:medium | gemini-4-neon | B Antiphonal Upper & Lower Choirs | 7 | 16 | 4 | 97 | 2% | 34 | 0% | 32/0 | 34,232 | 201 |
| `T1-P1__B-neon-medium__C.musicxml` | B-neon:medium | gemini-4-neon | C Antiphonal Festive Gloria | 20 | 23 | 5 | 135 | 19% | 58 | 14% | 40/0 | 34,232 | 201 |
| `T1-P1__B-carbon-medium__A.musicxml` | B-carbon:medium | gemini-4-carbon | A Natural Word-Stress Rhythm and Independent Voice-Leading | 16 | 20 | 34 | 129 | 0% | 32 | 0% | 32/0 | 58,095 | 670 |
| `T1-P1__B-carbon-medium__B.musicxml` | B-carbon:medium | gemini-4-carbon | B Antiphonal Choir Dialogue with Flowing Piano | 5 | 5 | 13 | 101 | 0% | 43 | 0% | 46/0 | 58,095 | 670 |
| `T1-P1__D-claude__A.musicxml` | D-claude | Claude | A Claude by hand: clearer lines, a half cadence and a 4-3 suspension | 0 | 0 | 1 | 94 | 9% | 77 | 78% | 6/0 | - | - |
| `T1-P1__TIDY-app-then-A-hydrogen-low__A.musicxml` | TIDY-app+A-hydrogen:low | gemini-4-hydrogen | A Flowing melody and arpeggiated piano | 0 | 6 | 29 | 136 | 2% | 77 | 78% | 10/0 | 28,495 | 68 |
| (nothing usable) | TIDY-strict+A-hydrogen:low | gemini-4-hydrogen | - (no usable option) | 0 | 0 | 25 | 128 | 0% | 32 | 0% | 0/0 | 46,944 | 107 |
| `T1-P1__TIDY-app-then-A-neon-medium__A.musicxml` | TIDY-app+A-neon:medium | gemini-4-neon | A Clean Antiphonal Refinement | 0 | 0 | 0 | 64 | 0% | 32 | 0% | 12/0 | 39,055 | 241 |
| `T1-P1__TIDY-app-then-A-neon-medium__B.musicxml` | TIDY-app+A-neon:medium | gemini-4-neon | B Flowing Rhythm & Building Texture | 0 | 0 | 13 | 68 | 0% | 45 | 0% | 12/0 | 39,055 | 241 |
| `T1-P1__TIDY-app-then-A-neon-medium__C.musicxml` | TIDY-app+A-neon:medium | gemini-4-neon | C Stepwise Bass & Expressive Reharmonization | 0 | 0 | 0 | 66 | 0% | 34 | 0% | 12/0 | 39,055 | 241 |
| `T1-P1__TIDY-strict-then-A-neon-medium__A.musicxml` | TIDY-strict+A-neon:medium | gemini-4-neon | A Refined Homophony & Gradual Swell | 0 | 0 | 2 | 92 | 0% | 32 | 0% | 23/0 | 50,279 | 348 |
| `T1-P1__TIDY-strict-then-A-neon-medium__B.musicxml` | TIDY-strict+A-neon:medium | gemini-4-neon | B Antiphonal Double Choir | 0 | 0 | 9 | 83 | 4% | 62 | 0% | 27/0 | 50,279 | 348 |
| `T1-P1__TIDY-strict-then-A-neon-medium__C.musicxml` | TIDY-strict+A-neon:medium | gemini-4-neon | C Lyrical Suspensions & Flowing Arpeggios | 0 | 0 | 1 | 94 | 0% | 77 | 78% | 23/0 | 50,279 | 348 |
| `T1-P1__F0-neon-medium-run1__A.musicxml` | F0-neon:medium | gemini-4-neon | A Lyrical Homophony & Flowing Piano | 26 | 49 | 12 | 146 | 11% | 74 | 76% | 45/0 | 22,980 | 137 |
| `T1-P1__F0-neon-medium-run1__B.musicxml` | F0-neon:medium | gemini-4-neon | B Antiphonal Upper vs. Lower Voices | 15 | 32 | 8 | 132 | 9% | 32 | 0% | 32/0 | 22,980 | 137 |
| `T1-P1__F0-neon-medium-run1__C.musicxml` | F0-neon:medium | gemini-4-neon | C Imitative Entries & Joyful Rhythm | 41 | 41 | 9 | 184 | 17% | 60 | 0% | 27/0 | 22,980 | 137 |
| `T1-P1__F1-neon-medium-run1__A.musicxml` | F1-neon:medium | gemini-4-neon | A Staggered Build to Bar 6 Climax | 28 | 35 | 40 | 151 | 9% | 68 | 47% | 36/0 | 43,611 | 223 |
| `T1-P1__F1-neon-medium-run1__B.musicxml` | F1-neon:medium | gemini-4-neon | B Staggered Imitative Build to a Climax | 25 | 25 | 26 | 152 | 9% | 56 | 29% | 32/0 | 43,611 | 223 |
| `T1-P1__F2-neon-medium-run1__A.musicxml` | F2-neon:medium | gemini-4-neon | A Staggered Chorale with Passing Melismas | 20 | 23 | 29 | 166 | 36% | 60 | 40% | 28/0 | 26,637 | 170 |
| `T1-P1__F2-neon-medium-run1__B.musicxml` | F2-neon:medium | gemini-4-neon | B Imitative Entries and Antiphonal Dialogue | 23 | 27 | 37 | 168 | 46% | 57 | 18% | 36/0 | 26,637 | 170 |
| `T1-P1__F3-neon-medium-run1__A.musicxml` | F3-neon:medium | gemini-4-neon | A Staggered entry, passing decoration, and climax | 15 | 18 | 20 | 169 | 43% | 58 | 34% | 45/0 | 55,719 | 302 |
| `T1-P1__F3-neon-medium-run1__B.musicxml` | F3-neon:medium | gemini-4-neon | B Staggered Build, Passing Decoration, and Climax | 19 | 19 | 14 | 166 | 45% | 48 | 8% | 69/0 | 55,719 | 302 |
| `T1-P1__F4-neon-medium-run1__A.musicxml` | F4-neon:medium | gemini-4-neon | A Rising Choral Arch | 15 | 15 | 25 | 156 | 27% | 51 | 16% | 46/0 | 45,931 | 336 |
| `T1-P1__F4-neon-medium-run1__B.musicxml` | F4-neon:medium | gemini-4-neon | B Imitative Gloria | 15 | 15 | 22 | 144 | 25% | 71 | 68% | 46/0 | 45,931 | 336 |
| `T1-P1__FA-neon-medium-run1__A.musicxml` | FA-neon:medium | gemini-4-neon | A Expressive Eight-Part Choral Arc | 27 | 30 | 39 | 147 | 0% | 38 | 0% | 40/0 | 82,873 | 537 |
| `T1-P1__FA-neon-medium-run1__B.musicxml` | FA-neon:medium | gemini-4-neon | B Contrapuntal Choral Texture with Suspensions | 25 | 28 | 23 | 134 | 0% | 37 | 0% | 44/0 | 82,873 | 537 |
| `T1-P1__F0-neon-medium-run2__A.musicxml` | F0-neon:medium | gemini-4-neon | A Luminous Chorale with Suspensions | 49 | 71 | 14 | 171 | 0% | 76 | 66% | 40/0 | 29,477 | 207 |
| `T1-P1__F0-neon-medium-run2__B.musicxml` | F0-neon:medium | gemini-4-neon | B Antiphonal Call-and-Response | 26 | 32 | 10 | 126 | 0% | 41 | 0% | 28/0 | 29,477 | 207 |
| `T1-P1__F0-neon-medium-run2__C.musicxml` | F0-neon:medium | gemini-4-neon | C Joyful Imitative Polyphony | 36 | 42 | 15 | 174 | 10% | 57 | 0% | 40/0 | 29,477 | 207 |
| `T1-P1__F1-neon-medium-run2__A.musicxml` | F1-neon:medium | gemini-4-neon | A Cumulative Build to a Soaring Climax | 22 | 22 | 20 | 132 | 8% | 48 | 25% | 36/0 | 24,726 | 161 |
| `T1-P1__F1-neon-medium-run2__B.musicxml` | F1-neon:medium | gemini-4-neon | B Antiphonal Contrast and Flowing Decoration | 19 | 25 | 27 | 119 | 8% | 44 | 0% | 32/0 | 24,726 | 161 |
| `T1-P1__F2-neon-medium-run2__A.musicxml` | F2-neon:medium | gemini-4-neon | A Flowing Layered Gloria | 24 | 30 | 18 | 159 | 26% | 46 | 9% | 57/0 | 25,520 | 167 |
| `T1-P1__F2-neon-medium-run2__B.musicxml` | F2-neon:medium | gemini-4-neon | B Imitative Dialogue and Textural Contrast | 19 | 19 | 18 | 136 | 33% | 63 | 60% | 53/0 | 25,520 | 167 |
| `T1-P1__F3-neon-medium-run2__A.musicxml` | F3-neon:medium | gemini-4-neon | A Flowing Lyrical Build | 17 | 17 | 15 | 149 | 26% | 75 | 75% | 39/0 | 32,975 | 222 |
| `T1-P1__F3-neon-medium-run2__B.musicxml` | F3-neon:medium | gemini-4-neon | B Imitative Polyphony with Crisp Pulse | 13 | 16 | 23 | 159 | 31% | 36 | 0% | 41/0 | 32,975 | 222 |
| `T1-P1__F4-neon-medium-run2__A.musicxml` | F4-neon:medium | gemini-4-neon | A Staggered Growth & Passing Melismas | 16 | 16 | 19 | 153 | 27% | 71 | 70% | 30/0 | 36,516 | 234 |
| `T1-P1__F4-neon-medium-run2__B.musicxml` | F4-neon:medium | gemini-4-neon | B Imitative Echoes & Steady Pulse | 27 | 30 | 12 | 151 | 26% | 47 | 4% | 29/0 | 36,516 | 234 |
| `T1-P1__FA-neon-medium-run2__A.musicxml` | FA-neon:medium | gemini-4-neon | A Layered Choral Polyphony | 8 | 8 | 33 | 146 | 4% | 32 | 0% | 48/0 | 65,940 | 478 |
| `T1-P1__FA-neon-medium-run2__B.musicxml` | FA-neon:medium | gemini-4-neon | B Antiphonal Choirs & Lyrical Arch | 11 | 11 | 40 | 144 | 3% | 32 | 0% | 48/0 | 65,940 | 478 |

- A-hydrogen:low: Right now the choir moves in rigid half-note block chords with several large leaps and unresolved leading tones (such as C#5 jumping to F#5 in bar 2 and bar 8). Here are three ways to make the line more expressive and singable.
- A-neon:medium: Right now all eight choir parts move together in half-note block chords, which creates continuous parallel octaves and fifths, tripled leading tones (C#) that leap instead of resolving, awkward tritone leaps in the sopranos and altos, and a very low Bass 2 line. Here are three ways to open up the te
- B-neon:medium: Right now all eight voices move in identical half-note root-position blocks, which creates parallel octaves and fifths, awkward leaps (like the soprano tritone in bar 6), and a very low D2 for Bass 2. Here are three genuinely different ways to make the passage more expressive and singable while keep
- B-carbon:medium: Right now all eight voices move in rigid half-note block chords with parallel octaves and fifths, flattening the natural stress of the Latin text. Adding rhythmic prosody, independent voice-leading, dynamic shaping, or antiphonal contrast brings the setting to life while keeping every line lyrical a
- TIDY-app+A-hydrogen:low: 1 option(s) dropped: Smooth choral voice leading: 25 problems (parallel octaves, parallel fifths) | Right now every voice moves in uniform half notes, Soprano 1 and Alto 2 double each other at the octave throughout, and there are a few awkward tritone leaps (m4) and unresolved leading tones (m2, m8). Here are two ways to make this more expressive and singable.
- TIDY-strict+A-hydrogen:low: 2 option(s) dropped: Smooth Voice Leading & Dynamic Arch: 11 problems (other); Flowing Arpeggios & Expressive Rhythm: 10 problems (parallel fifths, parallel octaves) | The current setting uses half notes throughout every voice and the piano, which makes the phrasing feel static, and there are a few awkward leaps (such as Soprano 1's tritone leap in bar 4 and Alto 2's 9-semitone leap in bar 1) as well as unresolved leading tones. Here are two options: one that smoo
- TIDY-app+A-neon:medium: The original eight-part block chords lock the voices into constant parallel fifths and octaves, double the leading tone (C#) across multiple parts, and include awkward tritone leaps (G5 to C#5) and very low bass notes (D2–E2). Below are three options that clear up the voice leading, give the choir s
- TIDY-strict+A-neon:medium: Right now the passage moves in unrelenting half-note block chords with several awkward leaps (such as the soprano's G5–C#5 tritones), doubled and unresolved leading tones, and harmonic clashes between the choir and piano. Below are three ways to make it more singable and expressive: a refined homoph
- F0-neon:medium: Right now all eight voices and the piano move together in uniform half-note block chords with parallel leaps, no dynamic shaping, and a very low D2 in Bass 2. Adding smoother voice leading, rhythmic variety, a clearer 4+4 phrase shape, and contrasting choral textures will make the setting far more e
- F1-neon:medium: Right now all eight vocal parts and the piano move together in identical half-note block chords, which flattens the phrasing and leaves the upper lines leaping awkwardly. Below are two contrasting ways to open up the texture, give the voices independent roles, and shape a clear rise to a single clim
- F2-neon:medium: Right now all eight voices move together in identical half-note blocks from bar 1 to bar 8, which flattens the phrasing and hides the beauty of the choir. Both options below keep your D-major harmony and Latin text intact while building a clear arch: staggered entries from the basses up in bars 1–2,
- F3-neon:medium: Right now all eight voices move together in uniform half-note chords, which flattens the phrasing and leaves no room for contrast or climax. Here are two contrasting ways to open up the texture: both build from the basses upward in bars 1–2, pass flowing decoration from pair to pair across bars 3–6 
- F4-neon:medium: Right now all eight voices move together in uniform half-note block chords, which hides the text and keeps the texture flat. Both options below break up that blockiness by building the choir in from the basses, passing melodic motion between pairs of voices with rests for breathing room, acceleratin
- FA-neon:medium: Right now all eight voices move in identical half-note block chords with heavy octave doublings (especially S1/A2), doubled leading tones on every dominant, and an awkward tritone leap into bar 4. Opening up the texture, smoothing the vocal lines with stepwise motion and first-inversion basses, and 

### T1-P2: Whole score

Starting point: The demo "Gloria (draft)": 8 bars in D major, 8 vocal parts and piano, all voices moving in parallel half-note block chords (plain by design). Whole score selected. (start: 29 rule errors (106 strict), 38 warnings, 128 sung notes, 32 piano notes)

| file | method | model | option | rule errors | strict | warnings | sung notes | sung short | piano notes | piano short | marks (dyn/orn) | tokens | secs |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `T1-P2__A-hydrogen-low__A.musicxml` | A-hydrogen:low | gemini-4-hydrogen | A Baroque Concertato Duet & Motoric Continuo | 8 | 22 | 79 | 220 | 42% | 182 | 99% | 2/0 | 18,112 | 37 |
| `T1-P2__A-neon-medium__A.musicxml` | A-neon:medium | gemini-4-neon | A Baroque Concertato Duet with Sixteenth-Note Figuration | 0 | 0 | 10 | 185 | 70% | 182 | 99% | 7/0 | 65,873 | 449 |
| `T1-P2__A-neon-medium__B.musicxml` | A-neon:medium | gemini-4-neon | B Baroque Concertato & Antiphonal Runs | 0 | 0 | 22 | 199 | 74% | 186 | 99% | 19/0 | 65,873 | 449 |
| `T1-P2__B-neon-medium__A.musicxml` | B-neon:medium | gemini-4-neon | A Vivaldi Concertato: Parallel-Thirds Coloratura & Driving Continuo | 67 | 81 | 192 | 512 | 87% | 187 | 98% | 30/0 | 27,869 | 193 |
| `T1-P2__B-neon-medium__B.musicxml` | B-neon:medium | gemini-4-neon | B Handelian Polychoral Antiphony & French-Overture Keyboard | 42 | 42 | 112 | 393 | 81% | 183 | 96% | 34/0 | 27,869 | 193 |
| `T1-P2__B-carbon-medium__A.musicxml` | B-carbon:medium | gemini-4-carbon | A Vivaldian Concerto Flourishes & Cascading Thirds | 59 | 63 | 148 | 464 | 81% | 190 | 99% | 10/0 | 31,268 | 303 |
| `T1-P2__B-carbon-medium__B.musicxml` | B-carbon:medium | gemini-4-carbon | B Handelian Coronation Style: Dotted Figures, Tiratas & Double Trills | 77 | 87 | 170 | 486 | 80% | 221 | 99% | 10/0 | 31,268 | 303 |
| `T1-P2__D-claude__A.musicxml` | D-claude | Claude | A Claude by hand: baroque runs in thirds, trills, busy piano | 0 | 0 | 2 | 139 | 43% | 167 | 90% | 6/2 | - | - |
| `T1-P2__TIDY-app-then-A-hydrogen-low__A.musicxml` | TIDY-app+A-hydrogen:low | gemini-4-hydrogen | A Baroque Flourishes & Runs in Thirds | 0 | 29 | 76 | 192 | 38% | 122 | 98% | 2/0 | 32,274 | 53 |
| `T1-P2__TIDY-app-then-A-hydrogen-low__B.musicxml` | TIDY-app+A-hydrogen:low | gemini-4-hydrogen | B Baroque Flourishes & Arpeggiated Piano | 0 | 0 | 42 | 218 | 42% | 182 | 99% | 2/0 | 32,274 | 53 |
| `T1-P2__TIDY-strict-then-A-hydrogen-low__A.musicxml` | TIDY-strict+A-hydrogen:low | gemini-4-hydrogen | A Flowing Baroque thirds and eighth-note continuo | 0 | 0 | 54 | 176 | 27% | 92 | 65% | 0/0 | 20,073 | 36 |
| `T1-P2__TIDY-strict-then-A-hydrogen-low__B.musicxml` | TIDY-strict+A-hydrogen:low | gemini-4-hydrogen | B Baroque Flourishes and Alberti Bass | 0 | 0 | 74 | 204 | 37% | 182 | 99% | 0/0 | 20,073 | 36 |
| `T1-P2__TIDY-app-then-A-neon-medium__A.musicxml` | TIDY-app+A-neon:medium | gemini-4-neon | A Baroque Concertato Duet & Figured Piano | 0 | 0 | 14 | 234 | 56% | 182 | 99% | 10/0 | 65,590 | 366 |
| `T1-P2__TIDY-app-then-A-neon-medium__B.musicxml` | TIDY-app+A-neon:medium | gemini-4-neon | B Baroque Concertato with Runs in Thirds | 0 | 0 | 10 | 175 | 77% | 182 | 99% | 18/0 | 65,590 | 366 |
| `T1-P2__TIDY-strict-then-A-neon-medium__A.musicxml` | TIDY-strict+A-neon:medium | gemini-4-neon | A Baroque Concertato — Antiphonal Runs in Thirds | 0 | 0 | 31 | 214 | 64% | 172 | 98% | 54/0 | 91,673 | 599 |

- A-hydrogen:low: 1 option(s) dropped: Baroque Flourishes & Arpeggiated Piano: 5 problems (other, range) | To bring out a thrilling Baroque character, we can transform the homophonic half-note texture into florid vocal runs in thirds for the upper voices, supported by a driving, arpeggiated keyboard accompaniment. I have also resolved the leading tones cleanly and kept the piano below the vocal tessitura
- A-neon:medium: Your original Gloria has a sturdy D-major progression, but the block half-notes and unison/octave doublings across all eight voices hold back the Baroque sparkle and create parallel octaves and unresolved leading tones (C# jumping away from D). Here are two Baroque makeovers packed with written-out 
- B-neon:medium: Your original eight bars have a strong Baroque harmonic skeleton (I–IV–V–I–vi–ii–V7), which is ideal for festive coloratura and keyboard figuration. I've written two contrasting Baroque transformations: one in the driving, concertato style of Vivaldi's Gloria with soaring parallel-thirds runs and a 
- B-carbon:medium: Your eight-part harmonic framework in D major follows a classic Baroque sequential progression, and the paired upper voices are already spaced in thirds, making them ideal for virtuosic division writing. Here are two distinct Baroque transformations—one built on Vivaldian concerto-grosso 16th-note r
- TIDY-app+A-hydrogen:low: Right now the whole choir and piano move in plain half-note block chords, which leaves plenty of room for Baroque energy. Here are two ways to bring it to life: a modest refinement with eighth-note runs in thirds and a broken-chord accompaniment, and a full Handel-style cantata texture with sixteent
- TIDY-strict+A-hydrogen:low: Your choral and piano setting has a solid harmonic foundation, but the half-note rhythm makes it feel static. Here are two ways to bring it to life with Baroque embellishments, runs in thirds, and an active keyboard part.
- TIDY-app+A-neon:medium: Right now all eight bars move in plain half-note block chords, which creates static rhythm, doubled C# leading tones across the choir, and heavy voice-leading overlaps. To bring out genuine Baroque brilliance, we can add florid runs in parallel thirds, written-out cadential trills, antiphonal choral
- TIDY-strict+A-neon:medium: 1 option(s) dropped: Baroque Flourishes and Runs in Thirds: 1 problems (range) | Right now the choir moves in solid half-note blocks with several doubled leading tones (C#) and an unresolved C#5 at the final cadence, while the piano simply doubles the chords. To bring this alive in the Baroque style, we can add sparkling sixteenth-note melismas, parallel runs in thirds, a writte

### T2-P1: Build up from one melodic line

Starting point: Only Soprano 1 of the demo "Gloria (draft)" (the 8-bar melody with its words); every other part, including the piano, is empty. Whole score selected. (start: 0 rule errors (0 strict), 4 warnings, 16 sung notes, 0 piano notes)

| file | method | model | option | rule errors | strict | warnings | sung notes | sung short | piano notes | piano short | marks (dyn/orn) | tokens | secs |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `T2-P1__A-hydrogen-low__A.musicxml` | A-hydrogen:low | gemini-4-hydrogen | A Classical Chorale & Flowing Piano | 0 | 0 | 5 | 64 | 0% | 77 | 78% | 0/0 | 8,681 | 28 |
| `T2-P1__A-hydrogen-low__B.musicxml` | A-hydrogen:low | gemini-4-hydrogen | B Passing-Tone Choir & Syncopated Piano | 0 | 0 | 8 | 74 | 0% | 47 | 64% | 0/0 | 8,681 | 28 |
| `T2-P1__A-neon-medium__A.musicxml` | A-neon:medium | gemini-4-neon | A Homophonic SATB with flowing piano arpeggios | 0 | 0 | 4 | 64 | 0% | 74 | 76% | 0/0 | 37,790 | 273 |
| `T2-P1__A-neon-medium__B.musicxml` | A-neon:medium | gemini-4-neon | B Chromatic harmony with contrapuntal inner voices | 0 | 0 | 6 | 70 | 0% | 45 | 0% | 0/0 | 37,790 | 273 |
| `T2-P1__A-neon-medium__C.musicxml` | A-neon:medium | gemini-4-neon | C Festive off-beat piano with staggered 'Gloria' entries | 0 | 0 | 4 | 64 | 0% | 32 | 0% | 0/0 | 37,790 | 273 |
| `T2-P1__B-neon-medium__A.musicxml` | B-neon:medium | gemini-4-neon | A Luminous Full Choir & Flowing Piano (D major) | 1 | 1 | 31 | 129 | 0% | 77 | 78% | 24/0 | 41,735 | 313 |
| `T2-P1__B-neon-medium__B.musicxml` | B-neon:medium | gemini-4-neon | B Antiphonal Double Choir & Stately Piano (B minor) | 0 | 0 | 29 | 112 | 0% | 39 | 18% | 28/0 | 41,735 | 313 |
| `T2-P1__B-carbon-medium__A.musicxml` | B-carbon:medium | gemini-4-carbon | A Luminous Chorale with Flowing Piano | 14 | 14 | 27 | 128 | 0% | 77 | 78% | 30/0 | 51,727 | 556 |
| `T2-P1__B-carbon-medium__B.musicxml` | B-carbon:medium | gemini-4-carbon | B Antiphonal Double Choir with Pulsing Piano | 7 | 7 | 19 | 108 | 0% | 45 | 0% | 24/0 | 51,727 | 556 |
| `T2-P1__D-claude__A.musicxml` | D-claude | Claude | A Claude: other parts and piano under the original melody | 0 | 0 | 5 | 64 | 0% | 77 | 78% | 3/0 | - | - |

- A-hydrogen:low: I have harmonized your D major soprano melody for SATB choir and piano. Both options keep the lower voices in comfortable ranges, avoid doubling the C# leading tone, and keep the piano accompaniment below the soprano line.
- A-neon:medium: Your soprano melody in D major has a bold, leaping contour (including tritone drops from G5 to C#5 in bars 4 and 6) that naturally divides into two four-bar phrases ending on a half cadence in bar 4 and an authentic cadence in bar 8. I scored the accompaniment for SATB (using A1, T1, and B1 so the t
- B-neon:medium: Your soprano melody sits right on the expressive border between B minor and D major, with its half-note rhythm giving plenty of room for rich choral harmony and rhythmic drive in the piano. Here are two contrasting realizations: a luminous, full-choir D major setting with flowing arpeggiated piano, 
- B-carbon:medium: Your soprano line outlines bright D-major and B-minor colors with a dramatic leap down to C#5 in bar 4. Here are two contrasting full-ensemble settings—one homophonic with flowing piano arpeggios, and one antiphonal between the two choirs.

### T3-P1: Continue a phrase

Starting point: Soprano 1 bars 1-4 of the demo "Gloria (draft)" only (melody with its words); bars 5-8 and every other part are empty. Soprano 1 bars 5-8 selected. (start: 0 rule errors (0 strict), 2 warnings, 8 sung notes, 0 piano notes)

| file | method | model | option | rule errors | strict | warnings | sung notes | sung short | piano notes | piano short | marks (dyn/orn) | tokens | secs |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `T3-P1__A-hydrogen-low__A.musicxml` | A-hydrogen:low | gemini-4-hydrogen | A Stepwise arch to a half cadence | 0 | 0 | 2 | 18 | 0% | 0 | 0% | 0/0 | 5,415 | 14 |
| `T3-P1__A-hydrogen-low__B.musicxml` | A-hydrogen:low | gemini-4-hydrogen | B Dotted rhythm to an authentic cadence | 0 | 0 | 2 | 18 | 11% | 0 | 0% | 0/0 | 5,415 | 14 |
| `T3-P1__A-hydrogen-low__C.musicxml` | A-hydrogen:low | gemini-4-hydrogen | C Lyrical "laudamus te" to tonic | 0 | 0 | 2 | 19 | 0% | 0 | 0% | 0/0 | 5,415 | 14 |
| `T3-P1__A-neon-medium__A.musicxml` | A-neon:medium | gemini-4-neon | A Calm stepwise arch to a tonic cadence | 0 | 0 | 2 | 17 | 0% | 0 | 0% | 0/0 | 10,528 | 66 |
| `T3-P1__A-neon-medium__B.musicxml` | A-neon:medium | gemini-4-neon | B Expressive leap to a half cadence | 0 | 0 | 2 | 17 | 6% | 0 | 0% | 0/0 | 10,528 | 66 |
| `T3-P1__A-neon-medium__C.musicxml` | A-neon:medium | gemini-4-neon | C Flowing eighth-note melismas | 0 | 0 | 2 | 22 | 27% | 0 | 0% | 0/0 | 10,528 | 66 |
| `T3-P1__B-neon-medium__A.musicxml` | B-neon:medium | gemini-4-neon | A Stepwise arch to tonic | 0 | 0 | 2 | 18 | 11% | 0 | 0% | 0/0 | 8,988 | 72 |
| `T3-P1__B-neon-medium__B.musicxml` | B-neon:medium | gemini-4-neon | B Expressive leap and leading-tone cadence | 0 | 0 | 2 | 19 | 0% | 0 | 0% | 0/0 | 8,988 | 72 |
| `T3-P1__B-neon-medium__C.musicxml` | B-neon:medium | gemini-4-neon | C Subdued half cadence | 0 | 0 | 2 | 18 | 0% | 0 | 0% | 0/0 | 8,988 | 72 |
| `T3-P1__B-carbon-medium__A.musicxml` | B-carbon:medium | gemini-4-carbon | A Bright Arch to High D5 | 0 | 0 | 2 | 18 | 0% | 0 | 0% | 0/0 | 6,581 | 72 |
| `T3-P1__B-carbon-medium__B.musicxml` | B-carbon:medium | gemini-4-carbon | B Cadence in the Dominant (A Major) | 0 | 0 | 2 | 18 | 11% | 0 | 0% | 0/0 | 6,581 | 72 |
| `T3-P1__B-carbon-medium__C.musicxml` | B-carbon:medium | gemini-4-carbon | C Peaceful Descent to Low D4 | 0 | 0 | 2 | 19 | 16% | 0 | 0% | 1/0 | 6,581 | 72 |
| `T3-P1__D-claude__A.musicxml` | D-claude | Claude | A Claude by hand: a rising answer, a climax in bar 6 and a suspension at the end | 0 | 0 | 2 | 23 | 17% | 0 | 0% | 2/0 | - | - |

- A-hydrogen:low: Bar 4 ends on the leading tone C#5 ("De-"), so bar 5 should resolve up by step to D5 ("-o") before continuing the phrase. Here are three ways to complete bars 5–8 with a clear cadence.
- A-neon:medium: Bar 4 ends on the leading tone C#5 ('De-') after a downward tritone leap from G5, so bar 5 needs to resolve up to D5 ('-o') to complete both the word and the leading-tone pull. From there, here are three ways to shape bars 5–8: a calm stepwise arch closing on the tonic, a more dramatic line ending o
- B-neon:medium: Bar 4 ends on the leading tone C#5 with the syllable 'De-', so bar 5 naturally resolves to D5 to finish 'De-o' before continuing the Latin text ('et in terra pax...'). Here are three distinct ways to shape the four-bar continuation and cadence.
- B-carbon:medium: Bar 4 leaves the leading tone C#5 hanging on "De-", so bar 5 must first resolve up to D5 on "-o" before continuing the Gloria text ("et in terra pax"). From there, you can either build back up to a bright high-tonic finish, modulate to the dominant, or drop down into a quiet register to paint "pax".

## Cost of the model runs

Requests 81, sent 290,453 tokens, visible replies 206,411, hidden thinking 1,032,829, total 1,529,693. (An earlier attempt before the harness handled thinking and long waits used 2 more requests that returned nothing.) The API key cannot read spend: check the provider's usage page for money.

## Rating them

Open `ratings.csv`, give each file a score from 1 to 5 for **interest** (is it exciting?) and **musicality** (does it sound good and singable?), and say whether you would keep it. Nothing here is hidden, so compare with the starting point as you go.
