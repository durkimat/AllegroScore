# Tests for you (running list)

Things only a person can check, newest first. Each says what to do, what to look for, and how it was built. When you have done one, tell me the result (or just "fine") and I will tick it and record anything you found.

How to get the latest build: restart the docker stack (it rebuilds from the project folder). Your compose command needs `node tools/fetch-soundfont.mjs` between `npm ci` and `npm run build` for the sound bank. The browser checks I run myself (355 of them) are not repeated here: this list is about sound, feel and judgement.

## Open

### Several scores and transposing instruments (new)
Read `docs/ARRANGING.md` for what exists and what does not.
- [ ] **A real MuseScore file with transposing instruments.** Export one from MuseScore (a band or orchestral piece with clarinet, horn or saxophone) as MusicXML and open it with *Open*. Do the clarinet and horn staves read as written (the clarinet a tone above what sounds), and does Play sound the right notes with the other parts? Export it again and open that in MuseScore: same notes and instruments? If anything is a tone or octave out, tell me which instrument.
- [ ] **Source and arrange.** *Source* opens a file in a locked tab. Select bars (or type them) in *Arrange*, choose an instrument for a line and press *Create score*. Is the result playable, in a sensible octave, and is the report understandable? Try a high soprano line for tuba and a low bass line for flute: does the report say they do not fit?
- [ ] **MIDI in and out.** Open a MIDI file you know (a hymn, a pop song, something from a keyboard). Does the import dialog make sense? Are the notes right, and are the bars, the key and the tempo? Where does it go wrong: wrong note spellings, rhythms rounded wrongly (triplets), voices that look odd, a piano part split badly between the staves? Then Export > MIDI from a score of yours and open it in another program (MuseScore, a DAW): same notes, instruments and tempo?
- [ ] **Write from a source.** Open a piece with *Source*, select some bars and one line in it, switch to a new score with a clarinet or horn part (New > or add a part), and ask Prof (or your Claude) "write this melody for clarinet, with a simple horn accompaniment". Is the result recognisably the source, in the right octave, in range? Does the Write from chip in the Prof panel say what you expect? With your Claude: does it read the source by itself and answer in the main score?
- [ ] **Choir recipes.** In *Arrange* choose **For choir**. (a) With a single tune (a hymn or folk melody, or one line of a pop song), press Create: does the four-part setting sound like a sensible hymn-style harmony, in good ranges? Does "ah" sit well, and do the lower voices' words line up? (b) With a score of several lines (a string quartet or band piece), does it put the lines on sensible voices? Tell me where it goes wrong. (c) The library entries `choral.instrumental-to-choir`, `choral.pop-to-choir` and `choral.vocalise` are my drafts from general practice: do they match what a choral arranger would tell you?
- [ ] **Chord symbols and the pad texture.** Select a few bars, open the *Arrange* tab and press **Chord**. Type the chords of a song you know (`C | Am | F G | C`). Do they sit above the right beats? Export MusicXML and open it in MuseScore: are the same chords shown, with the right spelling (flats, slash bass, sevenths)? Then Arrange → For choir with one line of the song and *Backing: Pad*. Does the harmony follow your chords (the report says how many beats), do alto and tenor hold each chord on "oo", and does the bass move sensibly on "doo"? Tell me which chords it refuses and what you would want instead.
- [ ] **Ranges.** Do the playable and comfortable ranges for the instruments you know match what a player would tell you? I took them from standard textbook values and have not cited a source.

### Claude (or another assistant) working on your scores
- [ ] Follow `docs/MCP.md` to connect Claude Desktop (or Claude Code). Then try: export a score from AllegroScore into the workspace folder and ask Claude for two versions of four bars with the lower parts moving more. Did it find sensible techniques? Did the options open in AllegroScore and sound like what it said? Did it tell you about problems honestly? Note anything confusing in the setup, and roughly how much of your Claude allowance a session used.

- [ ] **Your Claude, chat-first.** Update and restart the app container, hard-refresh, and open a NEW Claude Code chat (so it loads the rebuilt connector). In the Prof panel choose **Your Claude**: within a few seconds it should say "Found Claude". Select some bars, then in the Claude chat say what you want ("make the alto more flowing in the bars I selected"). Claude should ask you once to confirm the app's address: say yes. Does the panel turn to "connected" and do Claude's options appear as cards? Then close that chat and open another: does it link without asking? Was every step clear without reading any other page? Tell me exactly where you hesitated or what the panel or Claude said if anything failed.
- [ ] **Switching.** Flip between **Model service** and **Your Claude** a few times. Is it always obvious which one is answering? Does Model service work as before?
- [ ] **Counterpoint figures.** Prof panel > Texture now opens with how often the lower parts move while the tune holds, next to the Bach chorale figures. Are the numbers meaningful on a piece you know? Does "Ask Prof for more flow" fill the request box sensibly?

### The composing pilot
- [x] **Rate the pilot pieces** (done 2026-11-26; results in `docs/PROF-PILOT-PLAN.md`).
- [ ] **If you can, share your Greensleeves example with a second flowing melody** (a score, or a recording or MIDI). It would show what you mean by free-flowing. It would be used to understand the techniques, not copied.

### Sound
**The sampled choir and other instruments only play on an `https` address or on `localhost`.** At a plain `http://<network address>:4173` the browser blocks them and the basic synthesiser plays (the recorded piano still works). The listening screens say which sounds are in use. Do the sound tests below only once that line says "sampled instruments". **Fixed 2026-11-26:** the sampled choir was about five times too quiet and could be silent in the editor after a reload or a pause; restart the app before testing.
- [ ] After restarting: is the choir now clear and close, at a level that sits well with the piano? Press Play, Stop, wait ten seconds, Play again: still there?
- [ ] **Prof's "Hear it anyway"** (shown when an option fails the checks): can you hear and accept one? Is it worth hearing?
- [ ] **The new instrument sounds.** Setup: tick "Use sampled instruments", press Play on the demo or any piece. First play downloads about 40 MB (the Setup dialog shows progress). Listen for: choir, strings, organ and winds now come from a General MIDI sound bank, the piano from a real piano recording. Is it clearly better than the old synthesiser? Does the choir sound acceptable, or is it still the weak point? (The choir in this bank is an older sustained "aah", so expect better, not great.) Also check: does playing stop cleanly when you press Stop, with no leftover notes?
- [ ] **Re-hear your best pieces with the new sound.** In the Listening test, "Compare Prof's pieces", replay the pieces you rated 4-5 (for example the F1 "Staggered Build" ones). Do they come up a level, as you suspected? That tells us whether the sound was holding the ratings down.

### Texture notes and the rhythm map
- [ ] **Texture section in the Prof panel** (under Problems). Open it on a score of your own. Are the notes useful or noisy? Is "I meant this" enough to quiet one? Does "Show where" select the right bars? Does the rhythm map make block chords obvious (solid shaded stripes)? Note anything the engine should have flagged but did not.

### Rule checker on split parts (divisi)
- [ ] Parts that split into two notes are now checked along their top and bottom notes. If you have a score with divisi, open the Problems panel: are the new findings right, or does it object to doublings you meant? Check that it says what it could not check (for example the piano's chords).
- [ ] Play the rewritten eight-part example (`choral.eight-part-writing` in the library). Does it sound like a good eight-part I to V?

### Chord reading
- [ ] **Prof's library choices** (now picked by the model; one extra short request per question). When you ask Prof something in everyday words, are the techniques it cites the ones you would expect?
- [ ] **Does Prof name chords as you would?** The engine now looks at half-beats and uses the key to pick between readings (agreement with human analysts on chord roots: 68% to 74%). Open a score you know well (a hymn, a Bach chorale, a simple song), ask Prof for the harmony or open the chord labels, and check ten bars. Note where the label is wrong (a passing note read as a chord, an inversion with the wrong root, a secondary dominant missed). Those examples are what the next improvement needs. Also check that labels do not flicker: one chord per bar of a slow hymn should not turn into several.

### What is going on here? (learning from music)
- [ ] **Try a few cards** in `benchmarks/learning/cards.md` (25 passages from five songs; files in `benchmarks/learning/scores/`). Do one song first (the Robert Schumann is the shortest). The main question is about the picking, not your theory: **are these passages worth asking about?** Mark each "interesting" or "nothing there", note anything striking the report missed, and say whether the questions are easy to answer. Reply in your own words and I will add your comments to the backlog. Known flaw: an invisible gap in the piano part is skipped on import, so some notes in bar 2 of the Robert Schumann (and bar 1 of the Chaminade) may play at the wrong time.

### Mark the explanations (about 20 minutes)
- [ ] `benchmarks/accuracy/2026-11-26-gemini-4-neon-to-mark.md`: 20 short answers. Tick each point an answer gets right and note anything false. Two methods are mixed up and unlabelled: **do not open the `-key.csv` file until you have finished.**

### Pairwise comparison
- [ ] **"Which do you prefer? (pairs)"** (Listening test). Try ten pairs. Is it easier and more natural than 1-5 ratings? Are the pairs sensible (same request, different methods)? Is anything missing (a replay button, a way to hear both in a row)? Press "Results so far" and check the table makes sense. A few pairs come back later with the order swapped and no label (hidden repeats): after you have done about 15 pairs, the results show how many of those you answered the same way, which tells us how much your own judgement wobbles. Please do not look for the repeats; just answer.

### Judgement
- [ ] **Style ideas for a melody** (Prof panel, under Texture: "Style ideas for this melody"). Open a score or type a short tune, open the section. Are the three suggested styles sensible for the tune, and are the reasons right? Try a hymn-like tune, a dotted march rhythm, a tune in 6/8, a chromatic minor tune. "Ask Prof for this" only fills the prompt box (nothing is sent); "Set the score's style" changes the style setting. Tell me where the suggestions are wrong, and if you want styles added. (The rules are in `docs/STYLE-SELECTION.md`.)
- [ ] **Library entries** (212 drafts; 162 cite an outside source, 50 do not: the 14 choral entries, including three new arranging drafts with no source, and 36 that Open Music Theory and Rubin barely cover, mostly style, accompaniment texture and some rhythm). When you have a moment, read any five you know well and tell me what is wrong or missing. The choral and piano-accompaniment entries need your eye most. A music theorist reviewing is still the real quality gate: "checked against a textbook" means an AI compared the two.
- [ ] **Hear four rewritten examples** (open them from the library and press Play): `suspension.chain` (should sound like three linked 7-6 suspensions), `voice-leading.deliberate-rule-breaking` (now parallel chords on purpose, a bare marching sound), `style.romantic-conventions` (the minor iv "colour chord"), `counterpoint.first-species`. Do they sound like what the text describes?

## Needed from you (so I can carry on)
- [ ] **Check the four pilot tunes by ear.** I found them (sources in `benchmarks/pilot-2026-11/README.md`). Open each file in `benchmarks/pilot-2026-11/starts/` in the app and press Play: `greensleeves`, `ode-to-joy`, `habanera`, `dies-irae`. Is each the tune as you know it? Greensleeves and Ode to Joy are hymn versions, so a few notes or rhythms may differ from the version in your head. The Habanera is only the sung opening (5 bars): say if that is too short. The Dies irae rhythm is my own choice, because chant has none.

## Done
(none yet)
