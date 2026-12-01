'use strict';
const express = require('express');
const { safeNext } = require('../utils/text');
const { SUPPORTED } = require('../i18n');

function createPublicRouter({ controller, db, formLimiter, pageCache = (req, res, next) => next() }) {
  const router = express.Router();

  // Language switch (works even when the database is down)
  router.get('/lang/:lang', (req, res) => {
    if (SUPPORTED.includes(req.params.lang)) {
      res.cookie('lang', req.params.lang, {
        httpOnly: false, sameSite: 'lax', secure: req.secure, path: '/', maxAge: 365 * 24 * 60 * 60 * 1000,
      });
    }
    res.redirect(303, safeNext(req.query.next) || '/');
  });

  router.get('/privacy', controller.privacy);
  router.get('/contact', controller.contact);

  router.get('/', db, pageCache, controller.home);
  router.get('/tuitions', db, pageCache, controller.list);
  router.get('/tuitions/create', (req, res) => res.redirect(301, '/request')); // old link
  router.get('/tuitions/:code', db, pageCache, controller.details);

  router.get('/request', controller.requestForm);
  router.post('/request', db, formLimiter, controller.requestSubmit);
  router.get('/request/success', controller.requestSuccess);

  router.get('/apply', controller.tutorForm);
  router.post('/apply', db, formLimiter, controller.tutorSubmit);
  router.get('/apply/success', controller.tutorSuccess);

  return router;
}

module.exports = { createPublicRouter };

