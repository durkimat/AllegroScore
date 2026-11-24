# Editor interaction design (desktop first)

Status: decisions agreed on 2026-11-24; the keyboard scheme is a proposal to agree before it is built.

## Agreed
- **Desktop first, tablet kept working.** Phone: playback, surveys and light Prof use only. Do not offer editing features on a phone that do not work well there.
- **Selection is a set of regions**, not one rectangle. A region is a set of staves over a bar range, or individual notes. Boxes add with Ctrl, extend with Shift. Prof receives every region at once and proposes changes to all of them.
- **Select mode (default) and a separate note-entry mode.** Names and the Edit-tab clash are still open (below).
- **Dropping a note on another note** keeps both. The composer deals with the existing note as a separate action. (In a single voice two notes cannot sound at once, so this means a chord when the lengths match, otherwise the moved note goes to another voice. To be confirmed when built.)
- **Part controls** open as a popover from the part name on the score: instrument, volume, mute, solo, tone if the sampler supports it cheaply.
- **Top bar:** icon plus short label, grouped (project, edit, play, view, Prof, listening test). It replaces the File menu.
- **Panes** are resizable and remembered (done).

## Built so far
- Tools panel and Prof panel resize; tool captions; Ctrl-A; the score is not text-selectable.
- Top bar with labelled buttons (New, Open, Save, Export, Print, Setup, Undo, Redo, playback, view, Listening test). No File menu.
- With a note selected: ↑/↓ step it in the key, Shift+↑/↓ an octave, Tab and Shift+Tab move to the next and previous note, Esc drops the selection. Selecting a note no longer draws a box around its bar.

- **Edit playback** box on the top bar: Hear edits on/off, what plays (single part, selected parts, all parts), and how much louder the edited note is (0 to 12 dB). The sound is the note's own instrument and length, and restarts when the note is edited or another is picked. Enter plays the note, Shift+Enter all parts. Settings are remembered in the browser. Muted and solo parts apply to All parts.

## Not built yet
Several regions and marquee selection, dragging notes, ←/→ move and Shift+←/→ length, note-entry mode switch (N), Esc to Select mode, cut/paste of notes, part popovers, the Prof chip listing every region.

## Keyboard scheme (proposal)
Keys must work for editing and for selecting, and Shift is wanted for length. Two layers, by what is selected:

| Keys | With notes selected | With only bars selected |
|---|---|---|
| ↑ / ↓ | pitch by one step in the key (Shift: octave; sharps and flats from the ♯ ♭ tools) | move to staff above / below |
| ← / → | move the note, inserting rests as needed | move to previous / next bar |
| Shift + ← / → | shorten / lengthen the note | extend the selection by a bar |
| Tab / Shift+Tab | next / previous note | first note of the bar |
| Ctrl + ← / → / ↑ / ↓ | move the focus one bar or staff without changing anything | same |
| Ctrl+Shift + arrows | extend the selection by a bar or staff | same |
| Ctrl+A / C / X / V / Z / Y | select all, copy, cut, paste, undo, redo | same |
| Delete | replace with a rest | clear the bars |
| Esc | back to Select mode and clear the selection | same |
| N | note-entry mode on and off | same |
| Ctrl+K (or `/`) | ask Prof about the selection | same |

Why: editing is the more frequent action once notes are selected, and the arrows then match dragging. Moving the focus gets Tab and Ctrl, so Shift can mean "longer or wider".

## Prof and the selection
Selecting is how you tell Prof what to work on. The Prof panel always shows what is selected (one chip per region), "Ask" acts on exactly that, and the proposals preview on those regions. Keyboard: Ctrl+K focuses the Prof box.

## Open
1. Rename the **Edit** tab (clipboard, transpose, bars) to **Arrange**, so "Edit" is free to mean the note-entry mode, or call the mode **Write**?
2. Is the keyboard table above right, in particular plain arrows editing the notes?
3. Should a marquee box select notes it touches, or only notes fully inside?
