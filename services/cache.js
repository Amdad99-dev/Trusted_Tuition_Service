'use strict';
/**
 * Tiny in-memory cache with "single flight": if 500 visitors ask for the same page data at the
 * same moment, the database is asked ONCE and everybody shares the answer.
 * Entries live a few seconds, and are cleared immediately whenever data is changed.
 */
function createCache({ ttlMs = 10000, max = 300 } = {}) {
  const map = new Map();
  return {
    memo(key, fn) {
      const now = Date.now();
      const hit = map.get(key);
      if (hit && hit.exp > now) return hit.promise;
      const entry = { promise: Promise.resolve().then(fn), exp: now + ttlMs };
      map.set(key, entry);
      if (map.size > max) map.delete(map.keys().next().value);
      entry.promise.catch(() => { if (map.get(key) === entry) map.delete(key); }); // never cache failures
      return entry.promise;
    },
    clear() { map.clear(); },
    get size() { return map.size; },
  };
}

module.exports = { createCache };
