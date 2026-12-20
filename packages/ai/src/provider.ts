import type { TechniqueCitation } from '@allegroscore/core';

/** What the app asks Prof. `notation` is the serialised selection plus context; the user never sees it. */
export interface ProfRequest {
  /** What the user asked for, in their words or a quick-action label ("Rework this"). */
  task: string;
  notation: string;
  /** Set on the single automatic retry: the validator's complaints about the previous attempt, one per line. */
  errors?: string[];
  /** The previous reply's notation for the failing option, so the model can correct it. */
  previous?: string;
  /** The musical style the score is in (a key from the style list), so the model knows what applies. */
  style?: string;
  /** Library techniques relevant to the request, as compact text with their IDs. The model may cite only these IDs. */
  techniques?: string;
  /** Which checks every option will be run through (and which do not apply here), in words, so the model can aim to pass them. */
  checks?: string[];
  /** The composer's own notes on the passages these bars belong to (decisions already made, intentions). Treat as instructions about intent. */
  notes?: string[];
  /** Which bars the reply may change (1-based), in words. The notation above also holds read-only context bars. */
  scope?: string;
  /** One line per editable bar: its time signature and exactly how long every voice must be. */
  bars?: string[];
  /** What the instruments being written for can play (sounding range, how they are written), one line per part. */
  instruments?: string[];
  /** Music from another open score, there to be read and worked from, never changed. `notation` is in the same notation as the SCORE, in sounding pitch. */
  source?: { title: string; where: string; notation: string };
  /** The music engine's reading of the passage (key, chords with doubtful ones marked, cadences, non-chord tones, lines), as lines of text. */
  analysis?: string[];
  /** A rule-checked draft written by the engine's harmoniser (notation), to improve on or replace. */
  draft?: string;
  /** How far from the existing music the options should go (the composer's choice). */
  ambition?: Ambition;
  /** Earlier questions and answers about the same passage, oldest first. The SCORE above is always the music as it is now. */
  history?: HistoryTurn[];
  /** Lets the composer cancel a question that is taking too long. Never sent to a model. */
  signal?: AbortSignal;
  /** Routing hint for a provider that has more than one model: which one should answer. Never sent to a model. */
  tier?: 'fast' | 'strong';
}


export type Ambition = 'conservative' | 'balanced' | 'adventurous';

/** One earlier question and Prof's answer, kept so the next question can build on it. */
export interface HistoryTurn {
  task: string;
  /** What Prof said. */
  message: string;
  /** The options Prof offered, with letters as the composer saw them. `notation` is kept only for the latest turn, so "build on B" has something to build on. */
  options: { id: string; title: string; explanation: string; notation?: string }[];
  /** What the composer did with them, in words ("A: accepted, it is in the score now. B: rejected."). Empty if nothing yet. */
  outcome: string;
}

export interface ProfOption {
  title: string;
  explanation: string;
  techniques: TechniqueCitation[];
  /** Replacement notation for the selected range (see docs/AI-NOTATION.md). */
  notation: string;
}

export interface ProfReply {
  /** Prof's message to the user (what it noticed, how to choose). */
  message: string;
  options: ProfOption[];
}

/** Any model backend: an OpenAI-compatible endpoint, a local model, or a scripted stand-in for demos and tests. */
export interface ProfProvider {
  /** True when the provider has a fast and a strong model and honours `request.tier`. */
  readonly tiers?: boolean;
  ask(request: ProfRequest): Promise<ProfReply>;
  /** A short plain-text question (no score, no options), for side tasks such as choosing library entries. Optional. */
  complete?(system: string, user: string, signal?: AbortSignal): Promise<string>;
}
