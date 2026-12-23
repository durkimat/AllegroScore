import type { ScoreSession, SessionSnapshot } from '@allegroscore/mcp/score-session';

/** The few things of a Durable Object's storage that are needed. */
export interface Store {
  get<T>(key: string): Promise<T | undefined>;
  put(entries: Record<string, unknown>): Promise<void>;
}

/** One stored value may be 2 MB at most; a long score with its undo steps is bigger, so it is cut up. */
const PIECE = 400_000;
/** And one write may hold 128 values. */
const MOST = 100;

export async function saveSession(store: Store, session: ScoreSession): Promise<void> {
  const snapshot = session.snapshot();
  if (!snapshot) return;
  let text = JSON.stringify(snapshot);
  // too big to keep whole: give up the undo steps and old options before the score itself
  if (text.length > PIECE * MOST) text = JSON.stringify({ ...snapshot, history: [], previews: [] });
  const pieces: Record<string, unknown> = { pieces: Math.ceil(text.length / PIECE) };
  for (let i = 0; i * PIECE < text.length; i++) pieces[`piece${i}`] = text.slice(i * PIECE, (i + 1) * PIECE);
  await store.put(pieces);
}

export async function loadSession(store: Store, session: ScoreSession): Promise<void> {
  const n = await store.get<number>('pieces');
  if (!n) return;
  let text = '';
  for (let i = 0; i < n; i++) text += (await store.get<string>(`piece${i}`)) ?? '';
  try {
    session.restore(JSON.parse(text) as SessionSnapshot);
  } catch (e) {
    // Claude is told no score is open and takes it from the app again
    console.error('could not restore the score:', e instanceof Error ? e.message : e);
  }
}
