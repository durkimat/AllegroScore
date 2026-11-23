# Survey: open sources for the technique library

Status: **first pass, to be checked by a person before any content is copied or used.** Facts below come from web searches on 2026-11-23 (links at the end); items marked *general knowledge* were not
confirmed by those searches and must be verified. This is not legal advice; get a legal read before launch (see `docs/HOSTED-OFFERING.md`).

## Licence policy for the library
The product is intended to be commercial, so every source gets a licence class and a rule:

| Class | Examples | Rule |
|---|---|---|
| Public domain / CC0 | Public-domain treatises (original editions), CC0 datasets | Free to use. Still record the source. |
| Permissive with attribution | CC BY, MIT, BSD | Usable; keep the attribution and a credits page. |
| Share-alike | CC BY-SA | Usable *as ideas and references*; do **not** copy text into the library. Copying or adapting the text would oblige us to release the adaptation under the same licence. |
| Non-commercial / no-derivatives | CC BY-NC, CC BY-NC-SA, CC BY-ND | **Do not use** the content in the product or to train anything shipped. Reading it to learn is fine; the entry must be written from understanding, in our own words, citing it only as a reference. |
| Unknown | most web pages, many datasets | Treat as all-rights-reserved until checked. |
Ideas, techniques and facts about music are not copyrightable; *expression* (text, examples, exercises) is. So the library is **our own wording** with citations, and examples are either our own, public domain, or from a permissive corpus.

## Findings

### Textbooks
- **Open Music Theory** (open textbook): licensed Creative Commons Attribution-ShareAlike (the CUNY remix states CC BY-SA 4.0). CC BY-SA allows commercial use with attribution and share-alike (*general knowledge*), so the practical rule is: cite it, learn from it, do not paste from it. It is a strong reference for coverage and ordering of topics, which also helps the planned level/prerequisite metadata.
- **Other open theory texts found** use **non-commercial** licences: the Edinburgh *Fundamentals of Music Theory* open textbook (CC BY-NC-SA 4.0) and *Music Theory 21c* (CC BY-NC-SA 4.0). These must not be copied into a commercial product.
- **Public-domain treatises** such as Fux (*Gradus ad Parnassum*, species counterpoint) and Rameau (harmony) — *general knowledge*: the original editions are public domain; modern translations and editions may carry their own copyright. Check each edition (for example on IMSLP or Project Gutenberg) before using wording; ideas can always be restated.

- **Music Composition & Theory** (Justin Henry Rubin, University of Minnesota Duluth; open.lib.umn.edu/musiccomposition; published 2024-10-01 per the Open Textbook Library): licensed **CC BY 4.0, "except where otherwise noted"** (per a search summary; the page itself returned HTTP 403 to our fetch tool, so the licence statement, table of contents and any third-party exceptions are still unchecked). CC BY allows commercial use and adaptation with attribution and has no share-alike obligation, so this is the best-licensed textbook found: entries may use it as `content` (licence `cc-by`) with a credit, though we still prefer our own wording and a citation. The user viewed the book's page and confirmed the CC BY licence looks right (2026-11-23); the licence of each example or audio file still has to be checked before copying anything.

### Corpora and datasets (useful for examples, rule derivation and, later, analysis)
- **DCML Bach chorales:** CC0 1.0. Best fit for chorale rules, voice-leading statistics and examples.
- **DCML Beethoven piano sonatas (annotated):** CC BY-NC-SA 4.0 — **non-commercial**; not for the product. The related *Annotated Beethoven Corpus* licence was not confirmed.
- **DCML Mozart piano sonatas (harmonic/phrase/cadence analyses):** the data paper is CC BY; the dataset's own licence was not confirmed from the search results. Check the repository's LICENSE file.
- **music21:** the software is BSD. Its bundled corpus is distributed "with the permission of the encoders", i.e. per-file terms, not one licence; the Bach chorale files come from a named editor's collection with no licence stated in the results. A "no-corpus" build exists. Do not redistribute music21 corpus files without checking each; using music21 itself (server side) for analysis is fine under BSD.
- Scores from **IMSLP** are a mix of public-domain compositions and editions with their own rights (*general knowledge*): compositions by old masters are public domain, but a specific engraving or edition may not be.

### Academic studies of composer style
Published studies are references, not content. We cite them (author, year, DOI) in a technique's `sources` and write our own description. Expert review (see below) is the way to make this trustworthy.

## What this means for the library
1. Seed content is **original wording**, based on well-established theory, marked `draft` until a qualified person reviews it.
2. Examples come from: our own short examples, CC0 datasets (DCML Bach chorales), or public-domain compositions.
3. Every entry carries sources with licence class (see the schema in `packages/techniques`).
4. A short **literature review** per area (harmony, counterpoint, voice-leading, form, orchestration, style periods) comes before large-scale writing; a **qualified music-theory reviewer** signs entries off as `reviewed`/`approved`.
5. Open items: confirm the Mozart dataset licence; decide whether to use the DCML Bach chorales (CC0) for deriving statistical voice-leading norms; choose which exam systems the level metadata targets (see `docs/PROF-DESIGN-NOTES.md`).

## Sources searched
- [Open Music Theory (Pressbooks)](https://viva.pressbooks.pub/openmusictheory/) and the [CUNY remix](https://ycmusictheory.commons.gc.cuny.edu/)
- [Fundamentals of Music Theory open textbook (Edinburgh)](https://open.ed.ac.uk/fundamentals-of-music-theory-open-textbook/), [Music Theory 21c](https://tobyrush.com/book/)
- [DCML Beethoven piano sonatas (Zenodo)](https://zenodo.org/records/14995899), [DCML Mozart piano sonatas](https://dcmlab.github.io/mozart_piano_sonatas), [DCML Bach chorales (Zenodo)](https://zenodo.org/record/8364931)
- [music21 licensing and corpus notes](https://music21.org/music21docs/about/about.html)
