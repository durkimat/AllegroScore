# Several scores, transposing instruments and arranging

## What exists now (Phase 1)

- **Open several scores at once.** *Open* replaces the score in the current tab as before. *Source* (toolbar) opens a MusicXML file in a **new tab, locked**: you can read it, play it, select bars and copy from it, but every edit, undo and redo is refused with a message. The *Source/Editable* button on a tab locks or unlocks it. Each tab keeps its own selection, undo history, proposals and Prof conversation.
- **Arrange for instruments** (toolbar *Arrange*). Pick the bars, pick one or more lines of the open score, and an instrument for each. A new tab opens with the new score: the same bars, key, time and tempo, the notes copied as they sound, each line moved by **whole octaves** to sit best in its instrument's range. A report says what was moved, which notes are in the extremes of the range or outside it (with bar numbers), and that words were left out for instruments that do not sing. The original is never changed.
- **Transposing instruments.** Clarinet in B♭ and A, bass clarinet, the four saxophones, horn in F, trumpet in B♭, piccolo and double bass are written in their own pitch. The score still holds **sounding (concert) pitch**, so playback, the rule checks, the analysis and what Prof and Claude read are unaffected. The staff shows, and the exported MusicXML contains, the written pitch and written key signature plus a `<transpose>` element. Clicking a note onto such a staff places the written pitch you click (the ghost note shows it) and stores what sounds.
- **MusicXML from MuseScore** is read the same way: a part's `<transpose>` (including `<octave-change>`) makes it a transposing part, its notes are converted to concert pitch, and, if the first part is transposing, the global key is converted too.
- The part menu (click a part's name) has an **Instrument** list. Changing it sets the sound, the transposition and the clef; the music keeps sounding as it was.

## Choir recipes (Arrange > For choir)

Choose bars of the open score; the dialog works out which recipe fits:
- **One line: melody to four voices.** The tune goes to the soprano (whole-octave move into its range) and the library's harmoniser writes alto, tenor and bass (one chord per beat, rule-checked, the same engine Prof's "Harmonise" uses). The soprano keeps the tune's words, or sings a neutral syllable (ah by default; oo, oh, mm, la, doo are offered); the lower voices share the syllables where they move with the tune. The report lists the chords chosen, the octave move, and any theory-check findings.
- **Two to four lines: lines to voices.** Lines go from the top down: two lines to soprano and bass, three to soprano, tenor and bass, four to SATB. More than four are thinned to the highest, the lowest and two between, and the report names what was left out. Only the top voice of each staff is used. A line with chords on a one-note-at-a-time voice keeps one note of each chord (the top; the bottom for a bass). Instrumental lines have no words, so they sing the chosen syllable, held over ties and slurs.
- Three library entries describe the thinking behind this in words, for Prof and your Claude to use: `choral.instrumental-to-choir`, `choral.pop-to-choir` and `choral.vocalise`.

**Pop songs.** A lead sheet has chord symbols, which AllegroScore scores cannot hold yet, so the recipe works from the tune (the harmoniser chooses the chords itself, usually plain ones) rather than the song's own chords. For a real pop arrangement (verse pads, rhythmic backing syllables, call and answer) use the recipe as the skeleton and ask Prof or Claude, who are given `choral.pop-to-choir`, to build the textures on top. Chord symbols and a pad texture would be the next things to build.

Limits: no key change (move the key by hand if the singers need it), the harmoniser handles only simple and compound time with whole beats, and the result is a starting point to listen to and edit. The three library entries are unreviewed drafts, written from general arranging practice with no published source cited.

## Writing from a source with Prof or Claude

- With two or more scores open, the Prof panel shows **Write from**: pick the open score to work from (a newly opened source is picked for you). Select bars and staves in the source tab and the chip under the picker says what will be sent, for example *bars 2-3 of "Gloria", Soprano 1*. Then ask as normal in the score you are writing ("write this for clarinet and horn", "make a choir version of the melody").
- **Prof** gets those bars as read-only notation (sounding pitch, at most 16 bars, from the start of your selection) with an instruction to keep the melody, harmony, rhythm and form recognisable and not to copy bars into a part where they do not fit. It also gets one line per instrument it is writing for: the sounding range, the comfortable range, and that transposing instruments are still written in sounding pitch in the notation.
- **Your Claude** is told in the message it is handed, and through the link: `get_live_selection` lists the other open scores and instruments, and the new `get_live_source` tool reads source bars (chosen ones by default, or any bars and parts asked for, 16 bars at a time). Claude answers with `propose_to_app` for the main score as before.
- The source is never changed by any of this, and nothing is sent when "nothing (just this score)" is chosen. If the score you are in is itself a locked source, no source is sent.
- Combine with **Arrange** when you want the mechanical copy first (octave fitting and a range report) and Prof or Claude to refine it.

## MIDI files

- **Export** (Export menu > MIDI): a format-1 file with a conductor track (title, tempo, time and key signatures) and one track per part, repeats played out. It is always sounding pitch, so transposing instruments need no special handling. Muted parts are left out.
- **Import** (Open or Source, `.mid` / `.midi`; the assistant's `open_score` reads them too): one part per track and channel that plays notes, named from the track name, with the sound taken from the General MIDI program. Notes are snapped to a **16th-note grid**, spelled with sharps or flats from the file's key signature (C major, sharps, when there is none), grouped into chords, spread over up to four voices where they overlap, and tied across barlines. A line that spans both sides of middle C and has chords (a piano part) goes on a treble and a bass staff. Time and key signatures and tempo changes are kept (changes inside a bar move to the bar start). Drums (channel 10) are left out.
- The import dialog lists what was done. **MIDI carries no spelling, voices or bar structure, so treat the result as a draft to tidy.** Triplets and played-in rubato are rounded to the grid; the importer says so when more than a tenth of the notes were moved. There is no grid choice in the app yet (the function supports eighth and 32nd).
- Not read: lyrics, dynamics from velocities, pedal, pitch bend, files timed in SMPTE frames, files over 8 MB or longer than 2000 bars.

## Chord symbols and the pad texture

- **Chord symbols** live on the bars (Arrange tab, **Chord**): write `C | G7 C | C Am | G C`, one group per bar, bars separated by `|`. Chords in a bar share it evenly; `C Am@3` puts Am on beat 3; `-` is a bar with none. Spellings like `Am`, `A-`, `Amin`, `Cmaj7`, `Bb7`, `F/A`, `Gsus4`, `Ddim`, `Bm7b5` are all read and written back in one tidy form. They draw above the staff, play nothing, move with a whole-score transposition, and are saved in MusicXML as `<harmony>` (so MuseScore shows them) and read back from it.
- Prof and the connected assistant see them as `chords="C Am7@3"` on the bar line of the notation, and can set them the same way in a replacement.
- **For choir, from a melody:** if the bars have chord symbols the harmoniser follows them where they fit the tune note and are chords it writes (the diatonic triads and V7; a seventh or sixth counts as its triad). Where a symbol does not fit, it falls back to its own choice, and the report says how many beats followed the symbols. With no symbols it chooses the chords, and writes them above the staff so you can correct them.
- **Backing** in the choir dialog: *Hymn style* (every voice moves with the tune) or *Pad* (alto and tenor hold each chord on "oo", tied across bars; the bass keeps its moving line on "doo"; the soprano keeps the tune). The pad holds the voicing chosen where each chord begins, so it keeps the rule-checked spacing at that moment but the bass moving under it is not re-checked against the held notes beyond what the usual checks report.

## Not done yet (in order of what I would do next)

1. A modern orchestration source (the 82 entries written so far, in `orchestration.*` and `choral.*`, all come from one treatise: Rimsky-Korsakov's *Principles of Orchestration*, 1912, public domain, every chapter and the preface; it describes a late-Romantic Russian orchestra, the entries have no notated examples because I read the text only, and nothing comes from a modern text).
2. Pad refinements done: three choices once *Pad* is picked in the choir dialog. *Pulse* re-sounds the chord on every beat, alternating "doo" and "wap". *Open voicing* drops the tenor an octave where its range and the bass allow. *Answer in the tune's rests* gives alto and tenor short "wap" notes on the chord that was playing, from the second beat of a rest on. Not done: the answer is the chord, not an echo of the tune's last phrase; syllable choices are fixed ("oo", "doo", "wap").

## Honest limits

- **Instrument ranges and transpositions are typical textbook values and have not been checked against a cited source.** The transpositions (B♭ clarinet sounds a major second lower, E♭ alto sax a major sixth lower, horn in F a perfect fifth lower, and so on) are standard and the tests pin them, but treat the ranges as a guide until a source is cited.
- Nothing here has been tried on a real MuseScore transposing file. The tests use hand-written files in the shape MuseScore writes. Please send one if you have it.
- Arranging copies and fits octaves only. It does not change key, simplify rhythm, split chords or decide what to leave out: those are for you, Prof or Claude, helped by the range report.
- Moving a note up or down a step on a transposing staff keeps the spelling of the sounding key, so the written spelling can differ from what a player would choose.
- Source tabs are not autosaved. After a reload, open the file again. The editable tab you were in is restored as before.
- The presets `clarinet`, `horn` and `trumpet` now mean the transposing instruments (B♭ clarinet, F horn, B♭ trumpet). Scores already saved keep the transposition they had (none).
