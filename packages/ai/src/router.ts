import type { ProfProvider, ProfReply, ProfRequest } from './provider';

/**
 * Which model answers. `fast` is for quick, easy requests; `strong` is the more capable (slower, dearer) one for hard writing.
 * The choice is made in code from the request, never by asking a model.
 */
export type Tier = 'fast' | 'strong';
/** The user's say: `quick` never uses the strong model, `careful` always does, `auto` lets the rules decide (and escalate on failure). */
export type Quality = 'quick' | 'auto' | 'careful';

export interface TaskInfo {
  /** What the user asked, in their words or a quick-action label. */
  text: string;
  /** Bars and staves of the selection. */
  bars: number;
  staves: number;
  /** The selection has no music yet (writing from nothing). */
  empty: boolean;
  quality: Quality;
}

export interface TierChoice {
  tier: Tier;
  /** A short plain reason for the user. */
  reason: string;
}

/** Cells of music to write: bars times staves. Beyond this a fast model tends to lose count of the bars. */
export const STRONG_CELLS = 8;

const QUESTION = /^(explain|why|what|how|which|is |are |does |can you explain|check|describe|analy[sz]e|tell me)/i;
const COMPOSE = /\b(harmoni[sz]e|continue|compose|write|finish|complete|develop|orchestrate|arrange|counterpoint|fugue|canon|accompaniment)\b/i;

export function chooseTier(info: TaskInfo): TierChoice {
  if (info.quality === 'quick') return { tier: 'fast', reason: 'Quick mode' };
  if (info.quality === 'careful') return { tier: 'strong', reason: 'Careful mode' };
  const cells = info.bars * info.staves;
  if (QUESTION.test(info.text.trim()) && !COMPOSE.test(info.text)) return { tier: 'fast', reason: 'a question or a check, which needs words more than music' };
  if (info.empty && cells >= STRONG_CELLS / 2) return { tier: 'strong', reason: `writing new music for ${info.bars} bar${info.bars > 1 ? 's' : ''} on ${info.staves} staff${info.staves > 1 ? 'ves' : ''}` };
  if (cells >= STRONG_CELLS) return { tier: 'strong', reason: `a large selection (${info.bars} bars on ${info.staves} staff${info.staves > 1 ? 'ves' : ''})` };
  if (COMPOSE.test(info.text) && cells >= 4) return { tier: 'strong', reason: 'composing across several bars or voices' };
  if (info.staves >= 3) return { tier: 'strong', reason: 'several voices at once' };
  return { tier: 'fast', reason: 'a small, focused change' };
}

/** Sends each request to the fast or the strong provider according to `request.tier` (default fast). */
export class RoutedProvider implements ProfProvider {
  readonly tiers = true;
  /** The tier that answered most recently, for display. */
  lastTier: Tier = 'fast';
  constructor(
    private readonly fast: ProfProvider,
    private readonly strong: ProfProvider,
  ) {}
  /** Token usage reported by the model that answered last (if it reports any). */
  get lastUsage(): unknown {
    return ((this.lastTier === 'strong' ? this.strong : this.fast) as { lastUsage?: unknown }).lastUsage;
  }
  /** Side tasks go to the fast model. */
  complete(system: string, user: string, signal?: AbortSignal): Promise<string> {
    return this.fast.complete ? this.fast.complete(system, user, signal) : Promise.reject(new Error('this model cannot be asked side questions'));
  }
  ask(request: ProfRequest): Promise<ProfReply> {
    this.lastTier = request.tier === 'strong' ? 'strong' : 'fast';
    return (this.lastTier === 'strong' ? this.strong : this.fast).ask(request);
  }
}
