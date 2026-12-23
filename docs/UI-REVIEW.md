# UI review against Impeccable's rules (2026-12-23)

Rules: [pbakaus/impeccable](https://github.com/pbakaus/impeccable) (Apache-2.0, commit ffe5389): its `critique` rubric (Nielsen's heuristics, cognitive load), `audit` checklist and "craft floor", judged as a tool people work in ("Operate" mode). Nothing of it was added to this repository. Its in-page detector was run in headless Chromium with outside network access blocked; its downloadable program and agent skill were not installed.

**Covered:** desktop 1440x900 and 1280x720, tablet 1024x768, 800 wide, dark mode, the panel tabs, File menu, Settings, Score setup, idea cards (demo model). The connected-Claude chat was judged from one earlier screenshot. **Not covered:** performance, a screen reader, a real touch device, Print, Arrange, Mixer, page view.

## Verdict

The base is sound: a calm layout with the music as the main thing, a consistent accent colour, a working dark mode, undo, command search, shortcuts shown beside tools, and no unlabelled control found. The weakness is the audience: the composer is not a theory expert, and much of the interface speaks to one.

Usability score (0 to 4 each): status 3, **plain language 1**, control 3, consistency 2, error prevention 3, recognition 2, shortcuts 3, minimalism 2, error recovery 3, **help 1**. Total **23/40**.

## Progress

**Fixed the same day:** 1 to 14. A second run of the same checks, over more screens (every dialog, each Settings tab, each panel tab, page view, File menu, tablet, 800 wide, dark), no longer reports low contrast, undersized text, covered controls or skipped headings.

The second look also found and fixed: a Cancel button in dialogs that could not cancel anything (Mixer, Score setup, Help); a long ungrouped Bar settings dialog; an empty Passages tab that did not say what a passage is; and, caused by moving playback under the score, controls hidden behind the tool bar in a narrow window.

**Left:**

- 15, partly: text sizes and corner radii now come from a short set of variables, but most colours are still written out where they are used.
- The detector still notes that body text and headings are close in size, one long line in Settings, and the cream background (kept, see below).
- Not looked at: a real screen reader, a real touch device, Print, Arrange.

**Third pass (same day):** the connected-Claude chat in use (driven with a stand-in), failure messages, menus and pop-ups, keyboard use, spoken names (no unnamed control left in Chromium's accessibility tree on the screens checked) and speed.

Speed on a made-up score of 300 bars for choir and piano (7,200 notes), headless Chromium without a graphics card, before → after:

| Action | Before | After |
|---|---|---|
| Select a note | 0.47 s | 0.06 s |
| Arrow to the next note | 0.51 s | 0.17 s |
| Type a note, until redrawn | 4.4 to 5.9 s | 1.5 s |
| Undo | 1.8 to 3.6 s | 0.6 s |
| Open the Problems tab | 6.5 to 10 s | 0.2 s |

At 64 bars typing a note took 0.35 s.

**Then the score was changed to draw one line at a time** (`packages/render/src/lines.ts`). The line breaks of a full layout are kept and only changed lines are engraved again. On the same 300-bar score typing a note now takes 0.14 to 0.2 s (about 0.5 s for the first one after opening), 0.15 s at 64 bars, and moving the mouse in the note tool no longer lags. A change to the parts or to the composer's own line breaks, or to many lines at once (transposing), still lays out everything. Lines that shrink are not merged until the score is next laid out in full.

The findings below describe the app as it was before these fixes.

## Findings

P1 = gets in the way or fails accessibility. P2 = annoying, with a way round. P3 = polish.

### P1

1. **Score setup is broken.** Part names are cut to "Sopra", each part wraps onto two lines with "Remove" alone on the second, and only five of nine parts show.
2. **Settings ignores the keyboard.** Escape does not close it, focus stays on the button behind, and Tab walks the page underneath. Score setup closes with Escape but has the same two focus faults. (Settings is new work from this week.)
3. **The Marks palette is unreadable to a newcomer.** Rows of bare symbols (`mrd imr gl. cue`), one drawn as a missing-character box, two spilling out of their buttons. Names appear only on hover.
4. **Theory jargon with no help.** "m2 A1/T1: parallel fifths (D4-G3 to E4-A3)", "Tidy voice leading", the raw id `melody.passing-tones`, "m5 S1/A2" on idea cards. There is no glossary or help anywhere.
5. **Idea cards bury their buttons.** A long explanation, library note and checks push Hear and Accept off the screen. An optional "Why" box sits above the cards, asking for a reason before anything is decided.

### P2

6. **Playback bar:** `▶ Sel`, `↻`, `↻ Live`, `Click`, "Hear edits" and "all parts" are cryptic, and the bar covers the lowest staves (the piano at 1280x720).
7. **Problems list:** 29 errors at equal weight as small underlined links, with severity shown by a coloured side bar alone (colour only; the side bar is also on Impeccable's banned list).
8. **Too many equal choices:** six Prof buttons with none leading; over forty controls in the left palette under three layers of tabs; voice buttons "1 2 3 4 gr/ gr 3 5 6" with no words.
9. **Two places for one setting:** appearance is in both the File menu and Settings; style is in both Score setup and Settings.
10. **Icon-only top bar buttons** for search, Settings and collapse, even with room for words.
11. **Contrast below 4.5:1:** white on the dark-mode Ask button (3.7:1), placeholder text (3.3:1), shortcut keys on a selected tool (4.1:1).
12. **Small text and targets:** palette headings 10.5px, shortcut keys 10px; problem rows 18px high and "Why?" 32x16 (24px is the minimum).
13. **Tablet:** the bottom palette runs off the edge, loses its labels, and the score title disappears.

### P3

14. Focus rings are the browser's thin default. No headings in the page structure.
15. No shared scale: 13 font sizes and 9 corner radii, and 166 colours written directly into the stylesheet, not as named variables.

### Where I disagree with the detector

It flags the cream background as a generic AI habit. Here it is a desk under a sheet of paper, which has a purpose. Keep it.

## Suggested order

1. **Fix what is broken:** 1, 2, 11, and the two symbols in 3.
2. **Plain language:** 4, 7, 5. Words first, theory term second ("Alto 1 and Tenor 1 move in parallel fifths, bar 2"), with a short explanation on demand.
3. **Declutter:** 3, 6, 8, 9, 10.
4. **Tidy the system:** 12 to 15.
