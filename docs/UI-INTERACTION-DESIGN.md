# Editor interaction design (desktop first)

Status: decisions agreed on 2026-11-24; the keyboard scheme is a proposal to agree before it is built.

## Agreed
- **Desktop first, tablet kept working.** Phone: playback, surveys and light Prof use only. Do not offer editing features on a phone that do not work well there.
- **Selection is a set of regions**, not one rectangle. A region is a set of staves over a bar range, or individual notes. Boxes add with Ctrl, extend with Shift. Prof receives every region at once and proposes changes to all of them.
- **No select or note-entry mode** (2026-12-29, replacing the two modes agreed earlier): one pointer writes, selects and moves. See "One pointer" below.
- **Dropping a note on another note** keeps both. The composer deals with the existing note as a separate action. (In a single voice two notes cannot sound at once, so this means a chord when the lengths match, otherwise the moved note goes to another voice. To be confirmed when built.)
- **Part controls** open as a popover from the part name on the score: instrument, volume, mute, solo, tone if the sampler supports it cheaply.
- **Top bar:** icon plus short label, grouped (project, edit, play, view, Prof, listening test). It replaces the File menu.
- **Panes** are resizable and remembered (done).

## Built so far
- Tools panel and Prof panel resize; tool captions; Ctrl-A; the score is not text-selectable.
- Top bar with labelled buttons (New, Open, Save, Export, Print, Setup, Undo, Redo, playback, view, Listening test). No File menu.
- Selecting a note no longer draws a box around its bar. Keyboard scheme below.

- **Edit playback** box on the top bar: Hear edits on/off, what plays (single part, selected parts, all parts), and how much louder the edited note is (0 to 12 dB). The sound is the note's own instrument and length, and restarts when the note is edited or another is picked. Enter plays the note, Shift+Enter all parts. Settings are remembered in the browser. Muted and solo parts apply to All parts.

- **Live loop** (top bar, next to playback): plays the selected bars round and round. Edits make no tone; they are heard as the loop comes round (the player hands the edited version over without stopping; notes already handed to the audio engine, about 0.2 s ahead, finish as they were). Tempo changes restart it; Stop ends it. Starting it again takes the bars from the current selection.
- **Collapsible top bar:** the chevron at the right collapses it to the playback controls, Live loop and Hear edits; the choice is remembered.

- **One toolbar:** note lengths, dot, rest, tie, slur, sharp, flat, natural; **More** opens the less common marks, **Bars** what acts on whole bars. Esc puts down whatever is in hand.
- **Several regions:** drag a box on empty paper to select what it touches; Ctrl-drag or Ctrl-click adds another region. Each region is drawn as one box per system and run of staves (a region over several systems no longer draws one big box over the parts in between). Prof shows a chip per region and works on all of them: it gets the bounding box as context, is told exactly which places it may change, and any option that alters anything else is rejected (`applyNotation` `regions`). The engine's own harmonisation is not offered for several regions. Bar copy, cut, paste, transpose and Play selection still use the most recent region only.

- **Part popovers:** click a part name on the score for instrument, volume (0 to 150%), mute and solo for that part. Volume applies to playback, Hear edits and the live loop. Tone (brightness) is not offered because the sampler has no tone control.
- **Several regions and the Arrange commands:** Clear and Transpose act on every region (each bar and staff once, so overlapping regions are safe), as one undo step. Copy and cut say they work on one region at a time.

- **Deselecting:** clicking empty paper, clicking inside what is already selected (not on a note), or pressing Esc deselects. Nothing is drawn, the Prof panel says nothing is selected and its actions are off. Sweeping sideways along a staff selects the bars; Ctrl-click adds a bar.
- **Drag box:** drag from paper away from the staves, or sweep sideways along one; the staves it will take are lit up live while dragging. A staff counts when the box covers at least 40% of the five staff lines' height and 25% of the bar's width, so grazing a staff or sitting in the white space above it selects nothing.
- **No scroll jumps:** the page scrolls to the selection only for keyboard moves, going to a passage, select all and changing view, never because the mouse selected something.
- **No native drag:** the score blocks the browser's own drag, which was cancelling drags part-way (and could select text).

## Not built yet
- Box selection by notes: a box selects the bars and staves it touches, not part of a bar.
- Dragging with touch (tablets still scroll); drag is for mouse and pen.
- Tone (brightness) per part.
- Paste into several regions.

## One pointer (built)
- **Write:** click empty staff to write the chosen length. A faint note shows where it would go; press to hear it, slide up or down to choose the pitch, let go. Holding **Shift** while sliding counts semitones (sharps going up, flats going down). A rest glyph is empty staff.
- **Pick:** click a note head (or its stem). Lengths, dot and marks then act on it; Esc drops it. A note that has only just been written is left alone: a length picked next is for the next note.
- **Move:** drag a note up or down (Shift: by semitones), sideways in its bar or into another bar. It is heard when picked and when let go, not while it is dragged. Drag it onto the toolbar to remove it.
- **From the toolbar:** drag a length or the rest onto the staff, or a sign onto a note.
- **On top of a note:** writing or dropping a note of the same length on a note makes a chord; another length goes into the second voice.
- **In the way:** a note that does not fit shortens or replaces what is there (tuplets excepted), says so, and one undo puts it back.
- **Copy:** Ctrl+C with a note selected copies it; Ctrl+V puts it after the selected note and selects it, so pressing again lays down a run. With bars selected, they copy and paste bars.
- **Select bars:** sweep sideways along a staff, drag a box from the paper around it, or Shift-click.
- Touch: a tap writes or picks; a swipe still scrolls.

## Dots, ties, slurs and accidentals: pick the sign, then click (built)
Dot (with the rest in hand the button dots what is written next instead; a note straight after gives up the time),
Tie, Slur, Phrase, Sharp, Flat and Natural are tools: pick one, then click the score. An accidental or tie takes one click on a note (again to take it off; on a chord, the note head clicked); a slur takes its first note and then its last. A line at the bottom says what to do next; Esc, or the same button, puts the sign down. Right-click menus and Properties still act on the selected note. The other marks still apply to the selection.

## Keyboard scheme (built)
Plain arrows move through the score, Shift grows the selection, Ctrl edits. A to G (R for a rest) writes after the selected note, or into a selected empty bar.

| Keys | What it does |
|---|---|
| ← / → | previous / next note in the same line (skips rests, continues across bars). With only bars selected: move the selection a bar |
| ↑ / ↓ | the note sounding at the same time in the staff above / below (skips empty staves). With only bars selected: move to the staff above / below |
| Tab / Shift+Tab | first note of the next / previous bar |
| Shift + arrows | grow the selection: ←/→ along the line (or across bars), ↑/↓ add the staff above or below |
| Ctrl + ↑ / ↓ | pitch one step in the key |
| Ctrl + ← / → | move the note one step earlier / later in its bar, leaving a rest. Only into rests; refused with a reason if a note is in the way or it would cross a barline |
| Ctrl+Shift + ↑ / ↓ | pitch one semitone (sharps going up, flats going down) |
| Ctrl+Shift + ← / → | note one step shorter / longer (keeps lyrics and marks; longer only over rests) |
| Alt + ↑ / ↓ | pitch one octave |
| Enter / Shift+Enter | hear the note / hear it with the other parts |
| Delete | replace with a rest |
| Esc | drop the note selection |
| Ctrl+C / X / V | copy, cut, paste: the selected note, else the selected bars |
| Ctrl+A / Z / Y | select all, undo, redo |

A move step is the note's own length, but never more than a quarter note.

## Prof and the selection
Selecting is how you tell Prof what to work on. The Prof panel always shows what is selected (one chip per region), "Ask" acts on exactly that, and the proposals preview on those regions. Keyboard: Ctrl+K focuses the Prof box.

## Open
1. Is the keyboard table above right, in particular plain arrows editing the notes?
2. Should a marquee box select notes it touches, or only notes fully inside?

## Texture notes and the rhythm map (2026-11-25)
Under the Problems section of the Prof panel, a Texture section gives advice about rhythm and texture from the engine alone (no model, instant, free): the voices starting almost every note together, every voice busy at once, every voice holding long notes, or a piano that only doubles the voices. These are observations, not errors, so each note says what was seen and what could change, names library techniques as ideas, and has two buttons: "Show where" (selects those bars) and "I meant this" (that note stays quiet; kept in this browser, with a link to bring them back). A checkbox shows a rhythm map: one row per part, a mark where each note starts, and shaded columns where nearly every sounding part starts together, so block chords look like solid stripes. It looks at the whole score or the selection (the same switch as Problems). The measures are `rhythmFacts`, `textureNotes` and `rhythmMap` in `packages/core/src/analysis`. Not yet built: feeding the notes into Prof's request as facts, and the "plan the texture first" step.
