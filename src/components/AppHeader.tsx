import { memo } from 'react';
import type { HealthResponse } from '../../shared/types';
import type { Theme } from '../hooks/useTheme';

interface AppHeaderProps {
  theme: Theme;
  onToggleTheme: () => void;
  health: HealthResponse | null;
}

/** Banner with product name, server mode and theme toggle. */
export const AppHeader = memo(function AppHeader({ theme, onToggleTheme, health }: AppHeaderProps) {
  const serverLabel = health
    ? `Server ${health.mode === 'live' ? 'Live AI' : 'Demo'} · v${health.version}`
    : 'Server status unknown';
  return (
    <header className="app-header">
      <div className="mx-auto flex max-w-[90rem] flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-3.5">
        <div className="flex items-center gap-3">
          <svg aria-hidden="true" width="34" height="34" viewBox="0 0 34 34" className="shrink-0">
            <circle cx="17" cy="17" r="15.5" fill="none" stroke="var(--ink)" strokeWidth="1.5" />
            <path
              d="M3 21c3.5-2.5 6.5-2.5 10 0s6.5 2.5 10 0 6.5-2.5 8 -1"
              fill="none"
              stroke="var(--water-ink)"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <path
              d="M14 8h6v4h4v6h-4v4h-6v-4h-4v-6h4z"
              fill="var(--hazard)"
              transform="translate(0 -1) scale(1)"
            />
          </svg>
          <div>
            <h1 className="wordmark">
              MedAir<span className="wordmark-amp">&amp;</span>RoadSync
            </h1>
            <p className="muted mt-1 text-[0.8rem] leading-none">
              Flood-response logistics: trucks, drones and medical kits in one plan
            </p>
          </div>
        </div>
        <nav aria-label="Utilities" className="flex flex-wrap items-center gap-2.5">
          <span className={`status-chip ${health ? 'tone-ok' : 'tone-warning'}`}>
            <span className="status-dot" aria-hidden="true" />
            <span style={{ color: 'var(--ink)' }}>{serverLabel}</span>
          </span>
          <a className="btn" href="#mission-manifest">
            Manifest
          </a>
          <button
            type="button"
            className="btn"
            onClick={onToggleTheme}
            aria-pressed={theme === 'light'}
          >
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14">
              <circle cx="7" cy="7" r="6" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <path d="M7 1a6 6 0 0 1 0 12z" fill="currentColor" />
            </svg>
            Light theme
          </button>
        </nav>
      </div>
    </header>
  );
});
