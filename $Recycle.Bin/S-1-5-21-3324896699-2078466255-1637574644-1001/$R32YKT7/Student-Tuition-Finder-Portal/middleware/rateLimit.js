'use strict';
/** Simple in-memory rate limiter (per IP). Good enough for one server instance. */
function createRateLimiter({ windowMs, max, keyPrefix = 'rl', onLimit }) {
  const hits = new Map();
  const MAX_KEYS = 20000;

  const sweep = () => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
  };
  const timer = setInterval(sweep, Math.min(windowMs, 60000));
  timer.unref();

  function limiter(req, res, next) {
    const now = Date.now();
    const key = `${keyPrefix}:${req.ip}`;
    let entry = hits.get(key);
    if (!entry || entry.reset <= now) {
      if (hits.size >= MAX_KEYS) { sweep(); if (hits.size >= MAX_KEYS) hits.clear(); }
      entry = { count: 0, reset: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((entry.reset - now) / 1000))));
      return onLimit ? onLimit(req, res, next) : res.status(429).send('Too many requests');
    }
    return next();
  }
  limiter.reset = () => hits.clear();
  return limiter;
}

module.exports = { createRateLimiter };
