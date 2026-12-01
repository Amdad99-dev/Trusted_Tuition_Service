'use strict';
const { createCsrfToken, isValidCsrfToken, safeEqual } = require('../utils/tokens');

const CSRF_COOKIE = 'tf_csrf';

/** Double-submit CSRF protection for every POST (forms carry a hidden `_csrf` field). */
function csrfMiddleware(config) {
  return function csrf(req, res, next) {
    let token = req.cookies && req.cookies[CSRF_COOKIE];
    let fresh = false;
    if (!isValidCsrfToken(config.sessionSecret, token)) {
      token = createCsrfToken(config.sessionSecret);
      fresh = true;
      res.cookie(CSRF_COOKIE, token, {
        httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/', maxAge: 7 * 24 * 60 * 60 * 1000,
      });
    }
    res.locals.csrfToken = token;

    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const sent = req.body && req.body._csrf;
      if (fresh || typeof sent !== 'string' || !safeEqual(sent, token)) {
        const e = new Error('Invalid CSRF token');
        e.status = 403;
        return next(e);
      }
    }
    return next();
  };
}

module.exports = { csrfMiddleware, CSRF_COOKIE };
