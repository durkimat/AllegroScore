import { Properties } from './Properties';
import { Children, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { selectionEvents } from '@allegroscore/core';
import { CERTAINTY_LEVELS, INDEPENDENCE_REFERENCE, independenceNotes, styleAt, styleInfo } from '@allegroscore/core';
import type { RuleReport } from '@allegroscore/core';
import { LIBRARY } from '@allegroscore/techniques';
import type { AppModel } from './model';
import { PassageSection } from './Passages';
import { plain, plainLine } from './plain';
import { Markdown } from './Markdown';
import { tabKeys } from './useKeys';

const TECHNIQUE_BY_ID = new Map(LIBRARY.map((t) => [t.id, t]));

/** The names on the score for the part ids in rule messages. */
const partNames = (model: AppModel) => new Map(model.doc.score.parts.map((p) => [p.id, p.name]));
const firstSentence = (s: string) => /^.*?[.!?](?=\s|$)/s.exec(s)?.[0] ?? s;
const MARK = { pass: '✓', info: 'ℹ', warning: '⚠', error: '✗' } as const;

/** Three to hand; the rest are behind "More". */
const ACTIONS = ['Rework this', 'Harmonise', 'Explain', 'Fill empty bars', 'Check for problems', 'Give me options'];
const STARTERS = ['Make this line flow more smoothly', 'Harmonise these bars', 'Explain what is happening here', 'Make the parts more independent', 'Give me a few different options'];

export function ProfPanel({ model, onClose }: { model: AppModel; onClose?: () => void }) {
  const [text, setText] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  const [writeHere, setWriteHere] = useState(false);
  // Seconds since the question was sent, ticking while Prof works.
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!model.thinking) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [model.thinking]);
  const elapsed = model.askStartedAt ? Math.max(0, Math.round((now - model.askStartedAt) / 1000)) : 0;
  // "Build on this" puts the start of a question in the box and moves the cursor to the end.
  useEffect(() => {
    if (model.promptSeed.seq === 0) return;
    setText(model.promptSeed.text);
    setWriteHere(true);
    // in "your Claude" mode the box has only just been asked for, so wait until it is on screen
    requestAnimationFrame(() => { const el = box.current; if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } });
  }, [model.promptSeed.seq]);
  // The prompt box grows with what is typed (up to 40% of the window) and can also be dragged taller by its corner.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight + 2, window.innerHeight * 0.4)}px`;
  }, [text]);
  const { selection: sel, log, thinking, error } = model;
  const label = (r: typeof sel) => {
    const names = r.staves.map((st) => model.doc.score.parts.find((p) => p.id === st.part)!.name);
    const whole = r.staves.length === model.doc.score.parts.reduce((n, p) => n + p.staves.length, 0) && r.fromMeasure === 0 && r.toMeasure === model.doc.score.measures.length - 1;
    const who = whole ? 'Whole score' : names.length === 1 ? names[0] : `${names[0]} – ${names.at(-1)}`;
    return `${who} · ${r.fromMeasure === r.toMeasure ? `bar ${r.fromMeasure + 1}` : `bars ${r.fromMeasure + 1}–${r.toMeasure + 1}`}`;
  };
  const regions = model.regions;
  const empty = regions.every((r) => selectionEvents(model.doc.score, r).length === 0);

  const submit = () => {
    const t = text.trim();
    if (!t) return;
    if (model.profSource === 'claude' && model.assistant.canChat) {
      if (model.sendChat(t)) setText('');
      return;
    }
    setText('');
    void model.ask(t);
  };
  // with the helper running, Claude is talked to here rather than in its own window
  const chatting = model.profSource === 'claude' && model.assistant.state === 'linked' && model.assistant.canChat;

  return (
    <aside className="prof" data-testid="prof">
      <div className="prof-head">
        <div className="avatar">P</div>
        <div className="who">
          <h2 className="name">Prof</h2>
        </div>
        <span className="spacer" />
        {model.profSource === 'claude' ? (
          <button className={`pill${model.assistant.state === 'linked' ? ' on' : ''}`} data-testid="claude-pill" title="Connection settings" onClick={() => model.openSettings('assistant')}>
            <span className="dot" />{model.assistant.state === 'linked' ? 'Claude connected' : model.assistant.state === 'pending' ? (model.hostedSite ? 'Set up Claude' : 'Confirm in Claude') : model.assistant.state === 'waiting' ? 'Waiting for Claude' : model.assistant.state === 'connecting' ? 'Connecting…' : 'Not connected'}
          </button>
        ) : (
          <button className="pill" data-testid="model-open" title="Choose the model behind Prof" onClick={() => model.openDialog('model')}>{model.modelSettings.kind === 'http' ? model.modelSettings.model : 'Demo'} ▾</button>
        )}
        {onClose && <button className="btn small close" onClick={onClose}>Close</button>}
      </div>

      <div className="prof-tabs" role="tablist" aria-label="Prof panel" onKeyDown={tabKeys}>
        {(['prof', 'problems', 'passages', 'properties'] as const).map((t) => (
          <button key={t} role="tab" data-testid={`prof-tab-${t}`} aria-selected={model.profTab === t} tabIndex={model.profTab === t ? 0 : -1} className={model.profTab === t ? 'on' : ''} onClick={() => model.setProfTab(t)}>
            {t === 'prof' ? 'Prof' : t === 'problems' ? 'Problems' : t === 'passages' ? 'Passages' : 'Properties'}{t === 'problems' && model.problemCount > 0 && <span className="count">{model.problemCount}</span>}
          </button>
        ))}
      </div>
      {model.profTab === 'problems' && <div className="prof-body"><ProblemsSection model={model} /><TextureSection model={model} /><StyleIdeasSection model={model} /></div>}
      {model.profTab === 'passages' && <div className="prof-body"><div className="muted" data-testid="style-here">Style here: {styleInfo(styleAt(model.doc.score, sel.fromMeasure, sel.staves).style)?.name}</div><PassageSection model={model} /></div>}
      {model.profTab === 'properties' && <div className="prof-body"><Properties model={model} /></div>}
      {model.profTab === 'prof' && <>
      <div className="prof-body">
        <div>
          {regions.map((r, i) => (
            <span key={i}><span className="chip" data-testid={i === regions.length - 1 ? 'selection-chip' : `selection-chip-${i}`}>{label(r)}</span>{' '}</span>
          ))}
          <span className="muted" data-testid="selection-note">{regions.length === 0 ? 'Nothing selected. Click a bar, or drag a box around what you want help with.' : regions.length > 1 ? `${regions.length} regions: Prof works on all of them` : empty ? 'empty bars' : 'existing music'}</span>
        </div>
        {model.tabs.length > 1 && model.role === 'target' && (
          <div data-testid="source-picker" className="source-picker">
            <label className="muted">Write from
              <select data-testid="source-select" value={model.profSourceTab ? String(model.tabs.indexOf(model.profSourceTab)) : ''} onChange={(e) => model.chooseProfSource(e.target.value === '' ? null : Number(e.target.value))}>
                <option value="">nothing (just this score)</option>
                {model.tabs.map((t, i) => (i === model.activeTab ? null : <option key={i} value={i}>{t.doc.score.title || 'Untitled'}</option>))}
              </select>
            </label>{' '}
            {model.sourceSummary
              ? <span className="chip" data-testid="source-chip" title="Select bars in that score to change what is sent. It is only read; Prof and your Claude never change it.">{model.sourceSummary}</span>
              : <span className="muted">Pick a score to work from, then select the bars you want in it.</span>}
          </div>
        )}
        {model.profSource === 'model' ? (
        <Choices>
          {model.gradeTask && (
            <button data-testid="simplify-for-grade" disabled={thinking || regions.length === 0} title="Asks Prof to make the parts that are harder than their grade easier" onClick={() => void model.ask(model.gradeTask!)}>Simplify for grade</button>
          )}
          {ACTIONS.map((a) => (
            <button key={a} disabled={thinking || regions.length === 0} onClick={() => void model.ask(a)}>{a}</button>
          ))}
        </Choices>
        ) : chatting ? (
          model.chatLog.length === 0 && <><div><b>Ask Prof about your music.</b><div className="muted">It can see the bars you have selected. Its ideas appear here to hear and accept.</div></div><Starters model={model} /></>
        ) : model.assistant.state === 'linked' ? (
          <>
            <div><b>Say what you want in your Claude chat.</b><div className="muted">Claude can see the bars you have selected. Its ideas appear here.</div></div>
            <Suggestions model={model} />
          </>
        ) : (
          <div className="bubble" data-testid="connect-card">
            <b>Connect Claude to get ideas here.</b>
            <div className="muted">{model.assistant.state === 'pending' || model.assistant.state === 'failed' ? model.assistant.message : 'You can write, play and check music without it.'}</div>
            <div className="row"><button className="btn small primary" data-testid="connect-claude" onClick={() => model.openSettings('assistant')}>Set up Claude</button></div>
          </div>
        )}

        {thinking && (
          <>
            <div className="bubble me" data-testid="pending-task">{model.pendingTask}</div>
            <div className="bubble muted" data-testid="thinking">
              <div>
                Prof is thinking about {regions.length > 1 ? `${regions.length} regions` : label(sel)}… <b>{elapsed}s</b>{' '}
                <button className="btn small" data-testid="prof-cancel" onClick={() => model.cancelAsk()}>Cancel</button>
              </div>
              <div data-testid="thinking-note">{model.thinkingNote}</div>
              <div>Big selections can take a minute or more, and each retry is another request.</div>
            </div>
          </>
        )}
        {!thinking && error && <div className="bubble error">{error}{/model/i.test(error) && <> <button className="btn small" data-testid="error-model-settings" onClick={() => model.openDialog('model')}>Model settings</button></>}</div>}
        {!thinking && !log && !error && model.profSource === 'model' && <div className="bubble">Select a passage or empty bars on the score, then choose what you would like help with.</div>}

        {!thinking && log && (
          <>
            <div className="bubble me">{log.task}</div>
            <div className="bubble" data-testid="prof-message">{log.message}</div>
            {log.tier && (
              <div className="muted tier-note" data-testid="tier-note">
                Answered by the {log.tier === 'strong' ? 'careful' : 'fast'} model ({log.escalated ? 'the fast model could not make this work' : log.tierReason}).
                {log.tier === 'fast' && <> <button className="btn-link" data-testid="think-harder" onClick={() => void model.askHarder()}>Think harder</button></>}
              </div>
            )}
            {log.rejected.map((r, i) => (
              <div key={`${r.title}|${i}`} className="bubble error">
                I could not make <b>{r.title}</b> work: <ErrorSummary errors={r.errors.map((e) => plainLine(e, partNames(model)))} />
                {r.playable && (
                  <div className="anyway">
                    <button className="btn small" data-testid="show-anyway" onClick={() => model.showAnyway(i)}>Hear it anyway</button>{' '}
                    <span>It becomes an option you can hear, accept or reject, with the problems listed.</span>
                  </div>
                )}
              </div>
            ))}
          </>
        )}

        {model.profSource === 'claude' && (chatting || model.chatLog.length > 0) && <ChatLog model={model} connected={chatting} />}

        <div className="cards">
          {model.proposals.proposals.filter((p) => !model.chatLog.some((m) => m.kind === 'idea' && m.text === p.id)).map((p) => <ProposalCard key={p.id} model={model} p={p} />)}
        </div>
        {model.proposals.proposals.length > 0 && (
          <input className="reason" data-testid="decision-reason" value={model.pendingReason} aria-label="Why you chose" placeholder="Why you accept or reject (optional)…" title="Kept with your choice in the passage log" onChange={(e) => { model.pendingReason = e.target.value; model.touch(); }} />
        )}
      </div>

      {model.conversationTurns > 0 && (
        <div className="usage muted" data-testid="conversation-line">
          Conversation: {model.conversationTurns} earlier question{model.conversationTurns > 1 ? 's' : ''} (and what you did with the options) will be sent with your next one.{' '}
          <button className="btn-link" data-testid="prof-fresh" onClick={() => model.newConversation()}>Start fresh</button>
        </div>
      )}
      {model.lastUsage && (
        <div className="usage muted" data-testid="usage-line" title="Tokens the model service reported, including the hidden thinking some models do (billed as output). A reply that runs out of room is asked again with twice the room, which counts here too.">
          Last question: {(model.lastUsage.promptTokens + model.lastUsage.completionTokens + model.lastUsage.thinkingTokens).toLocaleString()} tokens ({model.lastUsage.promptTokens.toLocaleString()} sent, {model.lastUsage.completionTokens.toLocaleString()} back
          {model.lastUsage.thinkingTokens > 0 ? `, ${model.lastUsage.thinkingTokens.toLocaleString()} thinking` : ''}{model.lastUsage.requests > 1 ? `, ${model.lastUsage.requests} requests` : ''}) · this session {model.usage.totalTokens.toLocaleString()}
        </div>
      )}
      {model.profSource === 'claude' && model.chatLog.length > 0 && (
        <div className="usage muted">
          <button className="btn-link" data-testid="chat-new" onClick={() => model.newChat()}>New conversation</button>
        </div>
      )}
      {model.profSource === 'claude' && !chatting && <ClaudeMessage model={model} />}
      {model.profSource === 'claude' && !chatting && !writeHere && (
        <div className="muted write-here">{model.assistant.state === 'linked' ? 'Type your request in the Claude chat. ' : ''}<button className="btn-link" data-testid="claude-write-here" onClick={() => setWriteHere(true)}>{model.assistant.state === 'linked' ? 'Write a request here instead' : 'Write a message to paste into Claude'}</button></div>
      )}
      {(model.profSource === 'model' || writeHere || chatting) && <div className="compose">
        <textarea
          ref={box}
          rows={1}
          data-testid="prof-input"
          value={text}
          placeholder={chatting ? 'Ask Prof… (Shift+Enter for a new line)' : model.profSource === 'claude' ? 'Tell Claude what you want for the selection… (Shift+Enter for a new line)' : 'Ask Prof about the selection… (Shift+Enter for a new line)'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
        />
        {chatting
          ? model.chatBusy
            ? <button className="btn" data-testid="chat-stop" onClick={() => model.stopChat()}>Stop</button>
            : <button className="btn primary" data-testid="chat-send" onClick={submit}>Send</button>
          : <button className="btn primary" data-testid={model.profSource === 'claude' ? 'ask-claude' : 'ask-prof'} onClick={submit}>{model.profSource === 'claude' ? 'Ask Claude' : 'Ask'}</button>}
      </div>}
      </>}
    </aside>
  );
}


/** A short account of a long list of rule problems: how many of each kind, the first few, and the full list on request. */
export function ErrorSummary({ errors }: { errors: string[] }) {
  if (errors.length <= 3) return <>{errors.join('; ')}</>;
  const kind = (e: string) => /\b(parallel (?:octaves|fifths)|hidden (?:octaves|fifths)|voice crossing|leading tone|doubled leading tone|spacing|range|leap|suspension)/i.exec(e)?.[1]?.toLowerCase() ?? 'other';
  const counts = new Map<string, number>();
  for (const e of errors) counts.set(kind(e), (counts.get(kind(e)) ?? 0) + 1);
  const summary = [...counts].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${k}`).join(', ');
  return (
    <>
      {errors.length} problems ({summary}). First: {errors.slice(0, 3).join('; ')}
      <details data-testid="error-details">
        <summary>Show all {errors.length}</summary>
        <ul className="muted">{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
      </details>
    </>
  );
}


/** The rules engine run on the composer's own music, with no AI: how many problems, where, why, and a button that tidies what it can. */
function ProblemsSection({ model }: { model: AppModel }) {
  // on its own tab the list is what you came for, so it starts open
  const [open, setOpen] = useState(true);
  const [why, setWhy] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const problems = model.problems;
  const errors = problems.filter((p) => p.severity === 'error');
  const warnings = problems.filter((p) => p.severity === 'warning');
  const notes = problems.length - errors.length - warnings.length;
  const shown = [...errors, ...warnings];
  const list = all ? shown : shown.slice(0, 40);
  const notChecked = model.notChecked;
  const names = partNames(model);
  return (
    <div className="problems" data-testid="problems">
      <button className={`chip link ${errors.length ? 'bad' : warnings.length ? 'warn' : ''}`} data-testid="problems-summary" aria-expanded={open} onClick={() => setOpen(!open)}>
        {errors.length === 0 && warnings.length === 0 ? (notChecked.length ? 'No problems found in what was checked' : 'No problems found') : `Problems: ${errors.length} error${errors.length === 1 ? '' : 's'}, ${warnings.length} warning${warnings.length === 1 ? '' : 's'}`} {open ? '▾' : '▸'}
      </button>
      {open && (
        <div className="problems-body">
          <div className="row">
            <label>Check <select data-testid="problems-scope" value={model.problemsScope} onChange={(e) => model.setProblemsScope(e.target.value as 'score' | 'selection')}>
              <option value="score">the whole score</option>
              <option value="selection">the selection</option>
            </select></label>
            <label><input type="checkbox" data-testid="problems-marks" checked={model.showProblemMarks} onChange={(e) => model.setShowProblemMarks(e.target.checked)} /> Mark them on the score</label>
          </div>
          <div className="row">
            <button className="btn small primary" data-testid="problems-tidy" disabled={errors.length === 0} title="Moves the notes involved in errors up or down a step or two where that helps, with no AI. You hear it first, then accept or reject." onClick={() => model.tidy()}>Suggest fixes</button>
            <span className="muted">Free and instant. Warnings are left for you to decide.</span>
          </div>
          {notChecked.length > 0 && <ul className="problems-unchecked muted" data-testid="problems-unchecked">{notChecked.map((n) => <li key={n}>{n}</li>)}</ul>}
          {shown.length === 0 && <p className="muted">Nothing the rules object to{notes > 0 ? ` (${notes} note${notes === 1 ? '' : 's'} for information)` : ''}.</p>}
          <ul className="problem-list">
            {list.map((p, i) => {
              const key = `${p.code}|${p.measureNumber}|${p.message}`;
              const info = model.ruleInfo(p.code);
              const said = plain(p.message, names);
              return (
                <li key={`${key}|${i}`} className={p.severity}>
                  <button className="problem" data-testid="problem-item" title="Select where this is" onClick={() => model.focusProblem(p)}>
                    <span className="tag">{p.severity === 'error' ? 'Error' : 'Warning'}</span> {said.title}
                    <span className="muted">{said.where}{said.notes ? ` · ${said.notes}` : ''}</span>
                  </button>
                  <button className="btn-link why" aria-expanded={why === key} onClick={() => setWhy(why === key ? null : key)}>{why === key ? 'Hide' : 'Why?'}</button>
                  {why === key && (
                    <div className="explain" data-testid="problem-why">
                      {said.why ?? info?.summary}
                      {info && <details><summary>The full rule: {info.name}</summary><span className="muted">{info.summary} {info.description}</span></details>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <button className="btn-link words-help" data-testid="problems-glossary" onClick={() => model.openDialog('help')}>What do these words mean?</button>
          {shown.length > 40 && <button className="btn-link" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${shown.length}`}</button>}
        </div>
      )}
    </div>
  );
}

/** A map of when each part starts its notes, bar by bar, with the moments where the voices all start together shaded: block chords show as solid shaded columns. */
function RhythmMapView({ model }: { model: AppModel }) {
  const m = model.rhythmMapData;
  const W = 600;
  const rowH = 13;
  const left = 74;
  const H = m.rows.length * rowH + 16;
  const x = (t: number) => left + (m.length === 0 ? 0 : (t / m.length) * (W - left - 4));
  return (
    <svg className="rhythm-map" data-testid="rhythm-map" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Rhythm map: when each part starts its notes">
      {m.together.map((t, i) => <rect key={`t${i}`} className="rm-together" x={x(t) - 1.5} y={12} width={3} height={m.rows.length * rowH} />)}
      {m.bars.map((b) => (
        <g key={b.bar}>
          <line className="rm-bar" x1={x(b.start)} x2={x(b.start)} y1={10} y2={H - 2} />
          <text className="rm-barnum" x={x(b.start) + 2} y={9}>{b.bar + 1}</text>
        </g>
      ))}
      {m.rows.map((r, i) => (
        <g key={r.part}>
          <text className="rm-name" x={2} y={12 + i * rowH + 10}>{r.name.length > 11 ? `${r.name.slice(0, 10)}…` : r.name}</text>
          {r.attacks.map((a, k) => <rect key={k} className="rm-note" x={x(a.start)} y={12 + i * rowH + 3} width={Math.max(2, x(a.start + a.dur) - x(a.start) - 1)} height={6} />)}
        </g>
      ))}
    </svg>
  );
}

/** Advice about rhythm and texture from the engine alone: voices moving together, everything busy, everything static, a piano that only doubles. */
/** The message to paste into Claude, when the composer asked for one to be written. */
function ClaudeMessage({ model }: { model: AppModel }) {
  const a = model.assistant;
  const m = model.claudeMessage;
  const [note, setNote] = useState('');
  useEffect(() => setNote(''), [m?.seq]);
  if (!m) return null;
  const copy = async () => {
    try { await navigator.clipboard.writeText(m.text); setNote('Copied.'); } catch { setNote('This address does not allow copying: select the message and copy it by hand.'); }
  };
  return (
    <details className="claude-card" open={!m.copied && a.state !== 'linked'} data-testid="claude-message-box">
      <summary>The message for Claude {m.copied && a.state !== 'linked' ? '(already copied: paste it into Claude)' : ''}</summary>
      <div className="muted" data-testid="claude-copied">{m.copied ? 'It is already on your clipboard.' : 'Select it and copy it by hand (this address does not allow automatic copying).'} Paste it into a new Claude chat.</div>
      <pre className="claude-message" data-testid="claude-message">{m.text}</pre>
      <div className="row"><button className="btn small" data-testid="claude-copy" onClick={() => void copy()}>Copy again</button>{note && <span className="muted" role="status">{note}</span>}</div>
    </details>
  );
}

/** Ready wordings to copy into the Claude chat (the app cannot put a message into the chat itself). */
function Suggestions({ model }: { model: AppModel }) {
  const [copied, setCopied] = useState('');
  const asks = ['Make this line flow more smoothly', 'Harmonise these bars', 'Make the parts more independent', 'Explain what is happening here', 'Give me a few different options'];
  const copy = async (words: string) => {
    try { await navigator.clipboard.writeText(words); setCopied(words); } catch { setCopied('!'); }
  };
  return (
    <div className="suggestions" data-testid="suggestions">
      {[...asks, ...(model.gradeTask ? [model.gradeTask] : [])].map((w) => (
        <div key={w} className="say">
          <span>{w === model.gradeTask ? 'Simplify this for its grade' : w}</span>
          <button className="btn small" aria-label={`Copy: ${w}`} onClick={() => void copy(w)}>{copied === w ? 'Copied' : 'Copy'}</button>
        </div>
      ))}
      {copied === '!' && <div className="muted" role="status">This address does not allow copying: type it in the chat instead.</div>}
    </div>
  );
}

/** Ways to begin, sent at a press. */
function Starters({ model }: { model: AppModel }) {
  return (
    <Choices testid="starters">
      {model.gradeTask && <button onClick={() => model.sendChat(model.gradeTask!)}>Simplify for grade</button>}
      {STARTERS.map((w) => <button key={w} onClick={() => model.sendChat(w)}>{w}</button>)}
    </Choices>
  );
}

/** A row of suggestions: the first three, and the others on request. */
function Choices({ children, testid }: { children: React.ReactNode; testid?: string }) {
  const [all, setAll] = useState(false);
  const items = Children.toArray(children);
  return (
    <div className="actions" data-testid={testid}>
      {all ? items : items.slice(0, 3)}
      <button className="more-choices" data-testid="more-choices" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Fewer' : 'More…'}</button>
    </div>
  );
}


function ChatLog({ model, connected }: { model: AppModel; connected: boolean }) {
  const end = useRef<HTMLDivElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const last = model.chatLog.at(-1);
  const asked = model.chatLog.map((m) => m.kind).lastIndexOf('you');
  // follow the answer as it arrives, unless the reader has scrolled back to something earlier
  useEffect(() => {
    const body = log.current?.closest('.prof-body');
    if (!body) return;
    const onScroll = () => { following.current = body.scrollHeight - body.scrollTop - body.clientHeight < 80; };
    body.addEventListener('scroll', onScroll);
    return () => body.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => { following.current = true; }, [asked]);
  useEffect(() => {
    if (!following.current) return;
    end.current?.scrollIntoView({ block: 'nearest' });
    // once it has answered, the first idea of that answer is the thing to see
    if (!model.chatBusy) log.current?.querySelector(`[data-after="${asked}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [model.chatLog.length, last?.text, model.chatBusy]);
  const question = model.chatLog[asked]?.text;
  return (
    <div className="chat" data-testid="chat-log" aria-live="polite" ref={log}>
      {model.chatLog.map((m, i) => {
        // only what it is doing now: a finished answer keeps no list of steps
        if (m.kind === 'activity') return model.chatBusy && i === model.chatLog.length - 1 && <div key={i} className="muted chat-activity" data-testid="chat-activity">{m.text}…</div>;
        if (m.kind === 'idea') {
          const p = model.proposals.proposals.find((x) => x.id === m.text);
          return p && <div key={`idea-${m.text}`} data-after={i > asked ? asked : undefined}><ProposalCard model={model} p={p} /></div>;
        }
        if (m.kind === 'note') return <div key={i} className="muted" data-testid="chat-note">{m.text}</div>;
        return <div key={i} className={`bubble chat-text${m.kind === 'you' ? ' me' : m.kind === 'error' ? ' error' : ' reply'}`} data-testid={`chat-${m.kind}`}>{m.kind === 'claude' ? <Markdown text={m.text} /> : m.text}</div>;
      })}
      {connected && !model.chatBusy && last?.kind === 'error' && question && <button className="btn small" data-testid="chat-retry" onClick={() => model.sendChat(question)}>Try again</button>}
      {!connected && <div className="muted" data-testid="chat-off">The chat is off because the helper is no longer connected. It will carry on when the helper is running again.</div>}
      {model.chatBusy && <div className={last?.kind === 'activity' ? 'sr-busy' : 'muted'} data-testid="chat-busy">Prof is working…</div>}
      <div ref={end} />
    </div>
  );
}

/** One idea: hear it, see it on the score, accept or reject it. */
function ProposalCard({ model, p }: { model: AppModel; p: AppModel['proposals']['proposals'][number] }) {
  const level = model.level;
  const on = model.proposals.isVisible(p.id);
  const status = model.proposals.status(p.id);
  return (
              <div className={`card slot-${p.slot} ${on ? 'on' : ''}`} data-testid={`card-${p.id}`}>
                <div className="top">
                  <span className="dot" />
                  <h3>{p.id}. {p.title}</h3>
                </div>
                {level === 'learn' && p.explanation && <p className="why">{firstSentence(p.explanation)}</p>}
                <div className="row">
                  <button className="btn small" data-testid={`hear-${p.id}`} onClick={() => void model.hearProposal(p.id)}>▶ Hear</button>
                  <button className="btn small" onClick={() => model.proposals.showOnly(on ? null : p.id)}>{on ? 'Show original' : 'Show on score'}</button>
                  <button className="btn small primary" disabled={status !== 'fresh'} onClick={() => model.accept(p.id)}>Accept</button>
                  <span className="spacer" />
                  {status !== 'fresh' && <span className="muted">{status}</span>}
                  <button className="btn small" data-testid={`build-on-${p.id}`} title="Start your next question from this option" onClick={() => model.buildOn(p.id)}>Build on this</button>
                  <button className="btn small" onClick={() => model.reject(p.id)}>Reject</button>
                </div>
                <CheckSummary model={model} id={p.id} checks={p.checks} />
                {p.source === 'library' && <div className="muted lib-source" data-testid={`library-${p.id}`}>Built by the library's own engine, no AI model used</div>}
                {p.source === 'assistant' && <div className="muted" data-testid={`assistant-${p.id}`}>{model.chatLog.some((m) => m.kind === 'idea' && m.text === p.id) ? 'From your Claude' : 'Sent by your assistant'}{p.techniques.length === 0 ? ' (its own idea, not from the library)' : ''}</div>}
                {p.techniques.length === 0 && p.source !== 'library' && p.source !== 'assistant' && <div className="muted own-idea" data-testid={`own-${p.id}`}>Prof's own idea, not from the library</div>}
                {(p.techniques.length > 0 || (level === 'learn' && firstSentence(p.explanation) !== p.explanation)) && (
                  <details className="more" data-testid={`more-${p.id}`}>
                    <summary>About this idea</summary>
                    {level === 'learn' && firstSentence(p.explanation) !== p.explanation && <p className="why-rest">{p.explanation.slice(firstSentence(p.explanation).length).trim()}</p>}
                    {p.techniques.map((t) => {
                      const entry = TECHNIQUE_BY_ID.get(t.id);
                      return <span key={t.id} className="chip tech" data-testid={`tech-${t.id}`} title={`${entry?.name ?? t.id}${entry ? ` (${entry.status}: ${entry.status === 'draft' ? 'not yet reviewed by a music theorist' : 'reviewed'})` : ''}. ${t.applied}`}>{entry?.name ?? t.id}</span>;
                    })}
                    {level === 'learn' && p.techniques.map((t) => {
                      const entry = TECHNIQUE_BY_ID.get(t.id);
                      return entry ? <div key={t.id} className="muted lib-note" data-testid={`lib-${p.id}-${t.id}`}>From the library: <b>{entry.name}</b> ({entry.status === 'draft' ? 'draft, not yet reviewed' : entry.status}). {entry.summary}{entry.effect ? <> <i>Effect ({entry.effect.basis === 'draft' || entry.effect.basis === 'practice' ? 'not yet backed by listener evidence' : entry.effect.basis}):</i> {entry.effect.emotions.map((m) => m.emotion).join(', ')}. {entry.effect.reason}</> : null}</div> : null;
                    })}
                  </details>
                )}
              </div>
  );
}

/** How independent the parts are, in plain words with the Bach chorale figures beside them, and a button that asks Prof for more flow when the parts mostly move with the tune. */
function IndependenceBlock({ model }: { model: AppModel }) {
  const facts = model.independence;
  const lines = independenceNotes(facts);
  const plodding = facts.movesUnderHeldTune !== undefined && facts.movesUnderHeldTune < INDEPENDENCE_REFERENCE.bachMovesUnderHeldTune[0] / 2;
  const r = model.textureRange;
  return (
    <div className="independence" data-testid="independence">
      <div><b>How independent the parts are</b> <span className="muted">(bars {r.fromMeasure + 1}-{r.toMeasure + 1})</span></div>
      <ul className="texture-list">{lines.map((l) => <li key={l} data-testid="independence-line">{l}</li>)}</ul>
      <div className="muted">Bach chorales are one style: read these as a direction, not a target. Block chords are right for a hymn.</div>
      {plodding && <div className="row"><button className="btn small" data-testid="independence-ask" onClick={() => model.askForFlow()}>Ask Prof for more flow</button></div>}
    </div>
  );
}

function TextureSection({ model }: { model: AppModel }) {
  const [open, setOpen] = useState(false);
  const [map, setMap] = useState(false);
  const notes = model.textureNotes;
  const hidden = model.textureHiddenCount;
  const name = (id: string) => LIBRARY.find((t) => t.id === id)?.name ?? id;
  return (
    <div className="texture" data-testid="texture">
      <button className={`chip link ${notes.length ? 'info' : ''}`} data-testid="texture-summary" aria-expanded={open} onClick={() => setOpen(!open)}>
        {notes.length === 0 ? 'No texture notes' : `Texture: ${notes.length} note${notes.length === 1 ? '' : 's'}`} {open ? '▾' : '▸'}
      </button>
      {open && (
        <div className="texture-body">
          <p className="muted">Observations about rhythm and texture, not errors. Block chords are right for a chorale; mark a note "I meant this" and it stays quiet.</p>
          <IndependenceBlock model={model} />
          <label><input type="checkbox" data-testid="texture-map-toggle" checked={map} onChange={(e) => setMap(e.target.checked)} /> Show the rhythm map</label>
          {map && <RhythmMapView model={model} />}
          {notes.length === 0 && <p className="muted">Nothing to point out{hidden > 0 ? ` (${hidden} marked as intended)` : ''}.</p>}
          <ul className="texture-list">
            {notes.map((n) => (
              <li key={n.id} data-testid="texture-item">
                <div><b>Bars {n.fromBar + 1}{n.toBar > n.fromBar ? `-${n.toBar + 1}` : ''}.</b> {n.message}</div>
                <div className="muted">Ideas: {n.techniques.map(name).join('; ')}.</div>
                <div className="row">
                  <button className="btn small" data-testid="texture-show" onClick={() => model.focusTexture(n)}>Show where</button>
                  <button className="btn small" data-testid="texture-intended" onClick={() => model.markTextureIntended(n.id)}>I meant this</button>
                </div>
              </li>
            ))}
          </ul>
          {hidden > 0 && <button className="btn-link" data-testid="texture-restore" onClick={() => model.showAllTexture()}>Show the {hidden} marked as intended</button>}
        </div>
      )}
    </div>
  );
}

/** The engine reads the melody and offers a few contrasting styles with its reasons. The composer chooses; nothing is changed until a button is pressed. */
function StyleIdeasSection({ model }: { model: AppModel }) {
  const [open, setOpen] = useState(false);
  const ideas = model.styleIdeas;
  if (ideas.length === 0) return null;
  const name = (id: string) => LIBRARY.find((t) => t.id === id)?.name ?? id;
  return (
    <div className="style-ideas" data-testid="style-ideas">
      <button className="chip link info" data-testid="style-ideas-summary" aria-expanded={open} onClick={() => setOpen(!open)}>Style ideas for this melody {open ? '▾' : '▸'}</button>
      {open && (
        <ul className="texture-list">
          {ideas.map((s) => (
            <li key={s.name} data-testid="style-idea">
              <div><b>{s.name}</b></div>
              <div className="muted">Why: {s.why.join('; ') || 'a weak fit'}. Ideas: {s.techniques.map(name).join('; ')}.</div>
              <div className="row">
                <button className="btn small" data-testid="style-ask" onClick={() => model.askForStyle(s)}>Ask Prof for this</button>
                {s.styleId && <button className="btn small" data-testid="style-set" title="Sets the score's style, which changes which rules and techniques apply" onClick={() => model.setStyle(s.styleId!)}>Set the score's style</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** What the rules said about an idea: one line when all is well, the findings in words when not. */
function CheckSummary({ model, id, checks }: { model: AppModel; id: string; checks: RuleReport[] }) {
  if (checks.length === 0) return null;
  const bad = checks.filter((c) => c.status === 'error' || c.status === 'warning').length;
  const names = partNames(model);
  return (
    <details className="check-summary" open={bad > 0}>
      <summary className={checks.some((c) => c.status === 'error') ? 'error' : bad > 0 ? 'warning' : 'pass'}>
        {bad > 0 ? `${MARK.warning} ${bad} of ${checks.length} checks to look at` : `${MARK.pass} All ${checks.length} checks passed`}
      </summary>
      <ul className="checks" data-testid={`checks-${id}`} aria-label="Checks">
        {checks.map((c) => (
          <li key={c.rule} className={c.status} title={c.level !== undefined ? `Trust: ${CERTAINTY_LEVELS[c.level].name}${c.strength ? `. ${c.strength[0]!.toUpperCase()}${c.strength.slice(1)} in this style.` : ''}` : undefined}>
            {MARK[c.status]} {c.label}
            {c.messages.map((m) => <div key={m} className="muted">{plainLine(m, names)}</div>)}
          </li>
        ))}
      </ul>
    </details>
  );
}
