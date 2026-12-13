import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createTtlCache } from '../src/utils/ttlCache.js';

describe('createTtlCache', () => {
  it('stores and retrieves values before TTL expiration', () => {
    const cache = createTtlCache({ ttlMs: 5000, maxEntries: 3 });
    cache.set('a', { ok: true });
    assert.deepEqual(cache.get('a'), { ok: true });
    assert.equal(cache.get('missing'), undefined);
  });

  it('expires entries after ttlMs', async () => {
    const cache = createTtlCache({ ttlMs: 20, maxEntries: 3 });
    cache.set('short', 123);
    assert.equal(cache.get('short'), 123);
    await new Promise((resolve) => setTimeout(resolve, 35));
    assert.equal(cache.get('short'), undefined);
  });

  it('evicts the oldest entry when maxEntries is exceeded', () => {
    const cache = createTtlCache({ ttlMs: 5000, maxEntries: 2 });
    cache.set('k1', 1);
    cache.set('k2', 2);
    cache.set('k3', 3);

    assert.equal(cache.get('k1'), undefined);
    assert.equal(cache.get('k2'), 2);
    assert.equal(cache.get('k3'), 3);
  });
});
