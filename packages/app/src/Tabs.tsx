import type { AppModel } from './model';

/** One tab per open score. A source is locked: it is there to read, play and copy from. Shown only when more than one score is open. */
export function Tabs({ model }: { model: AppModel }) {
  if (model.tabs.length < 2) return null;
  return (
    <div className="tabs" role="tablist" aria-label="Open scores" data-testid="tabs">
      {model.tabs.map((t, i) => {
        const active = i === model.activeTab;
        const title = t.doc.score.title || 'Untitled';
        return (
          <div key={i} className={`tab${active ? ' active' : ''}${t.role === 'source' ? ' source' : ''}`} role="tab" aria-selected={active} data-testid={`tab-${i}`}>
            <button className="tab-name" onClick={() => model.switchTab(i)} title={t.role === 'source' ? 'A locked source: read, play and copy from it' : 'A score you can edit'}>
              {t.role === 'source' && <span aria-hidden="true">🔒 </span>}{title}
            </button>
            <button className="tab-role" data-testid={`tab-role-${i}`} title={t.role === 'source' ? 'Unlock so this score can be edited' : 'Lock as a source so it cannot be changed by mistake'} onClick={() => model.setTabRole(i, t.role === 'source' ? 'target' : 'source')}>
              {t.role === 'source' ? 'Source' : 'Editable'}
            </button>
            <button className="tab-close" data-testid={`tab-close-${i}`} aria-label={`Close ${title}`} onClick={() => model.closeTab(i)}>×</button>
          </div>
        );
      })}
    </div>
  );
}
