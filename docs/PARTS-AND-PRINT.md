# Parts, multi-bar rests, page layout and printing

**Parts.** `extractParts(score, ids)` makes a new score with only those instruments. Bars keep their IDs, time, key, tempo, rehearsal marks, repeats and endings so a part lines up with the full score; passages are never carried over. In the app: File ▸ Print and parts… ▸ choose instruments ▸ *Export as MusicXML* (standard export: no passages, style or IDs) or *Print / PDF*.

**Multi-bar rests.** `multiRestRuns(score, part)` finds runs of two or more silent bars. A run is broken by a tempo, key, time or clef change, rehearsal mark, repeat start, system or page break, or a pick-up bar, and may end on a repeat end, double or final barline, or ending. `writeMusicXml(..., { multiRests: true })` writes `<multiple-rest>` plus a whole-bar rest in every bar of the run, and the renderer draws one rest with a number. This is for printing and parts; the editing view always shows every bar so each can be edited.

**Page layout.** Print settings (paper A4/A3/Letter, orientation, staff size, margin, multi-bar rests) are kept in the browser. Line breaks and page breaks are bar properties (Bar dialog). The editing view ignores page breaks (one continuous page); print lays out real pages. The engine honours page breaks only in a mode that turns off automatic line filling, so each stretch between page breaks is laid out separately and the pages are joined. Each such stretch restarts at a fresh page; the tempo is shown only on the first and the clefs in force are carried over. The first page has the title.

**Page furniture.** Page numbers ("1 / 3") sit at the foot of every page, with the title (including the instrument names for an extract) at the left of every page after the first. Bar numbers can be none, every bar, every 5 or every 10; numbering continues across page breaks. The first page carries the title and, for an extract, the instrument names (the extract's title is "Title – Soprano 1").

**Not yet:** per-system spacing, a composer/arranger credit line, odd/even page margins, and checking against a real printer.
