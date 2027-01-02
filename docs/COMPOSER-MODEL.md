# The composer model inside AllegroScore: how it fits Claude and Prof

Proposal, 2027-01-01. Not agreed and not built.

## The rule
No new mode, panel or button. The composer asks as they do today, and gets the same cards (Hear, Show on score, Accept, Reject, Build on this). The composer model (NotaGen) is something Prof uses, never something the composer operates.

## Who does what
| | Does | Cannot |
|---|---|---|
| Composer model | Writes notes in a composer's style | Follow a written request, explain, see the bars after the ones it is writing |
| Claude (or the model behind Prof) | Understands the request, chooses the style, picks and repairs drafts, explains | Hear |
| Rules engine | Rejects broken bars, reports problems, checks the join with the music around | Judge whether it is good |

## One request, start to finish
1. Select bars, press a chip or type, as now.
2. If the request needs new notes (Rework, Harmonise, Fill empty bars, Give me options, most typed requests), Claude calls a new tool, `draft_options`, with the bars, the staves it may change and a style. The style comes from the request ("like Chopin"), else the score's style.
3. The app runs the model on this computer, throws away drafts with broken bars, runs the checks and returns the survivors. Where there is music after the selection, it is kept as it is and used as a guide: the model cannot see ahead while writing, but each draft is scored by how expected the model then finds the real next two bars, and drafts that lead badly into them are dropped. Claude also sees those bars when choosing.
4. Claude picks two or three that answer the request, may repair small faults, and sends them with `propose_to_app`.
5. The usual cards appear. One added line says where the notes came from: "Drafted by the composer model, chosen by Claude" (and "changed by Claude" when it was).

Explain and Check for problems do not use the composer model. Where it does not suit (drums, a line-up it was not trained on, a very exact instruction such as "move the alto down in bar 3"), Claude writes the notes itself, as today, and the card says so.

Prof with its own model service follows the same steps through the same code.

With no AI connected, the chips that need new notes can still give drafts, with checks but no explanation, like the existing cards built by the library's own engine. Typed requests need an AI.

## In the desktop app
- One installed program: editor, composer model and the tool server for Claude. No terminal, helper, pairing code or containers.
- Model and sounds are downloaded on first use, from a row in Settings.
- Claude means Claude on the same computer (Claude Desktop or Claude Code). Claude in a web browser or on a phone cannot reach a program on your computer without the hosted relay.
- Chat inside the editor uses the existing helper. Whether a released product may do that with people's own plans is still unclear (see LAUNCH-PLAN.md).
- The model runs in the app's native side (onnxruntime-node). Measured 2027-01-01 on a Radeon 780M: the model work for 8 bars took 3.3 s on the graphics chip and 4.4 s on the processor. That was a replay of recorded steps; a full draft in the app is not yet measured.

## To build, in order
1. **Blind comparison first, no app work:** the same requests answered by Claude alone and by Claude choosing from composer model drafts. The composer rates them without knowing which is which. Carry on only if the combination is clearly better.
2. Convert between our score and the model's text notation, in `packages/core`, our own code (the usual converters are LGPL).
3. The model runner (tokeniser and generation loop in TypeScript), checked against the Python results.
4. `draft_options` for Claude and Prof, and the source line on cards.
5. The desktop app shell, first-run download, then Linux, Windows and macOS builds.

## Risks
- The model can recite well-known pieces. Drafts need a copy check; today we only compare with Bach chorales.
- What the model was trained on is only partly documented. Resolve before charging anyone.
- It writes forwards only, so the last bar of a rewrite may join badly. The score against the following bars reduces this; it does not remove it.
- Only tried on Linux with one graphics chip.

## To agree
1. May Claude change a draft's notes, or only choose? Proposed: repair small faults, and say so on the card.
2. Offer drafts with no AI connected? Proposed: yes.
3. Is the desktop app now the main product, with the hosted site left as it is? Proposed: yes.

## Blind comparison result (2027-01-01)
Four short requests, two answers from each side, one listener. Claude on its own was preferred in test 2, narrowly in test 3 and in test 4; Claude choosing from model drafts was preferred in test 1. The listener found nothing much wrong with the losing sets in tests 1 and 2, found the model's set more interesting in test 3, and liked one of the model's answers in test 4. **The combination was not clearly better, so by step 1 above nothing further is built on this evidence.** Still untested: longer passages (16 bars or more) and continuing a piece. Claude's side used no library techniques. Materials: `notagen-test/blind` on the development machine, outside this repository.

## Second round: longer and fuller (2027-01-02)
A held soprano tune with alto, tenor, bass and piano to be written: a new 16-bar song, and the listener's own 6 bars. **Choosing from model drafts was preferred in both.** So far: Claude on its own was preferred in three of the four short edits, the model in both full settings.

Read with care: two tests, one listener. Both sides had the same automatic voice-leading fixes, but they changed Claude's answers more (2 to 19 rule errors per answer before fixing across both sides, with Claude's song answers at 12 and 19 and the model's at 2 and 5), which may have hurt Claude's.

What it suggests: use the model where many parts or many bars are to be written; Claude writes or edits small passages itself. Bar lengths need filtering: on the 6-bar tune only 2 of 10 drafts were correct.

## Third round: one style each, Claude given the rules (2027-01-02)
Two new 16-bar tunes (Mozart style, Brahms style), each set for alto, tenor, bass and piano. Both sides had the same style; Claude wrote with the style's rules and revised until they passed; one model draft per test was chosen and repaired to the same standard (14 repairs for Mozart, 1 for Brahms). **Claude on its own was preferred in both.** The listener found the model's Mozart piano part very fast and the Brahms one continuous arpeggios.

So the second round's result is best explained by Claude having been tested without the rules (also without a matching style). **Decision proposed: do not build the model in.** Untested, and now the more useful question: how much does giving Claude the rules and checks improve on Claude without them?

Also found: the piano checks do not flag long fast runs (32nd notes at 84 beats a minute passed).
