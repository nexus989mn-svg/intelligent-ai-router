// Cache Manager — cache em memória com TTL. Persistência opcional via nexus_cache.

interface Entry<T = unknown> {
  value: T;
  expiresAt: number | null;
}

const store = new Map<string, Entry>();

export function setCache<T>(key: string, value: T, ttlMs?: number) {
  store.set(key, {
    value,
    expiresAt: ttlMs ? Date.now() + ttlMs : null,
  });
}

export function getCache<T>(key: string): T | null {
  const e = store.get(key) as Entry<T> | undefined;
  if (!e) return null;
  if (e.expiresAt && e.expiresAt < Date.now()) {
    store.delete(key);
    return null;
  }
  return e.value;
}

export function deleteCache(key: string) {
  store.delete(key);
}

export function clearCache() {
  store.clear();
}
