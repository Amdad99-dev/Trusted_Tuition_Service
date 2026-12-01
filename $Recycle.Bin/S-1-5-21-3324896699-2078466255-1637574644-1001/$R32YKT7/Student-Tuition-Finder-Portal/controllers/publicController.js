'use strict';
const { validateGuardianRequest, validateTutorApplication } = require('../utils/validation');
const { CLASS_LEVEL_VALUES, MEDIUM_VALUES, AREA_VALUES, optionLabel } = require('../utils/options');
const { silentNotifier } = require('../services/notifier');
const { buildQuery } = require('../utils/text');

const parseCode = (raw) => (/^\d{1,9}$/.test(String(raw)) ? Number(raw) : null);
const parsePage = (raw) => {
  const n = parseInt(raw, 10);
  return Number.isInteger(n) && n > 0 && n <= 100000 ? n : 1;
};
const oneOf = (v, allowed) => (typeof v === 'string' && allowed.includes(v) ? v : '');
const shortText = (v, max = 60) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const smallInt = (v) => (/^\d{1,2}$/.test(String(v)) ? Number(v) : 0);

const safely = (fn) => { try { fn(); } catch (e) { console.warn('notify error ignored:', e && e.message); } };
const placeEn = (d) => (d.area === 'Other' && d.areaOther ? d.areaOther : optionLabel('areas', d.area, 'en'));

// আপনার এডমিন বা অফিশিয়াল হোয়াটসঅ্যাপ নম্বর (যেখানে মেসেজ আসবে)
const ADMIN_WHATSAPP = "8801575866309";

function createPublicController({ tuitions, applications, config, notifier = silentNotifier }) {
  return {
    async home(req, res) {
      const [counts, latest] = await Promise.all([tuitions.countByStatus(), tuitions.latestOpen(6)]);
      res.render('home', { counts, latest });
    },

    async list(req, res) {
      const filters = {
        q: shortText(req.query.q),
        classLevel: oneOf(req.query.classLevel, CLASS_LEVEL_VALUES),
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
      res.render('request/new', { values: { daysPerWeek: '3', tutorGender: 'any' }, errors: {} });
    },

    async requestSubmit(req, res) {
      const v = validateGuardianRequest(req.body);
      if (v.isBot) return res.redirect(303, '/request/success'); 
      if (!v.ok) return res.status(422).render('request/new', { values: v.values, errors: v.errors, currentUrl: '/request' });

      const dup = await tuitions.findRecentDuplicate({
        phone: v.data.guardianPhone, subject: v.data.subject, classLevel: v.data.classLevel,
      });
      if (dup) return res.redirect(303, `/request/success?code=${dup.code}`);

      const created = await tuitions.create(v.data, { publish: config.autoPublish });
      
      return res.redirect(303, `/request/success?code=${created.code}`);
    },

    requestSuccess(req, res) {
      const code = parseCode(req.query.code);
      // হোয়াটসঅ্যাপ ডিরেক্ট মেসেজ লিংক তৈরি
      const msg = encodeURIComponent(`Hello AmDaD, I have posted a new tuition request. Tuition ID: ${code || 'N/A'}`);
      const whatsappUrl = `https://wa.me/${ADMIN_WHATSAPP}?text=${msg}`;

      res.render('request/success', { code, live: config.autoPublish, whatsappUrl, noindex: true });
    },

    // ---------------- tutor: application form ----------------
    tutorForm(req, res) {
      const code = parseCode(req.query.code);
      res.render('tutor/new', { values: { tuitionCodes: code ? String(code) : '' }, errors: {}, currentUrl: req.originalUrl });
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
        const r = await applications.create({ tuition: t._id, tuitionCode: code, ...v.data });
        if (r.ok) { done += 1; newCodes.push(code); } else dup += 1;
      }
      
      return res.redirect(303, `/apply/success?done=${done}&dup=${dup}&codes=${newCodes.join(',')}`);
    },

    tutorSuccess(req, res) {
      const done = smallInt(req.query.done);
      const dup = smallInt(req.query.dup);
      const codes = req.query.codes || 'General';
      
      // হোয়াটসঅ্যাপ ডিরেক্ট মেসেজ লিংক তৈরি
      const msg = encodeURIComponent(`Hello AmDaD, I have applied successfully for Tuition ID(s): ${codes}. Please check my application.`);
      const whatsappUrl = `https://wa.me/${ADMIN_WHATSAPP}?text=${msg}`;

      res.render('tutor/success', { done, dup, whatsappUrl, noindex: true });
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