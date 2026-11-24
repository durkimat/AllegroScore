# Quality benchmark: is Prof's music actually better?

Generated from `manifest.json` on 2026-11-24. Everything here can be opened in AllegroScore (Open) to look at and listen to. File names say what each one is: `<task>-<prompt>__<method>-<model>[-<effort>]__<option>.musicxml`.

## Starting points

| id | what it is | rule errors | rule warnings |
|---|---|---|---|
| `starts/T1__start.musicxml` | The demo "Gloria (draft)": 8 bars in D major, 8 vocal parts and piano, all voices moving in parallel half-note block chords (plain by design). Whole score selected. | 106 | 27 |
| `starts/T2__start.musicxml` | Only Soprano 1 of the demo "Gloria (draft)" (the 8-bar melody with its words); every other part, including the piano, is empty. Whole score selected. | 0 | 4 |
| `starts/T3__start.musicxml` | Soprano 1 bars 1-4 of the demo "Gloria (draft)" only (melody with its words); bars 5-8 and every other part are empty. Soprano 1 bars 5-8 selected. | 0 | 2 |

## Prompts (exact words)

- **T1-P1** (Whole score): "Make this more musically interesting and expressive while keeping it singable and keeping the words under the notes."
- **T1-P2** (Whole score): "ok - make this truly exciting. Throw as many barque period embelishments at it you can muster. The piano part needs to be far more complex and interesting, and I expect vocal parts to have runs and flourishes, and to have lovels runs in thrids - the sort of thing you'd expect in baroque music"
- **T2-P1** (Build up from one melodic line): "Write the other vocal parts and a piano accompaniment under this soprano melody. Make it musically interesting and keep the words under the notes."
- **T3-P1** (Continue a phrase): "Continue this soprano melody for the next four bars, ending with a clear cadence, and keep the words going."

## Methods

- **A**: Prof as shipped: the theory library, the rule checks, one retry, and options that still break a rule are dropped.
- **B**: The same model asked bare: no library, no analysis, no checks. Only the notation has to parse and each bar has to add up; rule problems are counted, nothing is dropped.
- **D**: Hand-written by Claude (no model service used). Claude chose the soprano melody, chords, texture, dynamics and piano; the library harmoniser wrote alto, tenor and bass under those chords; Claude wrote bar 8. See reference/ for the notation.
- Models: `hydrogen` = gemini-4-hydrogen (fast), `neon` = gemini-4-neon (deeper), `carbon` = gemini-4-carbon (deepest). The suffix (`low`, `medium`, `high`) is the thinking effort; none means the model default.

## How each result measured

"Rule errors" is how many times this engine's voice-leading rules were broken in the whole score (so compare with the starting point above). It counts any two sung parts moving together in unison or octaves as a parallel-octave error, so it is harsh on eight-part homophony. "Sung short notes" is the share of sung notes shorter than a quarter note and "piano short notes" the same for the piano: crude measures of movement. They say nothing about whether the music is good: that is what the ratings are for. Tokens (thinking included) and seconds are for the whole run that produced the options, so every option from one run shows the same figure. "Piano notes" and "sung notes" count notes and chords; in the whole-score tasks the raw (B) runs often write many more notes than the starting point.

### T1-P1: Whole score

Starting point: The demo "Gloria (draft)": 8 bars in D major, 8 vocal parts and piano, all voices moving in parallel half-note block chords (plain by design). Whole score selected. (start: 106 rule errors, 27 warnings, 128 sung notes, 32 piano notes)

| file | method | model | option | rule errors | warnings | sung notes | sung short | piano notes | piano short | marks (dyn/orn) | tokens | secs |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `T1-P1__A-hydrogen-low__A.musicxml` | A-hydrogen:low | gemini-4-hydrogen | A Smooth Voice Leading & Cadences | 84 | 27 | 129 | 0% | 32 | 0% | 0/0 | 8,827 | 23 |
| `T1-P1__A-hydrogen-low__B.musicxml` | A-hydrogen:low | gemini-4-hydrogen | B Flowing Rhythm & Dynamic Shaping | 82 | 32 | 135 | 0% | 32 | 0% | 4/0 | 8,827 | 23 |
| `T1-P1__A-hydrogen-low__C.musicxml` | A-hydrogen:low | gemini-4-hydrogen | C Antiphonal Choir Texture | 50 | 20 | 97 | 0% | 32 | 0% | 3/0 | 8,827 | 23 |
| `T1-P1__A-neon-medium__A.musicxml` | A-neon:medium | gemini-4-neon | A Clean Antiphonal Voice Leading | 0 | 0 | 64 | 0% | 45 | 0% | 20/0 | 59,471 | 381 |
| `T1-P1__A-neon-medium__B.musicxml` | A-neon:medium | gemini-4-neon | B Antiphonal choirs with dotted lilt | 0 | 20 | 77 | 13% | 47 | 0% | 18/0 | 59,471 | 381 |
| `T1-P1__A-neon-medium__C.musicxml` | A-neon:medium | gemini-4-neon | C Lyrical Contrapuntal Setting with Suspensions | 0 | 0 | 69 | 0% | 77 | 78% | 19/0 | 59,471 | 381 |
| `T1-P1__B-neon-medium__A.musicxml` | B-neon:medium | gemini-4-neon | A Lyrical Voice-Leading & Flowing Piano | 44 | 7 | 144 | 3% | 75 | 75% | 36/0 | 34,232 | 201 |
| `T1-P1__B-neon-medium__B.musicxml` | B-neon:medium | gemini-4-neon | B Antiphonal Upper & Lower Choirs | 16 | 1 | 97 | 2% | 34 | 0% | 32/0 | 34,232 | 201 |
| `T1-P1__B-neon-medium__C.musicxml` | B-neon:medium | gemini-4-neon | C Antiphonal Festive Gloria | 23 | 4 | 135 | 19% | 58 | 14% | 40/0 | 34,232 | 201 |
| `T1-P1__B-carbon-medium__A.musicxml` | B-carbon:medium | gemini-4-carbon | A Natural Word-Stress Rhythm and Independent Voice-Leading | 20 | 33 | 129 | 0% | 32 | 0% | 32/0 | 58,095 | 670 |
| `T1-P1__B-carbon-medium__B.musicxml` | B-carbon:medium | gemini-4-carbon | B Antiphonal Choir Dialogue with Flowing Piano | 5 | 13 | 101 | 0% | 43 | 0% | 46/0 | 58,095 | 670 |
| `T1-P1__D-claude__A.musicxml` | D-claude | Claude | A Claude by hand: clearer lines, a half cadence and a 4-3 suspension | 0 | 1 | 94 | 9% | 77 | 78% | 6/0 | - | - |

- A-hydrogen:low: Right now the choir moves in rigid half-note block chords with several large leaps and unresolved leading tones (such as C#5 jumping to F#5 in bar 2 and bar 8). Here are three ways to make the line more expressive and singable.
- A-neon:medium: Right now all eight choir parts move together in half-note block chords, which creates continuous parallel octaves and fifths, tripled leading tones (C#) that leap instead of resolving, awkward tritone leaps in the sopranos and altos, and a very low Bass 2 line. Here are three ways to open up the te
- B-neon:medium: Right now all eight voices move in identical half-note root-position blocks, which creates parallel octaves and fifths, awkward leaps (like the soprano tritone in bar 6), and a very low D2 for Bass 2. Here are three genuinely different ways to make the passage more expressive and singable while keep
- B-carbon:medium: Right now all eight voices move in rigid half-note block chords with parallel octaves and fifths, flattening the natural stress of the Latin text. Adding rhythmic prosody, independent voice-leading, dynamic shaping, or antiphonal contrast brings the setting to life while keeping every line lyrical a

### T1-P2: Whole score

Starting point: The demo "Gloria (draft)": 8 bars in D major, 8 vocal parts and piano, all voices moving in parallel half-note block chords (plain by design). Whole score selected. (start: 106 rule errors, 27 warnings, 128 sung notes, 32 piano notes)

| file | method | model | option | rule errors | warnings | sung notes | sung short | piano notes | piano short | marks (dyn/orn) | tokens | secs |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `T1-P2__A-hydrogen-low__A.musicxml` | A-hydrogen:low | gemini-4-hydrogen | A Baroque Concertato Duet & Motoric Continuo | 22 | 77 | 220 | 42% | 182 | 99% | 2/0 | 18,112 | 37 |
| `T1-P2__A-neon-medium__A.musicxml` | A-neon:medium | gemini-4-neon | A Baroque Concertato Duet with Sixteenth-Note Figuration | 0 | 10 | 185 | 70% | 182 | 99% | 7/0 | 65,873 | 449 |
| `T1-P2__A-neon-medium__B.musicxml` | A-neon:medium | gemini-4-neon | B Baroque Concertato & Antiphonal Runs | 0 | 22 | 199 | 74% | 186 | 99% | 19/0 | 65,873 | 449 |
| `T1-P2__B-neon-medium__A.musicxml` | B-neon:medium | gemini-4-neon | A Vivaldi Concertato: Parallel-Thirds Coloratura & Driving Continuo | 81 | 188 | 512 | 87% | 187 | 98% | 30/0 | 27,869 | 193 |
| `T1-P2__B-neon-medium__B.musicxml` | B-neon:medium | gemini-4-neon | B Handelian Polychoral Antiphony & French-Overture Keyboard | 42 | 112 | 393 | 81% | 183 | 96% | 34/0 | 27,869 | 193 |
| `T1-P2__B-carbon-medium__A.musicxml` | B-carbon:medium | gemini-4-carbon | A Vivaldian Concerto Flourishes & Cascading Thirds | 63 | 147 | 464 | 81% | 190 | 99% | 10/0 | 31,268 | 303 |
| `T1-P2__B-carbon-medium__B.musicxml` | B-carbon:medium | gemini-4-carbon | B Handelian Coronation Style: Dotted Figures, Tiratas & Double Trills | 87 | 168 | 486 | 80% | 221 | 99% | 10/0 | 31,268 | 303 |
| `T1-P2__D-claude__A.musicxml` | D-claude | Claude | A Claude by hand: baroque runs in thirds, trills, busy piano | 0 | 2 | 139 | 43% | 167 | 90% | 6/2 | - | - |

- A-hydrogen:low: 1 option(s) dropped: Baroque Flourishes & Arpeggiated Piano: 5 problems (other, range) | To bring out a thrilling Baroque character, we can transform the homophonic half-note texture into florid vocal runs in thirds for the upper voices, supported by a driving, arpeggiated keyboard accompaniment. I have also resolved the leading tones cleanly and kept the piano below the vocal tessitura
- A-neon:medium: Your original Gloria has a sturdy D-major progression, but the block half-notes and unison/octave doublings across all eight voices hold back the Baroque sparkle and create parallel octaves and unresolved leading tones (C# jumping away from D). Here are two Baroque makeovers packed with written-out 
- B-neon:medium: Your original eight bars have a strong Baroque harmonic skeleton (I–IV–V–I–vi–ii–V7), which is ideal for festive coloratura and keyboard figuration. I've written two contrasting Baroque transformations: one in the driving, concertato style of Vivaldi's Gloria with soaring parallel-thirds runs and a 
- B-carbon:medium: Your eight-part harmonic framework in D major follows a classic Baroque sequential progression, and the paired upper voices are already spaced in thirds, making them ideal for virtuosic division writing. Here are two distinct Baroque transformations—one built on Vivaldian concerto-grosso 16th-note r

### T2-P1: Build up from one melodic line

Starting point: Only Soprano 1 of the demo "Gloria (draft)" (the 8-bar melody with its words); every other part, including the piano, is empty. Whole score selected. (start: 0 rule errors, 4 warnings, 16 sung notes, 0 piano notes)

| file | method | model | option | rule errors | warnings | sung notes | sung short | piano notes | piano short | marks (dyn/orn) | tokens | secs |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `T2-P1__A-hydrogen-low__A.musicxml` | A-hydrogen:low | gemini-4-hydrogen | A Classical Chorale & Flowing Piano | 0 | 5 | 64 | 0% | 77 | 78% | 0/0 | 8,681 | 28 |
| `T2-P1__A-hydrogen-low__B.musicxml` | A-hydrogen:low | gemini-4-hydrogen | B Passing-Tone Choir & Syncopated Piano | 0 | 8 | 74 | 0% | 47 | 64% | 0/0 | 8,681 | 28 |
| `T2-P1__A-neon-medium__A.musicxml` | A-neon:medium | gemini-4-neon | A Homophonic SATB with flowing piano arpeggios | 0 | 4 | 64 | 0% | 74 | 76% | 0/0 | 37,790 | 273 |
| `T2-P1__A-neon-medium__B.musicxml` | A-neon:medium | gemini-4-neon | B Chromatic harmony with contrapuntal inner voices | 0 | 6 | 70 | 0% | 45 | 0% | 0/0 | 37,790 | 273 |
| `T2-P1__A-neon-medium__C.musicxml` | A-neon:medium | gemini-4-neon | C Festive off-beat piano with staggered 'Gloria' entries | 0 | 4 | 64 | 0% | 32 | 0% | 0/0 | 37,790 | 273 |
| `T2-P1__B-neon-medium__A.musicxml` | B-neon:medium | gemini-4-neon | A Luminous Full Choir & Flowing Piano (D major) | 1 | 31 | 129 | 0% | 77 | 78% | 24/0 | 41,735 | 313 |
| `T2-P1__B-neon-medium__B.musicxml` | B-neon:medium | gemini-4-neon | B Antiphonal Double Choir & Stately Piano (B minor) | 0 | 29 | 112 | 0% | 39 | 18% | 28/0 | 41,735 | 313 |
| `T2-P1__B-carbon-medium__A.musicxml` | B-carbon:medium | gemini-4-carbon | A Luminous Chorale with Flowing Piano | 14 | 27 | 128 | 0% | 77 | 78% | 30/0 | 51,727 | 556 |
| `T2-P1__B-carbon-medium__B.musicxml` | B-carbon:medium | gemini-4-carbon | B Antiphonal Double Choir with Pulsing Piano | 7 | 19 | 108 | 0% | 45 | 0% | 24/0 | 51,727 | 556 |
| `T2-P1__D-claude__A.musicxml` | D-claude | Claude | A Claude: other parts and piano under the original melody | 0 | 5 | 64 | 0% | 77 | 78% | 3/0 | - | - |

- A-hydrogen:low: I have harmonized your D major soprano melody for SATB choir and piano. Both options keep the lower voices in comfortable ranges, avoid doubling the C# leading tone, and keep the piano accompaniment below the soprano line.
- A-neon:medium: Your soprano melody in D major has a bold, leaping contour (including tritone drops from G5 to C#5 in bars 4 and 6) that naturally divides into two four-bar phrases ending on a half cadence in bar 4 and an authentic cadence in bar 8. I scored the accompaniment for SATB (using A1, T1, and B1 so the t
- B-neon:medium: Your soprano melody sits right on the expressive border between B minor and D major, with its half-note rhythm giving plenty of room for rich choral harmony and rhythmic drive in the piano. Here are two contrasting realizations: a luminous, full-choir D major setting with flowing arpeggiated piano, 
- B-carbon:medium: Your soprano line outlines bright D-major and B-minor colors with a dramatic leap down to C#5 in bar 4. Here are two contrasting full-ensemble settings—one homophonic with flowing piano arpeggios, and one antiphonal between the two choirs.

### T3-P1: Continue a phrase

Starting point: Soprano 1 bars 1-4 of the demo "Gloria (draft)" only (melody with its words); bars 5-8 and every other part are empty. Soprano 1 bars 5-8 selected. (start: 0 rule errors, 2 warnings, 8 sung notes, 0 piano notes)

| file | method | model | option | rule errors | warnings | sung notes | sung short | piano notes | piano short | marks (dyn/orn) | tokens | secs |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `T3-P1__A-hydrogen-low__A.musicxml` | A-hydrogen:low | gemini-4-hydrogen | A Stepwise arch to a half cadence | 0 | 2 | 18 | 0% | 0 | 0% | 0/0 | 5,415 | 14 |
| `T3-P1__A-hydrogen-low__B.musicxml` | A-hydrogen:low | gemini-4-hydrogen | B Dotted rhythm to an authentic cadence | 0 | 2 | 18 | 11% | 0 | 0% | 0/0 | 5,415 | 14 |
| `T3-P1__A-hydrogen-low__C.musicxml` | A-hydrogen:low | gemini-4-hydrogen | C Lyrical "laudamus te" to tonic | 0 | 2 | 19 | 0% | 0 | 0% | 0/0 | 5,415 | 14 |
| `T3-P1__A-neon-medium__A.musicxml` | A-neon:medium | gemini-4-neon | A Calm stepwise arch to a tonic cadence | 0 | 2 | 17 | 0% | 0 | 0% | 0/0 | 10,528 | 66 |
| `T3-P1__A-neon-medium__B.musicxml` | A-neon:medium | gemini-4-neon | B Expressive leap to a half cadence | 0 | 2 | 17 | 6% | 0 | 0% | 0/0 | 10,528 | 66 |
| `T3-P1__A-neon-medium__C.musicxml` | A-neon:medium | gemini-4-neon | C Flowing eighth-note melismas | 0 | 2 | 22 | 27% | 0 | 0% | 0/0 | 10,528 | 66 |
| `T3-P1__B-neon-medium__A.musicxml` | B-neon:medium | gemini-4-neon | A Stepwise arch to tonic | 0 | 2 | 18 | 11% | 0 | 0% | 0/0 | 8,988 | 72 |
| `T3-P1__B-neon-medium__B.musicxml` | B-neon:medium | gemini-4-neon | B Expressive leap and leading-tone cadence | 0 | 2 | 19 | 0% | 0 | 0% | 0/0 | 8,988 | 72 |
| `T3-P1__B-neon-medium__C.musicxml` | B-neon:medium | gemini-4-neon | C Subdued half cadence | 0 | 2 | 18 | 0% | 0 | 0% | 0/0 | 8,988 | 72 |
| `T3-P1__B-carbon-medium__A.musicxml` | B-carbon:medium | gemini-4-carbon | A Bright Arch to High D5 | 0 | 2 | 18 | 0% | 0 | 0% | 0/0 | 6,581 | 72 |
| `T3-P1__B-carbon-medium__B.musicxml` | B-carbon:medium | gemini-4-carbon | B Cadence in the Dominant (A Major) | 0 | 2 | 18 | 11% | 0 | 0% | 0/0 | 6,581 | 72 |
| `T3-P1__B-carbon-medium__C.musicxml` | B-carbon:medium | gemini-4-carbon | C Peaceful Descent to Low D4 | 0 | 2 | 19 | 16% | 0 | 0% | 1/0 | 6,581 | 72 |
| `T3-P1__D-claude__A.musicxml` | D-claude | Claude | A Claude by hand: a rising answer, a climax in bar 6 and a suspension at the end | 0 | 2 | 23 | 17% | 0 | 0% | 2/0 | - | - |

- A-hydrogen:low: Bar 4 ends on the leading tone C#5 ("De-"), so bar 5 should resolve up by step to D5 ("-o") before continuing the phrase. Here are three ways to complete bars 5–8 with a clear cadence.
- A-neon:medium: Bar 4 ends on the leading tone C#5 ('De-') after a downward tritone leap from G5, so bar 5 needs to resolve up to D5 ('-o') to complete both the word and the leading-tone pull. From there, here are three ways to shape bars 5–8: a calm stepwise arch closing on the tonic, a more dramatic line ending o
- B-neon:medium: Bar 4 ends on the leading tone C#5 with the syllable 'De-', so bar 5 naturally resolves to D5 to finish 'De-o' before continuing the Latin text ('et in terra pax...'). Here are three distinct ways to shape the four-bar continuation and cadence.
- B-carbon:medium: Bar 4 leaves the leading tone C#5 hanging on "De-", so bar 5 must first resolve up to D5 on "-o" before continuing the Gloria text ("et in terra pax"). From there, you can either build back up to a bright high-tonic finish, modulate to the dominant, or drop down into a quiet register to paint "pax".

## Cost of the model runs

Requests 22, sent 74,063 tokens, visible replies 57,455, hidden thinking 343,674, total 475,192. (An earlier attempt before the harness handled thinking and long waits used 2 more requests that returned nothing.) The API key cannot read spend: check the provider's usage page for money.

## Rating them

Open `ratings.csv`, give each file a score from 1 to 5 for **interest** (is it exciting?) and **musicality** (does it sound good and singable?), and say whether you would keep it. Nothing here is hidden, so compare with the starting point as you go.
