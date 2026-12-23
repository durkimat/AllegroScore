# Passages and the decision journal

A **passage** is a marked stretch of the score (some bars of some staves). It lets style and technique change within a piece and keeps a record you can pick up later.

| Part | Behaviour |
| --- | --- |
| Range | Anchored to measure IDs, so inserting bars keeps it in place and deleting bars shrinks it. If both anchors are deleted it is *orphaned*: kept, listed, but no longer affects anything. |
| Style | Optional. The smallest passage (bars × staves) that sets a style wins; ties go to the most recently edited. Otherwise the score's style, otherwise common practice. |
| Techniques | Technique IDs pinned for the passage. Prof always offers them (ahead of retrieved ones) when the selection touches the passage. |
| Notes | Free Markdown. Sent to Prof as statements of intent. |
| Status | open / decided / revisit. |
| Decision log | Style and technique changes, accepted/rejected options (with request, reason, all options, technique versions and trust levels, rule results, before/after music) and free notes. Accepting an option in a bar range with no passage creates one. |

Passages are not part of undo (undoing music never erases the log) and are stored in the MusicXML file as an `allegroscore-passages` JSON field, so they travel with the score. Damaged or dangling passages are dropped with an import warning, never a crash.

## Checks across a style change

A selection spanning two styles is split into stretches; each is checked with that style's rules at the user's trust settings. Findings are merged to one line per rule (worst status wins), and the model is told which bars are in which style.

## Markdown

`passageToMarkdown` writes one passage (where, style, techniques with versions/trust, notes, every decision, and the music in AllegroScore notation in fenced `allegro` blocks). `journalToMarkdown` writes an index table plus every passage. In the app: *Copy as Markdown* in the passage editor and *Export composition journal* in the File menu.

## Comparing versions

A decision that changed the music has a *Compare versions* button. It shows the bars as they were before, as accepted, and as they are now, each with its own Play button, and names the bars that differ from now. The score is not changed. An earlier version is rebuilt by putting its saved notation into a copy of today's score (`scoreWithSnapshot` in core): notes and chord symbols come back, key, time and layout stay as they are now. The log remembers the first bar it covered, so adding bars earlier in the piece does not misplace it (entries made before this was added fall back to their bar numbers). If the bars no longer allow it (deleted, a new time signature, instruments removed) it says so.

## Not yet

Per-passage rule overrides and passage-aware import of notes from other editors.

## On the score

Passages are tinted on the score (blue open, green decided, amber to revisit; dashed edge if the passage sets its own style). A tag at the start of each system gives the style and status, its tooltip is a short summary, and clicking it shows that summary in the panel. "Show on score" switches the overlay off; it is never printed.

## Project file vs. export

Two kinds of file, so our own data never leaks into what is shared and a shared file never grows with it:

| | Full export (project) | Standard export |
| --- | --- | --- |
| File | `name.allegro.musicxml`, `name.allegro.mxl` | `name.musicxml`, `name.mxl` |
| Style, passages, notes, decision log | kept (`allegroscore-*` fields) | left out |
| Note and measure IDs | kept | left out |
| Used by | File ▸ Full… (and autosave) | File ▸ Standard… |

`writeMusicXml(score, { extended, ids })`: plain by default (also what is sent to the renderer, so the log is never re-sent on each redraw). Opening a project file restores everything; opening an exported file simply has no passages. The Markdown journal is a third, human-readable export.
