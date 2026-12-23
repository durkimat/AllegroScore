import type { User } from './accounts';
import type { Env } from './env';

const IDS = new Set(['internet', 'saving', 'account', 'sound', 'instruments', 'assistant']);
const STATUSES = new Set(['ok', 'warn', 'fail']);
export const REPORTS_A_DAY = 20;

/** Keeps a report only if it is exactly the expected words, so nothing else can arrive in one. */
function clean(body: unknown): { version: string; checks: string } | undefined {
  const r = body as { version?: unknown; checks?: unknown };
  if (typeof r?.version !== 'string' || !/^[0-9A-Za-z.:T-]{1,30}$/.test(r.version) || !Array.isArray(r.checks) || r.checks.length > IDS.size) return undefined;
  const checks: string[] = [];
  for (const c of r.checks as { id?: unknown; status?: unknown }[]) {
    if (typeof c?.id !== 'string' || typeof c.status !== 'string' || !IDS.has(c.id) || !STATUSES.has(c.status)) return undefined;
    checks.push(`${c.id}:${c.status}`);
  }
  return { version: r.version, checks: checks.join(' ') };
}

export async function saveReport(env: Env, user: User, body: unknown, now: number): Promise<200 | 400 | 429> {
  const report = clean(body);
  if (!report) return 400;
  const today = await env.DB.prepare('SELECT COUNT(*) AS n FROM reports WHERE user_id = ? AND at > ?').bind(user.id, now - 24 * 3600 * 1000).first<{ n: number }>();
  if ((today?.n ?? 0) >= REPORTS_A_DAY) return 429;
  await env.DB.prepare('INSERT INTO reports (user_id, at, version, checks) VALUES (?, ?, ?, ?)').bind(user.id, now, report.version, report.checks).run();
  return 200;
}

export async function recentReports(env: Env): Promise<{ email: string; at: number; version: string; checks: string }[]> {
  return (await env.DB.prepare('SELECT u.email, r.at, r.version, r.checks FROM reports r JOIN users u ON u.id = r.user_id ORDER BY r.at DESC LIMIT 20').all<{ email: string; at: number; version: string; checks: string }>()).results;
}
