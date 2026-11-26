# Tests for you (running list)

Things only a person can check, newest first. Each says what to do, what to look for, and how it was built. When you have done one, tell me the result (or just "fine") and I will tick it and record anything you found.

How to get the latest build: restart the docker stack (it rebuilds from the project folder). Your compose command needs `node tools/fetch-soundfont.mjs` between `npm ci` and `npm run build` for the sound bank. The browser checks I run myself (355 of them) are not repeated here: this list is about sound, feel and judgement.

## Open

### Sound
- [ ] **The new instrument sounds.** Setup: tick "Use sampled instruments", press Play on the demo or any piece. First play downloads about 40 MB (the Setup dialog shows progress). Listen for: choir, strings, organ and winds now come from a General MIDI sound bank, the piano from a real piano recording. Is it clearly better than the old synthesiser? Does the choir sound acceptable, or is it still the weak point? (The choir in this bank is an older sustained "aah", so expect better, not great.) Also check: does playing stop cleanly when you press Stop, with no leftover notes?
- [ ] **Re-hear your best pieces with the new sound.** In the Listening test, "Compare Prof's pieces", replay the pieces you rated 4-5 (for example the F1 "Staggered Build" ones). Do they come up a level, as you suspected? That tells us whether the sound was holding the ratings down.

### Texture notes and the rhythm map
- [ ] **Texture section in the Prof panel** (under Problems). Open it on a score of your own. Are the notes useful or noisy? Is "I meant this" enough to quiet one? Does "Show where" select the right bars? Does the rhythm map make block chords obvious (solid shaded stripes)? Note anything the engine should have flagged but did not.

### Chord reading
- [ ] **Does Prof name chords as you would?** The engine now looks at half-beats and uses the key to pick between readings (agreement with human analysts on chord roots: 68% to 74%). Open a score you know well (a hymn, a Bach chorale, a simple song), ask Prof for the harmony or open the chord labels, and check ten bars. Note where the label is wrong (a passing note read as a chord, an inversion with the wrong root, a secondary dominant missed). Those examples are what the next improvement needs. Also check that labels do not flicker: one chord per bar of a slow hymn should not turn into several.

### Pairwise comparison
- [ ] **"Which do you prefer? (pairs)"** (Listening test). Try ten pairs. Is it easier and more natural than 1-5 ratings? Are the pairs sensible (same request, different methods)? Is anything missing (a replay button, a way to hear both in a row)? Press "Results so far" and check the table makes sense. A few pairs come back later with the order swapped and no label (hidden repeats): after you have done about 15 pairs, the results show how many of those you answered the same way, which tells us how much your own judgement wobbles. Please do not look for the repeats; just answer.

### Judgement
- [ ] **Style ideas for a melody** (Prof panel, under Texture: "Style ideas for this melody"). Open a score or type a short tune, open the section. Are the three suggested styles sensible for the tune, and are the reasons right? Try a hymn-like tune, a dotted march rhythm, a tune in 6/8, a chromatic minor tune. "Ask Prof for this" only fills the prompt box (nothing is sent); "Set the score's style" changes the style setting. Tell me where the suggestions are wrong, and if you want styles added. (The rules are in `docs/STYLE-SELECTION.md`.)
- [ ] **Library entries** (209 drafts; 162 now cite an outside source, 47 do not: the 11 choral entries and 36 that Open Music Theory and Rubin barely cover, mostly style, accompaniment texture and some rhythm). When you have a moment, read any five you know well and tell me what is wrong or missing. The choral and piano-accompaniment entries need your eye most. A music theorist reviewing is still the real quality gate: "checked against a textbook" means an AI compared the two.
- [ ] **Hear four rewritten examples** (open them from the library and press Play): `suspension.chain` (should sound like three linked 7-6 suspensions), `voice-leading.deliberate-rule-breaking` (now parallel chords on purpose, a bare marching sound), `style.romantic-conventions` (the minor iv "colour chord"), `counterpoint.first-species`. Do they sound like what the text describes?

## Needed from you (so I can carry on)
- [ ] **Scores for four pilot tunes**, as MusicXML (.musicxml or .mxl) or MuseScore (.mscz) files, melody only is enough: **Greensleeves, Ode to Joy, Habanera (Carmen, Bizet), Dies irae**. Public-domain sources that usually have them: MuseScore.com (search the title, filter "Free", download as MusicXML), IMSLP.org (public-domain scores; some have MusicXML), and for the chant GregoBase.com (gabc files; or any chant score). Drop them into `benchmarks/pilot-2026-11/incoming/` or send them. The Brahms Lullaby is already done from a CC0 source (`benchmarks/pilot-2026-11/`). Please check each tune is the one you know (especially Greensleeves).

## Done
(none yet)
