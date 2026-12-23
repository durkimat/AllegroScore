import { spawn } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { NOTATION_GUIDE } from '@allegroscore/ai';
import type { ChatEvent } from '@allegroscore/ai';
import type { Chat } from './bridge';

/** What Claude is told about where it is. The tool server's own instructions reach it as well. */
export const SYSTEM_PROMPT = `You are Prof, the composing tutor inside AllegroScore, a music-notation editor. The person typing to you is composing in the app and is not a music theory expert: answer in plain words, briefly, and explain any term you need.

The app is already connected. Before answering about their music, call get_live_selection (and pull_live_score) again: the score and the selection change between messages. Send musical ideas with propose_to_app, so that they appear beside the chat to hear and accept; describe each in a sentence and do not paste notation into your reply. You cannot change their score yourself and you cannot hear it.

You have no access to files or a command line, and no tools but AllegroScore's. The notation guide you are told to read is this:

${NOTATION_GUIDE}`;

const DOING: Record<string, string> = {
  get_live_selection: 'Looking at your selection', pull_live_score: 'Reading your score', get_live_source: 'Reading the source score', get_decisions: 'Checking what you accepted',
  analyse: 'Analysing the music', search_techniques: 'Searching the technique library', list_techniques: 'Searching the technique library', get_technique: 'Reading a technique',
  apply_notation: 'Writing and checking an idea', check_rules: 'Running the rule checks', harmonise: 'Working out a harmony', propose_to_app: 'Sending you an idea',
  suggest_styles: 'Considering styles', tidy_voice_leading: 'Tidying the voice leading', get_notation: 'Reading the music', get_score_info: 'Reading your score',
  new_score: 'Starting a working copy', open_score: 'Opening a score', save_score: 'Saving a copy', commit_preview: 'Keeping a working version', undo: 'Undoing a working change', list_workspace: 'Looking in its folder',
};

export interface ClaudeChatOptions {
  /** The `claude` program. */
  command: string;
  /** Arguments before Claude's own (a test stands in a script run by Node). */
  prefix?: string[];
  /** The folder Claude runs in: the app's own, so no other project's instructions are picked up. */
  cwd: string;
  /** A file naming AllegroScore's tools for Claude, and nothing else. */
  mcpConfig: string;
  model?: string;
  env?: NodeJS.ProcessEnv;
}

/**
 * Runs the composer's own Claude, once per message, carrying the conversation on from one to the next. It is the unmodified `claude` program, signed in however they
 * signed it in; it is given no built-in tools, none of their settings, and only AllegroScore's tools.
 */
export class ClaudeChat implements Chat {
  #session: string | undefined;
  #running: { child: ChildProcessWithoutNullStreams; stopped: boolean } | undefined;

  constructor(private readonly o: ClaudeChatOptions) {}

  args(): string[] {
    return [
      ...(this.o.prefix ?? []),
      '-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
      '--tools', '', '--disable-slash-commands', '--strict-mcp-config', '--mcp-config', this.o.mcpConfig,
      '--setting-sources', '', '--permission-mode', 'dontAsk', '--allowedTools', 'mcp__allegroscore', '--disallowedTools', 'mcp__allegroscore__link_to_app',
      '--system-prompt', SYSTEM_PROMPT,
      ...(this.o.model ? ['--model', this.o.model] : []),
      ...(this.#session ? ['--resume', this.#session] : []),
    ];
  }

  send(text: string, emit: (event: ChatEvent) => void, session?: string): void {
    if (this.#running) return emit({ kind: 'error', message: 'Claude is still answering your last message.' });
    if (session !== undefined) this.#session = session || undefined;
    const env = { ...(this.o.env ?? process.env), CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' } as NodeJS.ProcessEnv;
    // an API key in the environment would be billed instead of the subscription; the other three belong to a Claude that started this helper
    for (const name of ['ANTHROPIC_API_KEY', 'CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_SESSION_ID']) delete env[name];
    const child = spawn(this.o.command, this.args(), { cwd: this.o.cwd, env, stdio: 'pipe' });
    const run = { child, stopped: false };
    this.#running = run;

    let finished = false;
    let buffer = '';
    let errors = '';
    let said = false;
    const finish = (event: ChatEvent) => {
      if (finished) return;
      finished = true;
      if (this.#running === run) this.#running = undefined;
      emit(event);
    };
    const read = (line: string) => {
      let m: Line;
      try { m = JSON.parse(line) as Line; } catch { errors = `${errors}\n${line}`.slice(-2000); return; }
      if (m.type === 'system' && m.subtype === 'init' && m.session_id) {
        this.#session = m.session_id;
        emit({ kind: 'session', id: m.session_id });
      }
      else if (m.type === 'stream_event') {
        const e = m.event;
        if (e?.type === 'content_block_start' && e.content_block?.type === 'tool_use') {
          const name = String(e.content_block.name ?? '').replace('mcp__allegroscore__', '');
          emit({ kind: 'activity', text: DOING[name] ?? `Using ${name}` });
        } else if (e?.type === 'content_block_start' && e.content_block?.type === 'text' && said) emit({ kind: 'text', text: '\n\n' });
        else if (e?.type === 'content_block_delta' && e.delta?.type === 'text_delta' && e.delta.text) { said = true; emit({ kind: 'text', text: e.delta.text }); }
      } else if (m.type === 'result') {
        if (m.is_error) finish({ kind: 'error', message: explain(m.result || m.subtype || 'it gave no reason') });
        else finish({ kind: 'done' });
      }
    };
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop()!;
      for (const line of lines) if (line.trim()) read(line);
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => { errors = (errors + chunk).slice(-2000); });
    child.on('error', (e) => finish({ kind: 'error', message: `Claude Code could not be started (${e.message}). Is it installed on this computer?` }));
    child.on('close', (code) => {
      if (buffer.trim()) read(buffer);
      if (run.stopped) return finish({ kind: 'done' });
      // a conversation that cannot be carried on would fail every time after, so the next message starts afresh
      if (!finished) {
        this.#session = undefined;
        emit({ kind: 'session', id: '' });
      }
      finish({ kind: 'error', message: explain(errors.trim() || `it stopped with code ${code}`) });
    });
    child.stdin.on('error', (e) => { errors = `${errors}\n${e.message}`; });
    child.stdin.end(text);
  }

  stop(): void {
    if (!this.#running) return;
    this.#running.stopped = true;
    this.#running.child.kill('SIGTERM');
  }

  reset(): void {
    this.stop();
    this.#session = undefined;
  }
}

interface Line {
  type?: string;
  subtype?: string;
  session_id?: string;
  is_error?: boolean;
  result?: string;
  event?: { type?: string; content_block?: { type?: string; name?: string }; delta?: { type?: string; text?: string } };
}

const explain = (why: string): string =>
  /log ?in|authenticat|OAuth|credential/i.test(why) ? `Claude is not signed in on this computer. Run "claude" in a terminal, sign in, then try again. (${why.slice(0, 300)})` : `Claude could not answer: ${why.slice(0, 600)}`;
