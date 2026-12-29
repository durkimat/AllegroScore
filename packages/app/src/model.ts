import { AssistantLink, DEFAULT_MAX_TOKENS, HttpProvider, RoutedProvider, UsageMeter, addProposals, SOURCE_BAR_LIMIT, askProf, claudePrompt, gloriaDemoProvider, newLinkCode, prepareOption } from '@allegroscore/ai';
import { accountState, fetchAccount, isHosted } from './account';
import { runChecks } from './checks';
import type { CheckResult, Facts, FixId, Report } from './checks';
import type { Account } from './account';
import { packChat, unpackChat } from './chatStore';
import type { ChatLine } from './chatStore';
import type { Ambition, ChatEvent, DecisionInfo, HistoryTurn, LinkRequest, ProposeReply, Quality, SelectionInfo, SourceInfo } from '@allegroscore/ai';
import { Player, DEFAULT_REVERB, addMetronome, renderAudio, encodeWav, SampleLibrary, SoundfontEngine, buildPlayback, exportMidi } from '@allegroscore/audio';
import soundfontProcessorUrl from 'spessasynth_lib/dist/spessasynth_processor.min.js?url';
import { LIBRARY, techniqueLevel } from '@allegroscore/techniques';
import type { ProfProvider, RejectedOption } from '@allegroscore/ai';
import {
  DEFAULT_REGISTRY, DEFAULT_RULE_SETTINGS, gradeProblems, DEFAULT_STYLE, INTERVALS, SOUNDS, resolveRules, addGraceNote, setOrnament, ProposalStore, addPartFromPreset, createScoreFromTemplate, parseScoreFile, isMidiFile, writeMusicXml, writeMxl, ScoreDocument, appendMeasures, clearRegion, clefAt, copyRegion, createRandomIds, deleteBarsAt, insertBarsAt, invertDirection, keyAt as keyAtBar, pasteClip, setEventText, setPedal, staffList, timeAt, transposeRegion, transposeScore, validateScore, createSequentialIds, deleteToRest, enterLyric, eventTicks, eventsBetween, keyAlter, keyAt,
  CERTAINTY_LEVELS, findPassageFor, journalToMarkdown, newPassage, passageToMarkdown, passagesAt, styleInfo, resolvePassage, scoreWithSnapshot, serializeNotation, styleAt,
  extractParts, locateEvent, moveEvent, resizeEvent, shiftSemitone, neighbourNote, barNeighbourNote, noteOnNeighbouringStaff, staffOrder, parseVoiceKey, setCrossStaff, normalizeSelection, nextSingableEvent, parseMusicXml, pitchAtStaffPosition, placeEventAcross, placeTuplet, dropEvent, notesDisturbed, eventPosition, removeTuplet, setDynamic, setDots, setEventDuration, setHairpin,
  setTupletSlot, stepPitch, applyCommand, checkScoreRules, tidyScore, uncheckedLines, independenceFacts, textureNotes, rhythmMap, melodyProfile, suggestStyles, reportSegments, toggleArticulation, setStem, setBeam, toggleGlissando, toggleCue, toggleOttava, octaveLineAt, toggleChordPitch, toggleSlur, toggleTie, voiceKey,
} from '@allegroscore/core';
import type { Part, PartMix, Pitch, Step } from '@allegroscore/core';
import type { MidiImportOptions } from '@allegroscore/core';
import { arrangeForInstruments, beatTicksFor, chordBarsText, measureLength, parseChordBars, melodyToChoir, suggestChoirLines, instrumentFacts, soundingPitch, writtenKeyAt, writtenPitch, durationTicks, spellMidi, toMidi, nudgePitch, soundOf } from '@allegroscore/core';
import type { ArrangeLine, ArrangeLineReport } from '@allegroscore/core';
import type { Problem, TextureNote, StyleSuggestion, ImportWarning, Decision, DecisionKind, MarkdownContext, Passage, PassagePatch, IndependenceFacts } from '@allegroscore/core';
import type { CertaintyLevel, GraceKind, Ornament, ResolvedRules, RuleSettings, Severity } from '@allegroscore/core';
import type { Articulation, Clip, ClefSign, Command, Dots, Dynamic, DurationBase, IntervalName, MeasurePatch, Score, ScoreEvent, Selection, StaffRef } from '@allegroscore/core';
import { ScoreRenderer, WorkerBackend, wrapWorker } from '@allegroscore/render';
import choirXml from '../../core/fixtures/choir-gloria.musicxml?raw';

export type ViewMode = 'full' | 'focus';
export type Level = 'learn' | 'compose';
/** What an edit plays: the note alone, the note with chosen parts, or the note with every sounding part. */
export type AuditionScope = 'single' | 'selected' | 'all';
/** `select` is the ordinary pointer: it writes on empty staff and selects and drags what is there. */
export type Tool = 'select' | 'rest' | 'lyrics' | 'mark';
/** A sign that is picked first and then put on the score with a click. */
/** What a toolbar button carries when it is dragged onto the score. */
export const TOOL_DRAG = 'application/x-allegroscore';
export type Mark = 'dot' | 'tie' | 'slur' | 'slur2' | 'sharp' | 'flat' | 'natural';
const MARK_ALTER = { sharp: 1, flat: -1, natural: 0 } as const;
export type TupletChoice = 3 | 5 | 6;
export type DialogName = 'arrange' | 'arranged' | 'transpose' | 'bar' | 'text' | 'new' | 'setup' | 'import' | 'checks' | 'model' | 'print' | 'listening' | 'chords' | 'mixer' | 'settings' | 'help' | 'open-failed' | 'compare' | 'check' | null;

export type Version = { key: 'before' | 'after' | 'now'; label: string } & (
  | { score: Score; fromMeasure: number; toMeasure: number; parts: string[]; differs: number[]; reason?: undefined }
  | { reason: string }
);

export const PAPER_MM = { A4: [210, 297], A3: [297, 420], Letter: [215.9, 279.4] } as const;
export interface PrintSettings {
  paper: keyof typeof PAPER_MM;
  landscape: boolean;
  /** Staff size as a percentage of the standard size. */
  staffSize: number;
  /** Page margin in millimetres. */
  margin: number;
  /** Draw runs of silent bars as one multi-bar rest. */
  multiRests: boolean;
  /** A bar number every this many bars (0 = none). */
  barNumbers: number;
  /** Page numbers at the foot, and a running title at the top of every page after the first. */
  pageNumbers: boolean;
  /** Instruments to print (all if empty). */
  parts: string[];
}
const PRINT_SETTINGS_KEY = 'allegroscore:print-settings';
const DEFAULT_PRINT_SETTINGS: PrintSettings = { paper: 'A4', landscape: false, staffSize: 50, margin: 12, multiRests: true, barNumbers: 0, pageNumbers: true, parts: [] };

/** Which model answers Prof. Kept in this browser only (the key never goes into a score file). */
export interface ModelSettings {
  kind: 'demo' | 'http';
  baseUrl: string;
  apiKey: string;
  /** The fast model: answers questions and small changes. */
  model: string;
  /** The careful model for hard writing (same address and key). Empty = use the one model for everything. */
  strongModel: string;
  /** Room for each reply, including the model's hidden thinking. A reply that runs out is asked again with twice this. */
  maxTokens: number;
  /** How much the model may think before answering (empty = the model's own default). Thinking counts against `maxTokens` and is billed as output. */
  reasoningEffort: '' | 'minimal' | 'low' | 'medium' | 'high';
}
const MODEL_SETTINGS_KEY = 'allegroscore:model-settings';
/** Earlier questions sent with a new one (older ones are dropped to keep the cost down). */
const MAX_HISTORY_SENT = 4;
const DEFAULT_MODEL_SETTINGS: ModelSettings = { kind: 'demo', baseUrl: '/llm/v1', apiKey: '', model: 'auto', strongModel: '', maxTokens: DEFAULT_MAX_TOKENS, reasoningEffort: '' };

export type TabRole = 'target' | 'source';
export interface WorkspaceTab {
  role: TabRole;
  doc: ScoreDocument;
  proposals: ProposalStore;
  selection: Selection;
  extraRegions: Selection[];
  deselected: boolean;
  selectedEventId: string | null;
  rangeEndId: string | null;
  lyricEditId: string | null;
  log: ProfLog | null;
  error: string | null;
  conversation: AppModel['conversation'];
}

const CHAT_KEY = 'allegroscore:chat';
const AUTOSAVE_KEY = 'allegroscore:autosave';
const AUTOSAVE_PREV_KEY = 'allegroscore:autosave:previous';
const RULE_SETTINGS_KEY = 'allegroscore:rule-settings';
const TUPLET_RATIO = { 3: { actual: 3, normal: 2 }, 5: { actual: 5, normal: 4 }, 6: { actual: 6, normal: 4 } } as const;

/** Where a pointer landed on a staff, as the editor sees it. */
export interface EntryTarget {
  part: string;
  staff: number;
  measure: number;
  startTicks: number;
  halfSpaces: number;
  /** A held key raises (1) or lowers (-1) the pitch of that line or space by a semitone. */
  semitone?: number;
  /** The written pitch, when it is not simply the one at `halfSpaces` (a chromatic slide). */
  pitch?: Pitch;
}

export interface ProfLog {
  /** Which model tier answered and why (only when there are two models). */
  tier?: 'fast' | 'strong';
  tierReason?: string;
  escalated?: boolean;
  task: string;
  message: string;
  rejected: RejectedOption[];
}

/**
 * Everything the UI needs, in one observable object. React reads it through `useSyncExternalStore` (see App.tsx).
 * Core objects (document, proposals) stay UI-free; this class only coordinates them.
 */
type MidiGrid = NonNullable<MidiImportOptions['grid']>;

export type SettingsTab = 'assistant' | 'checks' | 'sound' | 'appearance' | 'advanced';

export type ProfTab = 'prof' | 'problems' | 'passages' | 'properties';

export type ThemeChoice = 'light' | 'dark' | 'system';

const COMPANION_KEY = 'allegroscore:companion';

export class AppModel {
  doc!: ScoreDocument;
  proposals!: ProposalStore;
  /** Scores open side by side. The fields below (doc, proposals, selection, ...) always belong to the tab at `activeTab`; the others are parked in `tabs`. */
  tabs: WorkspaceTab[] = [];
  activeTab = 0;
  /** The other open score Prof and the connected assistant read from while the composer writes in this one (see `activeSource`). Chosen in the Prof panel; a newly opened source is chosen automatically. */
  profSourceTab: WorkspaceTab | null = null;
  /** What the last "arrange for instruments" did, for the report dialog. */
  arrangement: { title: string; lines: ArrangeLineReport[]; notes?: string[]; problems?: string[] } | null = null;
  zoom = 1;
  /** How much a rule must be trusted to be used, and per-rule choices. Saved in this browser. */
  ruleSettings: RuleSettings = DEFAULT_RULE_SETTINGS;
  /** Sampled instruments (downloaded the first time a sound that has a pack is played); the built-in synthesiser plays until then. */
  readonly samples = new SampleLibrary();
  static readonly BANK_URL = `${import.meta.env.BASE_URL}packs/musescore-general/MuseScore_General.sf3`;
  /** A General MIDI sound bank (MuseScore General, fetched when the app is built) for the choir, strings, winds and other sounds that have no pack of their own. Used with the same switch as the samples. */
  readonly soundfont = new SoundfontEngine({ url: AppModel.BANK_URL, processorUrl: soundfontProcessorUrl });
  /** False when this build has no sound bank (it was not fetched), so the Setup dialog does not offer what is not there. */
  soundfontAvailable = false;
  /** The choir sings each word's vowel (built-in synthetic voices) instead of the sound bank's one "aah". Kept in this browser. */
  singWords: boolean = (() => { try { return localStorage.getItem('allegroscore:sing-words') !== 'off'; } catch { return true; } })();
  setSingWords(on: boolean): void {
    this.singWords = on;
    try { localStorage.setItem('allegroscore:sing-words', on ? 'on' : 'off'); } catch { /* ignore */ }
    this.#bump();
  }
  /** Use sampled sounds where a pack exists. Kept in this browser; off by default on small screens to save mobile data. */
  useSamples: boolean = (() => {
    try {
      const v = typeof localStorage !== 'undefined' ? localStorage.getItem('allegroscore:samples') : null;
      return v === null ? !(typeof window !== 'undefined' && window.innerWidth <= 700) : v === 'on';
    } catch {
      return true;
    }
  })();
  player = new Player();
  /** 1 = as written; the tempo selector sets this. */
  tempoScale = 1;
  muted = new Set<string>();
  soloed = new Set<string>();
  /** Edit playback: hear a note (and, optionally, other parts with it) when it is picked or changed. */
  auditionOn = ((): boolean => { try { return localStorage.getItem('allegroscore:audition') !== 'off'; } catch { return true; } })();
  /** `single`: just the note. `selected`: it and the parts ticked in `auditionParts`. `all`: everything sounding with it (muted parts stay quiet). */
  auditionScope: AuditionScope = ((): AuditionScope => { try { const v = localStorage.getItem('allegroscore:audition-scope'); return v === 'single' || v === 'selected' || v === 'all' ? v : v === 'note' ? 'single' : 'all'; } catch { return 'all'; } })();
  auditionParts: string[] = ((): string[] => { try { const v = JSON.parse(localStorage.getItem('allegroscore:audition-parts') ?? '[]') as unknown; return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; } catch { return []; } })();
  /** How much louder the edited note is than the others, in dB (0 to 12). */
  auditionBoostDb: number = ((): number => { try { const v = Number(localStorage.getItem('allegroscore:audition-boost')); return localStorage.getItem('allegroscore:audition-boost') !== null && Number.isFinite(v) ? Math.max(0, Math.min(12, v)) : 6; } catch { return 6; } })();
  /** Live loop: the bars playing round and round while the score is edited. Edits are not played back one by one; they sound as the music comes round. */
  loopEdit: { fromBar: number; toBar: number } | null = null;
  /** The top bar shows only the playback controls (more room for the score). */
  topbarCompact = ((): boolean => { try { return localStorage.getItem('allegroscore:topbar') === 'compact'; } catch { return false; } })();
  /** What is playing, for the header: the bar being played (0-based) or null. */
  playingBar: number | null = null;
  /** What could not be imported from the last opened file. */
  importReport: { file: string; warnings: ImportWarning[] } | null = null;
  /** A file that could not be opened, and what the reader of it said. */
  openFailure: { file: string; detail: string } | null = null;
  /** The MIDI file just opened, kept so it can be read again on a finer or coarser grid while the score is still as imported. */
  midiImport: { file: string; bytes: Uint8Array; grid: MidiGrid; score: Score; title: string } | null = null;
  #unsubscribe: (() => void)[] = [];
  #autosaveTimer: ReturnType<typeof setTimeout> | undefined;
  readonly #autosave: boolean;
  readonly renderer: ScoreRenderer;
  provider: ProfProvider;
  modelSettings: ModelSettings = DEFAULT_MODEL_SETTINGS;
  /** Tokens the model service reported for this session (every request, retries included). The cost of a big question is visible, not capped. */
  readonly usage = new UsageMeter();
  /** The question being worked on, what Prof is doing now, and when it started (so the panel can show progress and a Cancel button). */
  pendingTask: string | null = null;
  thinkingNote = '';
  askStartedAt: number | null = null;
  #abort: AbortController | null = null;
  cancelAsk(): void {
    this.#abort?.abort();
  }
  /** What the most recent question to the model used (also when it failed part-way). */
  lastUsage: { requests: number; promptTokens: number; completionTokens: number; thinkingTokens: number } | null = null;
  /** How far from the existing music Prof's options should go. */
  ambition: Ambition = ((): Ambition => { try { const v = localStorage.getItem('allegroscore:ambition'); return v === 'conservative' || v === 'adventurous' ? v : 'balanced'; } catch { return 'balanced'; } })();
  setAmbition(a: Ambition): void {
    this.ambition = a;
    try { localStorage.setItem('allegroscore:ambition', a); } catch { /* the choice just is not remembered */ }
    this.#bump();
  }
  /**
   * The conversation with Prof about the current selection: each question, the answer, and what the composer did with the options. It is sent with the next
   * question so Prof can build on it, and starts again when the selection changes or the composer asks for a fresh start.
   */
  conversation: { key: string; turns: (HistoryTurn & { decisions: Record<string, 'accepted' | 'rejected'> })[] } = { key: '', turns: [] };
  /** Text for the prompt box to show (set by "Build on this"); `seq` changes each time so the panel notices. */
  promptSeed: { text: string; seq: number } = { text: '', seq: 0 };
  get conversationKey(): string {
    return JSON.stringify(this.regions.map((r) => [r.fromMeasure, r.toMeasure, r.staves.map((x) => `${x.part}:${x.staff}`)]));
  }
  /** How many earlier questions about this selection will be sent with the next one. */
  get conversationTurns(): number {
    return this.conversation.key === this.conversationKey ? Math.min(this.conversation.turns.length, MAX_HISTORY_SENT) : 0;
  }
  newConversation(): void {
    this.conversation = { key: '', turns: [] };
    this.log = null;
    this.#bump();
  }
  /** Starts the next question from one of Prof's options ("Build on option B (Suspension): "). */
  buildOn(id: string): void {
    const p = this.proposals.proposals.find((x) => x.id === id);
    this.profTab = 'prof';
    this.promptSeed = { text: `Build on option ${id}${p ? ` (${p.title})` : ''}: `, seq: this.promptSeed.seq + 1 };
    this.#bump();
  }
  #decide(id: string, decision: 'accepted' | 'rejected'): void {
    const turn = this.conversation.turns.at(-1);
    if (turn?.options.some((o) => o.id === id)) turn.decisions[id] = decision;
  }
  #history(): HistoryTurn[] {
    if (this.conversation.key !== this.conversationKey) return [];
    const turns = this.conversation.turns.slice(-MAX_HISTORY_SENT);
    return turns.map((t, i) => ({
      task: t.task,
      message: t.message,
      // Only the latest answer keeps the music of its options (to build on); older ones are summaries, to keep the cost down.
      options: t.options.map((o) => (i === turns.length - 1 ? o : { id: o.id, title: o.title, explanation: o.explanation })),
      outcome: t.options.length === 0 ? '' : t.options.map((o) => `${o.id}: ${t.decisions[o.id] === 'accepted' ? 'accepted, it is in the score now.' : t.decisions[o.id] === 'rejected' ? 'rejected.' : 'not chosen.'}`).join(' '),
    }));
  }
  #fixedProvider = false;
  readonly nextId = createRandomIds();
  selection!: Selection;
  /** Other regions selected at the same time (Ctrl-click or Ctrl-drag adds one); `selection` is the most recent. Prof works from all of them. */
  extraRegions: Selection[] = [];
  /** Nothing is selected (clicking empty paper or pressing Esc). `selection` still remembers the last place, which playback starts from. */
  deselected = false;
  /** Goes up when the score should scroll to the selection (keyboard moves, going to a passage, changing view), never for mouse selection. */
  revealSeq = 0;
  view: ViewMode = typeof window !== 'undefined' && window.innerWidth <= 700 ? 'focus' : 'full';
  level: Level = 'learn';
  thinking = false;
  // Note entry state
  tool: Tool = 'select';
  entryDuration: DurationBase = 'quarter';
  entryDots: Dots = 0;
  /** The sign being placed, while the tool is 'mark'. */
  mark: Mark | null = null;
  /** A slur's first note, waiting for its last. */
  slurFrom: string | null = null;
  selectedEventId: string | null = null;
  /** If set, the selection is the run of notes from `selectedEventId` to this one (same voice). */
  rangeEndId: string | null = null;
  voice = 1;
  /** In the Note tool, clicking a note adds/removes a pitch in its chord instead of replacing it. */
  /** The selected note was just written, not picked: a length or dot chosen now is for the next note. */
  #justWritten = false;
  /** A copied note (or rest); the other clipboard, `clip`, holds bars. */
  noteClip: Pick<ScoreEvent, 'duration' | 'pitches' | 'articulations' | 'ornament'> | null = null;
  /** In the Note/Rest tools, clicking creates a tuplet group of this many notes. */
  tuplet: TupletChoice | null = null;
  lyricVerse = 1;
  /** In the Note tool, a click adds a grace note of this kind before the note it is on. */
  graceMode: GraceKind | null = null;
  /** What was last copied (or cut). */
  clip: Clip | null = null;
  dialog: DialogName = null;
  /** Set on the hosted site once it says who is signed in. */
  account: Account | undefined;
  /** Which build this is, for reports. */
  readonly version_: string = typeof __BUILD__ === 'string' ? __BUILD__ : 'dev';
  /** Looks at what commonly goes wrong, right now. */
  async checkSetup(): Promise<CheckResult[]> {
    const canSave = (): boolean => {
      try {
        localStorage.setItem('allegroscore:probe', 'x'.repeat(1024));
        localStorage.removeItem('allegroscore:probe');
        return true;
      } catch {
        return false;
      }
    };
    let sound: Facts['sound'] = 'none';
    if (typeof AudioContext !== 'undefined') {
      const ctx = new AudioContext();
      // a browser that will allow it does so at once; one that is holding sound back leaves it suspended
      await Promise.race([ctx.resume().catch(() => undefined), new Promise((r) => setTimeout(r, 300))]);
      sound = ctx.state === 'running' ? 'running' : 'blocked';
      void ctx.close();
    }
    const assistant: Facts['assistant'] = this.profSource !== 'claude' ? 'other' : this.assistant.state === 'linked' ? 'connected' : this.assistant.state === 'off' || this.assistant.state === 'failed' || this.assistant.state === 'watching' ? 'not-connected' : 'waiting';
    const account = await accountState();
    return runChecks({
      online: navigator.onLine,
      canSave: canSave(),
      ...(account ? { account } : {}),
      sound,
      secure: window.isSecureContext,
      instruments: !this.useSamples ? 'off' : !this.soundfontAvailable ? 'missing' : this.soundfont.status,
      assistant,
    });
  }
  async fixCheck(id: FixId): Promise<void> {
    if (id === 'sign-in') {
      this.flushAutosave();
      window.location.assign('/signin');
    } else if (id === 'save-file') this.saveProject();
    else if (id === 'connect-assistant') {
      this.openDialog(null);
      this.openSettings('assistant');
    } else {
      // asked for by a click, which is what the browser was waiting for
      const ctx = new AudioContext();
      await ctx.resume().catch(() => undefined);
      void ctx.close();
    }
  }
  /** Sends which checks failed, and nothing else. Returns what to tell the person. */
  async sendReport(report: Report): Promise<string> {
    try {
      const res = await fetch('/api/report', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(report) });
      if (res.ok) return 'Sent. Thank you.';
      return res.status === 429 ? 'You have sent several today already. We have them.' : 'That could not be sent. Please tell us another way.';
    } catch {
      return 'That could not be sent because you are offline. Try again later.';
    }
  }
  async signOut(): Promise<void> {
    this.flushAutosave();
    try {
      const res = await fetch('/auth/signout', { method: 'POST' });
      if (!res.ok) throw new Error(String(res.status));
      window.location.assign('/signin');
    } catch {
      this.#flash('Could not sign out. Check you are online and try again.');
      this.#bump();
    }
  }
  /** The logged decision whose earlier versions are being looked at. */
  comparing: { passageId: string; decisionId: string } | null = null;
  /** The note whose lyric is being typed (Lyrics tool). */
  lyricEditId: string | null = null;
  /** A short message about the last edit that did not work (shown in the status bar). */
  notice: string | null = null;
  /** Changes with every new notice so the UI can restart its fade-out. */
  noticeSeq = 0;
  log: ProfLog | null = null;
  error: string | null = null;
  #version = 0;
  #listeners = new Set<() => void>();

  constructor(options: { score?: Score; provider?: ProfProvider; backend?: ConstructorParameters<typeof ScoreRenderer>[0]; autosave?: boolean } = {}) {
    this.#autosave = options.autosave ?? options.score === undefined;
    let score = options.score;
    if (!score && this.#autosave) score = this.#restore();
    score ??= parseMusicXml(choirXml, createSequentialIds()).score;
    this.#fixedProvider = options.provider !== undefined;
    this.provider = options.provider ?? gloriaDemoProvider();
    if (!this.#fixedProvider) this.#applyModelSettings(this.#loadModelSettings());
    const backend =
      options.backend ?? new WorkerBackend(wrapWorker(new Worker(new URL('../../render/src/worker.ts', import.meta.url), { type: 'module' })));
    this.renderer = new ScoreRenderer(backend);
    queueMicrotask(() => this.#keepWatching()); // a composer who last chose "Your Claude" gets it looking for Claude again
    this.player.subscribe(() => {
      if (this.loopEdit && this.player.state === 'stopped') this.#endLoopEdit();
      this.#bump();
    });
    this.player.library = this.useSamples ? this.samples : undefined;
    this.player.soundfont = this.useSamples ? this.soundfont : undefined;
    this.samples.subscribe(() => this.#bump());
    this.soundfont.subscribe(() => this.#bump());
    if (typeof window !== 'undefined' && this.#autosave) window.addEventListener('offline', () => { this.#flash('You are offline. You can keep writing; your work is kept on this computer.'); this.#bump(); });
    if (typeof window !== 'undefined' && this.#autosave) void fetchAccount().then((a) => { this.account = a; this.#bump(); });
    if (typeof window !== 'undefined' && this.#autosave) void this.soundfont.available().then((ok) => { this.soundfontAvailable = ok; if (!ok) this.player.soundfont = undefined; this.#bump(); });
    if (typeof window !== 'undefined' && this.#autosave) void this.samples.registerFromUrl(`${import.meta.env.BASE_URL}packs/salamander-piano/pack.json`).catch(() => undefined);
    this.ruleSettings = this.#loadRuleSettings();
    this.#attach(score);
    // The demo choir opens with Soprano 1, bars 5-6 selected (where the demo Prof has an answer).
    if (score.parts.some((p) => p.id === 'S1') && score.measures.length >= 6 && score.title === 'Gloria (draft)') {
      this.selection = { staves: [{ part: 'S1', staff: 0 }], fromMeasure: 4, toMeasure: 5 };
      this.extraRegions = [];
      this.deselected = false;
    }
  }

  /**
   * Makes `score` the current document: fresh undo history, no proposals, selection at the top-left bar.
   * By default it replaces the score in the active tab (New, Open); with `newTab` it opens beside the others.
   */
  #attach(score: Score, newTab?: { role: TabRole }): void {
    this.player.stop();
    if (newTab && this.tabs.length > 0) this.#parkActive();
    this.doc = new ScoreDocument(score);
    this.proposals = new ProposalStore(this.doc);
    this.#wire();
    this.selection = { staves: [staffList(score)[0]!], fromMeasure: 0, toMeasure: 0 };
    this.extraRegions = [];
    this.deselected = false;
    this.selectedEventId = null;
    this.rangeEndId = null;
    this.lyricEditId = null;
    this.log = null;
    this.error = null;
    this.conversation = { key: '', turns: [] };
    const role = newTab?.role ?? 'target';
    this.doc.lock(role === 'source');
    if (newTab || this.tabs.length === 0) {
      this.tabs.push(this.#snapshot(role));
      this.activeTab = this.tabs.length - 1;
      if (role === 'source') this.profSourceTab = this.tabs[this.activeTab]!;
    } else {
      const keep = this.tabs[this.activeTab]!;
      if (this.profSourceTab === keep && role !== 'source') this.profSourceTab = null;
      Object.assign(keep, this.#snapshot(role));
    }
  }

  #wire(): void {
    for (const off of this.#unsubscribe) off();
    this.#unsubscribe = [
      this.doc.subscribe(() => {
        if (this.loopEdit) this.#refreshLoop(); // live loop: the next notes come from the edited score
        else this.player.stop(); // the score changed under the music: stop rather than play something out of date
        this.#scheduleAutosave();
        this.#bump();
      }),
      this.proposals.subscribe(() => this.#bump()),
    ];
  }

  #snapshot(role: TabRole): WorkspaceTab {
    return {
      role, doc: this.doc, proposals: this.proposals, selection: this.selection, extraRegions: this.extraRegions, deselected: this.deselected,
      selectedEventId: this.selectedEventId, rangeEndId: this.rangeEndId, lyricEditId: this.lyricEditId, log: this.log, error: this.error, conversation: this.conversation,
    };
  }
  #parkActive(): void {
    // Updated in place: other things (the chosen source) hold on to the tab object.
    Object.assign(this.tabs[this.activeTab]!, this.#snapshot(this.tabs[this.activeTab]!.role));
  }

  /** Brings another open score to the front. Each keeps its own selection, undo history, proposals and conversation. */
  switchTab(index: number): void {
    if (index === this.activeTab || index < 0 || index >= this.tabs.length) return;
    this.player.stop();
    this.#parkActive();
    const t = this.tabs[index]!;
    this.activeTab = index;
    this.doc = t.doc;
    this.proposals = t.proposals;
    this.selection = t.selection;
    this.extraRegions = t.extraRegions;
    this.deselected = t.deselected;
    this.selectedEventId = t.selectedEventId;
    this.rangeEndId = t.rangeEndId;
    this.lyricEditId = t.lyricEditId;
    this.log = t.log;
    this.error = t.error;
    this.conversation = t.conversation;
    this.partMenu = null;
    this.#wire();
    this.#bump();
  }

  /** Closes an open score. The last one cannot be closed (use New to start again). */
  closeTab(index: number): void {
    if (this.tabs.length < 2 || index < 0 || index >= this.tabs.length) return;
    if (this.profSourceTab === this.tabs[index]) this.profSourceTab = null;
    if (index === this.activeTab) {
      this.switchTab(index === 0 ? 1 : index - 1);
      this.tabs.splice(index, 1);
      if (this.activeTab > index) this.activeTab--;
    } else {
      this.#parkActive();
      this.tabs.splice(index, 1);
      if (this.activeTab > index) this.activeTab--;
    }
    this.#bump();
  }

  /** A source is locked: it is there to read, play and copy from, and refuses edits. */
  setTabRole(index: number, role: TabRole): void {
    const t = this.tabs[index];
    if (!t) return;
    t.role = role;
    t.doc.lock(role === 'source');
    if (role === 'source' && !this.profSourceTab && index !== this.activeTab) this.profSourceTab = t;
    this.#bump();
  }
  /** The source Prof and the assistant read from: another open score and the bars and staves selected in it. Undefined when none is chosen or it is the score being edited. */
  get activeSource(): { tab: WorkspaceTab; number: number; score: Score; fromMeasure: number; toMeasure: number; staves: StaffRef[] } | undefined {
    const tab = this.profSourceTab;
    if (!tab) return undefined;
    const index = this.tabs.indexOf(tab);
    if (index < 0 || index === this.activeTab) return undefined;
    const sel = tab.selection;
    const score = tab.doc.score;
    return { tab, number: index + 1, score, fromMeasure: Math.min(sel.fromMeasure, score.measures.length - 1), toMeasure: Math.min(sel.toMeasure, score.measures.length - 1), staves: sel.staves };
  }
  chooseProfSource(index: number | null): void {
    this.profSourceTab = index === null ? null : (this.tabs[index] ?? null);
    this.#bump();
  }
  /** "bars 1-4 of Gloria" for the Prof panel and the message handed to Claude. */
  get sourceSummary(): string | undefined {
    const a = this.activeSource;
    if (!a) return undefined;
    const names = [...new Set(a.staves.map((st) => a.score.parts.find((p) => p.id === st.part)?.name).filter((n): n is string => !!n))];
    return `bars ${a.fromMeasure + 1}${a.toMeasure > a.fromMeasure ? `-${a.toMeasure + 1}` : ''} of "${a.score.title}"${names.length ? `, ${names.join(', ')}` : ''}`;
  }
  get role(): TabRole {
    return this.tabs[this.activeTab]?.role ?? 'target';
  }

  #restore(): Score | undefined {
    try {
      const saved = localStorage.getItem(AUTOSAVE_KEY);
      if (!saved) return undefined;
      return parseMusicXml(saved, createSequentialIds()).score;
    } catch {
      return undefined; // a damaged autosave must never stop the app from starting
    }
  }

  #scheduleAutosave(): void {
    if (!this.#autosave || this.doc.locked) return;
    clearTimeout(this.#autosaveTimer);
    this.#autosaveTimer = setTimeout(() => this.#saveNow(), 600);
  }
  #saveNow(): void {
    try {
      localStorage.setItem(AUTOSAVE_KEY, writeMusicXml(this.doc.score, { extended: true }));
    } catch {
      this.notice = 'Your work is not being kept by this browser. Use File ▾ > Save the project, then open Help > Check my setup.';
      this.noticeSeq++;
      this.#bump();
    }
  }
  /** Saves immediately (used before the page closes). */
  /** Keeps the conversation with Claude in this browser. */
  #saveChat(): void {
    try { localStorage.setItem(CHAT_KEY, packChat({ log: this.chatLog, session: this.#chatSession })); } catch { /* no room or private mode: it lasts until the page goes */ }
  }
  flushAutosave(): void {
    this.#saveChat();
    if (this.#autosave && this.#autosaveTimer !== undefined) {
      clearTimeout(this.#autosaveTimer);
      this.#autosaveTimer = undefined;
      this.#saveNow();
    }
  }
  /** Keeps the autosave of the score that is about to be replaced, so an accidental New/Open can be recovered by hand. */
  #stashCurrent(): void {
    if (!this.#autosave) return;
    try {
      localStorage.setItem(AUTOSAVE_PREV_KEY, writeMusicXml(this.doc.score, { extended: true }));
    } catch {
      /* the previous-version backup is best-effort; the main autosave still works */
    }
  }

  /* ---------- playback ---------- */

  /** Parts that should sound given the mute/solo switches. */
  get audibleParts(): string[] {
    const all = this.doc.score.parts.map((p) => p.id);
    if (this.soloed.size > 0) return all.filter((id) => this.soloed.has(id));
    return all.filter((id) => !this.muted.has(id));
  }

  /**
   * Starts (or resumes) playback. `from`: the start of the score, the selected bar to the end, or just the selected bars (looped if loop is on).
   * Whatever is on screen is what plays: a previewed proposal sounds as its preview.
   */
  async play(from: 'start' | 'cursor' | 'selection' = 'cursor'): Promise<void> {
    if (this.player.state === 'paused') return this.player.play();
    this.#auditioning = false;
    const score = this.displayed;
    const sel = this.selection;
    const opts = { tempoScale: this.tempoScale, parts: this.audibleParts };
    const pb =
      from === 'selection'
        ? this.#build(score, { ...opts, fromBar: sel.fromMeasure, toBar: sel.toMeasure })
        : from === 'cursor' && sel.fromMeasure > 0
          ? this.#build(score, { ...opts, fromBar: sel.fromMeasure })
          : this.#build(score, opts);
    if (pb.notes.length === 0) {
      this.#flash('Nothing to play here yet.');
      this.#bump();
      return;
    }
    // Start downloading sampled sounds for what this score uses; until they are ready the built-in synthesiser plays.
    if (this.useSamples) void this.samples.load([...new Set(pb.notes.map((n) => n.sound))]);
    const looped = from === 'selection' && this.player.loop;
    this.player.reverb = this.reverb;
    // a count-in makes no sense before a loop: it would come round with it
    this.player.load(addMetronome(score, pb, { clicks: this.metronomeOn, countIn: this.countInOn && !looped }), undefined, looped);
    try {
      await this.player.play();
    } catch (e) {
      this.#flash(`Could not start audio: ${(e as Error).message}`);
      this.#bump();
    }
  }
  #saveAudition(): void {
    try {
      localStorage.setItem('allegroscore:audition', this.auditionOn ? 'on' : 'off');
      localStorage.setItem('allegroscore:audition-scope', this.auditionScope);
      localStorage.setItem('allegroscore:audition-parts', JSON.stringify(this.auditionParts));
      localStorage.setItem('allegroscore:audition-boost', String(this.auditionBoostDb));
    } catch { /* the choices just are not remembered */ }
  }
  /** Per-part volume (1 = as written), set from the part popover on the score. */
  get partVolume(): Record<string, number> {
    return this.#mixOf('volume');
  }
  /** Per-part place between the speakers, -1 (left) to 1 (right); parts not listed are in the middle. */
  get partPan(): Record<string, number> {
    return this.#mixOf('pan');
  }
  /** Mixer settings for a score that cannot be changed (a locked source): kept for this session only. */
  #looseMix = new WeakMap<Score, Record<string, PartMix>>();
  #mixOf(key: keyof PartMix): Record<string, number> {
    const mix = { ...(this.doc.score.mix ?? {}), ...(this.#looseMix.get(this.doc.score) ?? {}) };
    return Object.fromEntries(Object.entries(mix).flatMap(([id, m]) => (m[key] !== undefined ? [[id, m[key]]] : [])));
  }
  #setMix(partId: string, change: PartMix): void {
    if (this.doc.locked) this.#looseMix.set(this.doc.score, { ...(this.#looseMix.get(this.doc.score) ?? {}), [partId]: { ...(this.#looseMix.get(this.doc.score)?.[partId] ?? this.doc.score.mix?.[partId]), ...change } });
    else this.doc.execute({ type: 'setPartMix', partId, ...change }, 'Mixer');
  }
  /** Metronome clicks while playing, a bar of clicks before starting, and how much room sound is added. Kept in this browser. */
  metronomeOn = ((): boolean => { try { return localStorage.getItem('allegroscore:metronome') === 'on'; } catch { return false; } })();
  countInOn = ((): boolean => { try { return localStorage.getItem('allegroscore:countin') === 'on'; } catch { return false; } })();
  reverb: number = ((): number => { try { const v = localStorage.getItem('allegroscore:reverb'); return v !== null && Number.isFinite(Number(v)) ? Math.max(0, Math.min(0.5, Number(v))) : DEFAULT_REVERB; } catch { return DEFAULT_REVERB; } })();
  #remember(key: string, value: string): void {
    try { localStorage.setItem(`allegroscore:${key}`, value); } catch { /* the choice just is not remembered */ }
  }
  setPartPan(partId: string, pan: number): void {
    this.#setMix(partId, { pan: Math.max(-1, Math.min(1, pan)) });
    if (this.loopEdit) this.#refreshLoop();
    this.#bump();
  }
  setMetronome(on: boolean): void {
    this.metronomeOn = on;
    this.#remember('metronome', on ? 'on' : 'off');
    if (this.loopEdit) this.#refreshLoop();
    this.#bump();
  }
  setCountIn(on: boolean): void {
    this.countInOn = on;
    this.#remember('countin', on ? 'on' : 'off');
    this.#bump();
  }
  setReverb(amount: number): void {
    this.reverb = Math.max(0, Math.min(0.5, amount));
    this.player.reverb = this.reverb;
    this.#remember('reverb', String(this.reverb));
    this.#bump();
  }

  /** Renders the whole score, with the mix as set (and no metronome), to a WAV file. */
  async exportAudio(): Promise<void> {
    try {
      const pb = this.#build(this.doc.score, { tempoScale: this.tempoScale, parts: this.audibleParts });
      if (pb.notes.length === 0) {
        this.#flash('There is nothing to export yet.');
        this.#bump();
        return;
      }
      this.#flash('Making the audio file…');
      this.#bump();
      let bank: ArrayBuffer | undefined;
      if (this.useSamples) {
        await this.samples.load([...new Set(pb.notes.map((n) => n.sound))]);
        if (this.soundfontAvailable) {
          const res = await fetch(AppModel.BANK_URL);
          if (!res.ok) throw new Error(`the sound bank could not be downloaded (${res.status})`);
          bank = await res.arrayBuffer();
        }
      }
      const audio = await renderAudio(pb, { bank, library: this.useSamples ? this.samples : undefined, reverb: this.reverb });
      const data = encodeWav([audio.getChannelData(0), audio.getChannelData(1)], audio.sampleRate);
      this.#download(`${this.fileStem}.wav`, data.slice(), 'audio/wav');
      this.#flash(`Saved ${this.fileStem}.wav`);
    } catch (e) {
      this.#flash(`Could not make the audio file: ${(e as Error).message}`);
    }
    this.#bump();
  }
  /** Light or dark controls, or whatever the computer is set to. The music is black on white either way. */
  theme: ThemeChoice = ((): ThemeChoice => { try { const v = localStorage.getItem('allegroscore:theme'); return v === 'dark' || v === 'system' ? v : 'light'; } catch { return 'light'; } })();
  setTheme(theme: ThemeChoice): void {
    this.theme = theme;
    this.#remember('theme', theme);
    this.#bump();
  }
  /** Whether the Prof panel is showing. Remembered; on a small screen it starts hidden. */
  profOpen = ((): boolean => {
    try {
      const v = localStorage.getItem('allegroscore:prof-open');
      return v === null ? !(typeof window !== 'undefined' && window.innerWidth <= 1200) : v === 'on';
    } catch {
      return true;
    }
  })();
  setProfOpen(open: boolean): void {
    this.profOpen = open;
    this.#remember('prof-open', open ? 'on' : 'off');
    this.#bump();
  }
  /** Which side of the panel is showing. */
  profTab: ProfTab = 'prof';
  settingsTab: SettingsTab = 'assistant';
  openSettings(tab: SettingsTab): void {
    this.settingsTab = tab;
    this.openDialog('settings');
    this.#bump();
  }
  /** Whether the welcome has been seen in this browser. */
  welcomed = ((): boolean => { try { return localStorage.getItem('allegroscore:welcomed') === '1'; } catch { return true; } })();
  setWelcomed(): void {
    this.welcomed = true;
    this.#remember('welcomed', '1');
    this.#bump();
  }
  setProfTab(tab: ProfTab): void {
    this.profTab = tab;
    this.#bump();
  }
  /** Errors and warnings to look at (not the information-only notes). */
  get problemCount(): number {
    return this.problems.filter((p) => p.severity !== 'info').length;
  }
  /** The command search (Ctrl+K) and the right-click menu on the score. */
  commandSearchOpen = false;
  contextMenu: { x: number; y: number } | null = null;
  setCommandSearch(open: boolean): void {
    this.commandSearchOpen = open;
    this.#bump();
  }
  openContextMenu(x: number, y: number): void {
    this.contextMenu = { x, y };
    this.#bump();
  }
  closeContextMenu(): void {
    if (!this.contextMenu) return;
    this.noteOverlayClosed();
    this.contextMenu = null;
    this.#bump();
  }
  /** The part popover that is open (the click position is in window coordinates). */
  partMenu: { partId: string; x: number; y: number } | null = null;
  /** When a popover or menu was last closed by a click or Esc, so the same click or key does not also act on the score underneath. */
  overlayClosedAt = 0;
  noteOverlayClosed(): void {
    this.overlayClosedAt = performance.now();
  }
  get overlayJustClosed(): boolean {
    return performance.now() - this.overlayClosedAt < 350;
  }
  openPartMenu(partId: string, x: number, y: number): void {
    this.partMenu = { partId, x, y };
    this.#bump();
  }
  closePartMenu(): void {
    if (!this.partMenu) return;
    this.noteOverlayClosed();
    this.partMenu = null;
    this.#bump();
  }
  setPartVolume(partId: string, volume: number): void {
    this.#setMix(partId, { volume: Math.max(0, Math.min(1.5, volume)) });
    if (this.loopEdit) this.#refreshLoop();
    this.#bump();
  }
  /** Builds a playback with each part's volume applied (notes are never louder than the engine's maximum). */
  #build(score: Score, options: Parameters<typeof buildPlayback>[1]): ReturnType<typeof buildPlayback> {
    const pb = buildPlayback(score, { ...options, vowels: this.singWords });
    const gains = this.partVolume;
    const pans = this.partPan;
    if (Object.keys(gains).length === 0 && Object.keys(pans).length === 0) return pb;
    return {
      ...pb,
      notes: pb.notes.map((n) => {
        const gain = gains[n.partId] ?? 1;
        const pan = pans[n.partId] ?? 0;
        return { ...n, ...(gain !== 1 ? { velocity: Math.max(1, Math.min(127, Math.round(n.velocity * gain))) } : {}), ...(pan ? { pan } : {}) };
      }),
    };
  }
  /* ---------- problems: the rules engine run on the composer's own music (no AI) ---------- */

  /** Check the whole score or only the selection. */
  problemsScope: 'score' | 'selection' = 'score';
  /** Mark bars with problems on the score. */
  showProblemMarks = ((): boolean => { try { return localStorage.getItem('allegroscore:problem-marks') === 'on'; } catch { return false; } })();
  setProblemsScope(scope: 'score' | 'selection'): void {
    this.problemsScope = scope;
    this.#bump();
  }
  setShowProblemMarks(on: boolean): void {
    this.showProblemMarks = on;
    try { localStorage.setItem('allegroscore:problem-marks', on ? 'on' : 'off'); } catch { /* the choice just is not remembered */ }
    this.#bump();
  }
  #problemCache: { key: unknown[]; problems: Problem[] } | null = null;
  /** Every rule problem in the score (or the selection), worst first within each bar. Cached until the score, the checks or the selection change. */
  /** What the rules cannot look at in the bars being checked, so that "no problems" is not read as more than it is. */
  get notChecked(): string[] {
    const score = this.displayed;
    if (this.problemsScope !== 'selection' || this.deselected) return uncheckedLines(score);
    return [...new Set(this.regions.flatMap((r) => uncheckedLines(score, { fromMeasure: r.fromMeasure, toMeasure: r.toMeasure, staves: r.staves })))];
  }
  get problems(): Problem[] {
    const score = this.displayed;
    const scoped = this.problemsScope === 'selection' && !this.deselected;
    const key = [score, this.ruleSettings, scoped, scoped ? JSON.stringify(this.regions) : ''];
    const c = this.#problemCache;
    if (c && c.key.every((k, i) => k === key[i])) return c.problems;
    const all = staffList(score);
    const ranges = scoped ? this.regions : [{ fromMeasure: 0, toMeasure: score.measures.length - 1, staves: all }];
    const seen = new Set<string>();
    const problems: Problem[] = [];
    for (const r of ranges) {
      for (const p of checkScoreRules(score, { fromMeasure: r.fromMeasure, toMeasure: r.toMeasure, staves: r.staves }, this.ruleSettings).problems) {
        const k = `${p.code}|${p.measureNumber}|${p.message}`;
        if (!seen.has(k)) { seen.add(k); problems.push(p); }
      }
    }
    // Parts given a difficulty grade: what is harder than that grade (same bars and staves as the rules above).
    for (const r of ranges) {
      for (const p of gradeProblems(score)) {
        const v = parseVoiceKey(p.voice);
        const inBars = p.measureNumber - 1 >= r.fromMeasure && p.measureNumber - 1 <= r.toMeasure;
        if (!inBars || !r.staves.some((st) => st.part === v.part && st.staff === v.staff)) continue;
        const k = `${p.code}|${p.measureNumber}|${p.message}`;
        if (!seen.has(k)) { seen.add(k); problems.push(p); }
      }
    }
    const rank = { error: 0, warning: 1, info: 2 } as const;
    problems.sort((a, b) => a.measureNumber - b.measureNumber || rank[a.severity] - rank[b.severity] || a.message.localeCompare(b.message));
    this.#problemCache = { key, problems };
    return problems;
  }
  /* ---------- the link to an assistant's tool server (docs/MCP.md): it reads the score and selection, and sends options that appear as A, B, C ---------- */
  /** True on the hosted website, where Claude is connected through the site and not through a program on this computer. */
  readonly hostedSite = typeof document !== 'undefined' && isHosted(document.cookie);
  /**
   * On the hosted site: chat through the helper on this computer instead of the site. Only when the composer says they installed it, because looking for it makes
   * browsers ask permission to reach this computer.
   */
  companion = ((): boolean => { try { return localStorage.getItem(COMPANION_KEY) === 'yes'; } catch { return false; } })();
  readonly #siteLink = this.hostedSite ? `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/link` : undefined;
  readonly assistant: AssistantLink = new AssistantLink({ appName: 'AllegroScore', ...(this.#siteLink && !this.companion ? { site: this.#siteLink } : {}), handler: (r) => this.#answerAssistant(r), onChat: (id, event) => this.#hearChat(id, event), onChange: () => { if (this.assistant.state === 'linked') { try { localStorage.setItem('allegroscore:claude-setup-done', '1'); } catch { /* the setup steps just show again */ } } this.#bump(); queueMicrotask(() => this.#keepWatching()); } });
  /** Options an assistant has sent, and what the composer did with each; a missing status means it is still waiting, or was replaced. */
  #assistantOptions: { id: string; title: string; sentAt: string; status?: 'accepted' | 'rejected' }[] = [];

  /* ---------- the chat with Claude inside the app, through the helper ---------- */
  /** The conversation as shown: what the composer typed, what Claude said and did, and anything that went wrong. */
  readonly #savedChat = unpackChat((() => { try { return localStorage.getItem(CHAT_KEY); } catch { return null; } })());
  chatLog: ChatLine[] = this.#savedChat.log;
  #chatSession = this.#savedChat.session;
  #chatStopped = false;
  chatBusy = false;
  #chatId = 0;

  /** Sends a message to Claude. False (and nothing changes) when there is no helper or the last answer is still coming. */
  sendChat(text: string): boolean {
    if (this.chatBusy || !this.assistant.sendChat(++this.#chatId, text, this.#chatSession)) return false;
    this.chatBusy = true;
    this.#chatStopped = false;
    this.chatLog = [...this.chatLog, { kind: 'you', text }];
    this.#saveChat();
    this.#bump();
    return true;
  }

  stopChat(): void {
    this.#chatStopped = true;
    this.assistant.stopChat();
  }

  newChat(): void {
    this.assistant.newChat();
    this.chatLog = [];
    this.#chatSession = '';
    this.chatBusy = false;
    this.#chatId++; // anything still arriving belongs to the conversation just dropped
    this.#saveChat();
    this.#bump();
  }

  #hearChat(id: number, event: ChatEvent): void {
    if (id !== this.#chatId) return;
    if (event.kind === 'session') {
      this.#chatSession = event.id;
      this.#saveChat();
      return;
    }
    const last = this.chatLog.at(-1);
    if (event.kind === 'done') {
      this.chatBusy = false;
      if (this.#chatStopped) this.chatLog = [...this.chatLog, { kind: 'note', text: 'Stopped.' }];
    }
    else if (event.kind === 'error') { this.chatBusy = false; this.chatLog = [...this.chatLog, { kind: 'error', text: event.message }]; }
    else if (event.kind === 'activity') this.chatLog = [...this.chatLog, { kind: 'activity', text: event.text }];
    else if (last?.kind === 'claude') this.chatLog = [...this.chatLog.slice(0, -1), { kind: 'claude', text: last.text + event.text }];
    else this.chatLog = [...this.chatLog, { kind: 'claude', text: event.text.trimStart() }];
    if (event.kind !== 'text') this.#saveChat(); // an answer still arriving is saved when it ends, or when the page goes
    this.#bump();
  }

  /** Who answers the composer's requests: the model service behind Prof, or the composer's own Claude (Desktop or Code) through the link. */
  profSource: 'model' | 'claude' = ((): 'model' | 'claude' => { try { return localStorage.getItem('allegroscore:prof-source') === 'model' ? 'model' : 'claude'; } catch { return 'claude'; } })();
  /** The latest message made for the composer to paste into Claude, and whether it reached the clipboard. */
  claudeMessage: { text: string; copied: boolean; seq: number } | undefined;
  #claudeCode = '';
  /** The composer pressed Disconnect or Stop: do not look for Claude again until they ask. */
  claudePaused = false;

  /** In "Your Claude" mode the app looks for a running Claude with the connector by itself, and again whenever the link drops. */
  #keepWatching(): void {
    if (this.profSource !== 'claude' || this.claudePaused || this.assistant.state !== 'off' || typeof WebSocket === 'undefined') return;
    this.assistant.watch();
  }

  /** Stops looking for Claude (and ends the link) until the composer asks again. */
  pauseClaude(): void {
    this.claudePaused = true;
    this.assistant.disconnect();
    this.#bump();
  }

  resumeClaude(): void {
    this.claudePaused = false;
    if (this.assistant.state === 'failed') this.assistant.disconnect();
    this.#keepWatching();
    this.#bump();
  }

  useCompanion(on: boolean): void {
    this.companion = on;
    try { localStorage.setItem(COMPANION_KEY, on ? 'yes' : 'no'); } catch { /* the choice just is not remembered */ }
    this.assistant.useSite(on ? undefined : this.#siteLink);
    this.claudePaused = false;
    this.#keepWatching();
    this.#bump();
  }

  /** Takes back the access given to the composer's Claude. They can connect it again from Claude. */
  async forgetClaude(): Promise<void> {
    try {
      const res = await fetch('/api/claude/forget', { method: 'POST' });
      if (!res.ok) throw new Error();
      this.#flash('Claude can no longer reach your scores.');
    } catch {
      this.error = 'That did not work. Check your internet connection and that you are still signed in, then try again.';
    }
    this.#bump();
  }

  setProfSource(source: 'model' | 'claude'): void {
    this.profSource = source;
    try { localStorage.setItem('allegroscore:prof-source', source); } catch { /* the choice just is not remembered */ }
    if (source === 'claude') { this.claudePaused = false; if (this.assistant.state === 'failed') this.assistant.disconnect(); this.#keepWatching(); }
    else if (this.assistant.state !== 'linked') this.assistant.disconnect(); // stop looking; an existing link stays
    this.#bump();
  }

  /**
   * "Ask Claude": makes the message to paste into the composer's Claude, copies it, and (when the app is not linked yet) starts waiting for Claude's tool server to pick up
   * the code in it. Nothing is sent to any model service.
   */
  async askClaude(task: string): Promise<void> {
    if (this.deselected) {
      this.error = 'Nothing is selected. Click a bar, or drag a box around what you want help with.';
      this.#bump();
      return;
    }
    this.error = null;
    const linked = this.assistant.state === 'linked';
    const searching = this.assistant.state === 'watching' || this.assistant.state === 'pending';
    if (this.hostedSite) this.resumeClaude();
    else if (this.assistant.state === 'off' || this.assistant.state === 'failed') {
      this.#claudeCode = newLinkCode((n) => crypto.getRandomValues(new Uint8Array(n)));
      this.assistant.waitFor(this.#claudeCode);
    }
    const sel = this.selection;
    const names = sel.staves.map((st) => this.doc.score.parts.find((p) => p.id === st.part)?.name).filter((n): n is string => !!n);
    const selection = `bars ${sel.fromMeasure + 1}${sel.toMeasure > sel.fromMeasure ? `-${sel.toMeasure + 1}` : ''}${names.length ? `, ${[...new Set(names)].join(', ')}` : ''}`;
    const sourceText = this.role === 'target' ? this.sourceSummary : undefined;
    const text = claudePrompt({ task, ...(sourceText ? { source: sourceText } : {}), ...(linked || searching || this.hostedSite ? {} : { code: this.#claudeCode }), ...(searching && !this.hostedSite ? { pairing: true } : {}), ambition: this.ambition, selection });
    let copied = false;
    try { await navigator.clipboard.writeText(text); copied = true; } catch { /* the browser would not allow it here: the message is shown to copy by hand */ }
    this.claudeMessage = { text, copied, seq: (this.claudeMessage?.seq ?? 0) + 1 };
    this.#bump();
  }

  async #answerAssistant(req: LinkRequest): Promise<unknown> {
    const score = this.doc.score;
    switch (req.op) {
      case 'get_selection': {
        const selected = !this.deselected && this.regions.length > 0 ? this.regions : [];
        const info: SelectionInfo = {
          title: score.title, bars: score.measures.length, ...(score.style ? { style: score.style } : {}),
          parts: score.parts.map((p) => ({ id: p.id, name: p.name, staves: p.staves.length })),
          ...(() => {
            const instruments = [...new Set(staffList(score).map((r) => r.part))].map((id) => score.parts.find((p) => p.id === id)).flatMap((p) => (p ? [instrumentFacts(p)] : [])).filter((l): l is string => !!l);
            return instruments.length > 0 ? { instruments } : {};
          })(),
          ...(() => {
            const chosen = this.profSourceTab;
            const others = this.tabs.map((t, i) => ({ t, i })).filter(({ i }) => i !== this.activeTab);
            return others.length > 0
              ? { sources: others.map(({ t, i }) => ({ tab: i + 1, title: t.doc.score.title, locked: t.doc.locked, bars: t.doc.score.measures.length, parts: t.doc.score.parts.map((p) => ({ id: p.id, name: p.name, staves: p.staves.length })), chosen: t === chosen, selection: { fromBar: t.selection.fromMeasure + 1, toBar: t.selection.toMeasure + 1, parts: [...new Set(t.selection.staves.map((st) => st.part))] } })) }
              : {};
          })(),
          ...(selected.length > 0 ? { selection: { fromBar: Math.min(...selected.map((r) => r.fromMeasure)) + 1, toBar: Math.max(...selected.map((r) => r.toMeasure)) + 1, parts: [...new Set(selected.flatMap((r) => r.staves.map((s) => s.part)))] } } : {}),
        };
        return info;
      }
      case 'get_score':
        return { musicxml: writeMusicXml(score, { extended: true }) };
      case 'get_source':
        return this.#sourceFor(req);
      case 'get_decisions': {
        const out: DecisionInfo[] = this.#assistantOptions.map((o) => {
          const waiting = this.proposals.proposals.some((p) => p.id === o.id && p.source === 'assistant' && p.title === o.title);
          return { id: o.id, title: o.title, sentAt: o.sentAt, status: o.status ?? (waiting ? 'pending' : 'superseded') };
        });
        return out;
      }
      case 'propose':
        return this.#proposeFromAssistant(req);
    }
  }

  #sourceFor(req: Extract<LinkRequest, { op: 'get_source' }>): SourceInfo {
    const index = req.tab !== undefined ? req.tab - 1 : this.profSourceTab ? this.tabs.indexOf(this.profSourceTab) : this.tabs.length === 2 ? 1 - this.activeTab : -1;
    const tab = this.tabs[index];
    if (!tab || index === this.activeTab) throw new Error(this.tabs.length < 2 ? 'Only one score is open in the app, so there is no source. The composer can open one with the Source button.' : 'Say which open score to read: pass tab (the numbers get_live_selection lists).');
    const sc = tab.doc.score;
    const last = sc.measures.length;
    const sel = tab.selection;
    const from = req.fromBar ?? sel.fromMeasure + 1;
    const toWanted = req.toBar ?? (req.fromBar !== undefined ? req.fromBar : sel.toMeasure + 1);
    if (from < 1 || toWanted > last || from > toWanted) throw new Error(`"${sc.title}" has ${last} bars; bars ${from}-${toWanted} are not valid.`);
    const to = Math.min(toWanted, from + SOURCE_BAR_LIMIT - 1);
    const known = new Set(sc.parts.map((p) => p.id));
    const bad = (req.parts ?? []).filter((p) => !known.has(p));
    if (bad.length > 0) throw new Error(`Unknown part id${bad.length > 1 ? 's' : ''} in "${sc.title}": ${bad.join(', ')}. Its parts are ${[...known].join(', ')}.`);
    const staves = req.parts && req.parts.length > 0 ? staffList(sc).filter((r) => req.parts!.includes(r.part)) : sel.staves;
    const instruments = [...new Set(staffList(this.doc.score).map((r) => r.part))].map((id) => this.doc.score.parts.find((p) => p.id === id)).flatMap((p) => (p ? [instrumentFacts(p)] : [])).filter((l): l is string => !!l);
    return {
      title: sc.title, fromBar: from, toBar: to,
      notation: serializeNotation(sc, { fromMeasure: from - 1, toMeasure: to - 1, staves }),
      ...(to < toWanted ? { truncated: `the first ${SOURCE_BAR_LIMIT} of the ${toWanted - from + 1} bars asked for; ask again from bar ${to + 1}` } : {}),
      ...(instruments.length > 0 ? { instruments } : {}),
    };
  }

  #proposeFromAssistant(req: Extract<LinkRequest, { op: 'propose' }>): ProposeReply {
    const score = this.doc.score;
    const last = score.measures.length;
    const written = [...req.notation.matchAll(/^[ \t]*m(\d+)\b/gim)].map((m) => Number(m[1]));
    const from = req.fromBar ?? (written.length ? Math.min(...written) : undefined);
    const to = req.toBar ?? (written.length ? Math.max(...written) : undefined);
    if (from === undefined || to === undefined) throw new Error('The notation has no bars: each bar starts with a line like "m5".');
    if (from < 1 || to > last || from > to) throw new Error(`The score has ${last} bars; bars ${from}-${to} are not valid.`);
    const all = staffList(score);
    const known = new Set(score.parts.map((p) => p.id));
    const bad = (req.parts ?? []).filter((p) => !known.has(p));
    if (bad.length > 0) throw new Error(`Unknown part id${bad.length > 1 ? 's' : ''}: ${bad.join(', ')}. The parts are ${[...known].join(', ')}.`);
    const staves = req.parts && req.parts.length > 0 ? all.filter((s) => req.parts!.includes(s.part)) : all;
    const range = { fromMeasure: from - 1, toMeasure: to - 1, staves };
    const prepared = prepareOption({ score, notation: req.notation, range, nextId: this.nextId, settings: this.ruleSettings });
    if (!prepared.ok) {
      const labels = score.parts.flatMap((p) => (p.staves.length > 1 ? p.staves.map((_, i) => `${p.id}@${i + 1}`) : [p.id])).join(', ');
      throw new Error(['Not applied. The notation has problems:', ...prepared.errors.slice(0, 12).map((e) => `- ${e}`), `Staff labels in this score: ${labels}.`, 'Nothing was added to the Prof panel.'].join('\n'));
    }
    const used = new Set(this.proposals.proposals.map((p) => p.id));
    const id = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').find((l) => !used.has(l));
    if (!id) throw new Error('There are already 26 options waiting: the composer needs to accept or reject some first.');
    const title = req.title.slice(0, 80);
    const techniques = (req.techniques ?? []).filter((t, i, a) => a.indexOf(t) === i && LIBRARY.some((x) => x.id === t)).map((t) => ({ id: t, applied: '' }));
    this.proposals.add({ id, title, explanation: (req.explanation ?? '').slice(0, 1500) + (prepared.note ? ` (${prepared.note})` : ''), techniques, source: 'assistant', range, commands: prepared.commands, checks: prepared.report });
    this.#assistantOptions.push({ id, title, sentAt: new Date().toISOString() });
    if (this.#assistantOptions.length > 200) this.#assistantOptions.splice(0, this.#assistantOptions.length - 200);
    this.proposals.showOnly(id);
    if (this.chatBusy) this.chatLog = [...this.chatLog, { kind: 'idea', text: id }];
    this.#flash(this.chatBusy ? `Prof sent an idea: ${title}.` : `Your assistant sent option ${id}: ${title}.`);
    this.#bump();
    return { optionId: id, errors: prepared.added.filter((p) => p.severity === 'error').length, warnings: prepared.added.filter((p) => p.severity === 'warning').length, lines: prepared.added.map((p) => `${p.severity}: ${p.message}`), remaining: prepared.remaining.map((p) => `bar ${p.measureNumber}: ${p.message}`), ...(prepared.note ? { note: prepared.note } : {}) };
  }

  #settleAssistant(id: string, status: 'accepted' | 'rejected'): void {
    const rec = [...this.#assistantOptions].reverse().find((o) => o.id === id && !o.status);
    if (rec) rec.status = status;
  }

  /* ---------- texture notes: advice about rhythm and texture, from the engine alone (no AI) ---------- */

  /** Texture notes the composer has marked "I meant this", by id (kind and bars). Kept in this browser. */
  textureIntended = ((): Set<string> => { try { return new Set(JSON.parse(localStorage.getItem('allegroscore:texture-intended') ?? '[]') as string[]); } catch { return new Set<string>(); } })();
  /** The bars the texture advice looks at: the whole score, or the selected bars when "the selection" is chosen. */
  get textureRange(): { fromMeasure: number; toMeasure: number } {
    const score = this.displayed;
    if (this.problemsScope === 'selection' && !this.deselected && this.regions.length > 0) {
      return { fromMeasure: Math.min(...this.regions.map((r) => r.fromMeasure)), toMeasure: Math.max(...this.regions.map((r) => r.toMeasure)) };
    }
    return { fromMeasure: 0, toMeasure: score.measures.length - 1 };
  }
  #textureCache: { key: unknown[]; notes: TextureNote[] } | null = null;
  /** Every texture note for the chosen bars, including ones marked intended. */
  get allTextureNotes(): TextureNote[] {
    const score = this.displayed;
    const r = this.textureRange;
    const key = [score, r.fromMeasure, r.toMeasure];
    const c = this.#textureCache;
    if (c && c.key.every((k, i) => k === key[i])) return c.notes;
    const notes = textureNotes(score, r);
    this.#textureCache = { key, notes };
    return notes;
  }
  /** The texture notes still to consider (not marked intended). */
  get textureNotes(): TextureNote[] {
    return this.allTextureNotes.filter((n) => !this.textureIntended.has(n.id));
  }
  get textureHiddenCount(): number {
    return this.allTextureNotes.length - this.textureNotes.length;
  }
  #independenceCache: { key: unknown[]; facts: IndependenceFacts } | null = null;
  /** How independent the parts are over the chosen bars (lower parts against the tune, repeated bar rhythms), for the Texture section. */
  get independence(): IndependenceFacts {
    const score = this.displayed;
    const r = this.textureRange;
    const key = [score, r.fromMeasure, r.toMeasure];
    const c = this.#independenceCache;
    if (c && c.key.every((k, i) => k === key[i])) return c.facts;
    const facts = independenceFacts(score, r);
    this.#independenceCache = { key, facts };
    return facts;
  }
  /** Puts a request for more independent parts into the prompt box (the composer sends it). */
  askForFlow(): void {
    const r = this.textureRange;
    this.profTab = 'prof';
    this.promptSeed = { text: `Make the parts in bars ${r.fromMeasure + 1}-${r.toMeasure + 1} flow more: let the lower voices move while the tune holds its notes (counterpoint, passing notes, ties and suspensions), vary the rhythm from bar to bar, and change the piano figure at phrase ends. Keep the tune as it is. `, seq: this.promptSeed.seq + 1 };
    this.#bump();
  }
  markTextureIntended(id: string): void {
    this.textureIntended.add(id);
    this.#saveTextureIntended();
  }
  showAllTexture(): void {
    this.textureIntended.clear();
    this.#saveTextureIntended();
  }
  #saveTextureIntended(): void {
    try { localStorage.setItem('allegroscore:texture-intended', JSON.stringify([...this.textureIntended])); } catch { /* the choice just is not remembered */ }
    this.#bump();
  }
  /** Selects the bars (every staff) a texture note is about, and brings them into view. */
  focusTexture(n: TextureNote): void {
    this.revealSeq++;
    this.selectEvent(null);
    this.select({ staves: staffList(this.displayed), fromMeasure: n.fromBar, toMeasure: n.toBar });
  }
  /* ---------- style ideas: the engine reads the melody and offers styles (no AI, the composer chooses) ---------- */
  #styleCache: { key: unknown[]; ideas: StyleSuggestion[] } | null = null;
  /** Up to three contrasting styles that fit the top singing line of the chosen bars, with the reasons. Empty when there are too few notes. */
  get styleIdeas(): StyleSuggestion[] {
    const score = this.displayed;
    const r = this.textureRange;
    const key = [score, r.fromMeasure, r.toMeasure];
    const c = this.#styleCache;
    if (c && c.key.every((k, i) => k === key[i])) return c.ideas;
    const profile = melodyProfile(score, r);
    const ideas = profile ? suggestStyles(profile, 3) : [];
    this.#styleCache = { key, ideas };
    return ideas;
  }
  /** Puts a request for a style into the prompt box (the composer sends it). */
  askForStyle(s: StyleSuggestion): void {
    const short = s.name.replace(/\s*\(.*$/, '');
    this.profTab = 'prof';
    this.promptSeed = { text: `Write this in the style of ${short.toLowerCase()}, using ${s.techniques.map((id) => LIBRARY.find((t) => t.id === id)?.name ?? id).join(', ')}. `, seq: this.promptSeed.seq + 1 };
    this.#bump();
  }
  /** The data for the rhythm map of the chosen bars. */
  get rhythmMapData() {
    return rhythmMap(this.displayed, this.textureRange);
  }

  /** The bars and staves to mark on the score: the worst problem for each (bar, staff). */
  get problemMarks(): { measure: number; staff: { part: string; staff: number }; severity: 'error' | 'warning'; text: string }[] {
    const worst = new Map<string, { measure: number; staff: { part: string; staff: number }; severity: 'error' | 'warning'; text: string }>();
    for (const p of this.problems) {
      if (p.severity === 'info') continue;
      for (const key of p.voice.split('+')) {
        const v = parseVoiceKey(key);
        const k = `${p.measureNumber}|${v.part}:${v.staff}`;
        const have = worst.get(k);
        if (!have || (p.severity === 'error' && have.severity === 'warning')) worst.set(k, { measure: p.measureNumber - 1, staff: { part: v.part, staff: v.staff }, severity: p.severity, text: p.message });
      }
    }
    return [...worst.values()];
  }
  /** Selects the bar and the voices a problem is about, and brings it into view. */
  focusProblem(p: Problem): void {
    const staves = [...new Set(p.voice.split('+').map((k) => { const v = parseVoiceKey(k); return `${v.part}:${v.staff}`; }))].map((k) => { const [part, staff] = k.split(':'); return { part: part!, staff: Number(staff) }; });
    this.revealSeq++;
    this.selectEvent(null);
    this.select({ staves, fromMeasure: p.measureNumber - 1, toMeasure: p.measureNumber - 1 });
  }
  /** What a rule says about itself, for "why is this a problem?" (the rule's own words, not a model's). */
  ruleInfo(code: string): { name: string; summary: string; description: string } | undefined {
    try {
      const m = DEFAULT_REGISTRY.get(code).meta;
      return { name: m.name, summary: m.summary, description: m.description };
    } catch {
      return code === 'measure-duration' ? { name: 'Bar length', summary: 'Every voice must fill its bar exactly.', description: 'Each voice in a bar must add up to the length of the time signature.' } : undefined;
    }
  }
  /**
   * Tidy voice leading with the rules engine (no AI): moves the notes involved in rule errors a step or two where that leaves fewer errors, and offers the
   * result as a proposal to preview, accept or reject. Says plainly what it fixed and what is left.
   */
  tidy(): void {
    this.profTab = 'prof'; // the option it makes is shown there
    this.#dropOldTidy();
    const score = this.doc.score;
    const ranges = this.problemsScope === 'selection' && !this.deselected ? this.regions : [{ fromMeasure: 0, toMeasure: score.measures.length - 1, staves: staffList(score) }];
    const from = Math.min(...ranges.map((r) => r.fromMeasure));
    const to = Math.max(...ranges.map((r) => r.toMeasure));
    const result = tidyScore(score, { fromMeasure: from, toMeasure: to, check: (s, w) => checkScoreRules(s, { fromMeasure: w.fromMeasure, toMeasure: w.toMeasure }, this.ruleSettings).problems });
    if (result.moved === 0) {
      this.#flash(result.before === 0 ? 'No rule errors to fix.' : `The engine could not fix the ${result.before} error${result.before === 1 ? '' : 's'} by moving notes. See the Problems list for what is wrong.`);
      this.#bump();
      return;
    }
    const parts = Object.entries(result.byPart).map(([id, n]) => `${score.parts.find((p) => p.id === id)?.name ?? id} ${n}`).join(', ');
    const id = (() => { let i = 1; const ids = new Set(this.proposals.proposals.map((p) => p.id)); while (ids.has(i === 1 ? 'T' : `T${i}`)) i++; return i === 1 ? 'T' : `T${i}`; })();
    const after = applyCommand(score, { type: 'batch', commands: result.commands });
    const segments = checkScoreRules(after, { fromMeasure: from, toMeasure: to }, this.ruleSettings).segments;
    this.proposals.add({
      id,
      title: 'Suggested fixes (checked against the rules)',
      explanation: `The rules engine moved ${result.moved} note${result.moved === 1 ? '' : 's'} (${parts}), fixing ${result.before - result.after} of ${result.before} rule error${result.before === 1 ? '' : 's'}${result.after > 0 ? `; ${result.after} remain and need a decision from you or Prof` : ''}. Warnings, such as doubled lines, are left for you.`,
      techniques: [],
      source: 'library',
      range: { fromMeasure: from, toMeasure: to, staves: staffList(score) },
      commands: result.commands,
      checks: reportSegments(segments, []),
    });
    this.proposals.showOnly(id);
    this.#bump();
  }
  #dropOldTidy(): void {
    for (const p of [...this.proposals.proposals]) if (p.id.startsWith('T')) this.proposals.reject(p.id); // an earlier tidy is replaced by the new one
  }
  setTopbarCompact(compact: boolean): void {
    this.topbarCompact = compact;
    try { localStorage.setItem('allegroscore:topbar', compact ? 'compact' : 'full'); } catch { /* the choice just is not remembered */ }
    this.#bump();
  }

  #loopWas = false;
  #loopPlayback() {
    const l = this.loopEdit!;
    return addMetronome(this.doc.score, this.#build(this.doc.score, { fromBar: l.fromBar, toBar: l.toBar, tempoScale: this.tempoScale, parts: this.audibleParts }), { clicks: this.metronomeOn });
  }
  #refreshLoop(): void {
    try {
      this.player.replacePlayback(this.#loopPlayback());
    } catch (e) {
      this.#flash(`Live loop stopped: ${(e as Error).message}`);
      this.player.stop();
    }
  }
  #endLoopEdit(): void {
    if (!this.loopEdit) return;
    this.loopEdit = null;
    this.player.loop = this.#loopWas;
    this.player.lookahead = 0.6;
  }
  /**
   * Plays the selected bars round and round while you edit. Edits do not sound one by one (no tone when a note changes); they are heard
   * as the loop comes round to them. Starting it again takes the bars from the current selection.
   */
  async startLoopEdit(bars?: { fromBar: number; toBar: number }): Promise<void> {
    const range = bars ?? { fromBar: this.selection.fromMeasure, toBar: this.selection.toMeasure };
    const pb = this.#build(this.doc.score, { ...range, tempoScale: this.tempoScale, parts: this.audibleParts });
    if (pb.notes.length === 0) {
      this.#flash('There is nothing to play in these bars yet.');
      this.#bump();
      return;
    }
    if (this.useSamples) void this.samples.load([...new Set(pb.notes.map((n) => n.sound))]);
    if (!this.loopEdit) this.#loopWas = this.player.loop;
    this.#auditioning = false;
    this.player.loop = true;
    this.player.lookahead = 0.2;
    this.player.load(pb, undefined, true);
    try {
      await this.player.play();
      this.loopEdit = range;
    } catch (e) {
      this.#flash(`Could not start audio: ${(e as Error).message}`);
    }
    this.#bump();
  }
  stopLoopEdit(): void {
    this.player.stop();
    this.#endLoopEdit();
    this.#bump();
  }
  toggleLoopEdit(): Promise<void> | void {
    return this.loopEdit ? this.stopLoopEdit() : this.startLoopEdit();
  }

  setAudition(on: boolean): void {
    this.auditionOn = on;
    this.#saveAudition();
    if (!on && this.player.state === 'playing' && this.#auditioning) this.player.stop();
    this.#bump();
  }
  setAuditionScope(scope: AuditionScope): void {
    this.auditionScope = scope;
    this.#saveAudition();
    this.#bump();
  }
  toggleAuditionPart(partId: string): void {
    this.auditionParts = this.auditionParts.includes(partId) ? this.auditionParts.filter((p) => p !== partId) : [...this.auditionParts, partId];
    this.#saveAudition();
    this.#bump();
  }
  setAuditionBoost(db: number): void {
    this.auditionBoostDb = Math.max(0, Math.min(12, Math.round(db)));
    this.#saveAudition();
    this.#bump();
  }
  #auditioning = false;
  /** What the last audition played (for tests and diagnostics). */
  lastAudition: { notes: number; parts: string[]; sounds: string[]; seconds: number; editedVelocity: number; othersVelocity: number | null } | null = null;
  /**
   * Plays the selected note, or everything sounding with it (the chord), on its own instrument for as long as the note lasts.
   * Starting it again (after an edit, or on another note) restarts the sound. Parts the user has muted stay quiet, except the note's own part.
   */
  async audition(scope: AuditionScope = this.auditionScope): Promise<void> {
    if (this.loopEdit) return; // in a live loop edits are heard as the music comes round, not one by one
    const id = this.selectedEventId;
    const loc = id ? locateEvent(this.doc.score, id) : undefined;
    if (!loc || loc.event.pitches.length === 0) return;
    const part = parseVoiceKey(loc.voice).part;
    const parts = scope === 'selected' ? [...new Set([...this.auditionParts, part])] : [...new Set([...this.audibleParts, part])];
    const pb = this.#build(this.doc.score, { fromBar: loc.measureIndex, toBar: loc.measureIndex, tempoScale: this.tempoScale, parts });
    const mine = pb.notes.filter((n) => n.eventId === loc.event.id);
    if (mine.length === 0) return;
    const t0 = Math.min(...mine.map((n) => n.startSec));
    const tick0 = Math.min(...mine.map((n) => n.startTick));
    const len = Math.min(4, Math.max(...mine.map((n) => n.endSec)) - t0);
    const sounding = scope === 'single' ? mine : pb.notes.filter((n) => mine.includes(n) || (n.startSec <= t0 + 1e-6 && n.endSec > t0 + 1e-6));
    const gain = 10 ** (this.auditionBoostDb / 20);
    const notes = sounding.map((n) => ({
      ...n,
      velocity: mine.includes(n) ? Math.min(127, Math.round(n.velocity * gain)) : n.velocity,
      startSec: Math.max(0, n.startSec - t0),
      endSec: Math.min(len, n.endSec - t0),
      startTick: Math.max(0, n.startTick - tick0),
      endTick: Math.max(1, n.endTick - tick0),
    })).filter((n) => n.endSec > n.startSec);
    if (notes.length === 0) return;
    const playback = { notes, totalSeconds: len, bars: [{ bar: loc.measureIndex, startSec: 0, startTick: 0 }], tempos: pb.tempos, totalTicks: Math.max(...notes.map((n) => n.endTick)) };
    if (this.useSamples) void this.samples.load([...new Set(notes.map((n) => n.sound))]);
    this.#auditioning = true;
    this.lastAudition = { notes: notes.length, parts: [...new Set(notes.map((n) => n.partId))], sounds: [...new Set(notes.map((n) => n.sound))], seconds: Math.round(len * 100) / 100, editedVelocity: Math.max(...notes.filter((n) => mine.some((m) => m.eventId === n.eventId)).map((n) => n.velocity)), othersVelocity: notes.some((n) => n.eventId !== loc.event.id) ? Math.max(...notes.filter((n) => n.eventId !== loc.event.id).map((n) => n.velocity)) : null };
    this.player.load(playback);
    try {
      await this.player.play();
    } catch (e) {
      this.#flash(`Could not start audio: ${(e as Error).message}`);
      this.#bump();
    }
  }
  /** The last pitch played for the pointer (for tests and diagnostics). */
  lastPreview: { midi: number[]; sound: string } | null = null;
  #previewKey = '';
  /**
   * Sounds the note the pointer is over, before it is placed or while it is dragged, on the part's own instrument.
   * Plays only when the pitch changes, and never interrupts the music if it is playing or paused.
   */
  async previewPitches(partId: string, pitches: Pitch[]): Promise<void> {
    const part = this.doc.score.parts.find((p) => p.id === partId);
    if (!part || !this.auditionOn || this.loopEdit || pitches.length === 0) return;
    if (this.player.state !== 'stopped' && !this.#auditioning) return;
    const midi = pitches.map(toMidi);
    const key = `${partId}:${midi.join(',')}`;
    if (key === this.#previewKey) return;
    this.#previewKey = key;
    const sound = soundOf(part);
    const seconds = 0.6;
    const ticks = 480;
    const velocity = Math.max(1, Math.min(127, Math.round(90 * (this.partVolume[partId] ?? 1))));
    const pan = this.partPan[partId];
    const notes = midi.map((m) => ({ eventId: 'preview', partId, sound, staff: 0, voice: 1, midi: m, startSec: 0, endSec: seconds, velocity, startTick: 0, endTick: ticks, bar: 0, ...(pan ? { pan } : {}) }));
    if (this.useSamples) void this.samples.load([sound]);
    this.#auditioning = true;
    this.lastPreview = { midi, sound };
    this.player.load({ notes, totalSeconds: seconds, bars: [{ bar: 0, startSec: 0, startTick: 0 }], tempos: [{ tick: 0, bpm: 120 }], totalTicks: ticks });
    try {
      await this.player.play();
    } catch (e) {
      this.#flash(`Could not start audio: ${(e as Error).message}`);
      this.#bump();
    }
  }
  /** The pointer has left the score (or a note was just placed): `pitches` is what has been heard already, if anything. */
  forgetPreview(partId?: string, pitches?: Pitch[]): void {
    this.#previewKey = partId && pitches ? `${partId}:${pitches.map(toMidi).join(',')}` : '';
  }
  pause(): void {
    this.player.pause();
  }
  stopPlayback(): void {
    this.player.stop();
  }
  togglePlay(): void {
    if (this.player.state === 'playing') this.pause();
    else void this.play('cursor');
  }
  setLoop(on: boolean): void {
    this.player.loop = on;
    this.#bump();
  }
  setTempoScale(scale: number): void {
    this.tempoScale = scale;
    this.#bump();
    if (this.loopEdit) void this.startLoopEdit(this.loopEdit);
    else if (this.player.state === 'playing') void this.play('cursor').catch(() => undefined);
  }
  toggleMute(partId: string): void {
    if (this.muted.has(partId)) this.muted.delete(partId);
    else this.muted.add(partId);
    this.#bump();
  }
  toggleSolo(partId: string): void {
    if (this.soloed.has(partId)) this.soloed.delete(partId);
    else this.soloed.add(partId);
    this.#bump();
  }
  /** Gives a part an instrument from the table: its sound, its transposition (the notes keep sounding as they were) and its clef. */
  setInstrument(partId: string, instrument: string): void {
    this.#edit(() => this.doc.execute({ type: 'setPartInstrument', partId, instrument }, 'Change instrument'));
  }
  /** Sets how hard a part may be (1 to 8), or clears it. Anything harder than that shows up as a problem. */
  setPartGrade(partId: string, grade: number | null): void {
    this.#edit(() => this.doc.execute({ type: 'setPartGrade', partId, grade }, grade === null ? 'Remove part grade' : `Set part grade ${grade}`));
  }
  /** Gives every part the same grade (or clears them all), as one undoable step. */
  setAllPartGrades(grade: number | null): void {
    const ids = this.doc.score.parts.map((p) => p.id);
    this.#edit(() => this.doc.execute({ type: 'batch', commands: ids.map((partId) => ({ type: 'setPartGrade' as const, partId, grade })) }, grade === null ? 'Remove all part grades' : `Set every part to grade ${grade}`));
  }
  /** The task Prof is given to make graded parts easier: what is too hard, where, and what to keep. */
  get gradeTask(): string | null {
    const score = this.displayed;
    const found = gradeProblems(score);
    if (found.length === 0) return null;
    const shown = found.slice(0, 12).map((p) => `bar ${p.measureNumber}: ${p.message}`);
    const more = found.length > shown.length ? ` (and ${found.length - shown.length} more)` : '';
    return `Simplify the selected bars so that each part stays within its difficulty grade, keeping the tune, the harmony and the feel as far as you can. Do not change a part that has no problem listed. Problems found${more}:\n${shown.join('\n')}`;
  }
  setSound(partId: string, sound: string): void {
    if (!SOUNDS.some((s) => s.key === sound)) return;
    const score = this.doc.score;
    this.#edit(() => {
      const part = score.parts.find((p) => p.id === partId);
      if (!part) throw new Error(`Unknown part ${partId}`);
      // A sound change is part of the score (saved in the file), so it is an undoable step.
      this.doc.execute({ type: 'setPartSound', partId, sound }, 'Change instrument sound');
    });
  }
  /** Plays a proposal's range (with a bar of lead-in) so options can be compared by ear. */
  async hearProposal(id: string): Promise<void> {
    const p = this.proposals.get(id);
    await this.hearBars(this.proposals.previewScore(id), p.range.fromMeasure, p.range.toMeasure);
  }
  /** Plays some bars of a version of the score that is not on the sheet, with a bar of context either side. */
  async hearBars(score: Score, fromMeasure: number, toMeasure: number): Promise<void> {
    const from = Math.max(0, fromMeasure - 1);
    const to = Math.min(score.measures.length - 1, toMeasure + 1);
    const pb = this.#build(score, { fromBar: from, toBar: to, tempoScale: this.tempoScale, parts: this.audibleParts });
    this.player.load(pb, undefined, false);
    try {
      await this.player.play();
    } catch (e) {
      this.#flash(`Could not start audio: ${(e as Error).message}`);
      this.#bump();
    }
  }
  exportMidiFile(): void {
    this.#download(`${this.fileStem}.mid`, exportMidi(this.doc.score, this.audibleParts.length === this.doc.score.parts.length ? {} : { parts: this.audibleParts }).slice(), 'audio/midi');
  }

  /* ---------- files, setup, zoom ---------- */

  newScore(template: string, options: { title: string; bars: number; time: { beats: number; beatType: number }; key: { fifths: number; mode: 'major' | 'minor' }; tempoBpm?: number; style?: string }): void {
    try {
      const created = createScoreFromTemplate(template, options, this.nextId);
      const score = options.style ? { ...created, style: options.style } : created;
      this.#stashCurrent();
      this.#attach(score);
      this.#flash('New score created.');
      this.#scheduleAutosave();
    } catch (e) {
      this.#flash((e as Error).message);
    }
    this.#bump();
  }

  /** Opens a MusicXML (.musicxml, .xml) or compressed (.mxl) file. Things that could not be imported are listed in `importReport`. */
  async openFile(file: File): Promise<void> {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { score, warnings } = parseScoreFile(bytes, this.nextId, { title: this.#stem(file.name) });
      this.#stashCurrent();
      this.#attach(score);
      this.#rememberMidi(file.name, bytes, score);
      this.#scheduleAutosave();
      this.importReport = { file: file.name, warnings };
      if (warnings.length > 0) this.dialog = 'import';
      else this.#flash(`Opened ${file.name}.`);
    } catch (e) {
      this.#openFailed(file.name, e);
    }
    this.#bump();
  }

  /** Stays up until read: a message that fades is easy to miss, and this one says what to do. */
  #openFailed(file: string, e: unknown): void {
    this.openFailure = { file, detail: (e as Error).message };
    this.dialog = 'open-failed';
  }

  /** The score that was open before the last New or Open, if this browser kept it. */
  get hasPreviousScore(): boolean {
    try { return this.#autosave && localStorage.getItem(AUTOSAVE_PREV_KEY) !== null; } catch { return false; }
  }

  /** Brings that score back; the one on screen takes its place as the previous one, so this can be undone by doing it again. */
  restorePreviousScore(): void {
    try {
      const saved = localStorage.getItem(AUTOSAVE_PREV_KEY);
      if (saved === null) return;
      const { score } = parseMusicXml(saved, this.nextId);
      this.#stashCurrent();
      this.#attach(score);
      this.#scheduleAutosave();
      this.#flash(`Brought back ${score.title || 'the previous score'}.`);
    } catch (e) {
      this.#flash(`Could not bring back the previous score: ${(e as Error).message}`);
    }
    this.#bump();
  }

  #rememberMidi(name: string, bytes: Uint8Array, score: Score): void {
    this.midiImport = isMidiFile(bytes) ? { file: name, bytes, grid: '16th', score, title: this.#stem(name) } : null;
  }

  /** True while the MIDI file can still be read again: it is the score on screen and nothing has been changed. */
  get canChangeMidiGrid(): boolean {
    return this.midiImport !== null && this.doc.score === this.midiImport.score;
  }

  /** Reads the MIDI file again, snapping notes to another grid, in place of the score as imported. */
  setMidiGrid(grid: MidiGrid): void {
    const m = this.midiImport;
    if (!m || !this.canChangeMidiGrid) return;
    try {
      const { score, warnings } = parseScoreFile(m.bytes, this.nextId, { title: m.title, grid });
      this.#attach(score);
      this.midiImport = { ...m, grid, score };
      this.importReport = { file: m.file, warnings };
      this.#scheduleAutosave();
    } catch (e) {
      this.#flash(`Could not read ${m.file} again: ${(e as Error).message}`);
    }
    this.#bump();
  }

  /** Opens a MusicXML file in a new tab as a locked source to arrange from. It is not autosaved; open the file again after a reload. */
  async openFileAsSource(file: File): Promise<void> {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { score, warnings } = parseScoreFile(bytes, this.nextId, { title: this.#stem(file.name) });
      this.#attach(score, { role: 'source' });
      this.#rememberMidi(file.name, bytes, score);
      this.importReport = { file: file.name, warnings };
      if (warnings.length > 0) this.dialog = 'import';
      else this.#flash(`Opened ${file.name} as a locked source.`);
    } catch (e) {
      this.#openFailed(file.name, e);
    }
    this.#bump();
  }

  /**
   * Writes some bars of this score for other instruments into a new score (a new tab). The source is untouched.
   * The notes keep their pitch except for whole-octave moves that fit each line to its instrument; the report lists what did not fit.
   */
  arrangeSelection(lines: ArrangeLine[], title: string, range?: { fromMeasure: number; toMeasure: number }): boolean {
    try {
      const r = range ?? { fromMeasure: this.selection.fromMeasure, toMeasure: this.selection.toMeasure };
      const { score, report } = arrangeForInstruments(this.doc.score, { title, fromMeasure: r.fromMeasure, toMeasure: r.toMeasure, lines }, this.nextId);
      this.#attach(score, { role: 'target' });
      this.arrangement = { title, lines: report };
      this.dialog = 'arranged';
      this.#scheduleAutosave();
      this.#bump();
      return true;
    } catch (e) {
      this.#flash((e as Error).message);
      this.#bump();
      return false;
    }
  }

  /** What a choir version of some bars of this score would be: one melody to harmonise, or several lines going to voices. */
  suggestChoir(fromMeasure: number, toMeasure: number): ReturnType<typeof suggestChoirLines> {
    return suggestChoirLines(this.doc.score, fromMeasure, toMeasure);
  }

  /** Makes a choir version of some bars into a new tab: a melody harmonised for four voices, or lines placed on voices. The source score is untouched. */
  arrangeForChoir(options: { title: string; fromMeasure: number; toMeasure: number; recipe: 'melody' | 'lines'; melody?: StaffRef; lines?: ArrangeLine[]; syllable?: string; texture?: 'chorale' | 'pad'; padStyle?: 'held' | 'doo-wap'; padVoicing?: 'close' | 'open'; padAnswer?: boolean }): boolean {
    try {
      const { title, fromMeasure, toMeasure } = options;
      const syllable = options.syllable ? { syllable: options.syllable } : {};
      if (options.recipe === 'melody') {
        if (!options.melody) throw new Error('Choose the line that is the tune.');
        const r = melodyToChoir(this.doc.score, { title, fromMeasure, toMeasure, melody: options.melody, ...syllable, ...(options.texture ? { texture: options.texture } : {}), ...(options.texture === 'pad' ? { ...(options.padStyle ? { padStyle: options.padStyle } : {}), ...(options.padVoicing ? { padVoicing: options.padVoicing } : {}), ...(options.padAnswer ? { padAnswer: true } : {}) } : {}) }, this.nextId);
        this.#attach(r.score, { role: 'target' });
        this.arrangement = { title, lines: [r.melody], notes: r.notes, problems: r.problems };
      } else {
        const lines = (options.lines ?? []).map((l) => ({ ...l, ...syllable }));
        const { score, report } = arrangeForInstruments(this.doc.score, { title, fromMeasure, toMeasure, lines }, this.nextId);
        this.#attach(score, { role: 'target' });
        this.arrangement = { title, lines: report };
      }
      this.dialog = 'arranged';
      this.#scheduleAutosave();
      this.#bump();
      return true;
    } catch (e) {
      this.#flash((e as Error).message);
      this.#bump();
      return false;
    }
  }

  #download(name: string, data: BlobPart, type: string): void {
    const url = URL.createObjectURL(new Blob([data], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  #stem(fileName: string): string {
    return fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Imported MIDI';
  }
  get fileStem(): string {
    return (this.doc.score.title || 'score').replace(/[^\p{L}\p{N}_ -]+/gu, '').trim().replace(/\s+/g, '-') || 'score';
  }
  /**
   * What this user may export. Full exports carry AllegroScore's own data (style, passages, decision log, IDs). They are allowed for now;
   * the hosted product is expected to restrict them (see docs/HOSTED-OFFERING.md), which is one flag here.
   */
  exportPolicy: { full: boolean } = { full: true };
  /** Full: MusicXML plus AllegroScore's own data. Reopens exactly as it was. This is also the working/project file. */
  saveProject(): void {
    if (!this.exportPolicy.full) { this.#flash('Full export is not available on this plan.'); return; }
    this.#download(`${this.fileStem}.allegro.musicxml`, writeMusicXml(this.doc.score, { extended: true }), 'application/vnd.recordare.musicxml+xml');
  }
  exportFullMxl(): void {
    if (!this.exportPolicy.full) { this.#flash('Full export is not available on this plan.'); return; }
    this.#download(`${this.fileStem}.allegro.mxl`, writeMxl(this.doc.score, { extended: true }).slice(), 'application/vnd.recordare.musicxml');
  }
  /** Standard: plain MusicXML for sharing or other editors: no passages, no style, no AllegroScore IDs. */
  exportMusicXml(): void {
    this.#download(`${this.fileStem}.musicxml`, writeMusicXml(this.doc.score, { ids: false }), 'application/vnd.recordare.musicxml+xml');
  }
  exportMxl(): void {
    this.#download(`${this.fileStem}.mxl`, writeMxl(this.doc.score, { ids: false }).slice(), 'application/vnd.recordare.musicxml');
  }
  /** The score (or chosen instruments) as it will print: pages of SVG. Set while the print view is shown. */
  printPages: string[] | null = null;
  /** Heading of the printed pages (the title, with the instrument names when only some are printed). */
  printTitle = '';
  printSettings: PrintSettings = (() => {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(PRINT_SETTINGS_KEY) : null;
      return raw ? { ...DEFAULT_PRINT_SETTINGS, ...(JSON.parse(raw) as Partial<PrintSettings>), parts: [] } : DEFAULT_PRINT_SETTINGS;
    } catch {
      return DEFAULT_PRINT_SETTINGS;
    }
  })();
  /** The instruments' own score: a new score holding only them (no passages). With nothing chosen, the whole score. */
  #printScore(settings: PrintSettings): Score {
    const all = this.doc.score.parts.map((p) => p.id);
    const ids = settings.parts.length > 0 ? settings.parts : all;
    return extractParts(this.doc.score, ids, ids.length === all.length ? { title: this.doc.score.title } : {});
  }
  /** Lays the score out on real pages and opens the browser's print dialog (which also saves a PDF). `open: false` only prepares the pages (for tests). */
  /** Lays the score out as pages for this paper, with the engraver. */
  async #layoutPages(settings: PrintSettings): Promise<string[]> {
    const [w, h] = PAPER_MM[settings.paper];
    const [pw, ph] = settings.landscape ? [h, w] : [w, h];
    const unit = 100 / settings.staffSize; // Verovio units are 0.1 mm at 100%
    const out = await this.renderer.render(this.#printScore(settings), {
        pageWidth: Math.round((pw - 2 * settings.margin) * 10 * unit),
        pageHeight: Math.round((ph - 2 * settings.margin - (settings.pageNumbers ? 8 : 0)) * 10 * unit),
        scale: settings.staffSize,
        multiRests: settings.multiRests,
        barNumbers: settings.barNumbers,
      });
    return out.pages ?? [out.svg];
  }

  /** The pages as they would print, shown on screen (to look at, not to edit). Null while closed. */
  pageView: { pages: string[] | null; settings: PrintSettings } | null = null;
  async openPageView(settings: PrintSettings = this.printSettings): Promise<void> {
    const mine = { pages: null as string[] | null, settings };
    this.pageView = mine;
    this.#bump();
    try {
      const pages = await this.#layoutPages(settings);
      if (this.pageView !== mine) return; // closed, or asked again, while it was being laid out
      this.pageView = { pages, settings };
    } catch (e) {
      if (this.pageView !== mine) return;
      this.pageView = null;
      this.#flash(`Could not lay out the pages: ${(e as Error).message}`);
    }
    this.#bump();
  }
  closePageView(): void {
    this.pageView = null;
    this.#bump();
  }

  async print(settings: PrintSettings = this.printSettings, open = true): Promise<void> {
    this.printSettings = settings;
    try { localStorage.setItem(PRINT_SETTINGS_KEY, JSON.stringify({ ...settings, parts: [] })); } catch { /* ignore */ }
    this.notice = 'Laying out pages…';
    this.noticeSeq++;
    this.#bump();
    try {
      const pages = await this.#layoutPages(settings);
      this.printTitle = this.#printScore(settings).title;
      this.printPages = pages;
      this.notice = null;
      this.#bump();
      if (open) {
        await new Promise((r) => requestAnimationFrame(() => r(null)));
        const done = () => { this.printPages = null; this.#bump(); window.removeEventListener('afterprint', done); };
        window.addEventListener('afterprint', done);
        window.print();
      }
    } catch (e) {
      this.printPages = null;
      this.#flash(`Could not lay out the pages: ${(e as Error).message}`);
    }
    this.#bump();
  }
  clearPrint(): void {
    this.printPages = null;
    this.#bump();
  }
  /** The chosen instruments as their own MusicXML file (standard export: no passages, style or IDs). */
  exportParts(parts: string[], multiRests: boolean): void {
    const score = this.#printScore({ ...this.printSettings, parts });
    this.#download(`${this.fileStem}${parts.length > 0 && parts.length < this.doc.score.parts.length ? '-' + parts.map((id) => this.doc.score.parts.find((p) => p.id === id)!.name).join('-').replace(/[^\p{L}\p{N}_-]+/gu, '') : ''}.musicxml`, writeMusicXml(score, { ids: false, ...(multiRests ? { multiRests: true } : {}) }), 'application/vnd.recordare.musicxml+xml');
  }
  setZoom(z: number): void {
    this.zoom = Math.max(0.5, Math.min(2.5, Math.round(z * 100) / 100));
    this.#bump();
  }

  setTitle(title: string): void {
    this.#edit(() => this.doc.execute({ type: 'setTitle', title }, 'Rename score'));
  }
  setComposer(composer: string): void {
    this.#edit(() => this.doc.execute({ type: 'setComposer', composer }, 'Set composer'));
  }
  addInstrument(presetKey: string): void {
    this.#edit(() => this.doc.execute(addPartFromPreset(this.doc.score, presetKey), 'Add instrument'));
  }
  removeInstrument(partId: string): void {
    this.#edit(() => {
      this.doc.execute({ type: 'removePart', partId }, 'Remove instrument');
      const all = staffList(this.doc.score);
      if (!this.selection.staves.every((s) => all.some((a) => a.part === s.part && a.staff === s.staff))) {
        this.selection = { staves: [all[0]!], fromMeasure: this.selection.fromMeasure, toMeasure: this.selection.toMeasure };
        this.extraRegions = [];
        this.deselected = false;
      }
      this.selectedEventId = null;
    });
  }
  renameInstrument(partId: string, name: string): void {
    this.#edit(() => this.doc.execute({ type: 'renamePart', partId, name }, 'Rename instrument'));
  }

  get version(): number {
    return this.#version;
  }
  subscribe = (l: () => void): (() => void) => {
    this.#listeners.add(l);
    return () => this.#listeners.delete(l);
  };
  getVersion = (): number => this.#version;

  /** The score the user is looking at: the visible proposal's preview if one is shown, else the real score. */
  get displayed(): Score {
    const shown = this.proposals.visible[0];
    return shown ? this.proposals.previewScore(shown.id) : this.doc.score;
  }

  select(sel: Selection): void {
    this.selection = normalizeSelection(this.doc.score, sel);
    this.extraRegions = [];
    this.deselected = false;
    this.#bump();
  }
  /** Every selected region, oldest first; the last one is `selection`. */
  get regions(): Selection[] {
    return this.deselected ? [] : [...this.extraRegions, this.selection];
  }
  /** Clicking empty paper, or Esc: nothing is selected (the Prof panel then says so, and Prof will not be asked about the whole score by accident). */
  clearSelection(): void {
    this.selectedEventId = null;
    this.rangeEndId = null;
    this.extraRegions = [];
    this.deselected = true;
    this.#bump();
  }
  /** The bars and staves that hold every region (what the Focus view shows). */
  get regionsBounds(): Selection {
    const all = [...this.extraRegions, this.selection];
    if (all.length === 1) return this.selection;
    const order = staffOrder(this.doc.score);
    const staves = order.filter((o) => all.some((r) => r.staves.some((x) => x.part === o.part && x.staff === o.staff)));
    return { staves, fromMeasure: Math.min(...all.map((r) => r.fromMeasure)), toMeasure: Math.max(...all.map((r) => r.toMeasure)) };
  }
  /** Adds a region to the selection (Ctrl-click, Ctrl-drag). A region already selected is not added twice. */
  addRegion(sel: Selection): void {
    const next = normalizeSelection(this.doc.score, sel);
    const same = (a: Selection, b: Selection) => a.fromMeasure === b.fromMeasure && a.toMeasure === b.toMeasure && a.staves.length === b.staves.length && a.staves.every((x) => b.staves.some((y) => y.part === x.part && y.staff === x.staff));
    if (this.regions.some((r) => same(r, next))) return;
    const earlier = this.regions;
    this.selection = next;
    this.extraRegions = earlier;
    this.selectedEventId = null;
    this.rangeEndId = null;
    this.#bump();
  }
  /** Selects every bar of every staff (Ctrl/Cmd-A). */
  selectAll(): void {
    this.revealSeq++;
    const score = this.doc.score;
    this.select({ staves: score.parts.flatMap((p) => p.staves.map((_, i) => ({ part: p.id, staff: i }))), fromMeasure: 0, toMeasure: score.measures.length - 1 });
  }
  setUseSamples(on: boolean): void {
    this.useSamples = on;
    this.player.library = on ? this.samples : undefined;
    this.player.soundfont = on && this.soundfontAvailable ? this.soundfont : undefined;
    try { localStorage.setItem('allegroscore:samples', on ? 'on' : 'off'); } catch { /* ignore */ }
    this.#bump();
  }
  /** What the sampled sounds are doing, for the Setup dialog and the status bar. */
  get sampleStatus(): { sound: string; status: string; progress: number }[] {
    return this.samples.sounds.map((sound) => ({ sound, status: this.samples.status(sound), progress: this.samples.progress(sound) }));
  }

  setView(view: ViewMode): void {
    this.view = view;
    this.revealSeq++;
    this.#bump();
  }
  setLevel(level: Level): void {
    this.level = level;
    this.#bump();
  }

  /* ---------- note entry (pointer / touch) ---------- */

  /** Runs an edit; on failure shows the reason instead of changing anything. Drops proposals the edit made stale. */
  #edit(fn: () => void): boolean {
    try {
      fn();
      this.notice = null;
      for (const p of [...this.proposals.proposals]) if (this.proposals.status(p.id) !== 'fresh') this.proposals.reject(p.id);
      this.#bump();
      return true;
    } catch (e) {
      this.notice = (e as Error).message;
      this.noticeSeq++;
      this.#bump();
      return false;
    }
  }

  #guardPreview(): void {
    if (this.proposals.visible.length > 0) throw new Error('Accept or reject the proposal you are previewing before editing.');
  }

  /** Where the next note typed on the keyboard goes: a staff, a bar and the ticks into it. */
  entryCursor: { part: string; staff: number; measure: number; ticks: number } | null = null;
  /** The cursor for starting to type here: at the selected note, else at the start of the selected bars. */
  #cursorFromSelection(): { part: string; staff: number; measure: number; ticks: number } | null {
    const score = this.doc.score;
    const at = this.selectedEventId ? locateEvent(score, this.selectedEventId) : undefined;
    if (at) {
      const v = parseVoiceKey(at.voice);
      const events = score.measures[at.measureIndex]!.voices[at.voice] ?? [];
      let ticks = 0;
      for (const e of events) {
        if (e.id === this.selectedEventId) break;
        ticks += eventTicks(e);
      }
      return { part: v.part, staff: v.staff, measure: at.measureIndex, ticks };
    }
    const staff = this.selection.staves[0];
    return staff ? { part: staff.part, staff: staff.staff, measure: this.selection.fromMeasure, ticks: 0 } : null;
  }
  #advance(from: { part: string; staff: number; measure: number; ticks: number }, by: number): { part: string; staff: number; measure: number; ticks: number } {
    let { measure, ticks } = from;
    ticks += by;
    while (measure < this.doc.score.measures.length && ticks >= measureLength(this.doc.score, measure)) {
      ticks -= measureLength(this.doc.score, measure);
      measure++;
    }
    return { ...from, measure, ticks };
  }

  /**
   * Types a note (a letter from A to G) or a rest (null) at the cursor, with the chosen length, and moves on. The octave is the one nearest the
   * note before; an accidental is applied if one is chosen, otherwise the key signature's.
   */
  typeNote(letter: Step | null, semitone = 0): void {
    this.#enterAtCursor(letter, semitone);
  }

  /* ---------- a MIDI keyboard ---------- */

  /** Listening to a MIDI keyboard: notes played are written at the cursor, and keys struck together make a chord. */
  midiInputOn = false;
  #midiAccess: MIDIAccess | null = null;
  #lastMidiAt = -Infinity;
  #lastMidiEvent: string | null = null;
  async setMidiInput(on: boolean): Promise<void> {
    if (!on) {
      for (const input of this.#midiAccess?.inputs.values() ?? []) input.onmidimessage = null;
      this.#midiAccess = null;
      this.midiInputOn = false;
      this.#bump();
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.requestMIDIAccess) {
      this.#flash(typeof window !== 'undefined' && !window.isSecureContext ? 'A MIDI keyboard needs the app to be opened over https (or on this computer as localhost).' : 'This browser cannot use a MIDI keyboard.');
      this.#bump();
      return;
    }
    try {
      const access = await navigator.requestMIDIAccess();
      this.#midiAccess = access;
      const listen = () => {
        for (const input of access.inputs.values()) input.onmidimessage = (e) => {
          const [status, note, velocity] = e.data ?? [];
          if (status !== undefined && (status & 0xf0) === 0x90 && velocity && note !== undefined) this.playedMidi(note, e.timeStamp);
        };
      };
      listen();
      access.onstatechange = listen;
      this.midiInputOn = true;
      const names = [...access.inputs.values()].map((i) => i.name).filter(Boolean);
      this.#flash(names.length > 0 ? `Listening to ${names.join(', ')}. Play to write notes.` : 'No MIDI keyboard found yet: plug one in and it will be picked up.');
    } catch (e) {
      this.#flash(`Could not use a MIDI keyboard: ${(e as Error).message}`);
    }
    this.#bump();
  }
  /** A key was pressed on the MIDI keyboard (MIDI note number, and when, in milliseconds). */
  playedMidi(midi: number, at: number): void {
    if (this.dialog || this.tool === 'lyrics') return;
    const together = at - this.#lastMidiAt < 60 && this.#lastMidiEvent !== null;
    this.#lastMidiAt = at;
    if (together) {
      const id = this.#lastMidiEvent!;
      const found = locateEvent(this.doc.score, id);
      if (!found || found.event.pitches.some((p) => toMidi(p) === midi)) return;
      const part = this.doc.score.parts.find((p) => p.id === parseVoiceKey(found.voice).part)!;
      this.#edit(() => this.doc.execute(toggleChordPitch(this.doc.score, id, this.#spell(midi, part, found.measureIndex))));
      return;
    }
    this.#enterAtCursor({ midi });
    this.#lastMidiEvent = this.selectedEventId;
  }
  /** A played key is the sounding pitch; it is spelled as the part's written key would have it. */
  #spell(midi: number, part: Part, measure: number): Pitch {
    const shift = part.transpose?.semitones ?? 0;
    return soundingPitch(spellMidi(midi - shift, writtenKeyAt(this.doc.score, part, measure).fifths), part);
  }

  #enterAtCursor(input: Step | null | { midi: number }, semitone = 0): void {
    const letter = typeof input === 'string' ? input : null;
    const played = input && typeof input === 'object' ? input.midi : undefined;
    if (this.tool !== 'select' && this.tool !== 'rest') this.setTool('select');
    const cursor = this.entryCursor ?? this.#cursorFromSelection();
    if (!cursor) return;
    const before = this.doc.score;
    this.#edit(() => {
      this.#guardPreview();
      let at = cursor;
      if (at.measure >= this.doc.score.measures.length) {
        this.doc.execute(appendMeasures(1, this.nextId), 'Add bar');
        at = { ...at, measure: this.doc.score.measures.length - 1, ticks: 0 };
      }
      const score = this.doc.score;
      const part = score.parts.find((p) => p.id === at.part)!;
      const clef = part.staves[at.staff]!.clef;
      if (clef === 'percussion') throw new Error('Drums are entered by clicking the staff.');
      const voice = { part: at.part, staff: at.staff, voice: this.voice };
      const key = voiceKey(voice);
      let pitch: Pitch | undefined = played !== undefined ? this.#spell(played, part, at.measure) : undefined;
      if (letter) {
        const written = writtenKeyAt(score, part, at.measure);
        // the note before, as this part writes it; with none, the middle of the staff
        let previous: Pitch | undefined;
        for (let m = at.measure; m >= 0 && !previous; m--) {
          let tick = 0;
          for (const e of score.measures[m]!.voices[key] ?? []) {
            if ((m < at.measure || tick < at.ticks) && e.pitches.length > 0) previous = writtenPitch(e.pitches[0]!, part);
            tick += eventTicks(e);
          }
        }
        const middle = pitchAtStaffPosition(clef, 4, written, '');
        const near = previous ?? { ...middle, octave: middle.octave + octaveLineAt(score, at.part, at.staff, at.measure, at.ticks) };
        const steps = 'CDEFGAB';
        const target = near.octave * 7 + steps.indexOf(near.step);
        const octave = [near.octave - 1, near.octave, near.octave + 1].reduce((best, o) => (Math.abs(o * 7 + steps.indexOf(letter) - target) < Math.abs(best * 7 + steps.indexOf(letter) - target) ? o : best), near.octave - 1);
        pitch = soundingPitch({ step: letter, octave, alter: keyAlter(written, letter) }, part);
        pitch = nudgePitch(pitch, semitone);
      }
      const measureId = score.measures[at.measure]!.id;
      const hit = this.#eventAt(score, at.measure, key, at.ticks);
      const duration = { base: this.entryDuration, dots: this.entryDots };
      let length = durationTicks(duration);
      if (hit?.tuplet) {
        this.doc.execute(setTupletSlot(score, hit.id, pitch ? [pitch] : []));
        length = eventTicks(hit);
      } else if (this.tuplet) {
        this.doc.execute(placeTuplet(score, { measureId, voice, startTicks: at.ticks, written: { base: this.entryDuration, dots: 0 }, ratio: TUPLET_RATIO[this.tuplet], firstPitches: pitch ? [pitch] : [] }, this.nextId));
        const first = this.#eventAt(this.doc.score, at.measure, key, at.ticks);
        length = first ? eventTicks(first) : length;
      } else {
        this.doc.execute(placeEventAcross(score, { measureId, voice, startTicks: at.ticks, duration, pitches: pitch ? [pitch] : [], extendScore: true }, this.nextId));
      }
      this.selectedEventId = this.#eventAt(this.doc.score, at.measure, key, at.ticks)?.id ?? null;
      this.rangeEndId = null;
      this.entryCursor = this.#advance(at, length);
      this.#justWritten = true;
      this.revealSeq++;
    });
    if (this.doc.score !== before) this.#highlightEntry();
    if (input !== null && this.auditionOn && this.selectedEventId) void this.audition();
  }

  /** Whether typing a letter has somewhere to write: after the selected note, or into a selected bar that is still empty. */
  get canType(): boolean {
    if (this.selectedEventId) return true;
    const { staves, fromMeasure, toMeasure } = this.selection;
    const bar = this.doc.score.measures[fromMeasure];
    if (this.deselected || !bar || staves.length !== 1 || toMeasure !== fromMeasure) return false;
    return Object.entries(bar.voices).every(([key, events]) => {
      const v = parseVoiceKey(key);
      return v.part !== staves[0]!.part || v.staff !== staves[0]!.staff || events.every((e) => e.pitches.length === 0);
    });
  }
  setTool(tool: Tool): void {
    this.tool = tool;
    if (tool !== 'mark') this.mark = this.slurFrom = null;
    if (tool === 'rest') {
      this.entryCursor = this.#cursorFromSelection();
      this.selectedEventId = null;
      this.rangeEndId = null;
    }
    if (tool !== 'lyrics') this.lyricEditId = null;
    this.notice = null;
    this.#bump();
  }
  selectEvent(id: string | null, audition = false): void {
    this.rangeEndId = null;
    this.selectedEventId = id && locateEvent(this.doc.score, id) ? id : null;
    this.entryCursor = null;
    this.#justWritten = false;
    if (this.selectedEventId) this.deselected = false;
    this.#bump();
    if (audition && this.auditionOn && this.selectedEventId) void this.audition();
    if (this.selectedEventId && this.tool === 'select') {
      const e = locateEvent(this.doc.score, this.selectedEventId)!.event;
      this.entryDuration = e.duration.base;
      this.entryDots = e.duration.dots;
    }
  }
  get selectedEvent() {
    return this.selectedEventId ? locateEvent(this.doc.score, this.selectedEventId)?.event : undefined;
  }

  setEntryDuration(base: DurationBase): void {
    // choosing a length means writing again: whatever sign was in hand is put down
    if (this.tool === 'mark') this.setTool('select');
    this.entryDuration = base;
    const id = this.#picked;
    if (id) this.#edit(() => { this.#guardPreview(); this.doc.execute(setEventDuration(this.doc.score, id, { base, dots: this.entryDots }, this.nextId)); });
    else this.#bump();
  }
  /** The note the composer picked out, as opposed to one that is selected only because it was just written. */
  get #picked(): string | null {
    return this.tool === 'select' && !this.#justWritten ? this.selectedEventId : null;
  }
  /** The length and dot for the next note, leaving any selected note as it is (a length dragged from the toolbar). */
  setNextDuration(base: DurationBase): void {
    this.entryDuration = base;
    this.#bump();
  }
  /** The Dot button and the "." key: on a picked note, otherwise for the notes about to be written. */
  toggleDot(): void {
    const id = this.#picked;
    if (!id) {
      this.entryDots = this.entryDots === 0 ? 1 : 0;
      this.#bump();
    } else if (this.#dot(id)) this.selectEvent(id, true);
  }
  #dot(id: string): boolean {
    return this.#edit(() => {
      this.#guardPreview();
      this.doc.execute(setDots(this.doc.score, id, locateEvent(this.doc.score, id)!.event.duration.dots ? 0 : 1, this.nextId));
    });
  }
  /** Picks a sign to place, or puts it down again if it is already in hand. */
  pickMark(mark: Mark): void {
    if (this.tool === 'mark' && this.mark === mark) return this.setTool('select');
    this.tool = 'mark';
    this.mark = mark;
    this.slurFrom = null;
    this.selectedEventId = null;
    this.rangeEndId = null;
    this.lyricEditId = null;
    this.notice = null;
    this.#bump();
  }
  /** A sign dragged from the toolbar onto a note. A slur then waits for its other end; anything else is done. */
  dropMark(mark: Mark, eventId: string, at?: { step: Step; octave: number }): void {
    if (!(this.tool === 'mark' && this.mark === mark)) this.pickMark(mark);
    this.applyMark(eventId, at);
    if (!this.slurFrom) this.setTool('select');
  }
  /** What to do next with the sign in hand. */
  get markHint(): string | null {
    if (this.tool !== 'mark' || !this.mark) return null;
    if (this.mark === 'dot') return 'Dot: click a note to add or remove its dot. A note straight after gives up the time. Esc to finish.';
    if (this.mark === 'tie') return 'Tie: click the first of two notes of the same pitch. Click it again to remove the tie. Esc to finish.';
    if (this.mark === 'slur' || this.mark === 'slur2') return `${this.mark === 'slur' ? 'Slur' : 'Phrase slur'}: click the ${this.slurFrom ? 'last' : 'first'} note. Esc to finish.`;
    return `${this.mark[0]!.toUpperCase()}${this.mark.slice(1)}: click a note to put it on, or to take it off. To write a new sharp or flat, hold Shift while you slide the note up or down. Esc to finish.`;
  }
  /** Puts the sign in hand on a note. `at` is the line or space clicked, as written, which picks one note of a chord. */
  applyMark(eventId: string, at?: { step: Step; octave: number }): void {
    const mark = this.mark;
    const loc = locateEvent(this.doc.score, eventId);
    if (!mark || !loc) return;
    if (mark === 'dot') {
      if (this.#dot(eventId)) this.selectEvent(eventId, true);
      return;
    }
    if (loc.event.pitches.length === 0) {
      this.#flash('Click a note: a rest cannot take this sign.');
      this.#bump();
      return;
    }
    if ((mark === 'slur' || mark === 'slur2') && this.slurFrom !== eventId && !(this.slurFrom && locateEvent(this.doc.score, this.slurFrom))) {
      this.slurFrom = eventId;
      this.selectEvent(eventId);
      return;
    }
    const from = this.slurFrom;
    this.slurFrom = null;
    if (from === eventId) return this.selectEvent(null); // the first note again: start over
    const ok = this.#edit(() => {
      this.#guardPreview();
      const score = this.doc.score;
      if (mark === 'tie') this.doc.execute(toggleTie(score, eventId));
      else if (mark === 'slur' || mark === 'slur2') {
        const span = eventsBetween(score, from!, eventId);
        this.doc.execute(toggleSlur(score, span[0]!.id, span.at(-1)!.id, mark === 'slur' ? 1 : 2));
      } else {
        const part = score.parts.find((p) => p.id === parseVoiceKey(loc.voice).part)!;
        const key = writtenKeyAt(score, part, loc.measureIndex);
        const written = loc.event.pitches.map((p) => writtenPitch(p, part));
        const height = (p: { step: Step; octave: number }) => p.octave * 7 + 'CDEFGAB'.indexOf(p.step);
        const distance = written.map((p) => (at ? Math.abs(height(p) - height(at)) : 0));
        const target = distance.indexOf(Math.min(...distance));
        const alter = written[target]!.alter === MARK_ALTER[mark] ? keyAlter(key, written[target]!.step) : MARK_ALTER[mark];
        const pitches = loc.event.pitches.map((p, i) => (i === target ? soundingPitch({ ...written[i]!, alter }, part) : p));
        this.doc.execute({ type: 'setPitches', eventId, pitches }, 'Change accidental');
      }
    });
    if (ok) this.selectEvent(eventId, true);
  }
  /** Moves the selected note up or down by a letter step. */
  stepSelected(direction: 1 | -1, count = 1): void {
    const sel = this.selectedEvent;
    if (!sel || sel.pitches.length === 0) return;
    this.#edit(() => {
      this.#guardPreview();
      const key = keyAt(this.doc.score, locateEvent(this.doc.score, sel.id)!.measureIndex);
      this.doc.execute({ type: 'setPitches', eventId: sel.id, pitches: sel.pitches.map((p) => stepPitch(p, direction * count, key)) }, `${direction > 0 ? 'Move up' : 'Move down'}${count === 7 ? ' an octave' : ''}`);
    });
    if (this.auditionOn) void this.audition();
  }
  /** Picks a note: the note, its bar and staff become the selection, and it is heard if Hear edits is on. */
  #pick(id: string, audition = true): void {
    const at = locateEvent(this.doc.score, id);
    if (!at) return;
    this.revealSeq++;
    const v = parseVoiceKey(at.voice);
    this.select({ staves: [{ part: v.part, staff: v.staff }], fromMeasure: at.measureIndex, toMeasure: at.measureIndex });
    this.selectEvent(id);
    if (audition && this.auditionOn) void this.audition();
  }

  /**
   * Arrow keys move through the score. With a note selected: left and right go to the previous and next note in its line (across bars),
   * up and down to the note sounding at the same time in the staff above or below. With only bars selected they move the bars and staves.
   */
  moveFocus(direction: 'left' | 'right' | 'up' | 'down'): void {
    this.revealSeq++;
    const id = this.selectedEventId;
    if (id) {
      const score = this.doc.score;
      const target = direction === 'left' ? neighbourNote(score, id, -1) : direction === 'right' ? neighbourNote(score, id, 1) : noteOnNeighbouringStaff(score, id, direction === 'up' ? -1 : 1);
      if (target) this.#pick(target);
      return;
    }
    const sel = this.selection;
    const last = this.doc.score.measures.length - 1;
    if (direction === 'left' || direction === 'right') {
      const d = direction === 'left' ? -1 : 1;
      const width = sel.toMeasure - sel.fromMeasure;
      const from = Math.max(0, Math.min(last - width, sel.fromMeasure + d));
      this.select({ staves: sel.staves, fromMeasure: from, toMeasure: from + width });
      return;
    }
    const order = staffOrder(this.doc.score);
    const idx = (st: { part: string; staff: number }) => order.findIndex((o) => o.part === st.part && o.staff === st.staff);
    const at = direction === 'up' ? Math.min(...sel.staves.map(idx)) - 1 : Math.max(...sel.staves.map(idx)) + 1;
    if (at >= 0 && at < order.length) this.select({ staves: [order[at]!], fromMeasure: sel.fromMeasure, toMeasure: sel.toMeasure });
  }

  /** Tab and Shift-Tab: the first note of the next or previous bar in the same line. */
  jumpBar(direction: 1 | -1): void {
    const id = this.selectedEventId;
    if (!id) return this.moveFocus(direction > 0 ? 'right' : 'left');
    const target = barNeighbourNote(this.doc.score, id, direction);
    if (target) this.#pick(target);
  }

  /** Shift and an arrow grow the selection: along the line with a note picked, otherwise across bars; up and down add the staff above or below. */
  extendSelection(direction: 'left' | 'right' | 'up' | 'down'): void {
    this.revealSeq++;
    const sel = this.selection;
    if (direction === 'left' || direction === 'right') {
      const anchor = this.selectedEventId;
      if (anchor) {
        const from = this.rangeEndId ?? anchor;
        const target = neighbourNote(this.doc.score, from, direction === 'left' ? -1 : 1);
        if (target) this.extendEventRange(target);
        return;
      }
      const last = this.doc.score.measures.length - 1;
      if (direction === 'right') this.select({ ...sel, toMeasure: Math.min(last, sel.toMeasure + 1) });
      else if (sel.toMeasure > sel.fromMeasure) this.select({ ...sel, toMeasure: sel.toMeasure - 1 });
      else this.select({ ...sel, fromMeasure: Math.max(0, sel.fromMeasure - 1) });
      return;
    }
    const order = staffOrder(this.doc.score);
    const idx = (st: { part: string; staff: number }) => order.findIndex((o) => o.part === st.part && o.staff === st.staff);
    const used = sel.staves.map(idx);
    const at = direction === 'up' ? Math.min(...used) - 1 : Math.max(...used) + 1;
    if (at < 0 || at >= order.length) return;
    const keep = this.selectedEventId;
    this.select({ staves: order.slice(Math.min(...used, at), Math.max(...used, at) + 1), fromMeasure: sel.fromMeasure, toMeasure: sel.toMeasure });
    if (keep) this.selectEvent(keep);
  }

  /**
   * A note dragged with the mouse: given new pitches, a new place, or both. Whatever is in the way where it lands is shortened or replaced
   * (or joined, when it lands on a note); the composer is told and one undo puts everything back.
   */
  moveNote(id: string, change: { pitches?: Pitch[]; to?: { part: string; staff: number; measure: number; startTicks: number } }): void {
    const before = this.doc.score;
    let landed = id;
    const ok = this.#edit(() => {
      this.#guardPreview();
      const score = this.doc.score;
      const loc = locateEvent(score, id);
      if (!loc) return;
      const from = eventPosition(score, id);
      const pitches = change.pitches ?? loc.event.pitches;
      const samePitch = pitches.length === loc.event.pitches.length && pitches.every((p, i) => toMidi(p) === toMidi(loc.event.pitches[i]!) && p.step === loc.event.pitches[i]!.step);
      const to = change.to;
      const moved = to && (to.measure !== loc.measureIndex || to.startTicks !== from.startTicks || to.part !== from.voice.part || to.staff !== from.voice.staff);
      if (!moved) {
        if (!samePitch) this.doc.execute({ type: 'setPitches', eventId: id, pitches }, 'Change pitch');
        return;
      }
      if (loc.event.tuplet || loc.event.grace) throw new Error('Tuplet and grace notes can only change pitch. Delete and write them again to move them.');
      // a rest is left where it was; the moved note keeps its id, which passages and the like may refer to
      const left: ScoreEvent = { id: this.nextId('rest'), duration: loc.event.duration, pitches: [], tieToNext: false, lyrics: {} };
      const remove: Command = { type: 'batch', commands: [{ type: 'deleteEvent', eventId: id }, { type: 'insertEvent', measureId: from.measureId, voice: from.voice, event: left, index: loc.index }] };
      const without = applyCommand(score, remove);
      // it leaves its ties and slurs behind: they were with the notes where it was
      const kept: Omit<ScoreEvent, 'id'> & { id?: string } = { ...loc.event };
      for (const key of ['id', 'slurStart', 'slurStop', 'slur2Start', 'slur2Stop'] as const) delete kept[key];
      const voice = { part: to.part, staff: to.staff, voice: from.voice.voice };
      const dropped = dropEvent(without, { measureId: score.measures[to.measure]!.id, voice, startTicks: to.startTicks, stack: true, id, event: { ...kept, pitches, tieToNext: false } }, this.nextId);
      this.doc.execute({ type: 'batch', commands: [remove, dropped.command] }, 'Move note');
      landed = this.#eventAt(this.doc.score, to.measure, voiceKey(dropped.voice), to.startTicks)?.id ?? id;
    });
    if (!ok || this.doc.score === before) return;
    this.selectEvent(landed);
    this.#highlightEntry();
    this.#warnDisturbed(before, id);
    if (this.auditionOn) void this.audition();
  }
  /** Says so when writing or moving a note cost other notes their place or length. */
  #warnDisturbed(before: Score, except?: string): void {
    if (!notesDisturbed(before, this.doc.score, except)) return;
    this.#flash('Shortened or replaced what was in the way. Ctrl+Z puts it back.');
    this.#bump();
  }
  /** Ctrl and left or right: the selected note moves a step earlier or later in its bar, leaving a rest. */
  moveSelected(direction: 1 | -1): void {
    if (this.#onSelected((s, id) => moveEvent(s, id, direction, this.nextId)) && this.auditionOn) void this.audition();
  }
  /** Ctrl+Shift and left or right: one step shorter or longer. */
  resizeSelected(longer: boolean): void {
    if (this.#onSelected((s, id) => resizeEvent(s, id, longer, this.nextId)) && this.auditionOn) void this.audition();
  }
  /** Ctrl+Shift and up or down: one semitone (sharps going up, flats going down). */
  semitoneSelected(direction: 1 | -1): void {
    const sel = this.selectedEvent;
    if (!sel || sel.pitches.length === 0) return;
    const ok = this.#edit(() => {
      this.#guardPreview();
      this.doc.execute({ type: 'setPitches', eventId: sel.id, pitches: sel.pitches.map((p) => shiftSemitone(p, direction)) }, direction > 0 ? 'Raise a semitone' : 'Lower a semitone');
    });
    if (ok && this.auditionOn) void this.audition();
  }
  deleteSelected(): void {
    const id = this.selectedEventId;
    if (!id) return;
    this.#edit(() => { this.#guardPreview(); this.doc.execute(deleteToRest(this.doc.score, id), 'Delete note'); });
  }

  setVoice(v: number): void {
    this.voice = v;
    this.#bump();
  }
  setVerse(n: number): void {
    this.lyricVerse = n;
    this.#bump();
  }
  toggleGrace(kind: GraceKind): void {
    this.graceMode = this.graceMode === kind ? null : kind;
    this.#bump();
  }
  /** Can the selected note be shown on the other staff of its instrument (piano and other two-staff parts)? */
  get canCrossStaff(): boolean {
    const loc = this.selectedEventId ? locateEvent(this.doc.score, this.selectedEventId) : undefined;
    if (!loc || loc.event.pitches.length === 0) return false;
    const ref = parseVoiceKey(loc.voice);
    return (this.doc.score.parts.find((p) => p.id === ref.part)?.staves.length ?? 0) > 1;
  }
  /** Shows the selected note on the other staff, or puts it back. */
  crossStaff(): void {
    this.#onSelected((s, id) => {
      const loc = locateEvent(s, id)!;
      const ref = parseVoiceKey(loc.voice);
      const n = s.parts.find((p) => p.id === ref.part)!.staves.length;
      if (loc.event.crossStaff !== undefined) return setCrossStaff(s, id, null);
      return setCrossStaff(s, id, ref.staff === 0 ? 1 : Math.min(0, n - 1));
    });
  }
  ornament(o: Ornament): void {
    this.#onSelected((s, id) => setOrnament(s, id, locateEvent(s, id)!.event.ornament === o ? null : o));
  }
  setTuplet(n: TupletChoice | null): void {
    this.tuplet = this.tuplet === n ? null : n;
    this.#bump();
  }

  /** The event starting at `startTicks` in a voice-measure, if any. */
  #eventAt(score: Score, measure: number, key: string, startTicks: number): ScoreEvent | undefined {
    let at = 0;
    for (const e of score.measures[measure]?.voices[key] ?? []) {
      if (at === startTicks) return e;
      at += eventTicks(e);
    }
    return undefined;
  }

  /**
   * Writes at a place on the staff (a note, or a rest with the Rest sign): on a tuplet slot it fills the slot; with a tuplet chosen it
   * creates a tuplet group; on a note it makes a chord (same length) or a second voice (another length); otherwise it takes the place of
   * what is there, splitting at barlines with ties and adding bars as needed. The result is selected so it can be nudged.
   * `quiet`: the note has already been heard while the button was held.
   */
  placeAt(t: EntryTarget, options: { quiet?: boolean } = {}): void {
    const before = this.doc.score;
    const ok = this.#edit(() => {
      this.#guardPreview();
      const score = this.doc.score;
      const part = score.parts.find((p) => p.id === t.part)!;
      const clef = part.staves[t.staff]!.clef;
      // What is clicked is the written pitch; the score holds what sounds.
      let pitch = this.tool === 'rest' ? undefined : soundingPitch(t.pitch ?? pitchAtStaffPosition(clef, t.halfSpaces, writtenKeyAt(score, part, t.measure)), part);
      if (pitch) pitch = nudgePitch(pitch, t.semitone ?? 0);
      // under an octave line a position on the staff sounds an octave away from where it is written
      if (pitch) pitch = { ...pitch, octave: pitch.octave + octaveLineAt(score, t.part, t.staff, t.measure, t.startTicks) };
      const measureId = score.measures[t.measure]!.id;
      const voice = { part: t.part, staff: t.staff, voice: this.voice };
      const key = voiceKey(voice);
      const hit = this.#eventAt(score, t.measure, key, t.startTicks);

      if (this.graceMode && pitch) {
        if (!hit) throw new Error('Place a note first; grace notes are added before an existing note.');
        const cmd = addGraceNote(score, hit.id, pitch, this.graceMode, this.nextId);
        this.doc.execute(cmd, 'Add grace note');
        if (cmd.type === 'insertEvent') this.selectedEventId = cmd.event.id;
        return;
      }
      if (hit?.tuplet) {
        this.doc.execute(setTupletSlot(score, hit.id, pitch ? [pitch] : []));
        this.selectedEventId = hit.id;
        return;
      }
      let cmd: Command;
      let into = key;
      if (this.tuplet) {
        cmd = placeTuplet(score, { measureId, voice, startTicks: t.startTicks, written: { base: this.entryDuration, dots: 0 }, ratio: TUPLET_RATIO[this.tuplet], firstPitches: pitch ? [pitch] : [] }, this.nextId);
      } else {
        const dropped = dropEvent(score, { measureId, voice, startTicks: t.startTicks, stack: true, event: { duration: { base: this.entryDuration, dots: this.entryDots }, pitches: pitch ? [pitch] : [], tieToNext: false, lyrics: {} } }, this.nextId);
        cmd = dropped.command;
        into = voiceKey(dropped.voice);
      }
      this.doc.execute(cmd, pitch ? 'Enter note' : 'Enter rest');
      const placed = this.#eventAt(this.doc.score, t.measure, into, t.startTicks);
      this.selectedEventId = placed?.id ?? null;
      this.rangeEndId = null;
      this.#justWritten = true;
      if (placed) this.entryCursor = this.#advance({ part: t.part, staff: t.staff, measure: t.measure, ticks: t.startTicks }, eventTicks(placed));
    });
    if (this.doc.score !== before) {
      this.#highlightEntry();
      this.#warnDisturbed(before);
    }
    if (ok && !options.quiet && this.tool !== 'rest' && this.auditionOn) void this.audition();
  }

  /** The highlighted bar follows the note just written, so that what is said about the selection (and asked of Prof) is about that part. */
  #highlightEntry(): void {
    const at = this.selectedEventId ? locateEvent(this.doc.score, this.selectedEventId) : undefined;
    if (!at) return;
    const v = parseVoiceKey(at.voice);
    this.select({ staves: [{ part: v.part, staff: v.staff }], fromMeasure: at.measureIndex, toMeasure: at.measureIndex });
  }

  /* ---------- marks, ties, bars, tuplets (act on the selection, in any tool) ---------- */

  #onSelected(make: (score: Score, id: string) => Command): boolean {
    const id = this.selectedEventId;
    if (!id) {
      this.notice = 'Select a note first.';
      this.noticeSeq++;
      this.#bump();
      return false;
    }
    return this.#edit(() => {
      this.#guardPreview();
      this.doc.execute(make(this.doc.score, id));
    });
  }
  tie(): void {
    this.#onSelected((s, id) => toggleTie(s, id));
  }
  addBar(): void {
    this.#edit(() => this.doc.execute(appendMeasures(1, this.nextId), 'Add bar'));
  }
  dynamic(d: Dynamic): void {
    this.#onSelected((s, id) => setDynamic(s, id, locateEvent(s, id)!.event.dynamic === d ? null : d));
  }
  articulate(a: Articulation): void {
    this.#onSelected((s, id) => toggleArticulation(s, id, a));
  }
  /** Hairpin from the selected note; with a range selected it ends on the last note of the range. */
  hairpin(kind: 'cresc' | 'dim'): void {
    this.#onSelected((s, id) => {
      const cur = locateEvent(s, id)!.event;
      if (cur.hairpin === kind) return setHairpin(s, id, null);
      const first = setHairpin(s, id, kind);
      if (!this.rangeEndId) return first;
      const end = eventsBetween(s, id, this.rangeEndId).at(-1)!;
      return { type: 'batch', label: 'Add hairpin', commands: [first, setHairpin(s, end.id, 'stop')] };
    });
  }
  stem(direction: 'up' | 'down' | null): void {
    this.#onSelected((s, id) => setStem(s, id, direction));
  }
  beam(value: 'break' | 'none' | null): void {
    this.#onSelected((s, id) => setBeam(s, id, value));
  }
  glissando(): void {
    this.#onSelected((s, id) => toggleGlissando(s, id));
  }
  cueNote(): void {
    this.#onSelected((s, id) => toggleCue(s, id));
  }
  /** An 8va or 8vb line over the selected note, or over the selected range. */
  ottava(kind: '8va' | '8vb'): void {
    this.#onSelected((s, id) => toggleOttava(s, id, this.rangeEndId ? eventsBetween(s, id, this.rangeEndId).at(-1)!.id : id, kind));
  }
  /** Slur across the selected range, or from the selected note to the next note. */
  slur(level: 1 | 2 = 1): void {
    this.#onSelected((s, id) => {
      const to = this.rangeEndId ?? nextSingableEvent(s, id)?.id;
      if (!to) throw new Error('There is no following note to slur to.');
      return toggleSlur(s, id, to, level);
    });
  }
  /** Shift-click a second note in the same voice to select the run between them. */
  extendEventRange(id: string): void {
    const anchor = this.selectedEventId;
    if (!anchor) return this.selectEvent(id);
    try {
      eventsBetween(this.doc.score, anchor, id);
      this.rangeEndId = id === anchor ? null : id;
      this.notice = null;
    } catch (e) {
      this.notice = (e as Error).message;
      this.noticeSeq++;
    }
    this.#bump();
  }
  removeSelectedTuplet(): void {
    this.#onSelected((s, id) => removeTuplet(s, id, this.nextId));
  }

  /* ---------- lyrics (Lyrics tool) ---------- */

  startLyric(id: string | null): void {
    this.lyricEditId = id && locateEvent(this.doc.score, id)?.event.pitches.length ? id : null;
    if (id && !this.lyricEditId) {
      this.notice = 'Lyrics go on notes, not rests.';
      this.noticeSeq++;
    }
    this.#bump();
  }
  /** Saves the typed syllable; `advance` moves the editor to the next note (Space or a trailing hyphen), otherwise it closes. */
  commitLyric(raw: string, advance: boolean): void {
    const id = this.lyricEditId;
    if (!id) return;
    let next: string | undefined;
    const ok = this.#edit(() => {
      const r = enterLyric(this.doc.score, id, this.lyricVerse, raw);
      this.doc.execute(r.command, 'Edit lyric');
      next = r.next;
    });
    if (ok) {
      this.lyricEditId = advance ? (next ?? null) : null;
      this.#bump();
    }
  }
  cancelLyric(): void {
    this.lyricEditId = null;
    this.#bump();
  }

  /* ---------- clipboard, transpose, bars (act on the bar/staff selection) ---------- */

  compareVersions(passageId: string, decisionId: string): void {
    this.comparing = { passageId, decisionId };
    this.openDialog('compare');
  }
  /** The music as it was before a logged change, as it was accepted, and as it is now. A version that can no longer be shown says why. */
  versions(): Version[] {
    const c = this.comparing;
    const d = c && this.passages.find((p) => p.id === c.passageId)?.decisions.find((x) => x.id === c.decisionId);
    if (!d) return [];
    const score = this.doc.score;
    let ids = 0;
    const nextId = () => `version-${++ids}`;
    const bars = (s: Score, v: { fromMeasure: number; toMeasure: number; staves: StaffRef[] }) =>
      Array.from({ length: v.toMeasure - v.fromMeasure + 1 }, (_, i) => {
        const bar = v.fromMeasure + i;
        const text = serializeNotation(s, { fromMeasure: bar, toMeasure: bar, staves: v.staves });
        return text.slice(text.indexOf('\nm'));
      });
    const out: Version[] = [];
    let shown: { fromMeasure: number; toMeasure: number; staves: StaffRef[] } | undefined;
    for (const [key, label, notation] of [['before', 'Before this change', d.before], ['after', 'As accepted', d.after]] as const) {
      if (!notation) continue;
      const r = scoreWithSnapshot(score, { notation, ...(d.barId ? { barId: d.barId } : {}) }, nextId);
      if (!r.ok) {
        out.push({ key, label, reason: r.reason });
        continue;
      }
      shown = r;
      const now = bars(score, r);
      const differs = bars(r.score, r).flatMap((t, i) => (t === now[i] ? [] : [r.fromMeasure + i + 1]));
      out.push({ key, label, score: r.score, fromMeasure: r.fromMeasure, toMeasure: r.toMeasure, parts: [...new Set(r.staves.map((s) => s.part))], differs });
    }
    if (shown) out.push({ key: 'now', label: 'Now', score, fromMeasure: shown.fromMeasure, toMeasure: shown.toMeasure, parts: [...new Set(shown.staves.map((s) => s.part))], differs: [] });
    return out;
  }
  openDialog(name: DialogName): void {
    this.dialog = name;
    this.#bump();
  }

  #flash(message: string): void {
    this.notice = message;
    this.noticeSeq++;
  }

  /** Ctrl+C: the selected note if there is one, otherwise the selected bars. */
  copy(): void {
    const event = this.rangeEndId ? undefined : this.selectedEvent;
    if (!event) return this.copyBars();
    const { duration, pitches, articulations, ornament } = event;
    this.noteClip = { duration, pitches, ...(articulations ? { articulations } : {}), ...(ornament ? { ornament } : {}) };
    this.clip = null;
    this.#flash(`Copied the ${pitches.length === 0 ? 'rest' : pitches.length > 1 ? 'chord' : 'note'}. Ctrl+V puts it after the selected note.`);
    this.#bump();
  }
  copyBars(): void {
    if (this.regions.length > 1) {
      this.#flash('Copy and cut work on one region at a time. Select a single box first.');
      this.#bump();
      return;
    }
    try {
      this.clip = copyRegion(this.doc.score, this.selection);
      this.noteClip = null;
      this.#flash(`Copied ${this.clip.barLengths.length} bar${this.clip.barLengths.length > 1 ? 's' : ''} of ${this.clip.staves.length} staff${this.clip.staves.length > 1 ? 'es' : ''}.`);
    } catch (e) {
      this.#flash((e as Error).message);
    }
    this.#bump();
  }
  cut(): void {
    if (this.selectedEventId && !this.rangeEndId) {
      this.copy();
      this.deleteSelected();
      return;
    }
    this.cutBars();
  }
  cutBars(): void {
    this.copyBars();
    if (this.clip) this.#edit(() => { this.#guardPreview(); this.doc.execute(clearRegion(this.doc.score, this.selection), 'Cut'); });
  }
  /** Clears every selected region (clearing twice is harmless, so overlapping regions are fine). */
  clear(): void {
    this.#edit(() => {
      this.#guardPreview();
      const score = this.doc.score;
      const commands = this.regions.map((r) => clearRegion(score, r));
      this.doc.execute(commands.length === 1 ? commands[0]! : { type: 'batch', commands }, commands.length === 1 ? undefined : 'Clear regions');
    });
  }
  /** Pastes at the first selected staff and bar. The selection then covers what was pasted. */
  paste(): void {
    if (this.noteClip) return this.#pasteNote();
    const clip = this.clip;
    if (!clip) {
      this.#flash('Nothing copied yet.');
      this.#bump();
      return;
    }
    this.#edit(() => {
      this.#guardPreview();
      const all = staffList(this.doc.score);
      const sel = this.selection;
      const first = [...sel.staves].sort((x, y) => all.findIndex((s) => s.part === x.part && s.staff === x.staff) - all.findIndex((s) => s.part === y.part && s.staff === y.staff))[0]!;
      const target = { staff: first, measure: sel.fromMeasure };
      this.doc.execute(pasteClip(this.doc.score, clip, target, this.nextId));
      const at = staffList(this.doc.score);
      const start = at.findIndex((s) => s.part === first.part && s.staff === first.staff);
      this.selection = { staves: at.slice(start, start + clip.staves.length), fromMeasure: target.measure, toMeasure: target.measure + clip.barLengths.length - 1 };
      this.extraRegions = [];
      this.deselected = false;
      this.selectedEventId = null;
    });
  }

  /** A copied note goes straight after the selected one and is selected, so that Ctrl+V again lays down the next. */
  #pasteNote(): void {
    const clip = this.noteClip!;
    const score = this.doc.score;
    const selected = this.selectedEventId ? locateEvent(score, this.selectedEventId) : undefined;
    let at: { part: string; staff: number; measure: number; ticks: number } | null;
    let voice = this.voice;
    if (selected) {
      const pos = eventPosition(score, selected.event.id);
      voice = pos.voice.voice;
      let measure = selected.measureIndex;
      let ticks = pos.startTicks + eventTicks(selected.event);
      if (ticks >= measureLength(score, measure)) { measure++; ticks = 0; }
      at = { part: pos.voice.part, staff: pos.voice.staff, measure, ticks };
    } else at = this.#cursorFromSelection();
    if (!at) {
      this.#flash('Select a note or a bar to paste after.');
      this.#bump();
      return;
    }
    let landed: string | null = null;
    const ok = this.#edit(() => {
      this.#guardPreview();
      if (at.measure >= this.doc.score.measures.length) this.doc.execute(appendMeasures(1, this.nextId), 'Add bar');
      const now = this.doc.score;
      const target = { part: at.part, staff: at.staff, voice };
      const dropped = dropEvent(now, { measureId: now.measures[at.measure]!.id, voice: target, startTicks: at.ticks, stack: false, event: { ...clip, tieToNext: false, lyrics: {} } }, this.nextId);
      this.doc.execute(dropped.command, 'Paste note');
      landed = this.#eventAt(this.doc.score, at.measure, voiceKey(target), at.ticks)?.id ?? null;
    });
    if (!ok || !landed) return;
    this.selectEvent(landed);
    this.#highlightEntry();
    this.revealSeq++;
    this.#warnDisturbed(score);
    this.#bump();
    if (this.auditionOn) void this.audition();
  }

  /** Transposes the selection or the whole score by an interval (named, up or down). */
  #chordShapes(): { shapes: { length: number; beat: number }[]; from: number } {
    const score = this.doc.score;
    const from = Math.max(0, this.selection.fromMeasure);
    const to = Math.min(score.measures.length - 1, this.selection.toMeasure);
    const shapes = [];
    for (let i = from; i <= to; i++) shapes.push({ length: measureLength(score, i), beat: beatTicksFor(timeAt(score, i)) });
    return { shapes, from };
  }

  /** The selected bars' chord symbols as one line of text (bars separated by |), for the Chords dialog. */
  chordsText(): { text: string; from: number; to: number } {
    const { shapes, from } = this.#chordShapes();
    const bars = shapes.map((_, i) => this.doc.score.measures[from + i]!.harmony ?? []);
    return { text: chordBarsText(bars, shapes), from, to: from + shapes.length - 1 };
  }

  /** Replaces the chord symbols of the selected bars from the Chords dialog text. Returns false (with a notice) if the text cannot be read. */
  setChordsText(text: string): boolean {
    const { shapes, from } = this.#chordShapes();
    const parsed = parseChordBars(text, shapes);
    if ('error' in parsed) { this.notice = parsed.error; this.noticeSeq++; this.#bump(); return false; }
    return this.#edit(() => {
      this.#guardPreview();
      this.doc.execute({ type: 'batch', label: 'Chord symbols', commands: parsed.bars.map((chords, i) => ({ type: 'setChords' as const, measureId: this.doc.score.measures[from + i]!.id, chords })) });
    });
  }

  transpose(name: IntervalName, direction: 1 | -1, scope: 'selection' | 'score', changeKeys: boolean): void {
    this.#edit(() => {
      this.#guardPreview();
      const base = INTERVALS[name];
      const interval = direction === 1 ? base : invertDirection(base);
      if (scope === 'score') {
        this.doc.execute(transposeScore(this.doc.score, interval, { keys: changeKeys }));
      } else if (this.regions.length === 1) {
        this.doc.execute(transposeRegion(this.doc.score, this.selection, interval));
      } else {
        // Several regions may overlap, and transposing is not harmless to repeat: do each bar and staff once.
        const seen = new Set<string>();
        const commands: Command[] = [];
        for (const r of this.regions) {
          for (let m = r.fromMeasure; m <= r.toMeasure; m++) {
            for (const st of r.staves) {
              const key = `${m}|${st.part}:${st.staff}`;
              if (seen.has(key)) continue;
              seen.add(key);
              commands.push(transposeRegion(this.doc.score, { staves: [st], fromMeasure: m, toMeasure: m }, interval));
            }
          }
        }
        this.doc.execute({ type: 'batch', commands }, 'Transpose regions');
      }
    });
  }

  /** Inserts a bar before or after the selected bars. */
  insertBar(where: 'before' | 'after'): void {
    this.#edit(() => {
      this.#guardPreview();
      const at = where === 'before' ? this.selection.fromMeasure : this.selection.toMeasure + 1;
      this.doc.execute(insertBarsAt(this.doc.score, at, 1, this.nextId));
      const m = where === 'before' ? this.selection.fromMeasure : this.selection.toMeasure + 1;
      this.selection = { staves: this.selection.staves, fromMeasure: m, toMeasure: m };
      this.extraRegions = [];
      this.deselected = false;
    });
  }
  /** Deletes the selected bars (not allowed if it would remove them all). */
  deleteBars(): void {
    this.#edit(() => {
      this.#guardPreview();
      const { fromMeasure, toMeasure } = this.selection;
      this.doc.execute(deleteBarsAt(this.doc.score, fromMeasure, toMeasure));
      const last = this.doc.score.measures.length - 1;
      const m = Math.min(fromMeasure, last);
      this.selection = { staves: this.selection.staves, fromMeasure: m, toMeasure: m };
      this.extraRegions = [];
      this.deselected = false;
      this.selectedEventId = null;
    });
  }

  /** Applies bar properties to the first selected bar. Values equal to what is already in force are removed rather than repeated. */
  setBarProps(patch: MeasurePatch): void {
    this.#edit(() => {
      this.#guardPreview();
      const mi = this.selection.fromMeasure;
      const measure = this.doc.score.measures[mi]!;
      this.doc.execute({ type: 'setMeasure', measureId: measure.id, patch }, 'Bar properties');
      const bad = validateScore(this.doc.score).filter((p) => p.severity === 'error' && Math.abs(p.measureNumber - 1 - mi) <= 0);
      if (bad.length > 0) this.#flash(`${bad.length} voice${bad.length > 1 ? 's' : ''} no longer fill${bad.length > 1 ? '' : 's'} this bar. Fix the notes or undo.`);
    });
  }
  /** What is in force at the first selected bar, for the bar dialog. */
  barInfo(): { measureIndex: number; time: { beats: number; beatType: number }; key: { fifths: number; mode: 'major' | 'minor' }; prevTime: { beats: number; beatType: number } | null; prevKey: { fifths: number; mode: 'major' | 'minor' } | null; clef: ClefSign; prevClef: ClefSign | null; staff: { part: string; staff: number } } {
    const score = this.doc.score;
    const mi = this.selection.fromMeasure;
    const staff = this.selection.staves[0]!;
    return {
      measureIndex: mi,
      time: timeAt(score, mi),
      key: keyAtBar(score, mi),
      prevTime: mi > 0 ? timeAt(score, mi - 1) : null,
      prevKey: mi > 0 ? keyAtBar(score, mi - 1) : null,
      clef: clefAt(score, staff.part, staff.staff, mi),
      prevClef: mi > 0 ? clefAt(score, staff.part, staff.staff, mi - 1) : null,
      staff,
    };
  }

  /** Text above the selected note. Empty clears it. */
  setNoteText(text: string): void {
    this.#onSelected((s, id) => setEventText(s, id, text));
  }
  pedal(kind: 'start' | 'stop' | 'change'): void {
    this.#onSelected((s, id) => setPedal(s, id, locateEvent(s, id)!.event.pedal === kind ? null : kind));
  }

  /** Quick never uses the careful model, Careful always does, Auto chooses by the task. Kept in this browser. */
  quality: Quality = ((): Quality => {
    try {
      const v = typeof localStorage !== 'undefined' ? localStorage.getItem('allegroscore:quality') : null;
      return v === 'quick' || v === 'careful' ? v : 'auto';
    } catch {
      return 'auto';
    }
  })();
  setQuality(q: Quality): void {
    this.quality = q;
    try { localStorage.setItem('allegroscore:quality', q); } catch { /* ignore */ }
    this.#bump();
  }
  /** Does Prof have a separate careful model to hand hard requests to? */
  get hasCarefulModel(): boolean {
    return this.provider.tiers === true;
  }
  /** Asks the same question again with the careful model. */
  askHarder(): Promise<void> {
    return this.ask(this.log?.task ?? 'Give me options', 'careful', true);
  }

  async ask(task: string, quality: Quality = this.quality, replaceLast = false): Promise<void> {
    this.profTab = 'prof';
    if (this.profSource === 'claude') return this.askClaude(task);
    if (this.deselected) {
      this.error = 'Nothing is selected. Click a bar, or drag a box around what you want help with.';
      this.#bump();
      return;
    }
    // A different selection is a different conversation. Asking the same question again (Think harder) replaces the last answer rather than adding to it.
    if (this.conversation.key !== this.conversationKey) this.conversation = { key: this.conversationKey, turns: [] };
    if (replaceLast) this.conversation.turns.pop();
    const history = this.#history();
    this.thinking = true;
    this.error = null;
    this.pendingTask = task;
    this.thinkingNote = 'Starting…';
    this.askStartedAt = Date.now();
    this.#abort = new AbortController();
    const signal = this.#abort.signal;
    this.proposals.clear();
    this.chatLog = this.chatLog.filter((m) => m.kind !== 'idea'); // their ids will be used again
    this.#bump();
    const before = { requests: this.usage.requests, promptTokens: this.usage.promptTokens, completionTokens: this.usage.completionTokens, thinkingTokens: this.usage.thinkingTokens };
    try {
      const sel = this.selection;
      const result = await askProf({
        provider: this.provider,
        score: this.doc.score,
        task,
        range: { fromMeasure: sel.fromMeasure, toMeasure: sel.toMeasure, staves: sel.staves },
        ...(this.regions.length > 1 ? { regions: this.regions.map((r) => ({ fromMeasure: r.fromMeasure, toMeasure: r.toMeasure, staves: r.staves })) } : {}),
        ...(() => { const a = this.activeSource; return a && this.role === 'target' ? { source: { score: a.score, title: a.score.title, fromMeasure: a.fromMeasure, toMeasure: a.toMeasure, staves: a.staves } } : {}; })(),
        nextId: this.nextId,
        // The checks that apply to this score's style, at the trust level the user has chosen.
        settings: this.ruleSettings,
        library: LIBRARY,
        // the model picks techniques from a word-matched shortlist (one extra short request; word matching alone if that fails)
        retrieval: 'model',
        quality,
        ambition: this.ambition,
        signal,
        onProgress: (note: string) => { this.thinkingNote = note; this.#bump(); },
        ...(history.length > 0 ? { history } : {}),
      });
      this.log = { task, message: result.message, rejected: result.rejected, ...(this.hasCarefulModel ? { tier: result.tier, tierReason: result.tierReason, escalated: result.escalated } : {}) };
      const ids = addProposals(this.proposals, result);
      if (ids[0]) this.proposals.showOnly(ids[0]);
      this.conversation.turns.push({
        task,
        message: result.message,
        outcome: '',
        decisions: {},
        options: ids.map((id) => {
          const p = this.proposals.proposals.find((x) => x.id === id)!;
          return { id, title: p.title, explanation: p.explanation ?? '', notation: serializeNotation(this.proposals.get(id).preview, p.range) };
        }),
      });
      if (this.conversation.turns.length > MAX_HISTORY_SENT + 2) this.conversation.turns.splice(0, this.conversation.turns.length - MAX_HISTORY_SENT - 2);
    } catch (e) {
      if ((e as Error).message === 'Cancelled') this.#flash('Cancelled. Nothing was changed.');
      else this.error = (e as Error).message;
    } finally {
      this.thinking = false;
      this.pendingTask = null;
      this.askStartedAt = null;
      this.#abort = null;
      if (this.usage.requests > before.requests) {
        this.lastUsage = { requests: this.usage.requests - before.requests, promptTokens: this.usage.promptTokens - before.promptTokens, completionTokens: this.usage.completionTokens - before.completionTokens, thinkingTokens: this.usage.thinkingTokens - before.thinkingTokens };
      }
      this.#bump();
    }
  }

  /** The style the score is written in (chosen in Score setup). It decides which theory checks apply. */
  get style(): string {
    return this.doc.score.style ?? DEFAULT_STYLE;
  }

  /** The checks in force for this score's style and the user's trust settings. */
  get resolvedRules(): ResolvedRules {
    return resolveRules(DEFAULT_REGISTRY, this.style, this.ruleSettings);
  }

  #loadRuleSettings(): RuleSettings {
    try {
      const raw = localStorage.getItem(RULE_SETTINGS_KEY);
      if (!raw) return DEFAULT_RULE_SETTINGS;
      const v = JSON.parse(raw) as Partial<RuleSettings>;
      const min = v.minLevel;
      return { minLevel: min === 0 || min === 1 || min === 2 || min === 3 || min === 4 ? min : DEFAULT_RULE_SETTINGS.minLevel, overrides: typeof v.overrides === 'object' && v.overrides ? v.overrides : {}, ...(typeof v.params === 'object' && v.params ? { params: v.params } : {}) };
    } catch {
      return DEFAULT_RULE_SETTINGS; // damaged settings must never stop the app starting
    }
  }
  #saveRuleSettings(): void {
    try {
      localStorage.setItem(RULE_SETTINGS_KEY, JSON.stringify(this.ruleSettings));
    } catch {
      /* settings are best-effort; the choice still applies for this session */
    }
  }
  setRuleMinLevel(level: CertaintyLevel): void {
    this.ruleSettings = { ...this.ruleSettings, minLevel: level };
    this.#saveRuleSettings();
    this.#bump();
  }
  setRuleOverride(rule: string, value: 'default' | 'off' | Severity): void {
    const overrides = { ...this.ruleSettings.overrides };
    if (value === 'default') delete overrides[rule];
    else overrides[rule] = value;
    this.ruleSettings = { ...this.ruleSettings, overrides };
    this.#saveRuleSettings();
    this.#bump();
  }
  /** The widest stretch, in semitones, this pianist's hand reaches comfortably (the piano check assumes an octave). */
  setHandStretch(comfortable: number): void {
    const params = { ...this.ruleSettings.params };
    if (comfortable === 12) delete params['piano-hand-stretch'];
    else params['piano-hand-stretch'] = { comfortable, maximum: comfortable + 4 };
    this.ruleSettings = { ...this.ruleSettings, params };
    this.#saveRuleSettings();
    this.#bump();
  }
  setStyle(style: string): void {
    this.#edit(() => this.doc.execute({ type: 'setStyle', style }, 'Change style'));
  }

  /**
   * Shows an option that failed the checks, because the composer asked: it becomes an ordinary option (hear, accept or reject) with the failed checks listed on it.
   * Rules are advice about writing; whether the music is worth having is the composer's call.
   */
  showAnyway(index: number): void {
    const rejected = this.log?.rejected[index];
    if (!this.log || !rejected?.playable) return;
    const turn = this.conversation.turns.at(-1);
    const used = new Set([...(turn?.options.map((o) => o.id) ?? []), ...this.proposals.proposals.map((p) => p.id)]);
    const id = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').find((l) => !used.has(l));
    if (!id) return;
    try {
      const added = this.proposals.add({ ...rejected.playable, id, title: `${rejected.title} (did not pass the checks)` });
      turn?.options.push({ id, title: added.title, explanation: added.explanation, notation: serializeNotation(added.preview, added.range) });
      this.log = { ...this.log, rejected: this.log.rejected.filter((_, i) => i !== index) };
      this.proposals.showOnly(id);
      this.error = null;
    } catch (e) {
      this.error = `This option no longer fits the score: ${(e as Error).message}`;
    }
    this.#bump();
  }

  accept(id: string): void {
    const p = this.proposals.proposals.find((x) => x.id === id);
    const before = p ? serializeNotation(this.doc.score, p.range) : '';
    const others = this.proposals.proposals.map((x) => ({ id: x.id, title: x.title, techniques: x.techniques.map((t) => ({ id: t.id })) }));
    try {
      this.proposals.accept(id);
      if (p?.source === 'assistant') this.#settleAssistant(id, 'accepted');
      this.error = null;
      this.#decide(id, 'accepted');
      if (p) this.#recordProposal('accepted', p, before, others);
      this.#chatSettled(id, `You accepted “${p?.title ?? id}”.`);
      // Options made against the old score are stale now; keep only those that still apply cleanly.
      for (const q of [...this.proposals.proposals]) {
        if (this.proposals.status(q.id) === 'fresh') continue;
        this.proposals.reject(q.id);
        this.#chatSettled(q.id, `“${q.title}” no longer fits the music after that change.`);
      }
    } catch (e) {
      this.error = (e as Error).message;
    }
    this.#bump();
  }
  /** An idea that came in the chat leaves a line where its card was, so the conversation still reads. */
  #chatSettled(id: string, text: string): void {
    this.chatLog = this.chatLog.map((m) => (m.kind === 'idea' && m.text === id ? { kind: 'note', text } : m));
  }

  reject(id: string): void {
    const p = this.proposals.proposals.find((x) => x.id === id);
    if (p && this.proposals.status(id) === 'fresh') {
      const others = this.proposals.proposals.map((x) => ({ id: x.id, title: x.title, techniques: x.techniques.map((t) => ({ id: t.id })) }));
      this.#recordProposal('rejected', p, '', others, false);
    }
    if (p?.source === 'assistant') this.#settleAssistant(id, 'rejected');
    this.proposals.reject(id);
    this.#chatSettled(id, `You rejected “${p?.title ?? id}”.`);
    this.#decide(id, 'rejected');
    this.#bump();
  }

  /* ---------- passages: marked stretches with their own style, notes and decision log ---------- */

  /** Why the next accept/reject was done; entered in Prof's panel, recorded in the decision log, then cleared. */
  pendingReason = '';
  /** Whether passages are tinted on the score. */
  passageOverlay = true;
  /** Shows the short summary (instead of the editor) for the open passage. */
  summaryOpen = false;
  setPassageOverlay(on: boolean): void {
    this.passageOverlay = on;
    this.#bump();
  }
  showSummary(passageId: string): void {
    this.openPassageId = passageId;
    if (passageId) this.profTab = 'passages';
    this.summaryOpen = true;
    this.#bump();
  }
  /** A short plain-text summary: where, style, status, the first line of the notes, and the latest decisions. */
  passageSummary(passageId: string): string {
    const p = this.passages.find((x) => x.id === passageId);
    if (!p) return '';
    const lines = [`${p.title} — ${p.style ? styleInfo(p.style)?.name ?? p.style : 'score style'}, ${p.status}`];
    const note = p.notes.trim().split('\n')[0];
    if (note) lines.push(note);
    if (p.techniques.length > 0) lines.push(`Techniques: ${p.techniques.join(', ')}`);
    for (const d of p.decisions.slice(-4)) lines.push(`• ${d.summary}${d.reason ? ` (${d.reason})` : ''}`);
    return lines.join('\n');
  }
  /** The passage open in the Passages panel. */
  openPassageId: string | null = null;

  #loadModelSettings(): ModelSettings {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(MODEL_SETTINGS_KEY) : null;
      if (!raw) return DEFAULT_MODEL_SETTINGS;
      const saved = JSON.parse(raw) as Partial<ModelSettings>;
      // Settings saved before the limit existed: Gemini thinks at length, so it starts with more room than the 8000 that suits free routers.
      const maxTokens = typeof saved.maxTokens === 'number' && saved.maxTokens > 0 ? saved.maxTokens : /gemini/i.test(`${saved.baseUrl ?? ''} ${saved.model ?? ''}`) ? 32768 : DEFAULT_MAX_TOKENS;
      return { ...DEFAULT_MODEL_SETTINGS, ...saved, maxTokens };
    } catch {
      return DEFAULT_MODEL_SETTINGS;
    }
  }
  #applyModelSettings(m: ModelSettings): void {
    this.modelSettings = m;
    if (m.kind === 'http' && m.baseUrl && m.model) {
      const make = (model: string) => new HttpProvider({ baseUrl: m.baseUrl, apiKey: m.apiKey, model, maxTokens: m.maxTokens > 0 ? m.maxTokens : DEFAULT_MAX_TOKENS, ...(m.reasoningEffort ? { reasoningEffort: m.reasoningEffort } : {}), meter: this.usage });
      this.provider = m.strongModel && m.strongModel !== m.model ? new RoutedProvider(make(m.model), make(m.strongModel)) : make(m.model);
    } else this.provider = gloriaDemoProvider();
  }
  setModelSettings(m: ModelSettings): void {
    this.#applyModelSettings(m);
    try { localStorage.setItem(MODEL_SETTINGS_KEY, JSON.stringify(m)); } catch { /* private mode: keep for this session only */ }
    this.#bump();
  }

  get passages(): Passage[] {
    return this.doc.score.passages ?? [];
  }
  /** The passage whose range is exactly the current selection. */
  get passageHere(): Passage | undefined {
    return findPassageFor(this.doc.score, this.selection);
  }
  /** Passages that touch the current selection, most specific first. */
  get passagesTouching(): Passage[] {
    const sel = this.selection;
    const out = new Map<string, Passage>();
    for (let m = sel.fromMeasure; m <= sel.toMeasure; m++) for (const p of passagesAt(this.doc.score, m, sel.staves)) out.set(p.id, p);
    const span = (p: Passage) => { const r = resolvePassage(this.doc.score, p); return r ? r.toMeasure - r.fromMeasure : Infinity; };
    return [...out.values()].sort((a, b) => span(a) - span(b));
  }
  get markdownContext(): MarkdownContext {
    const byId = new Map(LIBRARY.map((t) => [t.id, t]));
    return {
      technique: (id) => { const t = byId.get(id); return t ? { name: t.name, version: t.version, status: t.status, level: techniqueLevel(t) } : undefined; },
      levelName: (n) => CERTAINTY_LEVELS[n as CertaintyLevel]?.name ?? `level ${n}`,
    };
  }

  /** Marks the selection as a passage (or opens the one already there). */
  markPassage(): void {
    const existing = this.passageHere;
    if (existing) { this.openPassageId = existing.id; this.#bump(); return; }
    const passage = newPassage(this.doc.score, this.nextId('passage'), this.selection, new Date().toISOString());
    this.summaryOpen = false;
    if (this.#edit(() => this.doc.execute({ type: 'addPassage', passage }, 'Mark passage'))) this.openPassageId = passage.id;
    this.#bump();
  }
  updatePassage(passageId: string, patch: PassagePatch): void {
    const old = this.passages.find((x) => x.id === passageId);
    if (!old) return;
    const at = new Date().toISOString();
    this.#edit(() => {
      this.doc.execute({ type: 'updatePassage', passageId, patch, at }, 'Edit passage');
      // Changes of style or technique are decisions too.
      if (patch.style !== undefined && (patch.style ?? undefined) !== old.style) this.#log(passageId, 'style', `Style: ${patch.style ?? 'follows the score'}`, { style: patch.style ?? this.style });
      const added = (patch.techniques ?? []).filter((t) => !old.techniques.includes(t));
      if (added.length > 0) this.#log(passageId, 'technique', `Pinned technique${added.length > 1 ? 's' : ''}: ${added.join(', ')}`, { techniques: added.map((id) => this.#techniqueRef(id)) });
    });
  }
  removePassage(passageId: string): void {
    this.#edit(() => this.doc.execute({ type: 'removePassage', passageId }, 'Remove passage'));
    if (this.openPassageId === passageId) this.openPassageId = null;
    this.#bump();
  }
  addNoteDecision(passageId: string, summary: string): void {
    if (summary.trim()) this.#edit(() => this.#log(passageId, 'note', summary.trim()));
  }
  /** Moves the selection to a passage's bars. */
  goToPassage(passageId: string): void {
    this.revealSeq++;
    const p = this.passages.find((x) => x.id === passageId);
    const r = p && resolvePassage(this.doc.score, p);
    if (!p || !r) return;
    this.select({ staves: p.range.staves ?? staffList(this.doc.score), fromMeasure: r.fromMeasure, toMeasure: r.toMeasure });
    this.openPassageId = passageId;
    this.#bump();
  }
  passageMarkdown(passageId: string): string {
    const p = this.passages.find((x) => x.id === passageId);
    return p ? passageToMarkdown(this.doc.score, p, this.markdownContext) : '';
  }
  journalMarkdown(): string {
    return journalToMarkdown(this.doc.score, this.markdownContext);
  }
  async copyMarkdown(text: string): Promise<void> {
    try { await navigator.clipboard.writeText(text); this.notice = 'Copied as Markdown'; } catch { this.notice = 'Could not copy; use Export journal instead'; }
    this.noticeSeq++;
    this.#bump();
  }
  exportJournal(): void {
    this.#download(`${this.fileStem}-journal.md`, this.journalMarkdown(), 'text/markdown');
  }

  #techniqueRef(id: string) {
    const t = LIBRARY.find((x) => x.id === id);
    return { id, version: t?.version ?? 0, name: t?.name ?? id, status: t?.status ?? 'unknown', level: t ? techniqueLevel(t) : 0 };
  }
  #log(passageId: string, kind: DecisionKind, summary: string, extra: Partial<Decision> = {}): void {
    const at = new Date().toISOString();
    const decision: Decision = { id: this.nextId('decision'), at, kind, summary, ...extra };
    this.doc.execute({ type: 'addDecision', passageId, decision, at }, 'Log decision');
  }
  /** Records an accepted or rejected proposal in the most specific passage that covers it (making one when an accept has none). */
  #recordProposal(kind: 'accepted' | 'rejected', p: { id: string; title: string; explanation: string; techniques: { id: string }[]; checks: { rule: string; label: string; status: string; level?: number; strength?: string; messages: string[] }[]; range: { fromMeasure: number; toMeasure: number; staves: { part: string; staff: number }[] } }, before: string, options: { id: string; title: string; techniques: { id: string }[] }[], create = true): void {
    const score = this.doc.score;
    const covering = passagesAt(score, p.range.fromMeasure, p.range.staves).filter((x) => { const r = resolvePassage(score, x); return r && r.toMeasure >= p.range.toMeasure; });
    const span = (x: Passage) => { const r = resolvePassage(score, x)!; return r.toMeasure - r.fromMeasure; };
    let target = covering.sort((a, b) => span(a) - span(b))[0];
    if (!target && create) {
      target = newPassage(score, this.nextId('passage'), p.range, new Date().toISOString());
      this.doc.execute({ type: 'addPassage', passage: target }, 'Mark passage');
    }
    if (!target) { this.pendingReason = ''; return; }
    const reason = this.pendingReason.trim();
    this.pendingReason = '';
    this.#log(target.id, kind, `${kind === 'accepted' ? 'Accepted' : 'Rejected'} ${p.id}: ${p.title}`, {
      ...(this.log?.task ? { request: this.log.task } : {}),
      chosen: p.id,
      ...(reason ? { reason } : {}),
      style: styleAt(score, p.range.fromMeasure, p.range.staves).style,
      options: options.map((o) => ({ id: o.id, title: o.title, techniques: o.techniques.map((t) => ({ id: t.id, version: LIBRARY.find((x) => x.id === t.id)?.version ?? 0 })) })),
      techniques: p.techniques.map((t) => this.#techniqueRef(t.id)),
      checks: p.checks.map((c) => ({ rule: c.rule, name: c.label, status: c.status, ...(c.level !== undefined ? { level: c.level } : {}), ...(c.strength ? { strength: c.strength } : {}), messages: c.messages })),
      ...(kind === 'accepted' ? { before, after: serializeNotation(this.doc.score, p.range), barId: score.measures[p.range.fromMeasure]!.id } : {}),
    });
  }
  undo(): void {
    if (this.doc.locked) return this.#flash('This score is a locked source.');
    this.doc.undo();
    this.#dropMissingSelection();
  }
  redo(): void {
    if (this.doc.locked) return this.#flash('This score is a locked source.');
    this.doc.redo();
    this.#dropMissingSelection();
  }
  #dropMissingSelection(): void {
    if (this.selectedEventId && !locateEvent(this.doc.score, this.selectedEventId)) this.selectedEventId = null;
    this.#bump();
  }

  /** Tells the UI something changed that is not a score edit (a text box in the panel). */
  touch(): void {
    this.#bump();
  }

  #bump(): void {
    this.#version++;
    for (const l of this.#listeners) l();
  }
}
