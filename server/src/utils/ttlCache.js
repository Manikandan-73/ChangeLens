/**
 * Creates a small bounded in-memory Map cache with time-to-live (TTL) expiration.
 * Evicts the oldest entry when maxEntries is reached to keep memory predictable.
 */
export const createTtlCache = ({ ttlMs, maxEntries }) => {
  const store = new Map();

  const get = (key) => {
    const entry = store.get(key);
    if (!entry) return undefined;

    if (entry.expiresAt <= Date.now()) {
      store.delete(key);
      return undefined;
    }

    return entry.value;
  };

  const set = (key, value) => {
    if (store.has(key)) {
      store.delete(key);
    } else if (store.size >= maxEntries) {
      const oldestKey = store.keys().next().value;
      if (oldestKey !== undefined) {
        store.delete(oldestKey);
      }
    }

    store.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
    });
  };

  const del = (key) => {
    store.delete(key);
  };

  const clear = () => {
    store.clear();
  };

  return { get, set, delete: del, clear };
};
