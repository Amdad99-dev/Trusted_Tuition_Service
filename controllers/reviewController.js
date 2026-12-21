'use strict';
/**
 * Public ratings & reviews, the expiring rating-invite page, the suggestion form,
 * and the owner's moderation pages for both.
 */
const { validateReview, validateSuggestion, validateFacebookReview } = require('../utils/reviewValidation');
const { buildQuery } = require('../utils/text');
const { siteBase } = require('../utils/facebookPost');
const { newLinkRequestLink, hotlineText } = require('../utils/ratingMessages');

const oneOf = (v, allowed) => (typeof v === 'string' && allowed.includes(v) ? v : '');
const parsePage = (raw) => { const n = parseInt(raw, 10); return Number.isInteger(n) && n > 0 && n <= 100000 ? n : 1; };
const THANKS = ['1', 'verified'];

function createReviewController({ reviews, suggestions, ratings, facebookRating = null, config }) {
  const hotline = hotlineText(config.site.contactPhone);

  // ----------------------------------------------------------- reviews page
  async function renderReviews(req, res, { status = 200, values = {}, errors = {} } = {}) {
    const role = oneOf(req.query.role, ['guardian', 'teacher']);
    const [summary, list, fbRating] = await Promise.all([
      reviews.summary(), reviews.listPublic({ role, page: parsePage(req.query.page) }),
      facebookRating ? facebookRating.get().catch(() => null) : null,
    ]);
    return res.status(status).render('reviews/index', {
      summary, fbRating, websiteRatingAll: summary.native, active: summary[role || 'all'], role, ...list, values, errors,
      baseQuery: { role }, buildQuery, thanks: oneOf(req.query.thanks, THANKS), currentUrl: role ? `/reviews?role=${role}` : '/reviews',
    });
  }

  return {
    reviewsPage: (req, res) => renderReviews(req, res),

    async reviewSubmit(req, res) {
      const v = validateReview(req.body);
      if (v.isBot) return res.redirect(303, '/reviews?thanks=1');
      if (!v.ok) return renderReviews(req, res, { status: 422, values: v.values, errors: v.errors });
      // A visitor's review is never verified and never approved by itself: the owner approves it first.
      await reviews.create({ ...v.data, isVerified: false, source: 'public_form', isApproved: false });
      return res.redirect(303, '/reviews?thanks=1');
    },

    // ----------------------------------------------- one-time rating link
    async inviteGet(req, res) {
      res.set('Cache-Control', 'no-store');
      const { state, invite } = await reviews.getInvite(req.params.token);
      return renderInvite(req, res, { state, invite });
    },

    async invitePost(req, res) {
      res.set('Cache-Control', 'no-store');
      const { state, invite } = await reviews.getInvite(req.params.token);
      if (state !== 'ok') return renderInvite(req, res, { state, invite });
      const v = validateReview(req.body, { fixedRole: invite.role });
      if (v.isBot) return res.redirect(303, '/reviews?thanks=verified');
      if (!v.ok) return renderInvite(req, res, { state: 'ok', invite, status: 422, values: v.values, errors: v.errors });
      const result = await reviews.submitInvite(req.params.token, v.data);
      if (!result.ok) return renderInvite(req, res, { state: result.state, invite });
      return res.redirect(303, '/reviews?thanks=verified');
    },

    // ------------------------------------------------------- suggestions
    suggestForm(req, res) {
      res.render('suggestions/new', { values: {}, errors: {}, thanks: req.query.thanks === '1', currentUrl: '/suggest' });
    },

    async suggestSubmit(req, res) {
      const v = validateSuggestion(req.body);
      if (v.isBot) return res.redirect(303, '/suggest?thanks=1');
      if (!v.ok) return res.status(422).render('suggestions/new', { values: v.values, errors: v.errors, thanks: false, currentUrl: '/suggest' });
      await suggestions.create(v.data);
      return res.redirect(303, '/suggest?thanks=1');
    },

    // ---------------------------------------------------- admin: reviews
    async adminReviews(req, res) {
      const status = oneOf(req.query.status, ['pending', 'approved']);
      const list = await reviews.adminList({ status, page: parsePage(req.query.page) });
      res.render('admin/reviews', { ...list, status, baseQuery: { status }, buildQuery, flash: flashOf(req.query.ok), noindex: true });
    },

    async reviewApproval(req, res, next) {
      const approved = req.body && req.body.approved === '1';
      const updated = await reviews.setApproved(req.params.id, approved);
      if (!updated) return next();
      return res.redirect(303, `/admin/reviews?ok=${approved ? 'review-approved' : 'review-hidden'}`);
    },

    /** Owner copies a review given on our Facebook page: it goes live at once, with Facebook's name and text. */
    async importFacebook(req, res) {
      const v = validateFacebookReview(req.body);
      if (!v.ok) return res.redirect(303, '/admin/reviews?ok=fb-invalid');
      await reviews.create({ ...v.data, isVerified: false, source: 'facebook', isApproved: true });
      return res.redirect(303, '/admin/reviews?ok=fb-added');
    },

    async reviewDelete(req, res, next) {
      const removed = await reviews.remove(req.params.id);
      if (!removed) return next();
      return res.redirect(303, '/admin/reviews?ok=review-deleted');
    },

    // ------------------------------------------------ admin: suggestions
    async adminSuggestions(req, res) {
      const status = oneOf(req.query.status, suggestionsStatuses());
      const [list, counts] = await Promise.all([suggestions.adminList({ status, page: parsePage(req.query.page) }), suggestions.countByStatus()]);
      res.render('admin/suggestions', { ...list, counts, status, baseQuery: { status }, buildQuery, flash: flashOf(req.query.ok), noindex: true });
    },

    async suggestionStatus(req, res, next) {
      const updated = await suggestions.setStatus(req.params.id, req.body && req.body.status);
      if (!updated) return next();
      return res.redirect(303, `/admin/suggestions${req.body.back ? `?status=${oneOf(req.body.back, suggestionsStatuses())}&` : '?'}ok=suggestion-updated`);
    },

    async suggestionDelete(req, res, next) {
      const removed = await suggestions.remove(req.params.id);
      if (!removed) return next();
      return res.redirect(303, '/admin/suggestions?ok=suggestion-deleted');
    },

    // --------------------------------- admin: (re)create the rating links
    async newRatingLinks(req, res, next) {
      const code = /^\d{1,9}$/.test(String(req.params.code)) ? Number(req.params.code) : null;
      if (!code) return next();
      const r = await ratings.issue(code, { base: siteBase(config.appBaseUrl || config.site.url, req), regenerate: true });
      return res.redirect(303, `/admin/tuitions/${code}?ok=${r.ok ? 'links-new' : 'links-fail'}#ratings`);
    },
  };

  function suggestionsStatuses() { return ['unread', 'read', 'resolved']; }

  function renderInvite(req, res, { state, invite, status, values = {}, errors = {} }) {
    const code = invite ? invite.tuitionCode : null;
    const http = status || (state === 'invalid' ? 404 : 200);
    return res.status(http).render('reviews/invite', {
      state, invite, values, errors, hotline, token: req.params.token, noindex: true, currentUrl: '/reviews',
      requestHref: code ? newLinkRequestLink(config.site.contactPhone, code) : '',
    });
  }
}

const ADMIN_FLASH = {
  'review-approved': 'Review approved: it is now public.',
  'review-hidden': 'Review hidden from the public.',
  'review-deleted': 'Review deleted.',
  'fb-added': 'Facebook review added to the website.',
  'fb-invalid': 'Could not add it: please fill in the name and choose 1 to 5 stars.',
  'suggestion-updated': 'Suggestion updated.',
  'suggestion-deleted': 'Suggestion deleted.',
};
const flashOf = (q) => (typeof q === 'string' && ADMIN_FLASH[q] ? ADMIN_FLASH[q] : '');

module.exports = { createReviewController };
