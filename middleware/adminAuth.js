'use strict';
const { verifyAdminToken } = require('../utils/tokens');

const ADMIN_COOKIE = 'tf_admin';

const isAdmin = (req, config) =>
  config.adminEnabled && verifyAdminToken(config.sessionSecret, req.cookies && req.cookies[ADMIN_COOKIE]);

/** Blocks everything under /admin except login for anyone who is not the owner. */
function requireAdmin(config) {
  return function adminGuard(req, res, next) {
    res.set('Cache-Control', 'no-store'); // phone numbers must not stay in the browser cache
    res.set('X-Robots-Tag', 'noindex, nofollow');
    if (isAdmin(req, config)) {
      res.locals.isAdmin = true;
      return next();
    }
    const next_ = req.method === 'GET' ? `?next=${encodeURIComponent(req.originalUrl)}` : '';
    return res.redirect(303, `/admin/login${next_}`);
  };
}

module.exports = { ADMIN_COOKIE, isAdmin, requireAdmin };
