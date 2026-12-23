// The conversation with Claude is kept in the browser, so that reloading the page does not lose it.

export interface ChatLine {
  /** 'idea' holds the id of an option Claude sent, so its card sits where it arrived. */
  kind: 'you' | 'claude' | 'activity' | 'error' | 'idea' | 'note';
  text: string;
}

export interface SavedChat {
  log: ChatLine[];
  /** Claude's own name for the conversation, handed back to the helper so that Claude remembers it too. Empty when there is none. */
  session: string;
}

const KEEP = 200;
const KINDS = new Set(['you', 'claude', 'error', 'note']);

export function packChat(chat: SavedChat): string {
  // what Claude was doing at the time means nothing later, and the options themselves are not kept, so neither are the places for their cards
  const log = chat.log.filter((l) => l.kind !== 'activity').map((l): ChatLine => (l.kind === 'idea' ? { kind: 'note', text: 'Claude sent an idea here. Ideas are not kept after a reload.' } : l));
  return JSON.stringify({ log: log.slice(-KEEP), session: chat.session });
}

export function unpackChat(saved: string | null): SavedChat {
  const empty: SavedChat = { log: [], session: '' };
  if (!saved) return empty;
  let data: unknown;
  try { data = JSON.parse(saved); } catch { return empty; }
  const { log, session } = (data ?? {}) as { log?: unknown; session?: unknown };
  if (!Array.isArray(log)) return empty;
  const lines = (log as ChatLine[]).filter((l) => l && KINDS.has(l.kind) && typeof l.text === 'string');
  if (lines.at(-1)?.kind === 'you') lines.push({ kind: 'note', text: 'The page was reloaded before Claude answered.' });
  return { log: lines, session: typeof session === 'string' ? session : '' };
}
