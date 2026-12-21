'use strict';
/**
 * Facebook's own page rating, shown NEXT TO the website rating (the two are never mixed).
 *
 * A website can only READ Facebook's rating, never write one: people give it on Facebook itself.
 * Two ways to show it (both optional, if neither is set the website simply shows no Facebook rating):
 *   1. Automatic: FACEBOOK_PAGE_ID + FACEBOOK_PAGE_ACCESS_TOKEN (Meta Graph API, read-only, server side only).
 *   2. By hand:   FACEBOOK_RATING_VALUE (1-5) + FACEBOOK_RATING_COUNT.
 * Facebook now shows "Recommend" instead of stars on many pages: then the API has no star rating and nothing is shown.
 * The answer is cached for 30 minutes, a failure for 5 minutes, so the Graph API is never hit per visitor.
 */
const defaultLog = require('../logger');

function createFacebookRating({ config, log = defaultLog, fetchImpl = globalThis.fetch, now = () => Date.now(), timeoutMs = 6000 }) {
  const g = config.facebookGraph || {};
  let cache = null; // { at, ttl, value }

  async function fromApi() {
    if (!g.enabled || typeof fetchImpl !== 'function') return null;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const url = `${g.apiUrl}/${encodeURIComponent(g.pageId)}?fields=overall_star_rating,rating_count&access_token=${encodeURIComponent(g.token)}`;
      const res = await fetchImpl(url, { signal: ctrl.signal });
      const raw = (await res.text()).slice(0, 4000);
      if (res.status < 200 || res.status >= 300) { log.warn(`facebook rating: HTTP ${res.status}`); return null; }
      const j = JSON.parse(raw);
      const average = Number(j.overall_star_rating);
      const count = Number(j.rating_count) || 0;
      return Number.isFinite(average) && average >= 1 && average <= 5 ? { average: Math.round(average * 10) / 10, count } : null;
    } catch (e) {
      log.warn(`facebook rating failed: ${e && e.name === 'AbortError' ? 'timeout' : 'error'}`); // never log the token
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  /** { average, count } or null. Never throws. */
  async function get() {
    const manual = config.site && config.site.facebookRating;
    if (manual) return manual;
    if (cache && now() - cache.at < cache.ttl) return cache.value;
    const value = await fromApi();
    cache = { at: now(), ttl: value ? 30 * 60 * 1000 : 5 * 60 * 1000, value };
    return value;
  }

  return { get };
}

const noFacebookRating = { async get() { return null; } };

module.exports = { createFacebookRating, noFacebookRating };
