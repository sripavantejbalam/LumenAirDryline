import { useEffect, useState } from 'react';
import type { HealthResponse } from '@lumenair/core/types';
import { getHealth } from '../../application/api';

/** Fetches server health once; `null` while loading or when unreachable. */
export function useHealth(): HealthResponse | null {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  useEffect(() => {
    let active = true;
    getHealth()
      .then((h) => active && setHealth(h))
      .catch(() => active && setHealth(null));
    return () => {
      active = false;
    };
  }, []);
  return health;
}
