import { useState } from 'react';
import type { AppModel, SettingsTab } from './model';
import { ChecksBody, SampleSettings } from './Dialogs';
import { useDialog } from './useDialog';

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

/** Where the link to Claude has got to, and the buttons to stop or look again. */
function ClaudeStatus({ model }: { model: AppModel }) {
  const a = model.assistant;
  const status = {
    watching: { text: 'Looking for a running Claude with the AllegroScore connector. Start a chat in Claude Code or Claude Desktop and this connects by itself.', cls: 'wait' },
    pending: { text: a.message, cls: 'wait' },
    linked: { text: 'Claude is connected. Type your request in the Claude chat: it can see the bars you have selected here, and its options appear in this panel as A, B, C for you to hear, accept or reject.', cls: 'ok' },
    waiting: { text: 'Now paste the message into a Claude chat. This turns green by itself when Claude picks it up.', cls: 'wait' },
    connecting: { text: 'Claude has picked it up. Connecting…', cls: 'wait' },
    failed: { text: a.message, cls: 'bad' },
    off: { text: model.claudePaused ? 'Not looking for Claude (you stopped it).' : 'Not connected.', cls: 'idle' },
  }[a.state];
  // the hosted site has nothing on this computer to look for
  if (model.hostedSite && !model.companion) {
    if (a.state === 'watching' || a.state === 'failed') status.text = a.message;
    if (a.state === 'pending') status.text = 'Not connected yet. Follow the three steps below once; this turns green by itself.';
  }

  return (
    <div className={`claude-card ${status.cls}`} data-testid="claude-card">
      <div data-testid="claude-status" role="status"><b>{a.state === 'linked' ? '✓ ' : ''}Your Claude:</b> {status.text}</div>
      <div className="row">
        {(a.state === 'off' || a.state === 'failed') && <button className="btn small" data-testid="claude-resume" onClick={() => model.resumeClaude()}>Look for Claude</button>}
        {(a.state === 'watching' || a.state === 'pending' || a.state === 'waiting' || a.state === 'linked') && <button className="btn small" data-testid="claude-stop" onClick={() => model.pauseClaude()}>{a.state === 'linked' ? 'Disconnect' : model.hostedSite ? 'Stop' : 'Stop looking'}</button>}
      </div>
    </div>
  );
}

/** On the hosted site: Claude is connected once, inside Claude, with the site's address. */
function HostedSetup({ model }: { model: AppModel }) {
  const address = `${location.origin}/mcp`;
  const linked = model.assistant.state === 'linked';
  const [copied, setCopied] = useState(false);
  if (model.companion) {
    return (
      <div className="assistant" data-testid="assistant">
        <p><b>Chat inside AllegroScore.</b> {model.assistant.canChat ? '✓ The helper is running: type to Claude in the Prof panel.' : 'This page is looking for the helper on this computer. If your browser asks to let this site reach your computer, press Allow.'}</p>
        {!model.assistant.canChat && (
          <ol className="steps">
            <li>Install <a href="https://nodejs.org" target="_blank" rel="noreferrer">Node.js</a> and Claude Code, and sign in to Claude Code.</li>
            <li><a href="/downloads/allegroscore-mcp.mjs" download data-testid="companion-download">Download the helper</a>.</li>
            <li>In a terminal, run this once: <code data-testid="companion-command">{`node ~/Downloads/allegroscore-mcp.mjs autostart --allow ${location.origin}`}</code></li>
          </ol>
        )}
        <p><button className="btn small" data-testid="companion-off" onClick={() => model.useCompanion(false)}>Go back to using Claude's own window</button></p>
      </div>
    );
  }
  return (
    <div className="assistant" data-testid="assistant">
      <ol className="steps">
        <li className={linked ? 'done' : ''}>
          {linked ? '✓ ' : ''}<b>Copy this address.</b>
          <div className="row">
            <code data-testid="connector-address">{address}</code>
            <button className="btn small primary" data-testid="connector-copy" onClick={() => void navigator.clipboard.writeText(address).then(() => setCopied(true), () => setCopied(false))}>{copied ? 'Copied' : 'Copy'}</button>
          </div>
        </li>
        <li className={linked ? 'done' : ''}>
          {linked ? '✓ ' : ''}<b>Add it to Claude.</b> Open <a href="https://claude.ai/customize/connectors" target="_blank" rel="noreferrer">Claude's connectors page</a>, press <b>+ Add</b>, then <b>Add custom connector</b>. Paste the address and press <b>Continue</b>, then <b>Add</b>. When asked, sign in and press <b>Allow</b>.
        </li>
        <li className={linked ? 'done' : ''}>
          {linked ? '✓ ' : ''}<b>Start a chat in Claude.</b> Say, for example: "Look at the bars I have selected in AllegroScore and make the alto more flowing." Keep AllegroScore open while you chat.
        </li>
      </ol>
      <details>
        <summary>It is not working</summary>
        <ul>
          <li>Claude says it cannot find AllegroScore: in the chat, press <b>+</b>, then <b>Connectors</b>, and switch AllegroScore on.</li>
          <li>Claude says AllegroScore is not open: keep this page open in one tab, signed in.</li>
          <li>Claude says it already has a connector with this address: it is added. Go to step 3.</li>
          <li>Free Claude accounts may have only one connector of their own.</li>
        </ul>
      </details>
      <details>
        <summary>Chat inside AllegroScore instead (for the technically minded)</summary>
        <p>A helper program on your computer lets you type to Claude in the Prof panel. Setting it up needs a terminal for now; an app you just double-click is planned.</p>
        <p><button className="btn small" data-testid="companion-on" onClick={() => model.useCompanion(true)}>Set up chat in AllegroScore</button></p>
      </details>
      <p><button className="btn small" data-testid="claude-forget" onClick={() => void model.forgetClaude()}>Remove Claude's access</button></p>
    </div>
  );
}

/** Connecting your own Claude, start to finish, with the app showing where you are: install the connector once, ask from the app, paste the message into Claude. */
function AssistantSection({ model }: { model: AppModel }) {
  // Anthropic's installable desktop extensions are for Mac and Windows: on Linux the terminal route is the one that works
  const [tool, setTool] = useState<'desktop' | 'code'>(/Linux/i.test(navigator.userAgent) && !/Android/i.test(navigator.userAgent) ? 'code' : 'desktop');
  const [code, setCode] = useState('');
  const a = model.assistant;
  const url = (name: string) => new URL(`downloads/${name}`, document.baseURI).href;
  // curl does not trust a home server's own certificate; that server answers http on the same port
  const fromHere = url('allegroscore-mcp.mjs').replace(/^https:(?=\/\/(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.))/, 'http:');
  const command = `curl -fsSL -o ~/allegroscore-mcp.mjs ${fromHere} && claude mcp add --scope user allegroscore -- node ~/allegroscore-mcp.mjs`;
  const helper = `curl -fsSL -o ~/allegroscore-mcp.mjs ${fromHere} && node ~/allegroscore-mcp.mjs autostart --allow ${window.location.origin}`;
  const linked = a.state === 'linked';
  const mark = (done: boolean) => (done ? '✓' : '•');
  return (
    <div className="assistant" data-testid="assistant">
        <div className="assistant-body">
          <div data-testid="chat-setup">
            <p><b>Chat inside AllegroScore.</b> {a.canChat ? '✓ The helper is running: type to Claude in the Prof panel.' : 'A small helper program on your computer lets you talk to Claude in the Prof panel, using the Claude you are signed in to. It needs Claude Code installed. Paste this into a terminal once; it then starts by itself when you log in.'}</p>
            {!a.canChat && <CopyLine text={helper} id="helper-command" />}
            {!a.canChat && <p className="muted">Claude is given AllegroScore's tools only: it cannot open your files or run commands. Once the helper is running, this page connects by itself.</p>}
          </div>
          <div data-testid="assistant-setup">
            <p><b>Or talk to it in Claude's own window.</b> No API key or extra account: it uses the Claude you are already signed in to, on this computer.</p>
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
                {model.profSource === 'claude' ? 'Done: Prof is using your Claude.' : 'Switch Prof over to your Claude (Advanced can switch it back):'}
                {model.profSource !== 'claude' && <div className="row"><button className="btn small primary" data-testid="setup-use-claude" onClick={() => model.setProfSource('claude')}>Use my Claude for Prof</button></div>}
              </li>
              <li data-testid="step-chat" className={linked ? 'done' : ''}>
                {mark(linked)} <b>Start a chat in Claude and talk about your score.</b>{' '}
                <span data-testid="step-chat-status">{linked ? 'Connected. Claude can now see your selection and send options here.' : a.state === 'waiting' ? 'Waiting for Claude to pick up the message…' : 'Open a new chat in Claude Code or Claude Desktop and say, for example: "Look at the bars I have selected in AllegroScore and make the alto more flowing." The first time, Claude asks you to confirm this app\'s address: answer yes. After that, this app connects by itself every time.'}</span>
              </li>
            </ol>
            {a.state === 'failed' && (
              <ul className="muted" data-testid="setup-help">
                <li>Did Claude say it has no AllegroScore tools? Step 1 is not done, or Claude needs restarting after installing the connector.</li>
                <li>Is AllegroScore open in your browser on the same computer as Claude?</li>
                <li>Still stuck? Use "Prefer a ready-made message?" below.</li>
              </ul>
            )}
            <p className="muted">The connector runs only on your computer, reads and writes only its one folder, and sends nothing over the internet.</p>
          </div>
          <details data-testid="assistant-manual">
            <summary>Prefer a ready-made message, or a code? (if the automatic link does not work)</summary>
            <p className="muted">Close Settings, press <b>Write a message to paste into Claude</b> in the Prof panel, type your request and press <b>Ask Claude</b>: the app writes a message for Claude and copies it. Paste it into a Claude chat and the link is made from it. Or, in Claude say <b>Link to AllegroScore</b> and paste the code it gives you here:</p>
            <div className="row">
              <input data-testid="assistant-code" value={code} placeholder="47321-ABCD2345" aria-label="Link code" onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && code.trim()) a.connect(code); }} />
              <button className="btn small primary" data-testid="assistant-connect" disabled={!code.trim() || a.state === 'connecting'} onClick={() => a.connect(code)}>Connect</button>
            </div>
          </details>
          {/* when your Claude is answering, the card at the top already says where the link has got to and can end it */}
          {model.profSource !== 'claude' && (
            <>
              <div className="row">
                {a.state !== 'off' && <button className="btn small" data-testid="assistant-disconnect" onClick={() => a.disconnect()}>Disconnect</button>}
              </div>
              <div className={a.state === 'failed' ? 'error' : 'muted'} data-testid="assistant-status" role="status">{a.message}</div>
            </>
          )}
        </div>
    </div>
  );
}

const TABS: [SettingsTab, string][] = [['assistant', 'Assistant'], ['checks', 'Style and checks'], ['sound', 'Sound'], ['appearance', 'Appearance'], ['advanced', 'Advanced']];

function SoundSettings({ model }: { model: AppModel }) {
  return (
    <>
      <h2>Sound</h2>
      <SampleSettings model={model} />
      <p className="muted">Volume of each part, room sound, metronome and count-in are in the <button className="btn-link" data-testid="settings-mixer" onClick={() => model.openDialog('mixer')}>Mixer</button>.</p>
      <label className="check"><input type="checkbox" checked={model.countInOn} onChange={(e) => model.setCountIn(e.target.checked)} /> Count one bar in before playing</label>
      <p className="muted">Volume and left/right for each part are in the Mixer, and are saved with the score.</p>
    </>
  );
}

function Appearance({ model }: { model: AppModel }) {
  return (
    <>
      <h2>Appearance</h2>
      {([['light', 'Light'], ['dark', 'Dark'], ['system', 'Same as this computer']] as const).map(([v, label]) => (
        <label key={v} className="check"><input type="radio" name="theme" data-testid={`settings-theme-${v}`} checked={model.theme === v} onChange={() => model.setTheme(v)} /> {label}</label>
      ))}
      <p className="muted">The music stays black on white.</p>
    </>
  );
}

/** For the demo, and for people running their own model service: not needed with your own Claude. */
function Advanced({ model }: { model: AppModel }) {
  return (
    <>
      <h2>Advanced</h2>
      <div role="group" aria-label="Who answers your requests" data-testid="prof-source">
        <div>Who answers your requests</div>
        <label className="check"><input type="radio" name="prof-source" data-testid="source-claude" checked={model.profSource === 'claude'} onChange={() => model.setProfSource('claude')} /> Your own Claude</label>
        <label className="check"><input type="radio" name="prof-source" data-testid="source-model" checked={model.profSource === 'model'} onChange={() => model.setProfSource('model')} /> A model service, or the built-in demo</label>
      </div>
      {model.profSource === 'model' && (
        <>
          <div className="row"><button className="btn small" data-testid="settings-model" onClick={() => model.openDialog('model')}>Model and key…</button><span className="muted">{model.modelSettings.kind === 'http' ? model.modelSettings.model : 'Built-in demo'}</span></div>
          {model.hasCarefulModel && (
            <div className="quality" data-testid="quality">
              <span className="muted">Effort</span>
              <span className="seg">
                {(['quick', 'auto', 'careful'] as const).map((q) => <button key={q} data-testid={`quality-${q}`} className={model.quality === q ? 'on' : ''} title={{ quick: 'Always the fast model', auto: 'Fast for easy requests, careful for hard ones, and careful if fast fails', careful: 'Always the careful model' }[q]} onClick={() => model.setQuality(q)}>{q[0]!.toUpperCase() + q.slice(1)}</button>)}
              </span>
            </div>
          )}
          <div className="quality">
            <span className="muted">Explanations</span>
            <span className="seg">
              <button className={model.level === 'learn' ? 'on' : ''} onClick={() => model.setLevel('learn')}>Learn</button>
              <button className={model.level === 'compose' ? 'on' : ''} onClick={() => model.setLevel('compose')}>Compose</button>
            </span>
          </div>
        </>
      )}
      <div className="quality" data-testid="ambition">
        <span className="muted">Ambition of ideas</span>
        <span className="seg">
          {(['conservative', 'balanced', 'adventurous'] as const).map((a) => <button key={a} data-testid={`ambition-${a}`} className={model.ambition === a ? 'on' : ''} title={{ conservative: 'Small, careful refinements that keep your material', balanced: 'A modest refinement plus at least one clearly different idea', adventurous: 'Bold options that rework rhythm, texture, harmony or structure' }[a]} onClick={() => model.setAmbition(a)}>{a[0]!.toUpperCase() + a.slice(1)}</button>)}
        </span>
      </div>
    </>
  );
}

/** Everything that is set once, away from the score. */
export function Settings({ model }: { model: AppModel }) {
  const tab = model.settingsTab;
  const close = () => model.openDialog(null);
  const ref = useDialog(close);
  return (
    <div className="modal-backdrop" onClick={close}>
      <div className="settings" role="dialog" aria-modal="true" tabIndex={-1} ref={ref} aria-label="Settings" data-testid="settings" onClick={(e) => e.stopPropagation()}>
        <nav aria-label="Settings sections">
          <b>Settings</b>
          {TABS.map(([id, label]) => <button key={id} data-testid={`settings-tab-${id}`} className={tab === id ? 'on' : ''} aria-current={tab === id} onClick={() => model.openSettings(id)}>{label}</button>)}
        </nav>
        <div className="pane">
          {tab === 'assistant' && <><h2>Your Claude</h2>{model.profSource === 'claude' && <ClaudeStatus model={model} />}{model.hostedSite ? <HostedSetup model={model} /> : <AssistantSection model={model} />}</>}
          {tab === 'checks' && <><h2>Style and checks</h2><ChecksBody model={model} /></>}
          {tab === 'sound' && <SoundSettings model={model} />}
          {tab === 'appearance' && <Appearance model={model} />}
          {tab === 'advanced' && <Advanced model={model} />}
          <div className="modal-actions"><button className="btn primary" data-testid="settings-close" onClick={close}>Done</button></div>
        </div>
      </div>
    </div>
  );
}

/** The first time the app is opened in this browser. */
export function Welcome({ model }: { model: AppModel }) {
  const [gone, setGone] = useState(false);
  if (gone || model.welcomed || model.dialog) return null;
  const done = (connect: boolean) => {
    setGone(true);
    model.setWelcomed();
    if (connect) model.openSettings('assistant');
  };
  return <WelcomeDialog done={done} />;
}

function WelcomeDialog({ done }: { done: (connect: boolean) => void }) {
  const ref = useDialog(() => done(false));
  return (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-modal="true" tabIndex={-1} ref={ref} aria-label="Welcome" data-testid="welcome">
        <h2>Welcome to AllegroScore</h2>
        <div className="modal-body">
          <div>Prof, your composing tutor, runs on your own Claude.</div>
          <ol>
            <li><b>Connect Claude</b> (once)</li>
            <li><b>Open a score</b>, or start one</li>
            <li><b>Select some bars</b> and say what you want</li>
          </ol>
        </div>
        <div className="modal-actions">
          <button className="btn" data-testid="welcome-skip" onClick={() => done(false)}>Skip for now</button>
          <button className="btn primary" data-testid="welcome-connect" onClick={() => done(true)}>Connect Claude</button>
        </div>
      </div>
    </div>
  );
}
