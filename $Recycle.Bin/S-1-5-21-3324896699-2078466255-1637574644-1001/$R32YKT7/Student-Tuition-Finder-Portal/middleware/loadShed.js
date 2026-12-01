'use strict';
/**
 * Protects the server when a huge crowd arrives at once: instead of slowing down for everybody
 * until it collapses, requests beyond the limit get a friendly "busy, retry in a few seconds" page
 * (which the browser retries) while everyone already being served finishes normally.
 */
function loadShed({ maxInFlight, onShed }) {
  let inFlight = 0;
  const middleware = function shed(req, res, next) {
    if (inFlight >= maxInFlight) {
      res.set('Retry-After', '5');
      return onShed(req, res);
    }
    inFlight += 1;
    let done = false;
    const release = () => { if (!done) { done = true; inFlight -= 1; } };
    res.on('finish', release);
    res.on('close', release);
    return next();
  };
  middleware.inFlight = () => inFlight;
  return middleware;
}

module.exports = { loadShed };
