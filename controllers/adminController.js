'use strict';
const { ADMIN_COOKIE, isAdmin } = require('../middleware/adminAuth');
const { createAdminToken, safeEqual } = require('../utils/tokens');
const { safeNext, buildQuery } = require('../utils/text');
const { TUITION_STATUSES, APPLICATION_STATUSES, optionLabel } = require('../utils/options');
const { whatsappLink, telLink, formatBdMobile } = require('../utils/phone');
const { guardianMenu, tutorMenu } = require('../utils/messages');
const { tutorSelectedChatText, websiteRating } = require('../utils/ratingMessages');
const { institutionIndex } = require('../utils/pickLists');
const { buildPost, buildWhatsappPost, posterFields, siteBase } = require('../utils/facebookPost');
const { buildLocals } = require('../i18n');
const { silentNotifier } = require('../services/notifier');

const FLASH = {
  approved: 'Request approved and now visible to tutors.',
  rejected: 'Request rejected (hidden from the public).',
  filled: 'Marked as filled.',
  reopened: 'Request reopened.',
  pending: 'Moved back to pending.',
  deleted: 'Request deleted.',
  'app-updated': 'Application updated.',
  'app-deleted': 'Application deleted.',
  'accepted-sms': 'Tutor accepted. SMS sent with the tuition ID, location and guardian number.',
  'accepted-smsfail': 'Tutor marked as selected, but the SMS could NOT be sent (see the note on the tutor card). Please call the tutor yourself.',
  edited: 'Tuition request updated everywhere: database, website, poster and Telegram.',
  'app-edited': 'Tutor form updated.',
  'links-new': 'New rating links created. The old unused links no longer work.',
  'links-fail': 'Could not create the rating links. Please try again.',
  'accepted-nosms': 'Tutor marked as selected. SMS is not set up on this server, so use the tutor\'s WhatsApp button ("Send full guardian details") or call the tutor yourself.',
  logout: 'You have been signed out.',
};
const STATUS_FLASH = { open: 'approved', rejected: 'rejected', filled: 'filled', pending: 'pending' };

const parseCode = (raw) => (/^\d{1,9}$/.test(String(raw)) ? Number(raw) : null);
const parsePage = (raw) => { const n = parseInt(raw, 10); return Number.isInteger(n) && n > 0 && n <= 100000 ? n : 1; };
const flashOf = (q) => (typeof q === 'string' && FLASH[q] ? FLASH[q] : '');

/** `ratings` (optional): { issue(code, opts), panel(tuition, apps, opts) } from services/ratingInvites.js. `reviews` / `suggestions` only give the dashboard its counters. */
function createAdminController({ config, tuitions, applications, notifier = silentNotifier, ratings = null, reviews = null, suggestions = null, facebookRating = null, ledgerSync = null }) {
  const helpers = {
    whatsappLink, telLink, formatBdMobile, waGuardianMenu: guardianMenu, waTutorMenu: tutorMenu,
    tutorChatText: (name, code) => tutorSelectedChatText({ name, code, hotline: config.site.contactPhone }), // "Chat with Tutor" opener
  };
  const ratingBase = (req) => siteBase(config.appBaseUrl || config.site.url, req);
  const quiet = async (fn, fallback) => { try { return await fn(); } catch (e) { return fallback; } };

  return {
    // The admin panel is English-only, whatever language the visitor picked for the public site.
    english(req, res, next) {
      Object.assign(res.locals, buildLocals('en', config), { currentUrl: req.originalUrl, ...helpers });
      next();
    },

    loginForm(req, res) {
      if (isAdmin(req, config)) return res.redirect(303, '/admin');
      res.set('Cache-Control', 'no-store');
      return res.render('admin/login', {
        error: '', flash: flashOf(req.query.ok), next: safeNext(req.query.next, '/admin') || '', noindex: true,
      });
    },

    login(req, res) {
      const body = req.body || {};
      const nextUrl = safeNext(body.next, '/admin') || '/admin';
      // Always compare both values so timing never reveals which one was wrong.
      const userOk = safeEqual(typeof body.username === 'string' ? body.username : '', config.adminUser);
      const passOk = safeEqual(typeof body.password === 'string' ? body.password : '', config.adminPassword);

      if (!config.adminEnabled || !(userOk && passOk)) {
        res.set('Cache-Control', 'no-store');
        return res.status(401).render('admin/login', {
          error: config.adminEnabled ? 'Wrong username or password.' : 'Admin login is not configured on this server.',
          flash: '', next: nextUrl, noindex: true,
        });
      }
      res.cookie(ADMIN_COOKIE, createAdminToken(config.sessionSecret, config.adminSessionMs), {
        httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/', maxAge: config.adminSessionMs,
      });
      return res.redirect(303, nextUrl);
    },

    logout(req, res) {
      res.clearCookie(ADMIN_COOKIE, { httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/' });
      res.redirect(303, '/admin/login?ok=logout');
    },

    async dashboard(req, res) {
      const status = TUITION_STATUSES.includes(req.query.status) ? req.query.status : '';
      const q = typeof req.query.q === 'string' ? req.query.q.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
      const [counts, newApplications, list] = await Promise.all([
        tuitions.countByStatus(),
        applications.countNew(),
        tuitions.adminList({ status, q, page: parsePage(req.query.page) }),
      ]);
      const [pendingReviews, unreadSuggestions] = await Promise.all([
        reviews ? quiet(() => reviews.countPending(), 0) : 0,
        suggestions ? quiet(async () => (await suggestions.countByStatus()).unread, 0) : 0,
      ]);
      const stats = await applications.statsByTuition(list.items.map((t) => t._id));
      // Tutors who applied (only for requests that have some): used by the guardian's WhatsApp menu.
      const withTutors = list.items.filter((t) => stats[String(t._id)]).map((t) => t._id);
      const tutorsByTuition = await applications.listForTuitions(withTutors, 8);
      res.render('admin/dashboard', {
        counts, newApplications, pendingReviews, unreadSuggestions, ...list, stats, tutorsByTuition, status, q,
        baseQuery: { status, q }, buildQuery, flash: flashOf(req.query.ok), noindex: true,
      });
    },

    async tuition(req, res, next) {
      const code = parseCode(req.params.code);
      const tuition = code && (await tuitions.adminGetByCode(code));
      if (!tuition) return next();
      const apps = await applications.listForTuition(tuition._id);
      // rating links are shown only once the tuition is filled
      const ratingPanel = ratings && tuition.status === 'filled' ? await quiet(() => ratings.panel(tuition, apps, { base: ratingBase(req) }), null) : null;
      res.render('admin/tuition', { tuition, apps, ratingPanel, flash: flashOf(req.query.ok), noindex: true });
    },

    async setTuitionStatus(req, res, next) {
      const code = parseCode(req.params.code);
      const status = req.body && req.body.status;
      if (!code || !TUITION_STATUSES.includes(status)) return next();
      const updated = await tuitions.setStatus(code, status);
      if (!updated) return next();
      // "Fill up": the guardian and the selected tutor each get a one-time rating link (never blocks or breaks the status change)
      if (status === 'filled' && ratings) await ratings.issue(code, { base: ratingBase(req) });
      // ... and the tuition, the tutor's number and the guardian's number are added to the Ledger sheet by themselves
      if (status === 'filled' && ledgerSync) await ledgerSync.fill(code);
      const flash = status === 'open' && req.body.reopen ? 'reopened' : STATUS_FLASH[status];
      const back = safeNext(req.body.next, '/admin') || `/admin/tuitions/${code}`;
      const sep = back.includes('?') ? '&' : '?';
      return res.redirect(303, `${back}${sep}ok=${flash}`);
    },

    async deleteTuition(req, res, next) {
      const code = parseCode(req.params.code);
      if (!code) return next();
      const removed = await tuitions.remove(code);
      if (!removed) return next();
      return res.redirect(303, '/admin?ok=deleted');
    },

    async setApplicationStatus(req, res, next) {
      const status = req.body && req.body.status;
      if (!APPLICATION_STATUSES.includes(status)) return next();
      const updated = await applications.setStatus(req.params.id, status);
      if (!updated) return next();
      if (status === 'selected' && ledgerSync) await ledgerSync.fill(updated.tuitionCode); // a tutor picked after "filled" joins the Ledger row
      return res.redirect(303, `/admin/tuitions/${updated.tuitionCode}?ok=app-updated`);
    },

    /** Owner accepts a tutor: mark selected AND SMS the tutor the location + guardian number. */
    async acceptApplication(req, res, next) {
      const app = await applications.getById(req.params.id);
      if (!app) return next();
      const tuition = await tuitions.adminGetByCode(app.tuitionCode);
      if (!tuition) return next();
      const place = tuition.area === 'Other' && tuition.areaOther ? tuition.areaOther : optionLabel('areas', tuition.area, 'en');
      let result;
      try {
             result = await notifier.sendAcceptSms({
          phone: app.tutorPhone,
          code: tuition.code,
          guardianName: tuition.guardianName,
          guardianPhone: tuition.guardianPhone,
          location: [place, tuition.address, tuition.tutorDepartment ? `Dept: ${tuition.tutorDepartment}` : ''].filter(Boolean).join(', '),
        });

      } catch (e) {
        result = { ok: false, error: 'SMS error' };
      }
      await applications.setStatus(app._id, 'selected');
      if (ledgerSync) await ledgerSync.fill(app.tuitionCode);
      if (!result.skipped) await applications.recordSms(app._id, { kind: 'accepted', ok: result.ok, error: result.error });
      const flash = result.skipped ? 'accepted-nosms' : result.ok ? 'accepted-sms' : 'accepted-smsfail';
      return res.redirect(303, `/admin/tuitions/${tuition.code}?ok=${flash}`);
    },


    // Tuition poster maker: drawn in the browser, nothing is stored or sent.
    async posterPage(req, res, next) {
      res.set('Cache-Control', 'no-store');
      const schools = [];
      institutionIndex().forEach((x) => { schools.push(x.en); if (x.bn && x.bn !== x.en) schools.push(x.bn); });
      let prefill = null;
      if (req.query.code !== undefined) {                      // opened from a tuition: its details fill the poster and the post
        const code = parseCode(req.query.code);
        const tuition = code && (await tuitions.adminGetByCode(code));
        if (!tuition) return next();
        const site = config.site;
        prefill = {
          code: tuition.code,
          fields: posterFields(tuition),
          waPost: buildWhatsappPost(tuition, { siteUrl: siteBase(site.url, req), facebookUrl: site.facebookUrl }), // short caption for a WhatsApp group
          post: buildPost(tuition, { rating: await websiteRating(reviews, facebookRating), siteUrl: siteBase(site.url, req), whatsappGroupUrl: site.whatsappGroupUrl, facebookUrl: site.facebookUrl, hotline: site.contactPhone, mediaFeePercent: site.mediaFeePercent }),
        };
      }
      const siteHost = siteBase(config.site.url, req).replace(/^https?:\/\//, '');   // shown on the poster (SITE_URL, or the address you opened this page with)
      return res.render('admin/poster', { schools, prefill, siteHost });
    },

    async deleteApplication(req, res, next) {
      const removed = await applications.remove(req.params.id);
      if (!removed) return next();
      return res.redirect(303, `/admin/tuitions/${removed.tuitionCode}?ok=app-deleted`);
    },
  };
}

module.exports = { createAdminController };
