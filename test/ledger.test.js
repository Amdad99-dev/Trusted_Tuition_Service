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


const L = require('../utils/ledger');
const LedgerEntry = require('../models/LedgerEntry');

const fetchJson = (s, path, form) => s.csrf('/admin/ledger').then((token) => s.req(path, { method: 'POST', form: { _csrf: token, ...form }, headers: { 'x-requested-with': 'fetch' } }));

async function twoFilled(s) {
  await s.post('/request', guardianForm()); await s.post('/request', guardianForm({ guardianName: 'Salma Begum', guardianPhone: '01811111111', area: 'Kolatoli', subject: 'English', salary: '4000' }));
  await s.post('/apply', tutorForm({ tuitionCodes: '1001' }), '/apply'); await s.post('/apply', tutorForm({ tuitionCodes: '1002' }), '/apply');
  await adminLogin(s);
  for (const a of s.fake.state.apps) await adminPost(s, `/admin/applications/${a._id}/status`, { status: 'selected' });
  await adminPost(s, '/admin/tuitions/1001/status', { status: 'filled' });
  await adminPost(s, '/admin/tuitions/1002/status', { status: 'filled' });
}

test('ledger helpers: cell checks, search by any part, tutor summary, totals, CSV that cannot run formulas', () => {
  assert.deepEqual(L.validateField('teacherPhone', '+8801712345678'), { ok: true, value: '01712345678' });
  assert.equal(L.validateField('teacherPhone', '0171').ok, false); assert.deepEqual(L.validateField('teacherPhone', ''), { ok: true, value: '' });
  assert.deepEqual(L.validateField('mediaFee', '১,৫০০ ৳'), { ok: true, value: 1500 }); assert.deepEqual(L.validateField('mediaFee', ''), { ok: true, value: null });
  assert.equal(L.validateField('mediaFee', '15x').ok, false); assert.equal(L.validateField('mediaFee', '-5').ok, false); assert.equal(L.validateField('tuitionCode', '0').ok, false);
  assert.equal(L.validateField('filledAt', '2026-02-30').ok, false); assert.equal(L.dayOf(L.validateField('filledAt', '2026-12-22').value), '2026-12-22');
  assert.equal(L.validateField('note', 'x'.repeat(301)).ok, false); assert.equal(L.validateField('password', 'x').ok, false); assert.equal(L.validateField('_id', 'x').ok, false);
  const rows = [
    { tuitionCode: 106, teacherName: 'Karim', teacherPhone: '01712345678', teacherAddress: 'Kolatoli, Cox', area: 'Kolatoli', mediaFee: 1500, filledAt: new Date('2026-12-20') },
    { tuitionCode: 101, teacherName: 'Karim H', teacherPhone: '01712345678', area: 'Laldighi', mediaFee: null, filledAt: new Date('2026-11-01') },
    { tuitionCode: 99, teacherName: 'Rina', teacherPhone: '01999999999', teacherAddress: 'Jhilongja', mediaFee: 1000, filledAt: new Date('2026-10-01') },
  ];
  assert.equal(L.filterRows(rows, '').length, 3); assert.equal(L.filterRows(rows, '0171').length, 2); assert.equal(L.filterRows(rows, '5678').length, 2);
  assert.equal(L.filterRows(rows, 'kolatoli karim').length, 1); assert.equal(L.filterRows(rows, '১০৬').length, 1); assert.equal(L.filterRows(rows, 'jhilongja').length, 1); assert.equal(L.filterRows(rows, 'nobody').length, 0);
  const t = L.teacherSummary(rows); assert.equal(t.length, 2);
  assert.deepEqual([t[0].phone, t[0].count, t[0].totalFee, t[0].feeCount, t[0].name, t[0].codes], ['01712345678', 2, 1500, 1, 'Karim', [106, 101]]);
  assert.deepEqual(L.totals(rows), { count: 3, fee: 2500, missingFee: 1 }); assert.equal(L.suggestedFee(5000, 50), 2500); assert.equal(L.suggestedFee(null, 50), null);
  const csv = L.toCsv([{ tuitionCode: 1, teacherName: '=HYPERLINK("x")', note: 'a,b\nc', filledAt: new Date('2026-12-20') }]);
  assert.ok(csv.startsWith('\ufeffTuition ID,')); assert.ok(csv.includes("'=HYPERLINK") && csv.includes('"a,b\nc"'));
});

test('ledger model: phones are encrypted and hidden, one row per tuition', () => {
  assert.equal(LedgerEntry.schema.path('guardianPhoneEnc').options.select, false); assert.equal(LedgerEntry.schema.path('teacherPhoneEnc').options.select, false);
  assert.ok(LedgerEntry.schema.indexes().some(([k, o]) => k.tuitionId === 1 && o.unique), 'unique per tuition');
  assert.ok(new LedgerEntry({ mediaFee: -1 }).validateSync().errors.mediaFee);
  assert.equal(new LedgerEntry({}).mediaFee, null);
});

test('LEDGER: "Mark as filled" adds the row by itself (tutor number = ID, guardian number, address, area), no duplicates, typed values kept', async () => {
  const s = await boot();
  try {
    await s.post('/request', guardianForm()); await s.post('/apply', tutorForm(), '/apply'); await adminLogin(s);
    assert.equal(s.fake.state.ledger.length, 0, 'an open tuition is not in the ledger');
    await adminPost(s, `/admin/applications/${s.fake.state.apps[0]._id}/status`, { status: 'selected' });
    assert.equal(s.fake.state.ledger.length, 0, 'selected but not filled yet');
    await adminPost(s, '/admin/tuitions/1001/status', { status: 'filled' });
    assert.equal(s.fake.state.ledger.length, 1);
    const r = s.fake.state.ledger[0];
    assert.equal(r.tuitionCode, 1001); assert.equal(r.guardianPhone, GUARDIAN_PHONE); assert.equal(r.guardianName, 'Rahim Uddin'); assert.equal(r.teacherPhone, TUTOR_PHONE);
    assert.equal(r.teacherName, 'Karim Hossain'); assert.equal(r.teacherAddress, 'Kolatoli'); assert.match(r.teacherInfo, /Zeta University, CSE/); assert.equal(r.salary, 5000); assert.equal(r.mediaFee, null);
    const page = (await s.req('/admin/ledger')).text;
    for (const x of [GUARDIAN_PHONE, TUTOR_PHONE, 'Karim Hossain', 'Rahim Uddin', 'Zeta University, CSE']) assert.ok(page.includes(x), x);
    assert.match(page, /placeholder="2500"/, 'the media fee cell shows a grey guess (50% of the salary)');
    assert.match(page, /Tuitions in this list/); assert.match(page, /ledger\.js/);
    // the owner types the fee and a note, then marks filled again: nothing is duplicated or overwritten
    await fetchJson(s, `/admin/ledger/${r._id}`, { field: 'mediaFee', value: '1500' }); await fetchJson(s, `/admin/ledger/${r._id}`, { field: 'teacherName', value: 'Karim (my edit)' });
    await adminPost(s, '/admin/tuitions/1001/status', { status: 'open' }); await adminPost(s, '/admin/tuitions/1001/status', { status: 'filled' });
    assert.equal(s.fake.state.ledger.length, 1); assert.equal(s.fake.state.ledger[0].mediaFee, 1500); assert.equal(s.fake.state.ledger[0].teacherName, 'Karim (my edit)');
    assert.match((await s.req('/admin/tuitions/1001')).text, /Ledger row/);
  } finally { await s.close(); }
});

test('LEDGER: filled without a tutor first, then the tutor is selected: the row gets the tutor by itself', async () => {
  const s = await boot();
  try {
    await s.post('/request', guardianForm()); await s.post('/apply', tutorForm(), '/apply'); await adminLogin(s);
    await adminPost(s, '/admin/tuitions/1001/status', { status: 'filled' });
    assert.equal(s.fake.state.ledger[0].teacherPhone, ''); assert.equal(s.fake.state.ledger[0].guardianPhone, GUARDIAN_PHONE);
    await adminPost(s, `/admin/applications/${s.fake.state.apps[0]._id}/accept`);
    assert.equal(s.fake.state.ledger.length, 1); assert.equal(s.fake.state.ledger[0].teacherPhone, TUTOR_PHONE); assert.equal(s.fake.state.ledger[0].teacherName, 'Karim Hossain');
  } finally { await s.close(); }
});

test('LEDGER: cells save one by one (JSON), bad values are refused, CSRF and login are required', async () => {
  const s = await boot();
  try {
    await twoFilled(s);
    const r = s.fake.state.ledger[0];
    const ok = await fetchJson(s, `/admin/ledger/${r._id}`, { field: 'mediaFee', value: '১,৫০০' });
    assert.equal(ok.status, 200); assert.deepEqual(JSON.parse(ok.text), { ok: true, value: '1500' }); assert.equal(r.mediaFee, 1500);
    assert.deepEqual(JSON.parse((await fetchJson(s, `/admin/ledger/${r._id}`, { field: 'teacherPhone', value: '+880 1611-222333' })).text), { ok: true, value: '01611222333' });
    assert.equal(JSON.parse((await fetchJson(s, `/admin/ledger/${r._id}`, { field: 'mediaFee', value: '' })).text).value, ''); assert.equal(r.mediaFee, null, 'an empty cell clears the amount');
    assert.deepEqual(JSON.parse((await fetchJson(s, `/admin/ledger/${r._id}`, { field: 'filledAt', value: '2026-12-01' })).text), { ok: true, value: '2026-12-01' });
    const bad = await fetchJson(s, `/admin/ledger/${r._id}`, { field: 'teacherPhone', value: '123' });
    assert.equal(bad.status, 422); assert.equal(JSON.parse(bad.text).ok, false); assert.equal(r.teacherPhone, '01611222333', 'a refused value changes nothing');
    assert.equal((await fetchJson(s, `/admin/ledger/${r._id}`, { field: 'guardianPhoneEnc', value: 'x' })).status, 422, 'only real columns can be edited');
    assert.equal((await fetchJson(s, '/admin/ledger/64b000000000000000099999', { field: 'note', value: 'x' })).status, 404);
    assert.equal((await s.req(`/admin/ledger/${r._id}`, { method: 'POST', form: { field: 'note', value: 'x' }, headers: { 'x-requested-with': 'fetch' } })).status, 403, 'CSRF is required');
    const guest = await boot();
    try {
      for (const p of ['/admin/ledger', '/admin/ledger.csv']) assert.equal((await guest.req(p)).status, 303, p);
      assert.ok([303, 403].includes((await guest.req(`/admin/ledger/${r._id}`, { method: 'POST', form: { field: 'note', value: 'x' } })).status));
    } finally { await guest.close(); }
  } finally { await s.close(); }
});

test('LEDGER search: tutor name, ANY part of a number, area, address, tuition ID; the Tutors tab groups by number', async () => {
  const s = await boot();
  try {
    await twoFilled(s);
    s.fake.state.ledger[0].mediaFee = 1000; s.fake.state.ledger[1].mediaFee = 2000; // two tuitions, same tutor number
    const q = async (p) => (await s.req(`/admin/ledger?${p}`)).text;
    const rowsIn = (t) => (t.match(/<tr id="row-/g) || []).length;
    assert.equal(rowsIn(await q('')), 2); assert.equal(rowsIn(await q('q=01811')), 1, 'part of the guardian number of the second tuition'); assert.equal(rowsIn(await q('q=0198')), 2, 'the tutor number is in both rows');
    assert.equal(rowsIn(await q('q=' + TUTOR_PHONE.slice(4, 8))), 2, 'any part of the tutor number'); assert.equal(rowsIn(await q('q=karim')), 2);
    assert.equal(rowsIn(await q('q=1002')), 1); assert.equal(rowsIn(await q('q=salma')), 1); assert.equal(rowsIn(await q('q=kolatoli+salma')), 1);
    assert.match(await q('q=nobody'), /No row matches your search/);
    const teachers = await q('view=teachers');
    assert.equal((teachers.match(/data-field="teacherName"/g) || []).length, 1, 'one line for the one tutor number');
    assert.match(teachers, /<strong>2<\/strong>/); assert.match(teachers, /৳3000/); assert.match(teachers, /#1001/); assert.match(teachers, /#1002/); assert.match(teachers, new RegExp(`href="tel:${TUTOR_PHONE}"`));
    assert.match(await q('view=teachers&q=nobody'), /No tutor matches your search/);
    assert.match(await q(''), /<span id="total-fee">3000<\/span>/);
  } finally { await s.close(); }
});

test('LEDGER: edit a tutor in the Tutors tab (all rows follow), add a row by hand, delete a row, download the sheet', async () => {
  const s = await boot();
  try {
    await twoFilled(s);
    const ok = await fetchJson(s, '/admin/ledger/teacher', { phone: TUTOR_PHONE, field: 'teacherAddress', value: 'Zilonja, Cox\'s Bazar' });
    assert.equal(ok.status, 200); assert.ok(s.fake.state.ledger.every((r) => r.teacherAddress === "Zilonja, Cox's Bazar"), 'both rows of this number changed');
    assert.equal((await fetchJson(s, '/admin/ledger/teacher', { phone: '123', field: 'teacherName', value: 'x' })).status, 422);
    assert.equal((await fetchJson(s, '/admin/ledger/teacher', { phone: TUTOR_PHONE, field: 'mediaFee', value: '5' })).status, 422, 'only name and address');
    const add = await adminPost(s, '/admin/ledger/new', { tuitionCode: '77', teacherPhone: '01555555555', teacherName: 'Old Tutor', mediaFee: '1200', teacherAddress: 'Jhilongja' });
    assert.match(add.location, /ok=added/); const manual = s.fake.state.ledger.find((r) => r.manual);
    assert.deepEqual([manual.tuitionCode, manual.teacherPhone, manual.mediaFee], [77, '01555555555', 1200]);
    assert.match((await s.req('/admin/ledger?q=jhilongja')).text, /Old Tutor/);
    await adminPost(s, '/admin/ledger/new', { teacherPhone: 'bad', mediaFee: 'abc' }); assert.equal(s.fake.state.ledger.filter((r) => r.manual).length, 2, 'a bad value is left out, the row is still added');
    const csv = await s.req('/admin/ledger.csv');
    assert.equal(csv.status, 200); assert.match(csv.headers.get('content-type'), /text\/csv/); assert.match(csv.headers.get('content-disposition'), /ledger\.csv/);
    assert.ok(csv.text.replace(/^\ufeff/, '').startsWith('Tuition ID,')); assert.ok(csv.text.includes(TUTOR_PHONE) && csv.text.includes('Old Tutor'));
    assert.ok(!(await s.req('/admin/ledger.csv?q=jhilongja')).text.includes('Salma'), 'the download follows the search');
    const id = manual._id;
    assert.match((await adminPost(s, `/admin/ledger/${id}/delete`)).location, /ok=deleted/); assert.ok(!s.fake.state.ledger.some((r) => r._id === id));
    assert.equal((await adminPost(s, '/admin/ledger/64b000000000000000099999/delete')).status, 404);
  } finally { await s.close(); }
});

test('LEDGER page is safe: no inline scripts/styles, values are escaped, the nav has a Ledger link', async () => {
  const s = await boot();
  try {
    await s.post('/request', guardianForm({ guardianName: '<b>Evil</b>' })); await adminLogin(s);
    await adminPost(s, '/admin/tuitions/1001/status', { status: 'filled' });
    const page = (await s.req('/admin/ledger')).text;
    assert.doesNotMatch(page, /<b>Evil<\/b>/); assert.match(page, /&lt;b&gt;Evil/);
    assert.ok(!/<script(?![^>]*src=)/i.test(page), 'no inline scripts'); assert.ok(!/ style="/i.test(page), 'no inline styles');
    assert.match(page, /href="\/admin\/ledger"/); assert.equal((await s.req('/ledger.js')).status, 200);
  } finally { await s.close(); }
});
