# Several scores, transposing instruments and arranging

## What exists now (Phase 1)

- **Open several scores at once.** *Open* replaces the score in the current tab as before. *Source* (toolbar) opens a MusicXML file in a **new tab, locked**: you can read it, play it, select bars and copy from it, but every edit, undo and redo is refused with a message. The *Source/Editable* button on a tab locks or unlocks it. Each tab keeps its own selection, undo history, proposals and Prof conversation.
- **Arrange for instruments** (toolbar *Arrange*). Pick the bars, pick one or more lines of the open score, and an instrument for each. A new tab opens with the new score: the same bars, key, time and tempo, the notes copied as they sound, each line moved by **whole octaves** to sit best in its instrument's range. A report says what was moved, which notes are in the extremes of the range or outside it (with bar numbers), and that words were left out for instruments that do not sing. The original is never changed.
- **Transposing instruments.** Clarinet in B♭ and A, bass clarinet, the four saxophones, horn in F, trumpet in B♭, piccolo and double bass are written in their own pitch. The score still holds **sounding (concert) pitch**, so playback, the rule checks, the analysis and what Prof and Claude read are unaffected. The staff shows, and the exported MusicXML contains, the written pitch and written key signature plus a `<transpose>` element. Clicking a note onto such a staff places the written pitch you click (the ghost note shows it) and stores what sounds.
- **MusicXML from MuseScore** is read the same way: a part's `<transpose>` (including `<octave-change>`) makes it a transposing part, its notes are converted to concert pitch, and, if the first part is transposing, the global key is converted too.
- The part menu (click a part's name) has an **Instrument** list. Changing it sets the sound, the transposition and the clef; the music keeps sounding as it was.

## MIDI files

- **Export** (Export menu > MIDI): a format-1 file with a conductor track (title, tempo, time and key signatures) and one track per part, repeats played out. It is always sounding pitch, so transposing instruments need no special handling. Muted parts are left out.
- **Import** (Open or Source, `.mid` / `.midi`; the assistant's `open_score` reads them too): one part per track and channel that plays notes, named from the track name, with the sound taken from the General MIDI program. Notes are snapped to a **16th-note grid**, spelled with sharps or flats from the file's key signature (C major, sharps, when there is none), grouped into chords, spread over up to four voices where they overlap, and tied across barlines. A line that spans both sides of middle C and has chords (a piano part) goes on a treble and a bass staff. Time and key signatures and tempo changes are kept (changes inside a bar move to the bar start). Drums (channel 10) are left out.
- The import dialog lists what was done. **MIDI carries no spelling, voices or bar structure, so treat the result as a draft to tidy.** Triplets and played-in rubato are rounded to the grid; the importer says so when more than a tenth of the notes were moved. There is no grid choice in the app yet (the function supports eighth and 32nd).
- Not read: lyrics, dynamics from velocities, pedal, pitch bend, files timed in SMPTE frames, files over 8 MB or longer than 2000 bars.

## Not done yet (in order of what I would do next)

1. Showing the source to Prof and to Claude while writing into a target (and multi-score tools in the assistant link).
2. Choir recipes: instrumental to choir (lyrics or vocalise, SATB layout), pop/lead sheet to choir.
3. Orchestration technique entries in the library, with real sources.

## Honest limits

- **Instrument ranges and transpositions are typical textbook values and have not been checked against a cited source.** The transpositions (B♭ clarinet sounds a major second lower, E♭ alto sax a major sixth lower, horn in F a perfect fifth lower, and so on) are standard and the tests pin them, but treat the ranges as a guide until a source is cited.
- Nothing here has been tried on a real MuseScore transposing file. The tests use hand-written files in the shape MuseScore writes. Please send one if you have it.
- Arranging copies and fits octaves only. It does not change key, simplify rhythm, split chords or decide what to leave out: those are for you, Prof or Claude, helped by the range report.
- Moving a note up or down a step on a transposing staff keeps the spelling of the sounding key, so the written spelling can differ from what a player would choose.
- Source tabs are not autosaved. After a reload, open the file again. The editable tab you were in is restored as before.
- The presets `clarinet`, `horn` and `trumpet` now mean the transposing instruments (B♭ clarinet, F horn, B♭ trumpet). Scores already saved keep the transposition they had (none).
