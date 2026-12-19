# Several scores, transposing instruments and arranging

## What exists now (Phase 1)

- **Open several scores at once.** *Open* replaces the score in the current tab as before. *Source* (toolbar) opens a MusicXML file in a **new tab, locked**: you can read it, play it, select bars and copy from it, but every edit, undo and redo is refused with a message. The *Source/Editable* button on a tab locks or unlocks it. Each tab keeps its own selection, undo history, proposals and Prof conversation.
- **Arrange for instruments** (toolbar *Arrange*). Pick the bars, pick one or more lines of the open score, and an instrument for each. A new tab opens with the new score: the same bars, key, time and tempo, the notes copied as they sound, each line moved by **whole octaves** to sit best in its instrument's range. A report says what was moved, which notes are in the extremes of the range or outside it (with bar numbers), and that words were left out for instruments that do not sing. The original is never changed.
- **Transposing instruments.** Clarinet in B♭ and A, bass clarinet, the four saxophones, horn in F, trumpet in B♭, piccolo and double bass are written in their own pitch. The score still holds **sounding (concert) pitch**, so playback, the rule checks, the analysis and what Prof and Claude read are unaffected. The staff shows, and the exported MusicXML contains, the written pitch and written key signature plus a `<transpose>` element. Clicking a note onto such a staff places the written pitch you click (the ghost note shows it) and stores what sounds.
- **MusicXML from MuseScore** is read the same way: a part's `<transpose>` (including `<octave-change>`) makes it a transposing part, its notes are converted to concert pitch, and, if the first part is transposing, the global key is converted too.
- The part menu (click a part's name) has an **Instrument** list. Changing it sets the sound, the transposition and the clef; the music keeps sounding as it was.

## Not done yet (in order of what I would do next)

1. MIDI file import and export (you asked for this soon; export exists in the app already, import does not).
2. Showing the source to Prof and to Claude while writing into a target (and multi-score tools in the assistant link).
3. Choir recipes: instrumental to choir (lyrics or vocalise, SATB layout), pop/lead sheet to choir.
4. Orchestration technique entries in the library, with real sources.

## Honest limits

- **Instrument ranges and transpositions are typical textbook values and have not been checked against a cited source.** The transpositions (B♭ clarinet sounds a major second lower, E♭ alto sax a major sixth lower, horn in F a perfect fifth lower, and so on) are standard and the tests pin them, but treat the ranges as a guide until a source is cited.
- Nothing here has been tried on a real MuseScore transposing file. The tests use hand-written files in the shape MuseScore writes. Please send one if you have it.
- Arranging copies and fits octaves only. It does not change key, simplify rhythm, split chords or decide what to leave out: those are for you, Prof or Claude, helped by the range report.
- Moving a note up or down a step on a transposing staff keeps the spelling of the sounding key, so the written spelling can differ from what a player would choose.
- Source tabs are not autosaved. After a reload, open the file again. The editable tab you were in is restored as before.
- The presets `clarinet`, `horn` and `trumpet` now mean the transposing instruments (B♭ clarinet, F horn, B♭ trumpet). Scores already saved keep the transposition they had (none).
