'use strict';
const { buildLocals } = require('../i18n');
const logger = require('../logger');

const KNOWN = [400, 403, 404, 413, 429, 500, 503];

/** Make sure templates have their helpers even if the error happened very early. */
function ensureLocals(req, res, config) {
  if (typeof res.locals.t !== 'function') {
    Object.assign(res.locals, buildLocals(config.defaultLang, config), { currentUrl: '/', currentPath: req.path });
  }
  if (!res.locals.csrfToken) res.locals.csrfToken = '';
}

function renderError(req, res, status, config) {
  ensureLocals(req, res, config);
  const key = KNOWN.includes(status) ? status : 500;
  res.status(status);
  res.set('Cache-Control', 'no-store');
  if (status === 503 && !res.getHeader('Retry-After')) res.set('Retry-After', '10'); // a shorter value set earlier (crowd protection) is kept
  return res.render('errors/error', {
    status,
    titleKey: `page.${key}.title`,
    textKey: `page.${key}.text`,
    pageTitle: res.locals.t(`page.${key}.title`),
    noindex: true,
  });
}

/** Never write phone numbers (8+ digits in a row) into logs. */
const scrub = (s) => String(s || '').replace(/[0-9০-৯+]{8,}/g, '********').slice(0, 400);

function createNotFound(config) {
  return (req, res) => renderError(req, res, 404, config);
}

function createErrorHandler(config) {
  // eslint-disable-next-line no-unused-vars
  return function errorHandler(err, req, res, next) {
    if (res.headersSent) return next(err);
    let status = Number(err && (err.status || err.statusCode)) || 500;
    if (err && err.type === 'entity.too.large') status = 413;
    if (err && (err.type === 'entity.parse.failed' || err.type === 'charset.unsupported' || err.type === 'encoding.unsupported')) status = 400;
    if (status < 400 || status > 599) status = 500;
    if (status >= 500) logger.error(`${req.method} ${req.path} -> ${status}: ${err && err.name}: ${scrub(err && err.message)}`);
    try {
      return renderError(req, res, status, config);
    } catch (renderErr) {
      logger.error('Could not render error page:', scrub(renderErr && renderErr.message));
      return res.status(status).type('text/plain').send('Something went wrong. Please try again.');
    }
  };
}

function requireDb(config, isDbReady) {
  return function dbGuard(req, res, next) {
    if (isDbReady()) return next();
    return renderError(req, res, 503, config);
  };
}

module.exports = { renderError, createNotFound, createErrorHandler, requireDb, scrub };
