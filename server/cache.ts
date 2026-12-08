interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export interface BoundedCache<T> {
  get: (key: string) => T | undefined;
  set: (key: string, value: T) => void;
  readonly size: number;
}

interface CacheOptions {
  ttlMs: number;
  maxEntries: number;
  now?: () => number;
}

/**
 * Bounded in-memory cache with TTL expiry and least-recently-used eviction. A `Map` preserves
 * insertion order, so re-inserting on read keeps the LRU entry first; all operations are O(1).
 */
export function createCache<T>({
  ttlMs,
  maxEntries,
  now = Date.now,
}: CacheOptions): BoundedCache<T> {
  const store = new Map<string, CacheEntry<T>>();

  return {
    get(key) {
      const entry = store.get(key);
      if (!entry) return undefined;
      store.delete(key);
      if (now() >= entry.expiresAt) return undefined;
      store.set(key, entry);
      return entry.value;
    },
    set(key, value) {
      store.delete(key);
      store.set(key, { value, expiresAt: now() + ttlMs });
      while (store.size > maxEntries) {
        const oldest = store.keys().next().value as string;
        store.delete(oldest);
      }
    },
    get size() {
      return store.size;
    },
  };
}
