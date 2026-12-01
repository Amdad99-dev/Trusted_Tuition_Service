'use strict';
const { ADMIN_COOKIE, isAdmin } = require('../middleware/adminAuth');
const { createAdminToken, safeEqual } = require('../utils/tokens');
const { safeNext, buildQuery } = require('../utils/text');
const { TUITION_STATUSES, APPLICATION_STATUSES, optionLabel } = require('../utils/options');
const { whatsappLink, telLink, formatBdMobile } = require('../utils/phone');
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
  'accepted-nosms': 'Tutor marked as selected. SMS is not set up on this server, so please call the tutor yourself (see ALERTS.md to turn SMS on).',
  logout: 'You have been signed out.',
};
const STATUS_FLASH = { open: 'approved', rejected: 'rejected', filled: 'filled', pending: 'pending' };

const parseCode = (raw) => (/^\d{1,9}$/.test(String(raw)) ? Number(raw) : null);
const parsePage = (raw) => { const n = parseInt(raw, 10); return Number.isInteger(n) && n > 0 && n <= 100000 ? n : 1; };
const flashOf = (q) => (typeof q === 'string' && FLASH[q] ? FLASH[q] : '');

function createAdminController({ config, tuitions, applications, notifier = silentNotifier }) {
  const helpers = { whatsappLink, telLink, formatBdMobile };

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
      const stats = await applications.statsByTuition(list.items.map((t) => t._id));
      res.render('admin/dashboard', {
        counts, newApplications, ...list, stats, status, q,
        baseQuery: { status, q }, buildQuery, flash: flashOf(req.query.ok), noindex: true,
      });
    },

 async tuition(req, res, next) {
      const code = parseCode(req.params.code);
      const tuition = code && (await tuitions.adminGetByCode(code));
      if (!tuition) return next();
      
      const rawApps = await applications.listForTuition(tuition._id);
      const apps = rawApps.map(a => (typeof a.toObject === 'function' ? a.toObject() : (typeof a.lean === 'function' ? a.lean() : a)));

      const place = tuition.area === 'Other' && tuition.areaOther ? tuition.areaOther : optionLabel('areas', tuition.area, 'en');
      const locStr = [place, tuition.address].filter(Boolean).join(', ');

      // অভিভাবকের ফোন নম্বর ফরম্যাট করা
      const cleanGPh = tuition.guardianPhone ? String(tuition.guardianPhone).replace(/\D/g, '') : '';
      const fmtGPh = cleanGPh.startsWith('88') ? cleanGPh : '88' + cleanGPh;

      const formattedApps = apps.map(a => {
        const cleanPh = a.tutorPhone ? String(a.tutorPhone).replace(/\D/g, '') : '';
        const fmtPh = cleanPh.startsWith('88') ? cleanPh : '88' + cleanPh;

        // টিউটরের জন্য মেসেজ
        const msgTutor = `হ্যালো ${a.tutorName || 'স্যার/ম্যাম'},\nআপনার টিউশন আবেদনটি সিলেক্ট করা হয়েছে!\n\n📌 টিউশন আইডি: ${tuition.code || ''}\n📚 বিষয়: ${tuition.subject || ''}\n📍 লোকেশন: ${locStr}\n👤 অভিভাবক: ${tuition.guardianName || ''}\n📞 নম্বর: ${tuition.guardianPhone || ''}`;

        // অভিভাবকের জন্য মেসেজ (নির্দিষ্ট টিউটরের সমস্ত তথ্যসহ)
        const msgGuardian = `আসসালামু আলাইকুম ${tuition.guardianName || 'অভিভাবক'},\nআপনার টিউশন (আইডি: ${tuition.code || ''} - ${tuition.subject || ''}) এর জন্য আবেদনকারী টিউটরের তথ্য:\n\n👨‍🏫 নাম: ${a.tutorName || ''}\n🎓 বিশ্ববিদ্যালয়: ${a.university || ''}\n📚 এসএসসি: ${a.sscSchool || ''} (রেজাল্ট: ${a.sscResult || ''})\n📚 এইচএসসি: ${a.hscCollege || ''} (রেজাল্ট: ${a.hscResult || ''})\n⭐ অভিজ্ঞতা: ${a.experience || ''}\n📞 টিউটর নম্বর: ${a.tutorPhone || ''}`;

        return {
          ...a,
          tutorWhatsappUrl: `https://wa.me/${fmtPh}?text=${encodeURIComponent(msgTutor)}`,
          guardianWhatsappUrl: `https://wa.me/${fmtGPh}?text=${encodeURIComponent(msgGuardian)}`
        };
      });

      res.render('admin/tuition', { tuition, apps: formattedApps, flash: flashOf(req.query.ok), noindex: true });
    },
    async setTuitionStatus(req, res, next) {
      const code = parseCode(req.params.code);
      const status = req.body && req.body.status;
      if (!code || !TUITION_STATUSES.includes(status)) return next();
      const updated = await tuitions.setStatus(code, status);
      if (!updated) return next();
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
        location: [place, tuition.address].filter(Boolean).join(', '),
        });
      } catch (e) {
        result = { ok: false, error: 'SMS error' };
      }
      await applications.setStatus(app._id, 'selected');
      if (!result.skipped) await applications.recordSms(app._id, { kind: 'accepted', ok: result.ok, error: result.error });
      const flash = result.skipped ? 'accepted-nosms' : result.ok ? 'accepted-sms' : 'accepted-smsfail';
      return res.redirect(303, `/admin/tuitions/${tuition.code}?ok=${flash}`);
    },


    async deleteApplication(req, res, next) {
      const removed = await applications.remove(req.params.id);
      if (!removed) return next();
      return res.redirect(303, `/admin/tuitions/${removed.tuitionCode}?ok=app-deleted`);
    },
  };
}

module.exports = { createAdminController };
