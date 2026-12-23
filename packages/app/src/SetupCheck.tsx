import { useCallback, useEffect, useState } from 'react';
import { reportFor } from './checks';
import type { CheckResult, FixId } from './checks';
import { Modal } from './Dialogs';
import type { AppModel } from './model';

const MARK = { ok: '✓', warn: '!', fail: '✕' } as const;
const SAID = { ok: 'Working', warn: 'Needs a look', fail: 'Not working' } as const;

export function SetupCheckDialog({ model }: { model: AppModel }) {
  const [results, setResults] = useState<CheckResult[]>();
  const [sent, setSent] = useState('');
  const close = () => model.openDialog(null);
  const run = useCallback(() => {
    setResults(undefined);
    setSent('');
    void model.checkSetup().then(setResults);
  }, [model]);
  useEffect(run, [run]);
  const fix = async (id: FixId) => {
    await model.fixCheck(id);
    if (id === 'try-sound' || id === 'save-file') run();
  };
  const report = results && model.account ? reportFor(results, model.version_) : undefined;
  return (
    <Modal title="Check my setup" onClose={close} onOk={close} okLabel="Close">
      {!results ? <p className="muted">Checking…</p> : (
        <ul className="checkup" data-testid="checkup">
          {results.map((r) => (
            <li key={r.id} className={r.status} data-testid={`check-${r.id}`} data-status={r.status}>
              <span className="mark" role="img" aria-label={SAID[r.status]}>{MARK[r.status]}</span>
              <div><b>{r.title}</b><div>{r.message}</div></div>
              {r.fix && <button className="btn small" data-testid={`fix-${r.id}`} onClick={() => void fix(r.fix!.id)}>{r.fix.label}</button>}
            </li>
          ))}
        </ul>
      )}
      <div className="row">
        <button className="btn small" data-testid="check-again" onClick={run}>Check again</button>
      </div>
      {report && (
        <details data-testid="report">
          <summary>Tell us about a problem</summary>
          <p className="muted">This is all that is sent, with your address so we can reply. No music and no chat.</p>
          <pre className="summary">{report.checks.map((c) => `${c.id}: ${SAID[c.status]}`).join('\n')}{`\nversion: ${report.version}`}</pre>
          <button className="btn small" data-testid="report-send" disabled={sent === 'Sent. Thank you.'} onClick={() => void model.sendReport(report).then(setSent)}>Send</button>
          {sent && <p data-testid="report-sent">{sent}</p>}
        </details>
      )}
    </Modal>
  );
}
