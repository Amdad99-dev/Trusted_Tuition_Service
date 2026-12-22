'use strict';
const path = require('path');
const express = require('express');

const { cookieMiddleware } = require('./middleware/cookies');
const { securityHeaders } = require('./middleware/security');
const { createRateLimiter } = require('./middleware/rateLimit');
const { csrfMiddleware } = require('./middleware/csrf');
const { compressResponses, staticGzip } = require('./middleware/compress');
const { loadShed } = require('./middleware/loadShed');
const { createPageCache } = require('./middleware/pageCache');
const { languageMiddleware } = require('./middleware/lang');
const { requireAdmin } = require('./middleware/adminAuth');
const { renderError, createNotFound, createErrorHandler, requireDb } = require('./middleware/errors');
const { silentNotifier } = require('./services/notifier');
const { createPublicController } = require('./controllers/publicController');
const { createAdminController } = require('./controllers/adminController');
const { createPublicRouter } = require('./routes/publicRoutes');
const { createAdminRouter } = require('./routes/adminRoutes');
const { createReviewController } = require('./controllers/reviewController');
const { createEditController } = require('./controllers/editController');
const { createReviewRouter, mountAdminExtras } = require('./routes/reviewRoutes');
const { createRatingInvites } = require('./services/ratingInvites');
const { createLedgerController } = require('./controllers/ledgerController');
const { createLedgerSync } = require('./services/ledgerService');
const { createWhatsAppCloud } = require('./services/whatsappCloud');
const { createFacebookRating } = require('./services/facebookRating');
const logger = require('./logger');

/**
 * Builds the Express app. `services`, `isDbReady` and `notifier` can be replaced in tests,
 * so the whole website can be tested without a real database or real SMS gateways.
 */
function createApp({ config, services, isDbReady, notifier = silentNotifier, whatsappCloud = createWhatsAppCloud({ config }), facebookRating = createFacebookRating({ config }) }) {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, 'views'));

  const publicDir = path.join(__dirname, 'public');
  const staticSeconds = config.isProd ? 7 * 24 * 60 * 60 : 0;
  app.use(securityHeaders);
  app.use(staticGzip(publicDir, { maxAge: staticSeconds })); // CSS/JS/SVG: compressed once, served from memory
  app.use(express.static(publicDir, { maxAge: staticSeconds * 1000, index: false })); // images etc.

  // Health check for hosting services (always 200, even if the database is reconnecting).
  app.get('/healthz', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ status: 'ok', db: isDbReady() ? 'up' : 'down', uptime: Math.round(process.uptime()) });
  });

  // If far too many pages are being built at once, answer "please retry in a few seconds"
  // for the extra ones instead of letting the whole server collapse.
  app.use(loadShed({ maxInFlight: config.maxInFlight, onShed: (req, res) => renderError(req, res, 503, config) }));
  app.use(compressResponses);

  app.use(cookieMiddleware);
  app.use(languageMiddleware(config));
  app.use(express.urlencoded({ extended: false, limit: '20kb', parameterLimit: 50 }));
  app.use(csrfMiddleware(config));

  const tooMany = (req, res) => renderError(req, res, 429, config);
  const limiter = (opts, prefix) => createRateLimiter({ ...opts, keyPrefix: prefix, onLimit: tooMany });
  app.use(limiter(config.limits.global, 'global'));
  const formLimiter = limiter(config.limits.forms, 'forms');
  const loginLimiter = limiter(config.limits.login, 'login');

  app.use((req, res, next) => {
    if (req.path.startsWith('/admin')) res.set('X-Robots-Tag', 'noindex, nofollow');
    next();
  });

  const db = requireDb(config, isDbReady);
  const publicController = createPublicController({ tuitions: services.tuitions, applications: services.applications, reviews: services.reviews, facebookRating, config, notifier });

  // Ratings & reviews, rating invites, suggestions, owner edit forms (all optional: the site runs without them)
  const ratings = services.reviews
    ? createRatingInvites({ reviews: services.reviews, tuitions: services.tuitions, applications: services.applications, config, whatsappCloud, log: logger })
    : null;
  const ledgerSync = services.ledger ? createLedgerSync({ ledger: services.ledger, tuitions: services.tuitions, applications: services.applications, log: logger }) : null;
  const ledgerController = services.ledger ? createLedgerController({ ledger: services.ledger, config }) : null;
  const adminController = createAdminController({
    config, tuitions: services.tuitions, applications: services.applications, notifier, ratings, reviews: services.reviews, suggestions: services.suggestions, facebookRating, ledgerSync,
  });
  const editController = createEditController({ config, tuitions: services.tuitions, applications: services.applications, reviews: services.reviews, facebookRating, notifier });
  const reviewController = services.reviews && services.suggestions
    ? createReviewController({ reviews: services.reviews, suggestions: services.suggestions, ratings, facebookRating, config })
    : null;

  app.use('/admin', createAdminRouter({
    controller: adminController, guard: requireAdmin(config), db, loginLimiter,
    extend: (router) => mountAdminExtras(router, { reviewController, editController, ledgerController, db }),
  }));
  if (reviewController) app.use('/', createReviewRouter({ controller: reviewController, db, formLimiter }));
  app.use('/', createPublicRouter({ controller: publicController, db, formLimiter, pageCache: createPageCache({ ttlMs: config.pageCacheMs }) }));

  app.use(createNotFound(config));
  app.use(createErrorHandler(config));
  return app;
}

module.exports = { createApp };
