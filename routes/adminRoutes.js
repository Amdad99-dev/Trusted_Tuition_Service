'use strict';
const express = require('express');

function createAdminRouter({ controller, guard, db, loginLimiter, extend }) {
  const router = express.Router();
  router.use(controller.english);

  router.get('/login', controller.loginForm);
  router.post('/login', loginLimiter, controller.login);

  // Everything below needs the owner to be signed in.
  router.use(guard);
  router.post('/logout', controller.logout);
  router.get('/', db, controller.dashboard);
  router.get('/poster', db, controller.posterPage);
  router.get('/tuitions/:code', db, controller.tuition);
  router.post('/tuitions/:code/status', db, controller.setTuitionStatus);
  router.post('/tuitions/:code/delete', db, controller.deleteTuition);
  router.post('/applications/:id/status', db, controller.setApplicationStatus);
  router.post('/applications/:id/accept', db, controller.acceptApplication);
  router.post('/applications/:id/delete', db, controller.deleteApplication);
  if (typeof extend === 'function') extend(router); // more owner pages (edit forms, reviews, suggestions): see routes/reviewRoutes.js
  return router;
}

module.exports = { createAdminRouter };
