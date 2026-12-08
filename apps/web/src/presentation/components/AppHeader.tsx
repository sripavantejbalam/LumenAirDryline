import { memo } from 'react';
import type { HealthResponse } from '@lumenair/core/types';
import { PAGES, type PageId } from '../hooks/usePageRoute';
import type { Theme } from '../hooks/useTheme';

interface AppHeaderProps {
  theme: Theme;
  onToggleTheme: () => void;
  health: HealthResponse | null;
  page: PageId;
  onNavigate: (page: PageId) => void;
}

function serverStatus(health: HealthResponse | null): string {
  if (!health) return 'Server status unknown';
  const mode = health.mode === 'live' ? 'Live AI' : 'Demo';
  return `Server ${mode} · v${health.version}`;
}

const GROUPS = ['Operations', 'Planning & Reports'] as const;

/** Left sidebar navigation (collapses to top bar on mobile): brand, grouped page links, server status, theme. */
export const AppHeader = memo(function AppHeader({
  theme,
  onToggleTheme,
  health,
  page,
  onNavigate,
}: AppHeaderProps) {
  const serverLabel = serverStatus(health);
  return (
    <aside className="app-sidebar">
      <div className="brand-lockup">
        <span className="brand-badge" aria-hidden="true">
          LD
        </span>
        <div>
          <h1 className="wordmark">
            LumenAir <span className="wordmark-amp">Dryline</span>
          </h1>
          <p className="brand-sub">Flood Relief Ops</p>
        </div>
      </div>

      <nav aria-label="Pages" className="page-nav">
        {GROUPS.map((group) => (
          <div key={group} className="nav-group">
            <span className="nav-group-label">{group}</span>
            {PAGES.filter((item) => item.group === group).map((item) => (
              <button
                key={item.id}
                type="button"
                className={page === item.id ? 'nav-link is-active' : 'nav-link'}
                aria-current={page === item.id ? 'page' : undefined}
                onClick={() => onNavigate(item.id)}
              >
                <span className="nav-dot" aria-hidden="true" />
                {item.label}
              </button>
            ))}
          </div>
        ))}
      </nav>

      <nav aria-label="Utilities" className="util-nav">
        <span className={`status-chip ${health ? 'tone-ok' : 'tone-warning'}`}>
          <span className="status-dot" aria-hidden="true" />
          <span className="status-label">{serverLabel}</span>
        </span>
        <button
          type="button"
          className="btn btn-sm"
          onClick={onToggleTheme}
          aria-pressed={theme === 'light'}
        >
          {theme === 'light' ? 'Dark mode' : 'Light mode'}
        </button>
      </nav>
    </aside>
  );
});
