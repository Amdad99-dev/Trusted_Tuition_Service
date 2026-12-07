'use strict';
const express = require('express');
const { safeNext } = require('../utils/text');
const { SUPPORTED } = require('../i18n');
const { INSTITUTIONS } = require('../utils/institutions'); // ১. এখানে institutions ইমপোর্ট করা হলো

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

  // ২. রিকোয়েস্ট ফর্মে institutions অবজেক্ট পাস করার ব্যবস্থা
  router.get('/request', (req, res, next) => {
    req.institutions = INSTITUTIONS;
    return controller.requestForm(req, res, next);
  });
  router.post('/request', db, formLimiter, controller.requestSubmit);
  router.get('/request/success', controller.requestSuccess);

  // ৩. টিউটর এপ্লাই ফর্মে institutions অবজেক্ট পাস করার ব্যবস্থা
  router.get('/apply', (req, res, next) => {
    req.institutions = INSTITUTIONS;
    return controller.tutorForm(req, res, next);
  });
  router.post('/apply', db, formLimiter, controller.tutorSubmit);
  router.get('/apply/success', controller.tutorSuccess);

  return router;
}

module.exports = { createPublicRouter };
