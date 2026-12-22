'use strict';
const express = require('express');

/** Public pages: /reviews, /reviews/invite/:token and /suggest. */
function createReviewRouter({ controller, db, formLimiter }) {
  const router = express.Router();
  router.get('/reviews', db, controller.reviewsPage);
  router.post('/reviews', db, formLimiter, controller.reviewSubmit);
  router.get('/reviews/invite/:token', db, controller.inviteGet);
  router.post('/reviews/invite/:token', db, formLimiter, controller.invitePost);
  router.get('/suggest', controller.suggestForm);
  router.post('/suggest', db, formLimiter, controller.suggestSubmit);
  return router;
}

/** Owner pages, added to the admin router AFTER its login check (see routes/adminRoutes.js `extend`). */
function mountAdminExtras(router, { reviewController, editController, ledgerController, db }) {
  if (ledgerController) {
    router.get('/ledger', db, ledgerController.page);
    router.get('/ledger.csv', db, ledgerController.csv);
    router.post('/ledger/new', db, ledgerController.addRow);
    router.post('/ledger/teacher', db, ledgerController.saveTeacher);
    router.post('/ledger/:id/delete', db, ledgerController.removeRow);
    router.post('/ledger/:id', db, ledgerController.saveCell);
  }
  if (reviewController) {
    router.get('/reviews', db, reviewController.adminReviews);
    router.post('/reviews/import-facebook', db, reviewController.importFacebook);
    router.post('/reviews/:id/approval', db, reviewController.reviewApproval);
    router.post('/reviews/:id/delete', db, reviewController.reviewDelete);
    router.get('/suggestions', db, reviewController.adminSuggestions);
    router.post('/suggestions/:id/status', db, reviewController.suggestionStatus);
    router.post('/suggestions/:id/delete', db, reviewController.suggestionDelete);
    router.post('/tuitions/:code/rating-links', db, reviewController.newRatingLinks);
  }
  router.get('/tuitions/:code/edit', db, editController.tuitionForm);
  router.post('/tuitions/:code/edit', db, editController.tuitionSubmit);
  router.get('/applications/:id/edit', db, editController.applicationForm);
  router.post('/applications/:id/edit', db, editController.applicationSubmit);
}

module.exports = { createReviewRouter, mountAdminExtras };
