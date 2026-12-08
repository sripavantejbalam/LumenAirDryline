import { useCallback, useEffect, useState } from 'react';

export type PageId =
  'dispatch' | 'map' | 'roads' | 'swarm' | 'qa' | 'simulator' | 'analytics' | 'manifest';

export const PAGES: readonly {
  id: PageId;
  label: string;
  group: 'Operations' | 'Planning & Reports';
}[] = [
  { id: 'dispatch', label: 'Command Home', group: 'Operations' },
  { id: 'map', label: 'Tactical Map', group: 'Operations' },
  { id: 'roads', label: 'Road Network', group: 'Operations' },
  { id: 'swarm', label: 'Agent Pipeline', group: 'Operations' },
  { id: 'qa', label: 'Commander Q&A', group: 'Planning & Reports' },
  { id: 'simulator', label: 'Storm Simulator', group: 'Planning & Reports' },
  { id: 'analytics', label: 'Relay Analytics', group: 'Planning & Reports' },
  { id: 'manifest', label: 'Cargo & Kits', group: 'Planning & Reports' },
];

const HASH_MAP: Record<string, PageId> = {
  dispatch: 'dispatch',
  map: 'map',
  roads: 'roads',
  swarm: 'swarm',
  qa: 'qa',
  simulator: 'simulator',
  analytics: 'analytics',
  manifest: 'manifest',
  'mission-manifest': 'manifest',
};

function parseHash(hash: string): PageId {
  const clean = hash.replace(/^#\/?/, '').toLowerCase();
  return HASH_MAP[clean] ?? 'dispatch';
}

/** Hash-backed page navigation for the command center. */
export function usePageRoute(): { page: PageId; navigate: (next: PageId) => void } {
  const [page, setPage] = useState<PageId>(() =>
    typeof window !== 'undefined' ? parseHash(window.location.hash) : 'dispatch',
  );

  useEffect(() => {
    const onHash = () => setPage(parseHash(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = useCallback((next: PageId) => {
    setPage(next);
    if (typeof window !== 'undefined') {
      const target = `#/${next}`;
      if (window.location.hash !== target) window.location.hash = target;
    }
  }, []);

  return { page, navigate };
}
