'use strict';
/**
 * Owner-only: edit a guardian's request or a tutor's form after it was submitted
 * (wrong salary, typo in a name, ...). The same rules as the public forms apply.
 * Everything is read from the database, so the home page, the poster, the Facebook post
 * and the Telegram message all show the corrected data; Telegram gets the corrected post.
 */
const { validateGuardianRequest, validateTutorApplication, parseGpa } = require('../utils/validation');
const { cleanLine } = require('../utils/text');
const { buildPost, siteBase } = require('../utils/facebookPost');
const { optionLabel } = require('../utils/options');
const { silentNotifier } = require('../services/notifier');
const { websiteRating } = require('../utils/ratingMessages');

const parseCode = (raw) => (/^\d{1,9}$/.test(String(raw)) ? Number(raw) : null);
const placeText = (t) => (t.area === 'Other' && t.areaOther ? t.areaOther : optionLabel('areas', t.area, 'en'));

const tuitionValues = (t) => ({
  guardianName: t.guardianName || '', guardianPhone: t.guardianPhone || '', subject: t.subject || '',
  tutorDepartment: t.tutorDepartment || '', classLevel: t.classLevel || '', medium: t.medium || '',
  institution: t.institution || '', studentGender: t.studentGender || '', tutorGender: t.tutorGender || 'any',
  areaText: placeText(t), address: t.address || '', daysPerWeek: String(t.daysPerWeek || ''),
  preferredTime: t.preferredTime || '', salary: String(t.salary || ''), details: t.details || '',
});
const appValues = (a) => ({
  tutorName: a.tutorName || '', tutorPhone: a.tutorPhone || '', university: a.university || '', department: a.department || '',
  location: a.location || '', sscSchool: a.sscSchool || '', sscResult: a.sscResult || '', hscCollege: a.hscCollege || '',
  hscResult: a.hscResult || '', experience: a.experience || '',
});

function createEditController({ config, tuitions, applications, reviews = null, facebookRating = null, notifier = silentNotifier }) {
  const safely = (fn) => { try { fn(); } catch (e) { console.warn('notify error ignored:', e && e.message); } };

  return {
    async tuitionForm(req, res, next) {
      const code = parseCode(req.params.code);
      const tuition = code && (await tuitions.adminGetByCode(code));
      if (!tuition) return next();
      res.set('Cache-Control', 'no-store');
      return res.render('admin/edit-tuition', { tuition, values: tuitionValues(tuition), errors: {}, noindex: true });
    },

    async tuitionSubmit(req, res, next) {
      const code = parseCode(req.params.code);
      const tuition = code && (await tuitions.adminGetByCode(code));
      if (!tuition) return next();
      // The owner needs no "consent" tick: the guardian already agreed when sending the form.
      const v = validateGuardianRequest({ ...(req.body || {}), consent: 'on', website: '' });
      if (!v.ok) return res.status(422).render('admin/edit-tuition', { tuition, values: v.values, errors: v.errors, noindex: true });

      const updated = await tuitions.adminUpdate(code, v.data);
      if (!updated) return next();
      const rating = await websiteRating(reviews, facebookRating);
      safely(() => notifier.tuitionUpdated({
        code,
        postText: buildPost(updated, {
          rating,
          siteUrl: siteBase(config.site.url, req), whatsappGroupUrl: config.site.whatsappGroupUrl,
          facebookUrl: config.site.facebookUrl, hotline: config.site.contactPhone, mediaFeePercent: config.site.mediaFeePercent,
        }),
      }));
      return res.redirect(303, `/admin/tuitions/${code}?ok=edited`);
    },

    async applicationForm(req, res, next) {
      const app = await applications.getById(req.params.id);
      if (!app) return next();
      res.set('Cache-Control', 'no-store');
      return res.render('admin/edit-application', { app, values: appValues(app), errors: {}, noindex: true });
    },

    async applicationSubmit(req, res, next) {
      const app = await applications.getById(req.params.id);
      if (!app) return next();
      // The tuition ID of an application never changes here: the form's "ID" box is filled by us.
      // SSC / HSC results: the owner may write anything (a GPA is tidied up, other text such as "A+" is kept as typed).
      const body = req.body || {};
      const v = validateTutorApplication({ ...body, tuitionCodes: String(app.tuitionCode), sscResult: '5', hscResult: '5', website: '' });
      const raw = { sscResult: cleanLine(body.sscResult), hscResult: cleanLine(body.hscResult) };
      for (const k of ['sscResult', 'hscResult']) {
        delete v.errors[k];
        if (!raw[k]) v.errors[k] = { key: 'err.required', params: {} };
        else if (raw[k].length > 30) v.errors[k] = { key: 'err.maxLength', params: { max: 30 } };
        v.values[k] = raw[k];
      }
      if (Object.keys(v.errors).length) return res.status(422).render('admin/edit-application', { app, values: v.values, errors: v.errors, noindex: true });
      v.data.sscResult = parseGpa(raw.sscResult) || raw.sscResult;
      v.data.hscResult = parseGpa(raw.hscResult) || raw.hscResult;
      const r = await applications.adminUpdate(req.params.id, v.data);
      if (r.duplicate) {
        return res.status(422).render('admin/edit-application', {
          app, values: v.values, errors: { tutorPhone: { key: 'admin.dupPhone', params: {} } }, noindex: true,
        });
      }
      if (!r.ok) return next();
      return res.redirect(303, `/admin/tuitions/${app.tuitionCode}?ok=app-edited`);
    },
  };
}

module.exports = { createEditController };
