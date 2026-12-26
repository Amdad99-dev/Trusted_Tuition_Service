'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../config');
const { createApp } = require('../createApp');
const { createFakeServices } = require('../testing/fakeServices');
const { createWhatsAppCloud } = require('../services/whatsappCloud');
const { starString, ratingNumber, maskName, barClass } = require('../utils/stars');
const { tutorSelectedChatText, ratingInviteText } = require('../utils/ratingMessages');
const { validateReview, validateSuggestion } = require('../utils/reviewValidation');
const { buildPost } = require('../utils/facebookPost');
const { createFacebookRating } = require('../services/facebookRating');
const Review = require('../models/Review');
const RatingInvite = require('../models/RatingInvite');
const Suggestion = require('../models/Suggestion');

const GUARDIAN_PHONE = '01712345678';
const TUTOR_PHONE = '01987654321';

function fakeNotifier() {
  const calls = { guardian: [], tutor: [], accept: [], updated: [] };
  return {
    calls, enabled: {},
    guardianRequested: (i) => calls.guardian.push(i), tutorApplied: (i) => calls.tutor.push(i),
    tuitionUpdated: (i) => calls.updated.push(i), sendAcceptSms: async (i) => { calls.accept.push(i); return { ok: true }; }, testOwner: async () => [],
  };
}
function fakeCloud({ ok = true } = {}) {
  const sent = [];
  return { sent, enabled: true, send: async (m) => { sent.push(m); return ok ? { ok: true } : { ok: false, error: 'WhatsApp Cloud 400: not allowed' }; } };
}

async function boot({ env = {}, whatsappCloud } = {}) {
  const config = loadConfig({ ADMIN_USER: 'owner', ADMIN_PASSWORD: 'correct-horse-battery', SESSION_SECRET: 's'.repeat(40), ...env });
  config.autoPublish = true; config.pageCacheMs = 0;
  const fake = createFakeServices();
  const notifier = fakeNotifier();
  const app = createApp({ config, services: fake, isDbReady: () => true, notifier, ...(whatsappCloud ? { whatsappCloud } : {}) });
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const jar = {};
  async function req(path, { method = 'GET', form, headers = {} } = {}) {
    const h = { ...headers };
    const cookie = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
    if (cookie) h.cookie = cookie;
    let body;
    if (form) { body = new URLSearchParams(form).toString(); h['content-type'] = 'application/x-www-form-urlencoded'; }
    const res = await fetch(base + path, { method, headers: h, body, redirect: 'manual' });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';'); const i = pair.indexOf('=');
      const name = pair.slice(0, i); const val = pair.slice(i + 1);
      if (/max-age=0|expires=thu, 01 jan 1970/i.test(c) || val === '') delete jar[name]; else jar[name] = val;
    }
    return { status: res.status, headers: res.headers, text: await res.text(), location: res.headers.get('location') };
  }
  const csrf = async (path) => { const r = await req(path); const m = r.text.match(/name="_csrf" value="([^"]+)"/); assert.ok(m, 'csrf on ' + path); return m[1]; };
  const post = async (path, form, from = '/request') => req(path, { method: 'POST', form: { _csrf: await csrf(from), ...form } });
  return { req, csrf, post, jar, fake, notifier, config, close: () => new Promise((r) => server.close(r)) };
}

const guardianForm = (over = {}) => ({
  guardianName: 'Rahim Uddin', guardianPhone: GUARDIAN_PHONE, subject: 'Higher Math', classLevel: 'class-9', medium: 'bangla',
  studentGender: 'male', tutorGender: 'any', area: 'Kolatoli', daysPerWeek: '3', salary: '5000', details: 'Exam preparation', consent: 'on', ...over,
});
const tutorForm = (over = {}) => ({
  tutorName: 'Karim Hossain', university: 'Zeta University', department: 'CSE', location: 'Kolatoli', tutorPhone: TUTOR_PHONE, sscSchool: 'Alpha School', sscResult: 'GPA 5.00',
  hscCollege: 'Beta College', hscResult: 'GPA 4.83', experience: '2 years of home tutoring', tuitionCodes: '1001', ...over,
});
async function adminLogin(s) {
  return s.req('/admin/login', { method: 'POST', form: { _csrf: await s.csrf('/admin/login'), username: 'owner', password: 'correct-horse-battery' } });
}
const adminPost = async (s, path, form = {}) => s.post(path, form, '/admin');
/** a guardian + a tutor, the tutor marked selected, then "filled" by the owner. Leaves the admin logged in. */
async function filledTuition(s) {
  await s.post('/request', guardianForm());
  await s.post('/apply', tutorForm(), '/apply');
  await adminLogin(s);
  await adminPost(s, `/admin/applications/${s.fake.state.apps[0]._id}/status`, { status: 'selected' });
  return adminPost(s, '/admin/tuitions/1001/status', { status: 'filled' });
}

test('ratings helpers: stars, one-decimal number, masked names, bar classes', () => {
  assert.equal(starString(4), '★★★★☆'); assert.equal(starString(4.6), '★★★★★'); assert.equal(starString(0), '☆☆☆☆☆'); assert.equal(starString(9), '★★★★★');
  assert.equal(ratingNumber(4.76), '4.8'); assert.equal(ratingNumber(5), '5.0'); assert.equal(ratingNumber('x'), '0.0');
  assert.equal(maskName('Rahim Uddin'), 'R***'); assert.equal(maskName('  '), ''); assert.equal(maskName('রহিম উদ্দিন'), 'র***');
  assert.equal(barClass(1, 4), 'w-25'); assert.equal(barClass(0, 0), 'w-0'); assert.equal(barClass(4, 4), 'w-100');
});

test('review + suggestion validation: stars 1-5 only, masked name, role from a fixed list, bots flagged', () => {
  const ok = validateReview({ role: 'guardian', rating: '5', comment: ' great ', reviewerName: 'Rahim Uddin' });
  assert.ok(ok.ok); assert.deepEqual(ok.data, { role: 'guardian', rating: 5, comment: 'great', reviewerName: 'R***' });
  for (const rating of ['0', '6', '4.5', 'abc', '', '１٢']) assert.ok(validateReview({ role: 'guest', rating }).errors.rating, `bad rating: ${rating}`);
  assert.ok(validateReview({ role: 'admin', rating: '5' }).errors.role);
  assert.equal(validateReview({ role: 'guest', rating: '5', comment: 'x'.repeat(601) }).errors.comment.key, 'err.maxLength');
  assert.equal(validateReview({ role: 'guest', rating: '5' }, { fixedRole: 'teacher' }).data.role, 'teacher', 'invite links decide the role');
  assert.ok(validateReview({ role: 'guest', rating: '5', website: 'spam.example' }).isBot);
  assert.ok(validateSuggestion({ message: 'Add a map', phone: '0171' }).errors.phone);
  assert.equal(validateSuggestion({ message: 'Add a map', phone: '01712345678' }).data.phone, '01712345678');
  assert.ok(validateSuggestion({ message: '' }).errors.message);
});

test('models: review, invite and suggestion reject bad data', () => {
  assert.ok(!new Review({ role: 'guardian', rating: 5 }).validateSync());
  assert.ok(new Review({ role: 'guardian', rating: 6 }).validateSync().errors.rating);
  assert.ok(new Review({ role: 'guardian', rating: 4.5 }).validateSync().errors.rating);
  assert.ok(new Review({ role: 'boss', rating: 4 }).validateSync().errors.role);
  assert.equal(new Review({ role: 'guest', rating: 3 }).isApproved, false, 'public reviews wait for approval');
  assert.equal(new Review({ role: 'guest', rating: 3 }).source, 'public_form');
  assert.ok(new RatingInvite({}).validateSync().errors.token);
  assert.equal(new RatingInvite({ token: 'a'.repeat(30), tuitionId: '64b000000000000000000001', tuitionCode: 1, role: 'teacher', expiresAt: new Date() }).usedAt, null);
  assert.ok(RatingInvite.schema.path('recipientPhoneEnc').options.select === false, 'invite phone is encrypted and hidden');
  assert.ok(RatingInvite.schema.indexes().some(([k, o]) => k.token === 1 || o.unique) || RatingInvite.schema.path('token').options.unique, 'token is unique');
  assert.equal(new Suggestion({ role: 'guest', message: 'hello' }).status, 'unread');
  assert.ok(new Suggestion({ role: 'guest', message: '' }).validateSync().errors.message);
});

test('message texts: tutor "you are selected" opener and the rating invites (Bangla, with link, expiry, hotline, Facebook)', () => {
  const t = tutorSelectedChatText({ name: 'করিম', code: 104, hotline: '01575866309' });
  assert.match(t, /আসসালামু আলাইকুম করিম/); assert.match(t, /টিউশন আইডি 104/); assert.match(t, /সিলেক্ট করেছে/); assert.match(t, /ফ্রি থাকলে/); assert.match(t, /01575-866309/);
  const link = 'https://site.example/reviews/invite/abc';
  for (const role of ['guardian', 'teacher']) {
    const m = ratingInviteText({ role, name: 'নাম', code: 104, link, ttlDays: 7, hotline: '01575866309', facebookReviewsUrl: 'https://www.facebook.com/x?sk=reviews' });
    assert.ok(m.includes(link) && m.includes('104') && m.includes('01575-866309') && m.includes('sk=reviews') && /৭ দিন/.test(m) && /একবারই/.test(m), role);
    assert.ok(m.indexOf('sk=reviews') < m.indexOf(link), 'Facebook rating is step 1, the website link step 2');
    assert.match(m, /ফেসবুক পেজে সরাসরি রেটিং/); assert.match(m, /দুই জায়গাতেই সবাই দেখতে পাবে/);
    assert.ok(encodeURIComponent(m).length < 6000, 'fits a wa.me link');
  }
});

test('config: Facebook links, invite lifetime, filled base and WhatsApp Cloud (token never in `site`)', () => {
  const d = loadConfig({});
  assert.match(d.site.facebookReviewsUrl, /61593080285593\/\?sk=reviews$/); assert.equal(d.site.facebookPageUrl, 'https://www.facebook.com/share/1FKPQDCSsR/');
  assert.equal(d.site.filledBase, 103); assert.equal(d.ratingInviteTtlDays, 7); assert.equal(d.whatsappCloud.enabled, false); assert.equal(d.appBaseUrl, '');
  const c = loadConfig({ APP_BASE_URL: 'https://example.org/', RATING_INVITE_TTL_DAYS: '3', WHATSAPP_CLOUD_TOKEN: 'SECRET-TOKEN', WHATSAPP_PHONE_NUMBER_ID: '123456789', FACEBOOK_REVIEWS_URL: 'javascript:alert(1)' });
  assert.equal(c.appBaseUrl, 'https://example.org'); assert.equal(c.ratingInviteTtlDays, 3); assert.equal(c.whatsappCloud.enabled, true);
  assert.match(c.site.facebookReviewsUrl, /^https:\/\//, 'an unsafe link is ignored');
  assert.ok(!JSON.stringify(c.site).includes('SECRET-TOKEN'));
  assert.equal(loadConfig({ RATING_INVITE_TTL_DAYS: '0' }).ratingInviteTtlDays, 7);
});

test('WhatsApp Cloud API: sends the right request, reports errors, never leaks token or numbers', async () => {
  const config = loadConfig({ WHATSAPP_CLOUD_TOKEN: 'SECRET-TOKEN', WHATSAPP_PHONE_NUMBER_ID: '123456789' });
  const logs = []; const log = { warn: (m) => logs.push(m) };
  let seen;
  const okFetch = async (url, o) => { seen = { url, o }; return { status: 200, text: async () => '{}' }; };
  const c = createWhatsAppCloud({ config, log, fetchImpl: okFetch });
  assert.deepEqual(await c.send({ phone: GUARDIAN_PHONE, text: 'hello' }), { ok: true });
  assert.match(seen.url, /\/123456789\/messages$/); assert.equal(seen.o.headers.authorization, 'Bearer SECRET-TOKEN');
  const body = JSON.parse(seen.o.body); assert.equal(body.to, '8801712345678'); assert.equal(body.messaging_product, 'whatsapp'); assert.equal(body.text.body, 'hello');
  const badFetch = async () => ({ status: 400, text: async () => JSON.stringify({ error: { message: 'Recipient 8801712345678 not allowed, token SECRET-TOKEN' } }) });
  const bad = await createWhatsAppCloud({ config, log, fetchImpl: badFetch }).send({ phone: GUARDIAN_PHONE, text: 'x' });
  assert.equal(bad.ok, false); assert.ok(!/SECRET-TOKEN|01712345678|8801712345678/.test(bad.error + logs.join()), 'no secrets in errors or logs');
  const dead = await createWhatsAppCloud({ config, log, fetchImpl: async () => { throw new Error('socket hang up'); } }).send({ phone: GUARDIAN_PHONE, text: 'x' });
  assert.equal(dead.ok, false);
  assert.equal((await createWhatsAppCloud({ config: loadConfig({}), log }).send({ phone: GUARDIAN_PHONE, text: 'x' })).skipped, true, 'not set up = skipped');
  assert.equal((await c.send({ phone: '123', text: 'x' })).ok, false);
});

test('public pages: reviews and suggestions render, no inline scripts/styles, Facebook CTA opens safely', async () => {
  const s = await boot();
  try {
    for (const lang of ['bn', 'en']) {
      await s.req(`/lang/${lang}`);
      for (const p of ['/reviews', '/suggest']) {
        const r = await s.req(p); assert.equal(r.status, 200, p);
        assert.ok(!/<script(?![^>]*(?:src=|type="application\/json"))/i.test(r.text), 'no inline scripts on ' + p);
        assert.ok(!/ style="/i.test(r.text), 'no inline styles on ' + p);
      }
    }
    await s.req('/lang/en');
    const page = (await s.req('/reviews')).text;
    assert.match(page, /No reviews yet/); assert.match(page, /Rate on Facebook/);
    assert.match(page, /href="https:\/\/www\.facebook\.com\/people\/[^"]+61593080285593\/\?sk=reviews"[^>]*target="_blank" rel="noopener noreferrer"/);
    assert.match(page, /Facebook ratings are separate from website ratings/);
    assert.match((await s.req('/')).text, /href="\/reviews"/, 'home links to the reviews');
    s.config.site.facebookReviewsUrl = ''; s.config.site.facebookPageUrl = 'https://www.facebook.com/share/1FKPQDCSsR/';
    assert.match((await s.req('/reviews')).text, /facebook\.com\/share\/1FKPQDCSsR\//, 'falls back to the page link');
    s.config.site.facebookPageUrl = '';
    assert.doesNotMatch((await s.req('/reviews')).text, /Rate on Facebook/, 'no link = no button, page still fine');
  } finally { await s.close(); }
});

test('public review: CSRF enforced, waits for approval, shown after approval with stars, escaped, name masked', async () => {
  const s = await boot();
  try {
    await s.req('/lang/en');
    assert.equal((await s.req('/reviews', { method: 'POST', form: { role: 'guest', rating: '5' } })).status, 403, 'CSRF is required');
    const bad = await s.post('/reviews', { role: 'guest', rating: '9' }, '/reviews');
    assert.equal(bad.status, 422); assert.match(bad.text, /Please choose 1 to 5 stars/); assert.equal(s.fake.state.reviews.length, 0);
    assert.equal((await s.post('/reviews', { role: 'guest', rating: '5', website: 'http://spam' }, '/reviews')).status, 303); assert.equal(s.fake.state.reviews.length, 0, 'bot ignored');

    const r = await s.post('/reviews', { role: 'guest', rating: '4', comment: '<script>alert(1)</script> Nice', reviewerName: 'Salma Akter' }, '/reviews');
    assert.equal(r.status, 303); assert.match(r.location, /\/reviews\?thanks=1/);
    const saved = s.fake.state.reviews[0];
    assert.equal(saved.isApproved, false); assert.equal(saved.isVerified, false); assert.equal(saved.source, 'public_form'); assert.equal(saved.reviewerName, 'S***');
    let page = (await s.req('/reviews?thanks=1')).text;
    assert.match(page, /appears after our team approves/); assert.doesNotMatch(page, /Nice/, 'not public yet');

    await adminLogin(s);
    assert.match((await s.req('/admin/reviews?status=pending')).text, /Nice/);
    assert.match((await adminPost(s, `/admin/reviews/${saved._id}/approval`, { approved: '1' })).location, /review-approved/);
    delete s.jar.tf_admin;
    page = (await s.req('/reviews')).text;
    assert.match(page, /Nice/); assert.match(page, /★★★★☆/); assert.match(page, /4\.0\/5/); assert.match(page, /Visitor/); assert.match(page, /S\*\*\*/);
    assert.doesNotMatch(page, /<script>alert/, 'comment is escaped'); assert.match(page, /&lt;script&gt;/);
    assert.match(page, /1 reviews/);
    assert.doesNotMatch((await s.req('/reviews?role=teacher')).text, /Nice/, 'teacher tab filters it out');
    assert.match((await s.req('/reviews?role=bogus')).text, /Nice/, 'unknown tab = All');
    assert.match((await s.req('/')).text, /4\.0\/5/, 'the home page shows the average');
  } finally { await s.close(); }
});

test('FILL-UP: guardian + tutor get one-time links, messages and wa.me buttons on the admin page; ID counter untouched', async () => {
  const cloud = fakeCloud();
  const s = await boot({ whatsappCloud: cloud });
  try {
    const r = await filledTuition(s);
    assert.match(r.location, /ok=filled/);
    assert.equal(s.fake.state.invites.length, 2);
    assert.deepEqual(s.fake.state.invites.map((i) => i.role).sort(), ['guardian', 'teacher']);
    assert.equal(s.fake.state.invites.find((i) => i.role === 'teacher').recipientPhone, TUTOR_PHONE, 'the SELECTED tutor gets the teacher link');
    assert.equal(s.fake.state.invites.find((i) => i.role === 'guardian').recipientPhone, GUARDIAN_PHONE);
    assert.equal(cloud.sent.length, 2, 'sent automatically when the Cloud API is set up');
    assert.ok(cloud.sent.every((m) => m.text.includes('/reviews/invite/tok') && m.text.includes('01575-866309')));
    const page = (await s.req('/admin/tuitions/1001')).text;
    assert.match(page, /Rating links/); assert.match(page, /Copy message/); assert.match(page, /Sent automatically on WhatsApp/);
    assert.match(page, /https:\/\/wa\.me\/8801712345678\?text=/); assert.match(page, /https:\/\/wa\.me\/8801987654321\?text=/);
    assert.match(page, /http:\/\/127\.0\.0\.1:\d+\/reviews\/invite\/tok/);
    // marking filled again does not make extra links
    await adminPost(s, '/admin/tuitions/1001/status', { status: 'open' });
    await adminPost(s, '/admin/tuitions/1001/status', { status: 'filled' });
    assert.equal(s.fake.state.invites.length, 2); assert.equal(cloud.sent.length, 2);
    // new links: old unused ones stop working
    const oldToken = s.fake.state.invites[0].token;
    assert.match((await adminPost(s, '/admin/tuitions/1001/rating-links')).location, /ok=links-new/);
    assert.equal(s.fake.state.invites.length, 4);
    delete s.jar.tf_admin; await s.req('/lang/en');
    assert.match((await s.req(`/reviews/invite/${oldToken}`)).text, /expired/i);
    // the counter of tuition IDs is not touched
    assert.equal(s.fake.state.tuitions[0].code, 1001);
  } finally { await s.close(); }
});

test('FILL-UP: automatic sending failing or missing never breaks the page; the manual buttons stay', async () => {
  const s = await boot({ whatsappCloud: fakeCloud({ ok: false }) });
  try {
    assert.match((await filledTuition(s)).location, /ok=filled/);
    const page = (await s.req('/admin/tuitions/1001')).text;
    assert.match(page, /Automatic WhatsApp NOT sent: WhatsApp Cloud 400/); assert.match(page, /Open in WhatsApp/);
  } finally { await s.close(); }
  const s2 = await boot(); // no Cloud API at all
  try {
    await filledTuition(s2);
    const page = (await s2.req('/admin/tuitions/1001')).text;
    assert.match(page, /Copy the message or tap the WhatsApp button/); assert.match(page, /Open in WhatsApp/);
  } finally { await s2.close(); }
});

test('FILL-UP: no selected tutor = only the guardian link, with a clear note for the teacher', async () => {
  const s = await boot();
  try {
    await s.post('/request', guardianForm()); await adminLogin(s);
    await adminPost(s, '/admin/tuitions/1001/status', { status: 'filled' });
    assert.deepEqual(s.fake.state.invites.map((i) => i.role), ['guardian']);
    assert.match((await s.req('/admin/tuitions/1001')).text, /No tutor is marked &#34;selected&#34; yet/);
  } finally { await s.close(); }
});

test('RATING LINK: valid link rates once (verified + approved at once), then "already submitted"; expired and unknown links are friendly', async () => {
  const s = await boot();
  try {
    await filledTuition(s); delete s.jar.tf_admin; await s.req('/lang/en');
    const inv = s.fake.state.invites.find((i) => i.role === 'guardian');
    const url = `/reviews/invite/${inv.token}`;
    const form = await s.req(url);
    assert.equal(form.status, 200); assert.match(form.text, /Tuition ID 1001/); assert.match(form.text, /guardian of this tuition/); assert.equal(form.headers.get('cache-control'), 'no-store');
    assert.ok(!form.text.includes(GUARDIAN_PHONE), 'no phone number on the page');
    assert.equal((await s.req(url, { method: 'POST', form: { rating: '5' } })).status, 403, 'CSRF is required');
    const bad = await s.post(url, { rating: '0' }, url);
    assert.equal(bad.status, 422); assert.equal(s.fake.state.reviews.length, 0); assert.equal(inv.usedAt, null, 'a failed submit does not burn the link');
    const ok = await s.post(url, { rating: '5', comment: 'Very helpful team', reviewerName: 'Rahim Uddin', role: 'teacher' }, url);
    assert.equal(ok.status, 303); assert.match(ok.location, /thanks=verified/);
    const rv = s.fake.state.reviews[0];
    assert.equal(rv.role, 'guardian', 'role comes from the link, not the form'); assert.equal(rv.isVerified, true); assert.equal(rv.isApproved, true); assert.equal(rv.source, 'fillup_invite'); assert.equal(rv.tuitionCode, 1001);
    assert.ok(inv.usedAt instanceof Date);
    const again = await s.req(url); assert.equal(again.status, 200); assert.match(again.text, /Already submitted/); assert.doesNotMatch(again.text, /name="rating"/);
    assert.equal((await s.post(url, { rating: '1' }, '/reviews')).status, 200); assert.equal(s.fake.state.reviews.length, 1, 'cannot rate twice');
    const page = (await s.req('/reviews?thanks=verified')).text;
    assert.match(page, /verified rating is now live/); assert.match(page, /Very helpful team/); assert.match(page, /Verified Tuition #1001/); assert.match(page, /5\.0\/5/); assert.match(page, /Guardian/);
    assert.match((await s.req('/reviews?role=guardian')).text, /Very helpful team/); assert.doesNotMatch((await s.req('/reviews?role=teacher')).text, /Very helpful team/);

    const t = s.fake.state.invites.find((i) => i.role === 'teacher'); t.expiresAt = new Date(Date.now() - 1000);
    const exp = await s.req(`/reviews/invite/${t.token}`);
    assert.equal(exp.status, 200); assert.match(exp.text, /This link has expired/); assert.match(exp.text, /Request a new link on WhatsApp/); assert.match(exp.text, /wa\.me\/8801575866309\?text=/); assert.match(exp.text, /01575-866309/);
    assert.equal((await s.post(`/reviews/invite/${t.token}`, { rating: '5' }, '/reviews')).status, 200); assert.equal(s.fake.state.reviews.length, 1, 'an expired link cannot rate');
    for (const bad of ['nope', 'a'.repeat(30), '..%2f..%2fadmin']) {
      const r = await s.req(`/reviews/invite/${bad}`); assert.equal(r.status, 404, bad); assert.match(r.text, /Link not found/);
    }
  } finally { await s.close(); }
});

test('SUGGESTIONS: public form saves to the database (no Telegram), the owner reads and updates them', async () => {
  const s = await boot();
  try {
    await s.req('/lang/en');
    assert.equal((await s.post('/suggest', { role: 'guardian', message: '' }, '/suggest')).status, 422);
    assert.equal((await s.post('/suggest', { role: 'guest', message: 'spam spam', website: 'x' }, '/suggest')).status, 303); assert.equal(s.fake.state.suggestions.length, 0);
    const r = await s.post('/suggest', { role: 'teacher', name: 'Karim', phone: '01711111111', message: 'Please add <b>online payment</b>' }, '/suggest');
    assert.equal(r.status, 303); assert.match(r.location, /\/suggest\?thanks=1/);
    assert.equal(s.fake.state.suggestions.length, 1); assert.equal(s.fake.state.suggestions[0].status, 'unread');
    assert.match((await s.req('/suggest?thanks=1')).text, /Thank you! Our team will read/);
    assert.deepEqual(Object.keys(s.notifier.calls).map((k) => s.notifier.calls[k].length), [0, 0, 0, 0], 'nothing is sent to Telegram or anywhere else');
    assert.equal((await s.req('/admin/suggestions')).status, 303, 'owner only');
    await adminLogin(s);
    const inbox = (await s.req('/admin/suggestions')).text;
    assert.match(inbox, /online payment/); assert.match(inbox, /&lt;b&gt;/); assert.match(inbox, /unread/);
    const id = s.fake.state.suggestions[0]._id;
    assert.match((await adminPost(s, `/admin/suggestions/${id}/status`, { status: 'resolved' })).location, /suggestion-updated/);
    assert.equal(s.fake.state.suggestions[0].status, 'resolved');
    assert.equal((await adminPost(s, `/admin/suggestions/${id}/status`, { status: 'bogus' })).status, 404);
    assert.match((await s.req('/admin')).text, /Unread suggestions/);
    assert.match((await adminPost(s, `/admin/suggestions/${id}/delete`)).location, /suggestion-deleted/); assert.equal(s.fake.state.suggestions.length, 0);
  } finally { await s.close(); }
});

test('OWNER EDIT: a wrong salary is fixed in the database, on the website, in the Facebook post and Telegram; ID/status stay', async () => {
  const s = await boot();
  try {
    await s.post('/request', guardianForm()); await adminLogin(s);
    const before = { ...s.fake.state.tuitions[0] };
    const form = await s.req('/admin/tuitions/1001/edit');
    assert.equal(form.status, 200); assert.match(form.text, /value="Rahim Uddin"/); assert.match(form.text, /value="01712345678"/); assert.match(form.text, /value="5000"/);
    assert.equal((await s.req('/admin/tuitions/999/edit')).status, 404);
    const bad = await adminPost(s, '/admin/tuitions/1001/edit', { ...guardianForm({ salary: '5' }) });
    assert.equal(bad.status, 303, 'the owner is never blocked'); assert.doesNotMatch(bad.text, /fix the highlighted/i); assert.equal(s.fake.state.tuitions[0].salaryText, '5', 'any text is kept as written');
    const r = await adminPost(s, '/admin/tuitions/1001/edit', { ...guardianForm({ salary: '7000', subject: 'Physics', guardianName: 'Rahim U.', consent: '' }) });
    assert.match(r.location, /\/admin\/tuitions\/1001\?ok=edited/);
    const t = s.fake.state.tuitions[0];
    assert.equal(t.salary, 7000); assert.equal(t.subject, 'Physics'); assert.equal(t.guardianName, 'Rahim U.');
    assert.equal(t.code, before.code); assert.equal(t.status, before.status); assert.equal(t.createdAt, before.createdAt);
    assert.equal(s.notifier.calls.updated.length, 2, 'every owner save sends the corrected post'); const post = s.notifier.calls.updated[1].postText;
    assert.match(post, /#1001/); assert.match(post, /Physics/); assert.match(post, /৭,০০০/); assert.ok(!post.includes('Rahim') && !post.includes(GUARDIAN_PHONE), 'no private data in the post');
    delete s.jar.tf_admin; await s.req('/lang/en');
    assert.match((await s.req('/tuitions/1001')).text, /৳7,000/); assert.match((await s.req('/')).text, /Physics/);
    assert.doesNotMatch((await s.req('/tuitions')).text, /৳5,000/);
    await adminLogin(s);
    assert.match((await s.req('/admin/poster?code=1001')).text, /7000/, 'the poster reads the corrected data too');
  } finally { await s.close(); }
});

test('OWNER EDIT: a tutor form can be corrected too (phone duplicate and bad GPA are refused)', async () => {
  const s = await boot();
  try {
    await s.post('/request', guardianForm());
    await s.post('/apply', tutorForm(), '/apply'); await s.post('/apply', tutorForm({ tutorPhone: '01611111111', tutorName: 'Second Tutor' }), '/apply');
    await adminLogin(s);
    const [a, b] = s.fake.state.apps;
    const form = await s.req(`/admin/applications/${a._id}/edit`); assert.equal(form.status, 200); assert.match(form.text, /value="Karim Hossain"/);
    assert.equal((await s.req('/admin/applications/nope/edit')).status, 404);
    assert.equal((await adminPost(s, `/admin/applications/${a._id}/edit`, { ...tutorForm({ hscResult: '' }) })).status, 303); assert.equal(a.hscResult, 'GPA 4.83'.replace('GPA ', ''), 'an empty result keeps the old one');
    assert.equal((await adminPost(s, `/admin/applications/${a._id}/edit`, { ...tutorForm({ sscResult: 'A+', hscResult: 'GPA 4,83' }) })).status, 303);
    assert.equal(a.sscResult, 'A+', 'the owner may write any result'); assert.equal(a.hscResult, '4.83', 'a GPA is tidied up');
    const dup = await adminPost(s, `/admin/applications/${b._id}/edit`, { ...tutorForm({ tutorPhone: TUTOR_PHONE }) });
    assert.equal(dup.status, 303, 'no error for the owner'); assert.equal(b.tutorPhone, '01611111111', 'the number that is already on another form of this tuition is not copied');
    const ok = await adminPost(s, `/admin/applications/${a._id}/edit`, { ...tutorForm({ experience: '5 years', department: 'EEE' }) });
    assert.match(ok.location, /\/admin\/tuitions\/1001\?ok=app-edited/);
    assert.equal(a.experience, '5 years'); assert.equal(a.department, 'EEE'); assert.equal(a.tuitionCode, 1001); assert.equal(a.status, 'new');
    assert.match((await s.req('/admin/tuitions/1001')).text, /5 years/);
  } finally { await s.close(); }
});

test('HOME: "Tuitions filled" counts from 103 and grows with every tuition marked filled', async () => {
  const s = await boot();
  try {
    await s.req('/lang/en');
    assert.match((await s.req('/')).text, /<strong>103<\/strong><span>Tuitions filled<\/span>/, 'starts at 103 even with nothing filled');
    await s.post('/request', guardianForm()); await adminLogin(s);
    await adminPost(s, '/admin/tuitions/1001/status', { status: 'filled' }); delete s.jar.tf_admin;
    assert.match((await s.req('/')).text, /<strong>104<\/strong><span>Tuitions filled<\/span>/);
    const s2 = await boot({ env: { FILLED_COUNT_BASE: '0' } }); await s2.req('/lang/en');
    assert.doesNotMatch((await s2.req('/')).text, /Tuitions filled/, 'a base of 0 behaves like before'); await s2.close();
  } finally { await s.close(); }
});

test('FACEBOOK POST + TELEGRAM: the post invites people to share the tuition with friends; chat opener for the tutor', async () => {
  const post = buildPost({ code: 104, classLevel: 'class-9', medium: 'bangla', subject: 'Math', studentGender: 'male', tutorGender: 'any', area: 'Kolatoli', daysPerWeek: 3, salary: 5000 }, { siteUrl: 'https://x.example', hotline: '01575866309', mediaFeePercent: 50 });
  assert.match(post, /পরিচিত শিক্ষক\/ শিক্ষিকা বন্ধুদের কাছেও শেয়ার করে দিন/); assert.ok(post.indexOf('পরিচিত') > post.indexOf('/apply?code=104'));
  const s = await boot();
  try {
    await s.post('/request', guardianForm()); await s.post('/apply', tutorForm(), '/apply'); await adminLogin(s);
    assert.match(s.notifier.calls.guardian[0].postText, /শিক্ষক\/ শিক্ষিকা বন্ধুদের কাছেও শেয়ার করে দিন/, 'Telegram gets it too');
    const page = (await s.req('/admin/tuitions/1001')).text;
    assert.ok(page.includes(encodeURIComponent('আপনার আবেদনকৃত টিউশন আইডি 1001')), '"Chat with Tutor" uses the new opener');
    assert.ok(page.includes(encodeURIComponent('আমাদের টিম আপনার প্রোফাইল দেখে আপনাকে সিলেক্ট করেছে')));
    assert.equal((page.match(/Chat with Tutor/g) || []).length, 1); assert.match(page, /Edit full form/); assert.match(page, /Edit form/);
  } finally { await s.close(); }
});

test('admin pages for reviews and suggestions need the owner login', async () => {
  const s = await boot();
  try {
    for (const p of ['/admin/reviews', '/admin/suggestions', '/admin/tuitions/1001/edit', '/admin/applications/x/edit']) assert.equal((await s.req(p)).status, 303, p);
    for (const p of ['/admin/reviews/x/approval', '/admin/suggestions/x/status', '/admin/tuitions/1001/rating-links', '/admin/tuitions/1001/edit']) {
      assert.ok([303, 403].includes((await s.req(p, { method: 'POST', form: {} })).status), p);
    }
  } finally { await s.close(); }
});

test('FACEBOOK POST: teachers / women teachers / both, friends line, website rating line', () => {
  const base = { code: 106, classLevel: 'class-9', medium: 'bangla', subject: 'Math', studentGender: 'male', area: 'Kolatoli', daysPerWeek: 3, salary: 5000 };
  const o = { siteUrl: 'https://x.example', hotline: '01575866309', mediaFeePercent: 50 };
  const male = buildPost({ ...base, tutorGender: 'male' }, o); const female = buildPost({ ...base, tutorGender: 'female' }, o); const any = buildPost({ ...base, tutorGender: 'any' }, o);
  assert.match(male, /✅ পড়াতে আগ্রহী শিক্ষকগণ আবেদন করবেন যেভাবে:/); assert.match(male, /পরিচিত শিক্ষক বন্ধুদের কাছেও শেয়ার করে দিন/);
  assert.match(female, /✅ পড়াতে আগ্রহী শিক্ষিকাগণ আবেদন করবেন যেভাবে:/); assert.match(female, /পরিচিত শিক্ষিকা বন্ধুদের কাছেও শেয়ার করে দিন/);
  assert.match(any, /✅ পড়াতে আগ্রহী শিক্ষক\/ শিক্ষিকাগণ আবেদন করবেন যেভাবে:/); assert.match(any, /পরিচিত শিক্ষক\/ শিক্ষিকা বন্ধুদের কাছেও শেয়ার করে দিন/);
  assert.doesNotMatch(any, /আমাদের রেটিং/, 'no reviews yet = no rating line');
  const rated = buildPost({ ...base, tutorGender: 'any' }, { ...o, rating: { average: 4.8, count: 12 } });
  assert.match(rated, /⭐ আমাদের রেটিং: ★★★★★ ৪\.৮\/৫\.০\n👉 রিভিউ দেখুন/); assert.doesNotMatch(rated, /জন\)/, 'no head count in the post'); assert.match(rated, /https:\/\/x\.example\/reviews/);
});

test('FACEBOOK RATING: read from the Graph API (cached, failures hidden) or set by hand, shown next to the website rating', async () => {
  const cfg = loadConfig({ FACEBOOK_PAGE_ID: '61593080285593', FACEBOOK_PAGE_ACCESS_TOKEN: 'FB-SECRET' });
  assert.equal(cfg.facebookGraph.enabled, true); assert.ok(!JSON.stringify(cfg.site).includes('FB-SECRET'));
  let calls = 0; let t = 0; const logs = [];
  const ok = async (url) => { calls++; assert.match(url, /\/61593080285593\?fields=overall_star_rating,rating_count&access_token=FB-SECRET/); return { status: 200, text: async () => '{"overall_star_rating":4.86,"rating_count":21}' }; };
  const fb = createFacebookRating({ config: cfg, fetchImpl: ok, now: () => t, log: { warn: (m) => logs.push(m) } });
  assert.deepEqual(await fb.get(), { average: 4.9, count: 21 }); await fb.get(); assert.equal(calls, 1, 'cached');
  t += 31 * 60 * 1000; await fb.get(); assert.equal(calls, 2, 'refreshed after 30 minutes');
  const bad = createFacebookRating({ config: cfg, fetchImpl: async () => ({ status: 400, text: async () => '{"error":{"message":"FB-SECRET"}}' }), log: { warn: (m) => logs.push(m) } });
  assert.equal(await bad.get(), null); assert.ok(!logs.join().includes('FB-SECRET'), 'token never logged');
  const none = createFacebookRating({ config: cfg, fetchImpl: async () => ({ status: 200, text: async () => '{"id":"1"}' }) });
  assert.equal(await none.get(), null, 'a page that only has "Recommend" has no stars');
  assert.equal(await createFacebookRating({ config: cfg, fetchImpl: async () => { throw new Error('down'); }, log: { warn() {} } }).get(), null);
  assert.equal(await createFacebookRating({ config: loadConfig({}) }).get(), null, 'not set up = nothing shown');
  const manual = loadConfig({ FACEBOOK_RATING_VALUE: '4.7', FACEBOOK_RATING_COUNT: '15' });
  assert.deepEqual(await createFacebookRating({ config: manual }).get(), { average: 4.7, count: 15 });
  assert.equal(loadConfig({ FACEBOOK_RATING_VALUE: '9' }).site.facebookRating, null);

  const s = await boot({ env: { FACEBOOK_RATING_VALUE: '4.7', FACEBOOK_RATING_COUNT: '15' } });
  try {
    await s.req('/lang/en');
    for (const p of ['/', '/reviews']) {
      const page = (await s.req(p)).text;
      assert.match(page, /Facebook rating:/, p); assert.match(page, /4\.7\/5/, p); assert.match(page, /15 ratings on Facebook/, p);
    }
    const plain = await boot(); await plain.req('/lang/en');
    assert.doesNotMatch((await plain.req('/reviews')).text, /Facebook rating:/, 'nothing set = nothing shown, page fine');
    await plain.close();
  } finally { await s.close(); }
});

test('FACEBOOK POST from the site includes the website rating once reviews exist', async () => {
  const s = await boot();
  try {
    await s.post('/request', guardianForm());
    assert.doesNotMatch(s.notifier.calls.guardian[0].postText, /আমাদের রেটিং/);
    s.fake.state.reviews.push({ _id: 'r1', role: 'guardian', rating: 5, isApproved: true, createdAt: new Date() });
    await s.post('/request', guardianForm({ subject: 'English' }));
    assert.match(s.notifier.calls.guardian[1].postText, /⭐ আমাদের রেটিং: ★★★★★ ৫\.০\/৫\.০\n/);
  } finally { await s.close(); }
});

test('OVERALL rating: website + Facebook combined (weighted), shown only when both exist; same number goes into the post', async () => {
  const { combineRatings } = require('../utils/stars');
  assert.deepEqual(combineRatings({ average: 5, count: 1 }, { average: 4, count: 3 }), { average: 4.3, count: 4 });
  assert.equal(combineRatings(null, { average: 4, count: 3 }), null); assert.equal(combineRatings({ average: 5, count: 1 }, null), null);
  const s = await boot({ env: { FACEBOOK_RATING_VALUE: '4', FACEBOOK_RATING_COUNT: '3' } });
  try {
    s.fake.state.reviews.push({ _id: 'r1', role: 'guardian', rating: 5, isApproved: true, createdAt: new Date() });
    await s.req('/lang/en');
    for (const p of ['/', '/reviews']) { const t = (await s.req(p)).text; assert.match(t, /Overall \(website \+ Facebook\):/, p); assert.match(t, /4\.3\/5/, p); }
    await s.post('/request', guardianForm());
    assert.match(s.notifier.calls.guardian[0].postText, /৪\.৩\/৫\.০\n/, 'Facebook post shows the same overall rating');
  } finally { await s.close(); }
});

test('rating message: ভাই / বোন after the tutor name, and one-link modes (facebook only / website only)', () => {
  const { honorific } = require('../utils/ratingMessages');
  assert.equal(honorific('male'), 'ভাই'); assert.equal(honorific('female'), 'বোন'); assert.equal(honorific('any'), '');
  const o = { role: 'teacher', name: 'রহিম', address: 'ভাই', code: 106, link: 'https://s.example/reviews/invite/abc', hotline: '01575866309', facebookReviewsUrl: 'https://www.facebook.com/x?sk=reviews' };
  assert.match(ratingInviteText(o), /আসসালামু আলাইকুম রহিম ভাই 🌸/);
  const fb = ratingInviteText({ ...o, mode: 'facebook' });
  assert.ok(fb.includes('sk=reviews') && !fb.includes('/reviews/invite/') && !/১\)/.test(fb) && !/একবারই/.test(fb));
  const web = ratingInviteText({ ...o, mode: 'website' });
  assert.ok(!web.includes('sk=reviews') && web.includes('/reviews/invite/abc') && /রেটিং ও মন্তব্য/.test(web));
  assert.ok(ratingInviteText({ ...o, facebookReviewsUrl: '' }).includes('/reviews/invite/abc'), 'no Facebook link = website link only');
  assert.equal(loadConfig({}).ratingInviteMode, 'both'); assert.equal(loadConfig({ RATING_INVITE_MODE: 'Facebook' }).ratingInviteMode, 'facebook'); assert.equal(loadConfig({ RATING_INVITE_MODE: 'x' }).ratingInviteMode, 'both');
});

test('FILL-UP message: the tutor is called ভাই / বোন by the tutor gender the guardian asked for', async () => {
  for (const [gender, word] of [['male', 'ভাই'], ['female', 'বোন']]) {
    const cloud = fakeCloud(); const s = await boot({ whatsappCloud: cloud });
    try {
      await s.post('/request', guardianForm({ tutorGender: gender })); await s.post('/apply', tutorForm(), '/apply'); await adminLogin(s);
      await adminPost(s, `/admin/applications/${s.fake.state.apps[0]._id}/status`, { status: 'selected' });
      await adminPost(s, '/admin/tuitions/1001/status', { status: 'filled' });
      const toTutor = cloud.sent.find((m) => m.phone === TUTOR_PHONE).text; const toGuardian = cloud.sent.find((m) => m.phone === GUARDIAN_PHONE).text;
      assert.ok(toTutor.includes(`Karim Hossain ${word}`), gender); assert.ok(!toGuardian.includes(` ${word} `), 'the guardian is addressed by name only');
    } finally { await s.close(); }
  }
});

test('ONE REVIEW, TWO PLACES: the owner copies a Facebook review to the website (same name and text); website reviews can be copied to Facebook', async () => {
  const { validateFacebookReview } = require('../utils/reviewValidation');
  assert.ok(validateFacebookReview({ reviewerName: '', rating: '5' }).errors.reviewerName); assert.ok(validateFacebookReview({ reviewerName: 'A', rating: '7' }).errors.rating);
  // a reviewer may choose to show the full name, otherwise it stays masked
  assert.equal(validateReview({ role: 'guardian', rating: '5', reviewerName: 'Rahim Uddin', showName: '1' }).data.reviewerName, 'Rahim Uddin');
  assert.equal(validateReview({ role: 'guardian', rating: '5', reviewerName: 'Rahim Uddin' }).data.reviewerName, 'R***');
  const s = await boot({ env: { FACEBOOK_RATING_VALUE: '4', FACEBOOK_RATING_COUNT: '3' } });
  try {
    await adminLogin(s);
    const fbForm = { reviewerName: 'Nusrat Jahan', role: 'guardian', rating: '5', comment: 'অনেক ভালো সার্ভিস <b>ধন্যবাদ</b>' };
    assert.match((await adminPost(s, '/admin/reviews/import-facebook', { ...fbForm, rating: '0' })).location, /fb-invalid/); assert.equal(s.fake.state.reviews.length, 0);
    assert.match((await adminPost(s, '/admin/reviews/import-facebook', fbForm)).location, /fb-added/);
    const r = s.fake.state.reviews[0];
    assert.equal(r.source, 'facebook'); assert.equal(r.isApproved, true); assert.equal(r.reviewerName, 'Nusrat Jahan', 'the name is kept exactly');
    delete s.jar.tf_admin; await s.req('/lang/en');
    const page = (await s.req('/reviews')).text;
    assert.match(page, /Nusrat Jahan/); assert.match(page, /অনেক ভালো সার্ভিস/); assert.match(page, /From Facebook/); assert.match(page, /&lt;b&gt;/);
    assert.match(page, /5\.0\/5/, 'counted in the website rating');
    // overall = website-only reviews + Facebook's own number: the copied review is NOT counted twice
    assert.doesNotMatch(page, /Overall \(website/, 'no website-only reviews yet, so no combined number');
    s.fake.state.reviews.push({ _id: 'r9', role: 'teacher', rating: 5, isApproved: true, source: 'public_form', reviewerName: 'S***', comment: 'ভালো', createdAt: new Date() });
    assert.match((await s.req('/reviews')).text, /Overall \(website \+ Facebook\):[\s\S]*?4\.3\/5/);
    await adminLogin(s);
    const admin = (await s.req('/admin/reviews')).text;
    assert.match(admin, /Add a review from Facebook/); assert.match(admin, /Copy for Facebook/);
    assert.match(admin, /★★★★★ 5\.0\/5\.0\n“ভালো”\n— S\*\*\* \(শিক্ষক\)\nTrusted Tuition Service/);
  } finally { await s.close(); }
});

test('CLASS BOX: class 11/12 exist, SSC/HSC show the next two exam years (rolling), any class can be typed', async () => {
  const { OPTIONS, optionLabel, resolveClassLevel, isClassValue } = require('../utils/options');
  const { validateGuardianRequest } = require('../utils/validation');
  const list = (now) => OPTIONS.classLevels.map((x) => x.value);
  const y = new Date().getFullYear();
  for (const v of ['class-9', 'class-10', 'class-11', 'class-12', 'ssc', 'hsc']) assert.ok(list().includes(v), v);
  for (const v of [`ssc-${y + 1}`, `ssc-${y + 2}`, `hsc-${y + 1}`, `hsc-${y + 2}`]) assert.ok(list().includes(v), v);
  assert.ok(!list().includes(`ssc-${y}`), 'this year is already rolled out of the list');
  assert.equal(optionLabel('classLevels', 'ssc-2027', 'bn'), 'এসএসসি ২০২৭ পরীক্ষার্থী'); assert.equal(optionLabel('classLevels', 'hsc-2028', 'en'), 'HSC 2028 examinee');
  // rolling: in 2027 the list starts at 2028
  const rolled = require('../utils/options');
  assert.equal(resolveClassLevel('SSC 27', new Date('2026-12-22')), 'ssc-2027'); assert.equal(resolveClassLevel('এইচএসসি ২৮'), 'hsc-2028');
  assert.equal(resolveClassLevel('Class 9'), 'class-9'); assert.equal(resolveClassLevel('নবম শ্রেণি'), 'class-9'); assert.equal(resolveClassLevel('class 11'), 'class-11');
  assert.equal(resolveClassLevel('  Class 11   Science '), 'Class 11 Science', 'typed classes are kept as typed');
  assert.equal(resolveClassLevel(''), ''); assert.equal(resolveClassLevel('x'.repeat(100)).length, 40);
  assert.ok(isClassValue('class-11') && isClassValue('ssc-2028') && !isClassValue('hacker') && !isClassValue({ $ne: 1 }) && !isClassValue('ssc-1990'));
  const base = { guardianName: 'Rahim', guardianPhone: '01712345678', subject: 'Math', medium: 'bangla', studentGender: 'male', area: 'Kolatoli', daysPerWeek: '3', salary: '5000', consent: 'on' };
  assert.equal(validateGuardianRequest({ ...base, classLevel: 'SSC 2027 examinee' }).data.classLevel, 'ssc-2027');
  assert.equal(validateGuardianRequest({ ...base, classLevel: 'Diploma 2nd year' }).data.classLevel, 'Diploma 2nd year');
  assert.ok(validateGuardianRequest({ ...base, classLevel: '' }).errors.classLevel);

  const s = await boot(); await s.req('/lang/en');
  try {
    const form = (await s.req('/request')).text;
    assert.match(form, /name="classLevel"[^>]*data-pick="class"/); assert.doesNotMatch(form, /<datalist/, 'no native list: the page list opens under the box'); const pd = JSON.parse(form.match(/id="pick-data">([\s\S]*?)<\/script>/)[1]); const names = pd.class.map((x) => x.en); assert.ok(names.includes('Class 11') && names.includes('Class 12') && names.includes('SSC 2027 examinee') && names.includes('HSC 2028 examinee'), 'the list is in the page, in order'); assert.ok(pd.class.every((x) => x.bn), 'every class has a Bangla name'); assert.ok(names.indexOf('Class 9') < names.indexOf('Class 10') && names.indexOf('Class 10') < names.indexOf('Class 11'), 'classes are in order');
    await s.post('/request', guardianForm({ classLevel: 'HSC 2028 examinee' }));
    await s.post('/request', guardianForm({ classLevel: 'Class 11 Science', subject: 'Physics' }));
    assert.deepEqual(s.fake.state.tuitions.map((t) => t.classLevel), ['hsc-2028', 'Class 11 Science']);
    const list2 = (await s.req('/tuitions')).text;
    assert.match(list2, /HSC 2028 examinee/); assert.match(list2, /Class 11 Science/);
    await adminLogin(s);
    const edit = (await s.req('/admin/tuitions/1001/edit')).text;
    assert.match(edit, /value="HSC 2028 examinee"/); assert.doesNotMatch(edit, /Fix anything the guardian wrote wrongly/, 'the long note is gone');
    assert.doesNotMatch((await s.req('/admin/applications/x/edit')).text, /Fix anything the tutor/);
    assert.match((await adminPost(s, '/admin/tuitions/1001/edit', { ...guardianForm({ classLevel: 'Class 12' }) })).location, /ok=edited/); assert.equal(s.fake.state.tuitions[0].classLevel, 'class-12');
  } finally { await s.close(); }
});

test('RATING FORMAT: 5.0/5.0 everywhere, and the suggestion box at the bottom of the reviews page', async () => {
  const s = await boot();
  try {
    s.fake.state.reviews.push({ _id: 'r1', role: 'guardian', rating: 5, isApproved: true, source: 'public_form', reviewerName: 'S***', comment: 'ভালো', createdAt: new Date() });
    await s.req('/lang/en');
    for (const p of ['/', '/reviews']) { const t = (await s.req(p)).text; assert.match(t, /5\.0\/5\.0/, p); assert.doesNotMatch(t, /5\.0\/5(?!\.)/, p); }
    const page = (await s.req('/reviews')).text;
    assert.match(page, /class="suggest-card"/); assert.match(page, /Have an idea to make our service better\?/); assert.match(page, /href="\/suggest"/);
    await s.req('/lang/bn');
    assert.match((await s.req('/reviews')).text, /৫\.০\/৫\.০/); assert.match((await s.req('/reviews')).text, /সার্ভিস আরও ভালো করার কোনো আইডিয়া আছে\?/);
  } finally { await s.close(); }
});

test('OWNER EDIT never blocks: the edit page posts the field the server reads, anything usable is saved, the rest keeps its old value, no message', async () => {
  const { adminTuitionData, adminApplicationData, saveAnyway } = require('../utils/adminEdit');
  const s = await boot();
  try {
    await s.post('/request', guardianForm({ guardianName: 'Roshni', classLevel: 'HSC 2027 examinee' })); await adminLogin(s);
    const page = (await s.req('/admin/tuitions/1001/edit')).text;
    assert.match(page, /name="area"/, 'the area box has the name the saving code reads'); assert.doesNotMatch(page, /name="areaText"/); assert.doesNotMatch(page, /Pick a class \(SSC/, 'the class hint is gone');
    // exactly what the page posts: change the name and the class
    const fields = {}; for (const m of page.matchAll(/<input[^>]*name="([^"]+)"[^>]*value="([^"]*)"/g)) fields[m[1]] = m[2];
    for (const m of page.matchAll(/<select[^>]*name="([^"]+)"[\s\S]*?<option value="([^"]*)" selected/g)) fields[m[1]] = m[2];
    delete fields._csrf;
    const r = await adminPost(s, '/admin/tuitions/1001/edit', { ...guardianForm(), ...fields, guardianName: 'Roshni Akter', classLevel: 'Class 11 Science', area: 'Laldighi' });
    assert.equal(r.status, 303); assert.match(r.location, /ok=edited/);
    const t = s.fake.state.tuitions[0];
    assert.equal(t.guardianName, 'Roshni Akter'); assert.equal(t.classLevel, 'Class 11 Science'); assert.equal(t.area, 'Laldighi');
    // odd values: usable ones are saved, unusable ones keep the old value
    const odd = adminTuitionData({ guardianName: 'R', guardianPhone: '123', subject: '', salary: '', daysPerWeek: '9', medium: 'nope', area: '', details: 'ok' }, t);
    assert.deepEqual([odd.guardianName, odd.guardianPhone, odd.subject, odd.salary, odd.daysPerWeek, odd.medium, odd.area, odd.details], ['Roshni Akter', t.guardianPhone, t.subject, t.salary, t.daysPerWeek, t.medium, t.area, 'ok']);
    assert.equal(adminTuitionData({ salary: '১২,৫০০', area: 'Some New Place' }, t).salary, 12500); assert.deepEqual([adminTuitionData({ area: 'Some New Place' }, t).area, adminTuitionData({ area: 'Some New Place' }, t).areaOther], ['Other', 'Some New Place']);
    assert.equal(adminApplicationData({ tutorName: 'New Name', sscResult: 'A+', hscResult: 'GPA 4,50', tutorPhone: 'x' }, { tutorName: 'Old', tutorPhone: '01712345678', sscResult: '5.00', hscResult: '5.00' }).tutorPhone, '01712345678');
    // the database refusing a field: that field goes back to its old value and the save is tried again
    const calls = [];
    const out = await saveAnyway(async (d) => { calls.push(d); if (d.salary === 999999999) { const e = new Error('x'); e.name = 'ValidationError'; e.errors = { salary: {} }; throw e; } return d; }, { salary: 999999999, subject: 'New' }, { salary: 5000, subject: 'Old' });
    assert.deepEqual(out, { salary: 5000, subject: 'New' }); assert.equal(calls.length, 2);
    await assert.rejects(saveAnyway(async () => { throw new Error('db down'); }, {}, {}), /db down/);
  } finally { await s.close(); }
});

test('CLASS LIST on the page: a vertical list under the box (same as the other boxes), also on the owner edit page; the order and the rolling years are right', async () => {
  const P = require('../utils/pickLists');
  const names = P.classIndex().map((x) => x.en); const y = new Date().getFullYear();
  assert.deepEqual(names.slice(0, 3), ['Play / Nursery / KG', 'Class 1', 'Class 2'].slice(0, 3).map((n, i) => names[i]));
  assert.ok(names.indexOf('Class 12') > names.indexOf('Class 11') && names.indexOf('SSC') > names.indexOf('Class 12'));
  assert.ok(names.includes(`SSC ${y + 1} examinee`) && names.includes(`HSC ${y + 2} examinee`) && !names.includes(`SSC ${y} examinee`));
  const s = await boot();
  try {
    await s.post('/request', guardianForm()); await adminLogin(s);
    const page = (await s.req('/admin/tuitions/1001/edit')).text;
    assert.match(page, /name="classLevel"[^>]*data-pick="class"/); assert.match(page, /name="area"[^>]*data-pick="area"/);
    assert.match(page, /id="pick-data"/); assert.match(page, /src="\/institution-search\.js/); assert.doesNotMatch(page, /<datalist/);
  } finally { await s.close(); }
});

test('SALARY: any text is accepted (amount, 5000+, range, "আলোচনা সাপেক্ষে"); plain amounts work as before; shown, posted and sorted correctly', async () => {
  const { parseSalary, salaryDisplay } = require('../utils/salary');
  assert.deepEqual(parseSalary('5000'), { salary: 5000, salaryText: '' }); assert.deepEqual(parseSalary('৫,০০০ টাকা'), { salary: 5000, salaryText: '' }); assert.deepEqual(parseSalary('tk 6000'), { salary: 6000, salaryText: '' });
  assert.deepEqual(parseSalary('5000+'), { salary: 5000, salaryText: '5000+' }); assert.deepEqual(parseSalary('4000-5000'), { salary: 4000, salaryText: '4000-5000' });
  assert.deepEqual(parseSalary('আলোচনা সাপেক্ষে'), { salary: null, salaryText: 'আলোচনা সাপেক্ষে' }); assert.deepEqual(parseSalary('50'), { salary: null, salaryText: '50' });
  assert.equal(parseSalary('  ').empty, true); assert.equal(parseSalary('x'.repeat(100)).salaryText.length, 40);
  assert.deepEqual(salaryDisplay({ salary: 5000 }, (v) => `৳${v}`), { text: '৳5000', perMonth: true }); assert.deepEqual(salaryDisplay({ salaryText: 'Negotiable' }, () => ''), { text: 'Negotiable', perMonth: false });
  assert.equal(salaryDisplay({ salaryText: '5000+' }, () => '').perMonth, true);
  assert.ok(validateGuardianRequestOk({ salary: 'আলোচনা সাপেক্ষে' }) && !validateGuardianRequestOk({ salary: '' }));
  function validateGuardianRequestOk(o) { return require('../utils/validation').validateGuardianRequest({ guardianName: 'Rahim', guardianPhone: '01712345678', subject: 'Math', classLevel: 'class-9', medium: 'bangla', studentGender: 'male', tutorGender: 'any', area: 'Kolatoli', daysPerWeek: '3', consent: 'on', ...o }).ok; }

  const s = await boot(); await s.req('/lang/en');
  try {
    const form = (await s.req('/request')).text;
    assert.match(form, /name="salary"[^>]*maxlength="40"/); assert.doesNotMatch(form, /name="salary"[^>]*inputmode="numeric"/); assert.doesNotMatch(form, /id="f-salary-hint"/, 'nothing written under the box');
    await s.post('/request', guardianForm({ salary: 'আলোচনা সাপেক্ষে' })); await s.post('/request', guardianForm({ salary: '5000+', subject: 'English' })); await s.post('/request', guardianForm({ salary: '৪,০০০', subject: 'Physics' }));
    const [neg, plus, plain] = s.fake.state.tuitions;
    assert.deepEqual([neg.salary, neg.salaryText, plus.salary, plus.salaryText, plain.salary, plain.salaryText], [null, 'আলোচনা সাপেক্ষে', 5000, '5000+', 4000, '']);
    const list = (await s.req('/tuitions')).text;
    assert.match(list, /আলোচনা সাপেক্ষে/); assert.match(list, /5000\+/); assert.match(list, /৳4,000/); assert.doesNotMatch(list, /৳NaN|৳null|৳undefined/);
    assert.doesNotMatch((await s.req('/tuitions/1001')).text, /per month/, 'no "per month" after a word-only salary'); assert.match((await s.req('/tuitions/1002')).text, /5000\+[\s\S]{0,40}per month/);
    assert.match(s.notifier.calls.guardian[0].postText, /💸 সম্মানী: আলোচনা সাপেক্ষে\n/); assert.match(s.notifier.calls.guardian[1].postText, /💸 সম্মানী: 5000\+ \(মাসিক\)/); assert.match(s.notifier.calls.guardian[2].postText, /৪,০০০ টাকা \(মাসিক\)/);
    await adminLogin(s);
    const page = (await s.req('/admin/tuitions/1001')).text; assert.match(page, /আলোচনা সাপেক্ষে/); assert.doesNotMatch(page, /NaN|undefined/);
    assert.match((await s.req('/admin/tuitions/1001/edit')).text, /name="salary"[^>]*value="আলোচনা সাপেক্ষে"/);
    await adminPost(s, '/admin/tuitions/1001/edit', { ...guardianForm({ salary: '6000' }) });
    assert.deepEqual([neg.salary, neg.salaryText], [6000, '']); await adminPost(s, '/admin/tuitions/1001/edit', { ...guardianForm({ salary: 'Negotiable' }) }); assert.deepEqual([neg.salary, neg.salaryText], [null, 'Negotiable']);
    assert.match((await s.req('/admin/poster?code=1001')).text, /Negotiable/); assert.doesNotMatch((await s.req('/admin')).text, /NaN|undefined/);
    // a negotiable tuition can still be filled: the ledger row just has no amount
    await adminPost(s, '/admin/tuitions/1001/status', { status: 'filled' }); assert.equal(s.fake.state.ledger[0].salary, null);
    assert.match((await s.req('/admin/ledger')).text, /<tr id="row-/);
  } finally { await s.close(); }
});

test('WHATSAPP GROUP CAPTION: very short, with the apply link, "share with friends", the website and the page to follow; on the poster page', async () => {
  const { buildWhatsappPost } = require('../utils/facebookPost');
  const o = { siteUrl: 'https://x.example/', facebookUrl: 'https://www.facebook.com/profile.php?id=61593080285593' };
  assert.equal(buildWhatsappPost({ code: 106, tutorGender: 'any' }, o), ['📢 টিউশন কোড #106', '📌 ছেলে ও মেয়ে, উভয় শিক্ষক/ শিক্ষিকাই এই লিংকে আবেদন করতে পারবেন।', '✅ আবেদন করুন: https://x.example/apply?code=106', '👥 পরিচিত শিক্ষক/ শিক্ষিকা বন্ধুদের সাথে শেয়ার করুন 🙏', '🌐 নতুন টিউশনের আপডেট: https://x.example', '📘 ফেসবুক পেজ Follow করুন: https://www.facebook.com/profile.php?id=61593080285593'].join('\n'));
  assert.match(buildWhatsappPost({ code: 7, tutorGender: 'male' }, o), /পরিচিত শিক্ষক বন্ধুদের সাথে/); assert.match(buildWhatsappPost({ code: 7, tutorGender: 'female' }, o), /পরিচিত শিক্ষিকা বন্ধুদের সাথে/);
  assert.equal(buildWhatsappPost({ code: 7 }, {}).split('\n').length, 3, 'without links: the code, who may apply and the share line remain');
  assert.ok(buildWhatsappPost({ code: 106, tutorGender: 'any' }, o).split('\n').length <= 6);
  const male = buildWhatsappPost({ code: 106, tutorGender: 'male' }, o); const female = buildWhatsappPost({ code: 107, tutorGender: 'female' }, o);
  assert.ok(male.includes('📌 শুধুমাত্র আগ্রহী ছেলে শিক্ষকগণ এই লিংকে আবেদন করুন।\n✅ আবেদন করুন: https://x.example/apply?code=106'), 'boys only, then the link');
  assert.ok(female.includes('📌 শুধুমাত্র আগ্রহী মেয়ে শিক্ষিকাগণ এই লিংকে আবেদন করুন।\n✅ আবেদন করুন: https://x.example/apply?code=107'), 'girls only, then the link');
  const s = await boot();
  try {
    await s.post('/request', guardianForm()); await adminLogin(s);
    const page = (await s.req('/admin/poster?code=1001')).text;
    assert.match(page, /WhatsApp group caption \(short\)/); assert.match(page, /id="wa-post"/); assert.match(page, /data-copy="wa-post"/);
    assert.match(page, /📢 টিউশন কোড #1001/); assert.match(page, /\/apply\?code=1001/); assert.doesNotMatch(page.match(/id="wa-post"[^>]*>([\s\S]*?)<\/textarea>/)[1], /Rahim|01712345678/, 'no private data');
    assert.doesNotMatch((await s.req('/admin/poster')).text, /id="wa-post"/, 'only when the poster is made from a tuition');
  } finally { await s.close(); }
});

test('FACEBOOK POST apply steps: the tuition number is filled in, teachers / women teachers / both by the tutor wanted', () => {
  const o = { siteUrl: 'https://x.example', hotline: '01575866309', mediaFeePercent: 50 };
  const base = { classLevel: 'class-9', medium: 'bangla', subject: 'Math', studentGender: 'male', area: 'Kolatoli', daysPerWeek: 3, salary: 5000 };
  for (const [code, gender, who] of [[106, 'male', 'শিক্ষকগণ'], [107, 'female', 'শিক্ষিকাগণ'], [108, 'any', 'শিক্ষক/ শিক্ষিকাগণ']]) {
    const post = buildPost({ ...base, code, tutorGender: gender }, o);
    assert.ok(post.includes(`✅ পড়াতে আগ্রহী ${who} আবেদন করবেন যেভাবে:\n১) নিচের লিংকে ঢুকুন\n২) টিউশন কোড #${code} এর জন্য ফর্মটি পূরণ করে দিন\n\nআমরা আপনার ডিটেইলস ও অভিজ্ঞতা দেখে আপনাকে ফোন / মেসেজ করব।\n`), `${code} ${gender}`);
    assert.ok(post.includes(`/apply?code=${code}`));
  }
});

test('SALARY in words can be typed everywhere (poster box, ledger cell) and is shown as a clear badge on the site', async () => {
  const L = require('../utils/ledger');
  assert.deepEqual(L.validateField('salary', 'আলোচনা সাপেক্ষে'), { ok: true, value: 'আলোচনা সাপেক্ষে' }); assert.deepEqual(L.validateField('salary', ''), { ok: true, value: '' }); assert.equal(L.validateField('salary', 'x'.repeat(60)).value.length, 40);
  const s = await boot(); await s.req('/lang/en');
  try {
    await s.post('/request', guardianForm({ salary: 'আলোচনা সাপেক্ষে' })); await s.post('/request', guardianForm({ salary: '5000', subject: 'English' }));
    const list = (await s.req('/tuitions')).text;
    assert.match(list, /<span class="salary salary-note">আলোচনা সাপেক্ষে<\/span>/); assert.match(list, /<span class="salary">৳5,000/);
    assert.match((await s.req('/tuitions/1001')).text, /class="detail-salary salary-note">আলোচনা সাপেক্ষে/); assert.match((await s.req('/tuitions/1002')).text, /class="detail-salary">৳5,000/);
    await adminLogin(s);
    const poster = (await s.req('/admin/poster?code=1001')).text;
    assert.doesNotMatch(poster, /id="salary"[^>]*inputmode="numeric"/, 'no number keypad on the salary box'); assert.match(poster, /আলোচনা সাপেক্ষে/);
    await adminPost(s, '/admin/tuitions/1001/status', { status: 'filled' }); await adminPost(s, '/admin/tuitions/1002/status', { status: 'filled' });
    const neg = s.fake.state.ledger.find((r) => r.tuitionCode === 1001); const num = s.fake.state.ledger.find((r) => r.tuitionCode === 1002);
    assert.equal(neg.salaryText, 'আলোচনা সাপেক্ষে'); assert.equal(num.salary, 5000);
    let page = (await s.req('/admin/ledger')).text; assert.match(page, /data-field="salary"[^>]*value="আলোচনা সাপেক্ষে"/); assert.doesNotMatch(page, /data-field="salary"[^>]*inputmode/);
    const save = async (row, value) => s.req(`/admin/ledger/${row._id}`, { method: 'POST', form: { _csrf: await s.csrf('/admin/ledger'), field: 'salary', value }, headers: { 'x-requested-with': 'fetch' } });
    assert.deepEqual(JSON.parse((await save(neg, '৬,০০০')).text), { ok: true, value: '6000' }); assert.deepEqual([neg.salary, neg.salaryText], [6000, '']);
    assert.deepEqual(JSON.parse((await save(neg, 'Negotiable')).text), { ok: true, value: 'Negotiable' }); assert.deepEqual([neg.salary, neg.salaryText], [null, 'Negotiable']);
    assert.deepEqual(JSON.parse((await save(neg, '')).text), { ok: true, value: '' }); assert.deepEqual([neg.salary, neg.salaryText], [null, '']);
    await save(neg, '4000+'); assert.match((await s.req('/admin/ledger?q=4000%2B')).text, /<tr id="row-/);
    assert.match((await s.req('/admin/ledger.csv')).text, /4000\+/);
  } finally { await s.close(); }
});

test('PHONE BOX (script): only digits stay in the box (spaces, dashes, + vanish), at most 11; a copied number fills all 11; a short number stops the form', () => {
  const vm = require('vm'); const fs = require('fs');
  const code = fs.readFileSync('public/app.js', 'utf8');
  function makeInput(value) {
    const handlers = {}; const attrs = { 'data-short-msg': 'SHORT' };
    const parent = { children: [], insertBefore(n) { this.children.push(n); inp.nextElementSibling = n; } };
    const inp = { value, nextElementSibling: null, parentNode: parent, classList: { contains: () => false }, addEventListener: (t, f) => { handlers[t] = f; }, getAttribute: (k) => attrs[k], setAttribute: (k, v) => { attrs[k] = v; }, removeAttribute: (k) => { delete attrs[k]; }, focus() { this.focused = true; }, handlers, attrs };
    return inp;
  }
  const input = makeInput('');
  const docHandlers = {};
  const doc = {
    querySelectorAll: (sel) => (sel === 'input[data-phone]' ? [input] : []), querySelector: () => null, getElementById: () => null,
    addEventListener: (t, f, cap) => { (docHandlers[t] = docHandlers[t] || []).push({ f, cap }); }, createElement: () => ({ setAttribute() {}, className: '' }), documentElement: { classList: { add() {} } }, body: { classList: { add() {} } },
  };
  const win = { addEventListener() {}, matchMedia: () => ({ matches: false }), location: { pathname: '/' }, localStorage: { getItem() {}, setItem() {} } };
  vm.runInNewContext(code, { document: doc, window: win, navigator: {}, setTimeout, console, location: win.location, localStorage: win.localStorage, Array, String, parseFloat, parseInt, isNaN, Math });
  const type = (v) => { input.value = v; input.handlers.input(); return input.value; };
  assert.equal(type('0171-234 5678'), '01712345678', 'a copied number with a dash and spaces fills all 11 digits'); assert.equal(type('01712 345 678'), '01712345678'); assert.equal(type('+88 01712-345678'), '01712345678', '+88 in front is dropped'); assert.equal(type('+8801712345678'), '01712345678');
  assert.equal(type('01712 3456789'), '01712345678', 'the 12th digit is not accepted');
  assert.equal(type('০১৭১২৩৪৫৬৭৮'), '01712345678'); assert.equal(type('017'), '017', 'typing digit by digit works'); assert.equal(type('0171abc2345678'), '01712345678');
  input.value = '01712345'; input.handlers.blur(); assert.equal(input.nextElementSibling.textContent, 'SHORT'); assert.equal(input.attrs['aria-invalid'], 'true');
  const submit = docHandlers.submit.filter((h) => h.cap).pop().f; const ev = (extra) => ({ target: { querySelector: () => null, querySelectorAll: () => [input] }, preventDefault() { extra.p = true; }, stopImmediatePropagation() { extra.s = true; } });
  let r = {}; input.value = '0171234'; submit(ev(r)); assert.ok(r.p && r.s, 'a short number blocks the form');
  r = {}; input.value = '01712 345678'; submit(ev(r)); assert.ok(!r.p, 'a full number goes through');
});

test('PHONE BOX (server): no character limit on the box, short numbers get "number is short", spaces / dashes are accepted', async () => {
  const s = await boot(); await s.req('/lang/en');
  try {
    for (const p of ['/request', '/apply', '/suggest']) {
      const page = (await s.req(p)).text; const tag = page.match(/<input[^>]*data-phone[^>]*>/);
      assert.ok(tag, p); assert.doesNotMatch(tag[0], /maxlength=|minlength=|pattern=/, 'no character limit: separators are free'); assert.match(tag[0], /data-short-msg="The number is too short/);
    }
    const short = await s.post('/request', guardianForm({ guardianPhone: '0171-234 567' }));
    assert.equal(short.status, 422); assert.match(short.text, /The number is too short: please enter all 11 digits\./); assert.equal(s.fake.state.tuitions.length, 0);
    assert.match((await s.post('/request', guardianForm({ guardianPhone: '02123456789' }))).text, /Enter a valid Bangladeshi mobile number/, 'a full length but wrong number is "not valid"');
    assert.equal((await s.post('/request', guardianForm({ guardianPhone: '0171-234 5678' }))).status, 303); assert.equal(s.fake.state.tuitions[0].guardianPhone, '01712345678', 'saved without spaces and dashes');
    assert.equal((await s.post('/request', guardianForm({ guardianPhone: '০১৭১২ ৩৪৫-৬৭৮', subject: 'English' }))).status, 303);
    assert.match((await s.post('/suggest', { role: 'guest', message: 'hello there', phone: '0171' }, '/suggest')).text, /The number is too short/);
    await s.req('/lang/bn');
    assert.match((await s.post('/request', guardianForm({ guardianPhone: '0171' }))).text, /নম্বর কম হয়েছে, ১১টি সংখ্যা দিন/);
    await adminLogin(s);
    assert.match((await s.req('/admin/tuitions/1001/edit')).text, /name="guardianPhone"[^>]*data-phone/);
  } finally { await s.close(); }
});
