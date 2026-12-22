'use strict';
const { validateGuardianRequest, validateTutorApplication } = require('../utils/validation');
const { isClassValue, MEDIUM_VALUES, AREA_VALUES, optionLabel } = require('../utils/options');
const { silentNotifier } = require('../services/notifier');
const { buildQuery } = require('../utils/text');
const { tuitionDetailLines, applicationDetailLines } = require('../utils/messages');
const { buildPost, siteBase } = require('../utils/facebookPost');
const { websiteRating } = require('../utils/ratingMessages');

const parseCode = (raw) => (/^\d{1,9}$/.test(String(raw)) ? Number(raw) : null);
const parsePage = (raw) => {
  const n = parseInt(raw, 10);
  return Number.isInteger(n) && n > 0 && n <= 100000 ? n : 1;
};
const oneOf = (v, allowed) => (typeof v === 'string' && allowed.includes(v) ? v : '');
const shortText = (v, max = 60) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const smallInt = (v) => (/^\d{1,2}$/.test(String(v)) ? Number(v) : 0);

// The address bar can be edited by anyone, so the success pages only accept a plain WhatsApp link.
const safeWaUrl = (raw) => (/^https:\/\/wa\.me\/\d{8,15}\?text=[\w%.~*'()!-]{0,6000}$/.test(String(raw || '')) ? String(raw) : '');
const safely = (fn) => { try { fn(); } catch (e) { console.warn('notify error ignored:', e && e.message); } };
const placeEn = (d) => (d.area === 'Other' && d.areaOther ? d.areaOther : optionLabel('areas', d.area, 'en'));

function createPublicController({ tuitions, applications, reviews = null, facebookRating = null, config, notifier = silentNotifier }) {
  return {
    async home(req, res) {
      const fbRating = facebookRating ? await facebookRating.get().catch(() => null) : null;
      const [counts, latest, ratingSummary] = await Promise.all([
        tuitions.countByStatus(),
        tuitions.latestOpen(6),
        reviews ? Promise.resolve().then(() => reviews.summary()).catch(() => null) : null, // a rating problem must never break the home page
      ]);
      // "Tuitions filled" counts from FILLED_COUNT_BASE (103): earlier tuitions + the ones marked filled on this site
      const filledTotal = (config.site.filledBase || 0) + counts.filled;
      res.render('home', { counts, latest, filledTotal, fbRating, websiteRatingAll: ratingSummary ? ratingSummary.native : null, ratingSummary: ratingSummary ? ratingSummary.all : null });
    },

    async list(req, res) {
      const filters = {
        q: shortText(req.query.q),
        classLevel: isClassValue(req.query.classLevel) ? req.query.classLevel : '',
        medium: oneOf(req.query.medium, MEDIUM_VALUES),
        area: oneOf(req.query.area, AREA_VALUES),
        sort: req.query.sort === 'salary' ? 'salary' : 'new',
        page: parsePage(req.query.page),
      };
      const result = await tuitions.listPublic(filters);
      const baseQuery = {
        q: filters.q, classLevel: filters.classLevel, medium: filters.medium, area: filters.area,
        sort: filters.sort === 'salary' ? 'salary' : '',
      };
      res.render('tuitions/index', { ...result, filters, baseQuery, buildQuery });
    },

    async details(req, res, next) {
      const code = parseCode(req.params.code);
      const tuition = code && (await tuitions.getPublicByCode(code));
      if (!tuition) return next();
      return res.render('tuitions/details', { tuition });
    },

    // ---------------- guardian: "Request a Tutor" ----------------
    requestForm(req, res) {
      res.render('request/new', { values: {}, errors: {}, currentUrl: '/request' });
    },

        async requestSubmit(req, res) {
      const v = validateGuardianRequest(req.body);
      if (v.isBot) return res.redirect(303, '/request/success');
      if (!v.ok) return res.status(422).render('request/new', { values: v.values, errors: v.errors, currentUrl: '/request' });

      const dup = await tuitions.findRecentDuplicate({
        phone: v.data.guardianPhone, subject: v.data.subject, classLevel: v.data.classLevel,
      });
      if (dup) return res.redirect(303, `/request/success?code=${dup.code}`);

      // ডাটাবেজে সেভ হচ্ছে (v.data এর ভেতর এখন tutorDepartment সহ সব ফিল্ড আছে)
      const created = await tuitions.create(v.data, { publish: config.autoPublish });

      const adminPhone = '8801575866309';
      const msgLines = [
        `*নতুন টিউশন রিকোয়েস্ট (ID: ${created.code})*`,
        `অভিভাবকের নাম: ${v.data.guardianName}`,
        `মোবাইল: ${v.data.guardianPhone}`,
        `শ্রেণি: ${optionLabel('classLevels', v.data.classLevel, 'bn')}`,
        `বিষয়: ${v.data.subject}`,
        v.data.tutorDepartment ? `পছন্দের ডিপার্টমেন্ট: ${v.data.tutorDepartment}` : '', // 👈 টেলিগ্রাম মেসেজে ডিপার্টমেন্ট দেখাবে
        `এলাকা: ${placeEn(v.data)}`,
        ...tuitionDetailLines(v.data, { withAddress: true })
      ].filter(Boolean);

      const waUrl = `https://wa.me/${adminPhone}?text=${encodeURIComponent(msgLines.join('\n'))}`;

      const rating = await websiteRating(reviews, facebookRating); // shown in the Facebook post (never breaks the request)
      safely(() => notifier.guardianRequested({
        code: created.code, 
        subject: v.data.subject, 
        classLabel: optionLabel('classLevels', v.data.classLevel, 'en'),
        areaLabel: placeEn(v.data), 
        guardianName: v.data.guardianName, 
        guardianPhone: v.data.guardianPhone,
        tutorDepartment: v.data.tutorDepartment, // 👈 নোটিফায়ার সার্ভিসের জন্যও পাস করে দেওয়া হলো
        extraLines: tuitionDetailLines(v.data, { withAddress: Boolean(config.notify && config.notify.includePhone) }),
        // the finished Facebook post (no guardian details in it); Telegram shows it below the private lines
        postText: buildPost({ ...v.data, code: created.code }, {
          rating,
          siteUrl: siteBase(config.site.url, req), whatsappGroupUrl: config.site.whatsappGroupUrl, facebookUrl: config.site.facebookUrl,
          hotline: config.site.contactPhone, mediaFeePercent: config.site.mediaFeePercent,
        }),
      }));

      return res.redirect(303, `/request/success?code=${created.code}&wa=${encodeURIComponent(waUrl)}`);
    },


    requestSuccess(req, res) {
      res.render('request/success', {
        code: parseCode(req.query.code),
        live: config.autoPublish,
        waUrl: safeWaUrl(req.query.wa),
        noindex: true,
      });
    },

    // ---------------- tutor: "Apply for Tuition" ----------------
    tutorForm(req, res) {
      const prefillCode = parseCode(req.query.code);
      const values = prefillCode ? { tuitionCodes: String(prefillCode) } : {};
      res.render('tutor/new', { values, errors: {}, currentUrl: '/apply' });
    },

    async tutorSubmit(req, res) {
      const v = validateTutorApplication(req.body);
      if (v.isBot) return res.redirect(303, '/apply/success?done=1');
      const rerender = (errors) => res.status(422).render('tutor/new', { values: v.values, errors, currentUrl: '/apply' });
      if (!v.ok) return rerender(v.errors);

      const open = await tuitions.findOpenByCodes(v.codes);
      const openByCode = new Map(open.map((t) => [t.code, t]));
      const missing = v.codes.filter((c) => !openByCode.has(c));
      if (missing.length) return rerender({ tuitionCodes: { key: 'err.tuitionCode', params: { codes: missing.join(', ') } } });

      let done = 0;
      let dup = 0;
      const newCodes = [];
      for (const code of v.codes) {
        const t = openByCode.get(code);
        // এখানে সরাসরি v.data পাস করা হচ্ছে যাতে টিউটরের ডিপার্টমেন্টসহ সব ডেটা ডাটাবেজে সেভ হয়
        const r = await applications.create({ tuition: t._id, tuitionCode: code, ...v.data });
        if (r.ok) { done += 1; newCodes.push(code); } else dup += 1;
      }

      const adminPhone = '8801575866309';
      const targetCodes = newCodes.length ? newCodes.join(', ') : v.codes.join(', ');
      
      const msgLines = [
        `*নতুন টিউটর আবেদন (টিউশন ID: ${targetCodes})*`,
        `নাম: ${v.data.tutorName}`,
        `মোবাইল: ${v.data.tutorPhone}`,
        `বিশ্ববিদ্যালয়/কলেজ: ${v.data.university}`,
        `ডিপার্টমেন্ট: ${v.data.department}`,
        ...applicationDetailLines(v.data)
      ];
      const waUrl = `https://wa.me/${adminPhone}?text=${encodeURIComponent(msgLines.join('\n'))}`;

      if (newCodes.length) {
        safely(() => notifier.tutorApplied({
          codes: newCodes, tutorName: v.data.tutorName, tutorPhone: v.data.tutorPhone, university: v.data.university,
          department: v.data.department,
          extraLines: applicationDetailLines(v.data),
        }));
      }
      return res.redirect(303, `/apply/success?done=${done}&dup=${dup}&wa=${encodeURIComponent(waUrl)}`);
    },

    tutorSuccess(req, res) {
      res.render('tutor/success', {
        done: smallInt(req.query.done),
        dup: smallInt(req.query.dup),
        waUrl: safeWaUrl(req.query.wa),
        noindex: true,
      });
    },

    contact(req, res) {
      res.render('contact');
    },

    privacy(req, res) {
      res.render('privacy');
    },
  };
}

module.exports = { createPublicController, parseCode };
