'use strict';
const zlib = require('zlib');

/**
 * Re-uses the finished HTML of the busiest PUBLIC pages (home, list, tuition details) for a few seconds.
 *  - Only pages that contain NO form / token / personal data are cached (the routes are chosen in publicRoutes.js).
 *  - One entry per language + address, so Bangla and English visitors never see each other's page.
 *  - Only successful (200) GET pages are stored; errors and 404s never are.
 *  - Time to live is short (PAGE_CACHE_SECONDS, default 8) and the cache has a hard size limit.
 * With 1000 visitors in the same few seconds the server builds each page once instead of 1000 times.
 */
function createPageCache({ ttlMs = 8000, max = 300 } = {}) {
  const map = new Map();

  function middleware(req, res, next) {
    if (ttlMs <= 0 || req.method !== 'GET') return next();
    const key = `${res.locals.lang}|${req.originalUrl}`;
    const now = Date.now();
    const hit = map.get(key);

    if (hit && hit.exp > now) {
      res.set('Content-Type', hit.type);
      res.set('X-Page-Cache', 'HIT');
      res.vary('Accept-Encoding');
      if (/\bgzip\b/i.test(req.headers['accept-encoding'] || '')) {
        hit.gz = hit.gz || zlib.gzipSync(Buffer.from(hit.body), { level: 6 });
        res.set({ 'Content-Encoding': 'gzip', 'Content-Length': String(hit.gz.length) });
        return res.end(hit.gz);
      }
      res.set('Content-Length', String(Buffer.byteLength(hit.body)));
      return res.end(hit.body);
    }

    const send = res.send.bind(res);
    res.send = function capture(body) {
      if (res.statusCode === 200 && typeof body === 'string') {
        map.set(key, { body, type: String(res.getHeader('Content-Type') || 'text/html; charset=utf-8'), exp: now + ttlMs, gz: null });
        if (map.size > max) map.delete(map.keys().next().value);
      }
      return send(body);
    };
    return next();
  }
  middleware.clear = () => map.clear();
  middleware.size = () => map.size;
  return middleware;
}

module.exports = { createPageCache };
