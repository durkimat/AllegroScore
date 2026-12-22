import { Properties } from './Properties';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { selectionEvents } from '@allegroscore/core';
import { CERTAINTY_LEVELS, INDEPENDENCE_REFERENCE, independenceNotes, styleAt, styleInfo } from '@allegroscore/core';
import { LIBRARY } from '@allegroscore/techniques';
import type { AppModel } from './model';
import { PassageSection } from './Passages';

const TECHNIQUE_BY_ID = new Map(LIBRARY.map((t) => [t.id, t]));
const MARK = { pass: '✓', info: 'ℹ', warning: '⚠', error: '✗' } as const;

const ACTIONS = ['Rework this', 'Harmonise', 'Fill empty bars', 'Explain', 'Check for problems', 'Give me options'];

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
    box.current?.focus();
    requestAnimationFrame(() => { const el = box.current; if (el) el.setSelectionRange(el.value.length, el.value.length); });
  }, [model.promptSeed.seq]);
  // The prompt box grows with what is typed (up to 40% of the window) and can also be dragged taller by its corner.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight + 2, window.innerHeight * 0.4)}px`;
  }, [text]);
  const { selection: sel, log, thinking, error, level } = model;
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
    setText('');
    void model.ask(t);
  };

  return (
    <aside className="prof" data-testid="prof">
      <div className="prof-head">
        <div className="avatar">P</div>
        <div className="who">
          <div className="name">Prof</div>
          <div className="sub"><button className="btn-link" data-testid="model-open" title="Choose the model behind Prof" onClick={() => model.openDialog('model')}>{model.modelSettings.kind === 'http' ? model.modelSettings.model : 'Demo'} ▾</button></div>
        </div>
        <span className="spacer" />
        <span className="seg">
          <button className={level === 'learn' ? 'on' : ''} onClick={() => model.setLevel('learn')}>Learn</button>
          <button className={level === 'compose' ? 'on' : ''} onClick={() => model.setLevel('compose')}>Compose</button>
        </span>
        {onClose && <button className="btn small close" onClick={onClose}>Close</button>}
      </div>

      <div className="prof-tabs" role="tablist">
        {(['prof', 'problems', 'properties'] as const).map((t) => (
          <button key={t} role="tab" data-testid={`prof-tab-${t}`} aria-selected={model.profTab === t} className={model.profTab === t ? 'on' : ''} onClick={() => model.setProfTab(t)}>
            {t === 'prof' ? 'Prof' : t === 'problems' ? 'Problems' : 'Properties'}{t === 'problems' && model.problemCount > 0 && <span className="count">{model.problemCount}</span>}
          </button>
        ))}
      </div>
      {model.profTab === 'problems' && <div className="prof-body"><ProblemsSection model={model} /></div>}
      {model.profTab === 'properties' && <div className="prof-body"><Properties model={model} /></div>}
      {model.profTab === 'prof' && <>
      <div className="source" data-testid="prof-source" role="group" aria-label="Who answers your requests">
        <span className="muted">Prof is using:</span>
        <span className="seg">
          <button data-testid="source-model" className={model.profSource === 'model' ? 'on' : ''} aria-pressed={model.profSource === 'model'} title="Prof asks the model service chosen under the name above" onClick={() => model.setProfSource('model')}>Model service</button>
          <button data-testid="source-claude" className={model.profSource === 'claude' ? 'on' : ''} aria-pressed={model.profSource === 'claude'} title="Your own Claude (Desktop or Code) does the work; nothing is sent to the model service" onClick={() => model.setProfSource('claude')}>Your Claude</button>
        </span>
        {model.profSource === 'claude' && <span className="muted" data-testid="source-note">Nothing is sent to the model service.</span>}
      </div>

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
        <div>
          <button className="chip link" data-testid="style-chip" title="Change the style or which theory checks are used" onClick={() => model.openDialog('checks')}>Style: {styleInfo(styleAt(model.doc.score, sel.fromMeasure, sel.staves).style)?.name} · Checks…</button>
        </div>
        {model.profSource === 'model' && model.hasCarefulModel && (
          <div className="quality" data-testid="quality">
            <span className="muted">Effort</span>
            <span className="seg">
              {(['quick', 'auto', 'careful'] as const).map((q) => <button key={q} data-testid={`quality-${q}`} className={model.quality === q ? 'on' : ''} title={{ quick: 'Always the fast model', auto: 'Fast for easy requests, careful for hard ones, and careful if fast fails', careful: 'Always the careful model' }[q]} onClick={() => model.setQuality(q)}>{q[0]!.toUpperCase() + q.slice(1)}</button>)}
            </span>
          </div>
        )}
        <div className="quality" data-testid="ambition">
          <span className="muted">Ambition</span>
          <span className="seg">
            {(['conservative', 'balanced', 'adventurous'] as const).map((a) => <button key={a} data-testid={`ambition-${a}`} className={model.ambition === a ? 'on' : ''} title={{ conservative: 'Small, careful refinements that keep your material', balanced: 'A modest refinement plus at least one clearly different idea', adventurous: 'Bold options that rework rhythm, texture, harmony or structure' }[a]} onClick={() => model.setAmbition(a)}>{a[0]!.toUpperCase() + a.slice(1)}</button>)}
          </span>
        </div>
        <TextureSection model={model} />
        <AssistantSection model={model} />
        <StyleIdeasSection model={model} />
        <PassageSection model={model} />
        <div className="actions">
          {ACTIONS.map((a) => (
            <button key={a} disabled={thinking || regions.length === 0} onClick={() => void model.ask(a)}>{a}</button>
          ))}
          {model.gradeTask && (
            <button data-testid="simplify-for-grade" disabled={thinking || regions.length === 0} title="Asks Prof to make the parts that are harder than their grade easier" onClick={() => void model.ask(model.gradeTask!)}>Simplify for grade</button>
          )}
        </div>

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
        {!thinking && error && <div className="bubble error">{error}</div>}
        {!thinking && !log && !error && <div className="bubble">Select a passage or empty bars on the score, then choose what you would like help with.</div>}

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
                I could not make <b>{r.title}</b> work: <ErrorSummary errors={r.errors} />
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

        {model.proposals.proposals.length > 0 && (
          <input className="reason" data-testid="decision-reason" value={model.pendingReason} placeholder="Why (optional, kept in the passage log)…" onChange={(e) => { model.pendingReason = e.target.value; model.touch(); }} />
        )}
        <div className="cards">
          {model.proposals.proposals.map((p) => {
            const on = model.proposals.isVisible(p.id);
            const status = model.proposals.status(p.id);
            return (
              <div key={p.id} className={`card slot-${p.slot} ${on ? 'on' : ''}`} data-testid={`card-${p.id}`}>
                <div className="top">
                  <span className="dot" />
                  <h4>{p.id}. {p.title}</h4>
                  <span className="spacer" />
                  {p.techniques.map((t) => {
                    const entry = TECHNIQUE_BY_ID.get(t.id);
                    return <span key={t.id} className="chip tech" data-testid={`tech-${t.id}`} title={`${entry?.name ?? t.id}${entry ? ` (${entry.status}: ${entry.status === 'draft' ? 'not yet reviewed by a music theorist' : 'reviewed'})` : ''}. ${t.applied}`}>{t.id}</span>;
                  })}
                </div>
                {level === 'learn' && <p className="why">{p.explanation}</p>}
                {p.source === 'library' && <div className="muted lib-source" data-testid={`library-${p.id}`}>Built by the library's own engine, no AI model used</div>}
                {p.source === 'assistant' && <div className="muted" data-testid={`assistant-${p.id}`}>Sent by your assistant{p.techniques.length === 0 ? ' (its own idea, not from the library)' : ''}</div>}
                {p.techniques.length === 0 && p.source !== 'library' && p.source !== 'assistant' && <div className="muted own-idea" data-testid={`own-${p.id}`}>Prof's own idea, not from the library</div>}
                {level === 'learn' && p.techniques.map((t) => {
                  const entry = TECHNIQUE_BY_ID.get(t.id);
                  return entry ? <div key={t.id} className="muted lib-note" data-testid={`lib-${p.id}-${t.id}`}>From the library: <b>{entry.name}</b> ({entry.status === 'draft' ? 'draft, not yet reviewed' : entry.status}). {entry.summary}{entry.effect ? <> <i>Effect ({entry.effect.basis === 'draft' || entry.effect.basis === 'practice' ? 'not yet backed by listener evidence' : entry.effect.basis}):</i> {entry.effect.emotions.map((m) => m.emotion).join(', ')}. {entry.effect.reason}</> : null}</div> : null;
                })}
                {p.checks.length > 0 && (
                  <ul className="checks" data-testid={`checks-${p.id}`} aria-label="Checks">
                    {p.checks.map((c) => (
                      <li key={c.rule} className={c.status} title={c.level !== undefined ? `Trust: ${CERTAINTY_LEVELS[c.level].name}${c.strength ? `. ${c.strength[0]!.toUpperCase()}${c.strength.slice(1)} in this style.` : ''}` : undefined}>
                        {MARK[c.status]} {c.label}
                        {c.messages.map((m) => <div key={m} className="muted">{m}</div>)}
                      </li>
                    ))}
                  </ul>
                )}
                <div className="row">
                  <button className="btn small" data-testid={`hear-${p.id}`} onClick={() => void model.hearProposal(p.id)}>▶ Hear</button>
                  <button className="btn small" onClick={() => model.proposals.showOnly(on ? null : p.id)}>{on ? 'Show original' : 'Show on score'}</button>
                  <span className="spacer" />
                  {status !== 'fresh' && <span className="muted">{status}</span>}
                  <button className="btn small" data-testid={`build-on-${p.id}`} title="Start your next question from this option" onClick={() => model.buildOn(p.id)}>Build on this</button>
                  <button className="btn small" onClick={() => model.reject(p.id)}>Reject</button>
                  <button className="btn small primary" disabled={status !== 'fresh'} onClick={() => model.accept(p.id)}>Accept</button>
                </div>
              </div>
            );
          })}
        </div>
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
      {model.profSource === 'claude' && <ClaudeCard model={model} />}
      {model.profSource === 'claude' && model.assistant.state === 'linked' && !writeHere && (
        <div className="muted write-here">Type your request in the Claude chat. <button className="btn-link" data-testid="claude-write-here" onClick={() => setWriteHere(true)}>Write a request here instead</button></div>
      )}
      {!(model.profSource === 'claude' && model.assistant.state === 'linked' && !writeHere) && <div className="compose">
        <textarea
          ref={box}
          rows={1}
          data-testid="prof-input"
          value={text}
          placeholder={model.profSource === 'claude' ? 'Tell Claude what you want for the selection… (Shift+Enter for a new line)' : 'Ask Prof about the selection… (Shift+Enter for a new line)'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <button className="btn primary" data-testid={model.profSource === 'claude' ? 'ask-claude' : 'ask-prof'} onClick={submit}>{model.profSource === 'claude' ? 'Ask Claude' : 'Ask'}</button>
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
            <button className="btn small primary" data-testid="problems-tidy" disabled={errors.length === 0} title="The rules engine moves the notes involved in errors a step or two where that helps, with no AI. You preview it and accept or reject." onClick={() => model.tidy()}>Tidy voice leading</button>
            <span className="muted">Free and instant. Warnings are left for you to decide.</span>
          </div>
          {notChecked.length > 0 && <ul className="problems-unchecked muted" data-testid="problems-unchecked">{notChecked.map((n) => <li key={n}>{n}</li>)}</ul>}
          {shown.length === 0 && <p className="muted">Nothing the rules object to{notes > 0 ? ` (${notes} note${notes === 1 ? '' : 's'} for information)` : ''}.</p>}
          <ul className="problem-list">
            {list.map((p, i) => {
              const key = `${p.code}|${p.measureNumber}|${p.message}`;
              const info = model.ruleInfo(p.code);
              return (
                <li key={`${key}|${i}`} className={p.severity}>
                  <button className="btn-link" data-testid="problem-item" title="Select where this is" onClick={() => model.focusProblem(p)}>{p.message}</button>{' '}
                  <button className="btn-link why" onClick={() => setWhy(why === key ? null : key)}>{why === key ? 'Hide' : 'Why?'}</button>
                  {why === key && info && <div className="muted" data-testid="problem-why"><b>{info.name}.</b> {info.summary} {info.description}</div>}
                </li>
              );
            })}
          </ul>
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
/** What Claude is doing, in plain words, with the message to paste and what to try when it does not connect. Shown under the request box while Prof is set to use the composer's own Claude. */
function ClaudeCard({ model }: { model: AppModel }) {
  const a = model.assistant;
  const m = model.claudeMessage;
  const [note, setNote] = useState('');
  useEffect(() => setNote(''), [m?.seq]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(m!.text); setNote('Copied.'); } catch { setNote('This address does not allow copying: select the message and copy it by hand.'); }
  };
  const status = {
    watching: { text: 'Looking for a running Claude with the AllegroScore connector. Start a chat in Claude Code or Claude Desktop and this connects by itself.', cls: 'wait' },
    pending: { text: a.message, cls: 'wait' },
    linked: { text: 'Claude is connected. Type your request in the Claude chat: it can see the bars you have selected here, and its options appear in this panel as A, B, C for you to hear, accept or reject.', cls: 'ok' },
    waiting: { text: 'Now paste the message into a Claude chat. This turns green by itself when Claude picks it up.', cls: 'wait' },
    connecting: { text: 'Claude has picked it up. Connecting…', cls: 'wait' },
    failed: { text: a.message, cls: 'bad' },
    off: { text: model.claudePaused ? 'Not looking for Claude (you stopped it).' : 'Not connected.', cls: 'idle' },
  }[a.state];
  return (
    <div className={`claude-card ${status.cls}`} data-testid="claude-card">
      <div data-testid="claude-status" role="status"><b>{a.state === 'linked' ? '✓ ' : ''}Your Claude:</b> {status.text}</div>
      {m && (
        <details open={!m.copied && a.state !== 'linked'}>
          <summary>The message for Claude {m.copied && a.state !== 'linked' ? '(already copied: paste it into Claude)' : ''}</summary>
          <div className="muted" data-testid="claude-copied">{m.copied ? 'It is already on your clipboard.' : 'Select it and copy it by hand (this address does not allow automatic copying).'} Paste it into a new Claude chat.</div>
          <pre className="claude-message" data-testid="claude-message">{m.text}</pre>
          <div className="row"><button className="btn small" data-testid="claude-copy" onClick={() => void copy()}>Copy again</button>{note && <span className="muted" role="status">{note}</span>}</div>
        </details>
      )}
      <div className="row">
        {a.state === 'failed' && <button className="btn small" data-testid="claude-help" onClick={() => model.setAssistantPanelOpen(true)}>Help me fix this</button>}
        {a.state !== 'linked' && <button className="btn-link" data-testid="claude-setup-open" onClick={() => model.setAssistantPanelOpen(true)}>First time? Show me how to set up</button>}
        {(a.state === 'off' || a.state === 'failed') && <button className="btn small" data-testid="claude-resume" onClick={() => model.resumeClaude()}>Look for Claude</button>}
        {(a.state === 'watching' || a.state === 'pending' || a.state === 'waiting' || a.state === 'linked') && <button className="btn small" data-testid="claude-stop" onClick={() => model.pauseClaude()}>{a.state === 'linked' ? 'Disconnect' : 'Stop looking'}</button>}
      </div>
    </div>
  );
}

/** A command or phrase to copy: always shown as text, and copied with one click where the browser allows it (it does not on a plain-http network address). */
function CopyLine({ text, id }: { text: string; id: string }) {
  const [note, setNote] = useState('');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setNote('Copied.');
    } catch {
      setNote('This address cannot use the clipboard: select the text and copy it.');
    }
  };
  return (
    <div className="copy-line">
      <code data-testid={`${id}-text`}>{text}</code>
      <button className="btn small" data-testid={`${id}-copy`} onClick={() => void copy()}>Copy</button>
      {note && <span className="muted" role="status">{note}</span>}
    </div>
  );
}

/** Connecting your own Claude, start to finish, with the app showing where you are: install the connector once, ask from the app, paste the message into Claude. */
function AssistantSection({ model }: { model: AppModel }) {
  const open = model.assistantPanelOpen;
  // Anthropic's installable desktop extensions are for Mac and Windows: on Linux the terminal route is the one that works
  const [tool, setTool] = useState<'desktop' | 'code'>(/Linux/i.test(navigator.userAgent) && !/Android/i.test(navigator.userAgent) ? 'code' : 'desktop');
  const [code, setCode] = useState('');
  const a = model.assistant;
  const url = (name: string) => new URL(`downloads/${name}`, document.baseURI).href;
  const command = `curl -fsSL -o ~/allegroscore-mcp.mjs ${url('allegroscore-mcp.mjs')} && claude mcp add allegroscore -- node ~/allegroscore-mcp.mjs`;
  const linked = a.state === 'linked';
  const mark = (done: boolean) => (done ? '✓' : '•');
  return (
    <div className="assistant" data-testid="assistant">
      <button className={`chip link ${linked ? 'info' : ''}`} data-testid="assistant-summary" aria-expanded={open} onClick={() => model.setAssistantPanelOpen(!open)}>
        {linked ? 'Claude connection: connected' : 'Claude connection'} {open ? '▾' : '▸'}
      </button>
      {open && (
        <div className="assistant-body">
          <div data-testid="assistant-setup">
            <p><b>Use your own Claude with AllegroScore.</b> No API key or extra account: it uses the Claude you are already signed in to, on this computer.</p>
            <ol className="setup-steps">
              <li data-testid="step-install">
                <b>Install the connector (once).</b> This lets Claude use AllegroScore's technique library and checks.
                <div className="row" role="tablist" aria-label="Which Claude">
                  <button className={`chip link ${tool === 'desktop' ? 'info' : ''}`} role="tab" aria-selected={tool === 'desktop'} data-testid="setup-desktop" onClick={() => setTool('desktop')}>Claude Desktop</button>
                  <button className={`chip link ${tool === 'code' ? 'info' : ''}`} role="tab" aria-selected={tool === 'code'} data-testid="setup-code" onClick={() => setTool('code')}>Claude Code</button>
                </div>
                {tool === 'desktop' ? (
                  <>
                    <div>Download it, then open the downloaded file on the computer where Claude Desktop is installed (double-click it) and press <b>Install</b>. It suggests a folder to share: the default is fine.</div>
                    <div className="row"><a className="btn small primary" data-testid="setup-download" href={url('allegroscore.mcpb')} download>Download the connector</a></div>
                  </>
                ) : (
                  <>
                    <div>Paste this into a terminal on the computer where Claude Code runs (run it again to update).</div>
                    <CopyLine text={command} id="setup-command" />
                  </>
                )}
              </li>
              <li data-testid="step-choose" className={model.profSource === 'claude' ? 'done' : ''}>
                {mark(model.profSource === 'claude')} <b>Tell the app to use your Claude.</b>{' '}
                {model.profSource === 'claude' ? 'Done: "Prof is using: Your Claude" is switched on at the top of this panel. You can switch back at any time.' : 'Switch Prof over to your Claude (you can switch back at any time):'}
                {model.profSource !== 'claude' && <div className="row"><button className="btn small primary" data-testid="setup-use-claude" onClick={() => model.setProfSource('claude')}>Use my Claude for Prof</button></div>}
              </li>
              <li data-testid="step-chat" className={linked ? 'done' : ''}>
                {mark(linked)} <b>Start a chat in Claude and talk about your score.</b>{' '}
                <span data-testid="step-chat-status">{linked ? 'Connected. Claude can now see your selection and send options here.' : a.state === 'pending' ? a.message : a.state === 'failed' ? a.message : a.state === 'waiting' ? 'Waiting for Claude to pick up the message…' : 'Open a new chat in Claude Code or Claude Desktop and say, for example: "Look at the bars I have selected in AllegroScore and make the alto more flowing." The first time, Claude asks you to confirm this app\'s address: answer yes. After that, this app connects by itself every time.'}</span>
              </li>
            </ol>
            {a.state === 'failed' && (
              <ul className="muted" data-testid="setup-help">
                <li>Did Claude say it has no AllegroScore tools? Step 1 is not done, or Claude needs restarting after installing the connector.</li>
                <li>Is AllegroScore open in your browser on the same computer as Claude?</li>
                <li>Still stuck? Use "Prefer a ready-made message?" below.</li>
              </ul>
            )}
            <p className="muted">The connector runs only on your computer, reads and writes only its one folder, and sends nothing over the internet. You can switch between Prof's model service and your Claude at any time with the switch at the top of this panel.</p>
          </div>
          <details data-testid="assistant-manual">
            <summary>Prefer a ready-made message, or a code? (if the automatic link does not work)</summary>
            <p className="muted">Type a request in the box at the bottom of this panel and press <b>Ask Claude</b>: the app writes a message for Claude and copies it. Paste it into a Claude chat and the link is made from it. Or, in Claude say <b>Link to AllegroScore</b> and paste the code it gives you here:</p>
            <div className="row">
              <input data-testid="assistant-code" value={code} placeholder="47321-ABCD2345" aria-label="Link code" onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && code.trim()) a.connect(code); }} />
              <button className="btn small primary" data-testid="assistant-connect" disabled={!code.trim() || a.state === 'connecting'} onClick={() => a.connect(code)}>Connect</button>
            </div>
          </details>
          <div className="row">
            {a.state !== 'off' && <button className="btn small" data-testid="assistant-disconnect" onClick={() => a.disconnect()}>Disconnect</button>}
          </div>
          <div className={a.state === 'failed' ? 'error' : 'muted'} data-testid="assistant-status" role="status">{a.message}</div>
        </div>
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
