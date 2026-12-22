'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../config');
const { createApp } = require('../createApp');
const { createFakeServices } = require('../testing/fakeServices');
const zlib = require('node:zlib');
const nodeHttp = require('node:http');

/** Raw GET that does NOT auto-decompress (fetch hides the compressed bytes). */
const rawGet = (port, path, headers = {}) => new Promise((resolve, reject) => {
  nodeHttp.get({ host: '127.0.0.1', port, path, headers }, (res) => {
    const chunks = []; res.on('data', (c) => chunks.push(c));
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
  }).on('error', reject);
});

/** Records what the website asked the notifier to send (no real SMS in tests). */
function fakeNotifier({ acceptResult = { ok: true } } = {}) {
  const calls = { guardian: [], tutor: [], accept: [] };
  return {
    calls, enabled: {},
    guardianRequested: (i) => calls.guardian.push(i),
    tutorApplied: (i) => calls.tutor.push(i),
    sendAcceptSms: async (i) => { calls.accept.push(i); return acceptResult; },
    testOwner: async () => [],
  };
}

const GUARDIAN_PHONE = '01712345678';
const TUTOR_PHONE = '01987654321';

/** Boots the real app on a random port with a tiny cookie jar. */
async function boot({ dbReady = true, limits, autoPublish = true, showGuardianName = true, notifier, maxInFlight, pageCacheMs = 0 } = {}) {
  const config = loadConfig({ ADMIN_USER: 'owner', ADMIN_PASSWORD: 'correct-horse-battery', SESSION_SECRET: 's'.repeat(40) });
  if (limits) Object.assign(config.limits, limits);
  config.autoPublish = autoPublish;
  config.site.showGuardianName = showGuardianName;
  if (maxInFlight) config.maxInFlight = maxInFlight;
  config.pageCacheMs = pageCacheMs;
  const fake = createFakeServices();
  let ready = dbReady;
  const app = createApp({ config, services: fake, isDbReady: () => ready, notifier });
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const port = server.address().port;
  const jar = {};
  async function req(path, { method = 'GET', form, headers = {}, raw, rawBuffer } = {}) {
    const h = { ...headers };
    const cookie = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
    if (cookie) h.cookie = cookie;
    let body;
    if (form) { body = new URLSearchParams(form).toString(); h['content-type'] = 'application/x-www-form-urlencoded'; }
    if (raw !== undefined) { body = raw; h['content-type'] = 'application/x-www-form-urlencoded'; }
    const res = await fetch(base + path, { method, headers: h, body, redirect: 'manual' });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';'); const i = pair.indexOf('=');
      const name = pair.slice(0, i); const val = pair.slice(i + 1);
      if (/max-age=0|expires=thu, 01 jan 1970/i.test(c) || val === '') delete jar[name]; else jar[name] = val;
    }
    if (rawBuffer) { const buffer = Buffer.from(await res.arrayBuffer()); return { status: res.status, headers: res.headers, buffer, text: '', location: res.headers.get('location') }; }
    const text = await res.text();
    return { status: res.status, headers: res.headers, text, location: res.headers.get('location') };
  }
  const csrf = async (path = '/request') => { const r = await req(path); const m = r.text.match(/name="_csrf" value="([^"]+)"/); assert.ok(m, 'csrf field present on ' + path); return m[1]; };
  return { req, csrf, jar, fake, config, port, setDb: (v) => { ready = v; }, close: () => new Promise((r) => server.close(r)) };
}

const guardianForm = (over = {}) => ({
  guardianName: 'Rahim Uddin', guardianPhone: GUARDIAN_PHONE, subject: 'Higher Math', classLevel: 'class-9', medium: 'bangla',
  studentGender: 'male', tutorGender: 'any', area: 'Kolatoli', daysPerWeek: '3', salary: '5000', details: 'Exam preparation', consent: 'on', ...over,
});
const tutorForm = (over = {}) => ({
  tutorName: 'Karim Hossain', university: 'Zeta University', department: 'CSE', location: 'Kolatoli', tutorPhone: TUTOR_PHONE, sscSchool: 'Alpha School', sscResult: 'GPA 5.00',
  hscCollege: 'Beta College', hscResult: 'GPA 4.83', experience: '2 years of home tutoring', tuitionCodes: '1001', ...over,
});
const submitRequest = async (s, over) => s.req('/request', { method: 'POST', form: { _csrf: await s.csrf('/request'), ...guardianForm(over) } });
const submitTutor = async (s, over) => s.req('/apply', { method: 'POST', form: { _csrf: await s.csrf('/apply'), ...tutorForm(over) } });
async function adminLogin(s) {
  const _csrf = await s.csrf('/admin/login');
  return s.req('/admin/login', { method: 'POST', form: { _csrf, username: 'owner', password: 'correct-horse-battery' } });
}
const adminPost = async (s, path, form = {}) => s.req(path, { method: 'POST', form: { _csrf: await s.csrf('/admin'), ...form } });

test('basic pages render, health check works, security headers are set', async () => {
  const s = await boot();
  try {
    for (const p of ['/', '/tuitions', '/request', '/apply', '/contact', '/privacy', '/admin/login']) assert.equal((await s.req(p)).status, 200, p);
    assert.equal(JSON.parse((await s.req('/healthz')).text).status, 'ok');
    const r = await s.req('/');
    assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('x-powered-by'), null);
    for (const p of ['/', '/request', '/apply', '/contact', '/tuitions']) {
      const t = (await s.req(p)).text;
      assert.ok(!/<script(?![^>]*(?:src=|type="application\/json"))/i.test(t), 'no inline scripts on ' + p); // a JSON data block is not a script
      assert.ok(!/ style="/i.test(t), 'no inline styles on ' + p);
    }
    assert.equal((await s.req('/nope')).status, 404);
    assert.equal((await s.req('/tuitions/abc')).status, 404);
    assert.equal((await s.req('/tuitions/999999')).status, 404);
    assert.equal((await s.req('/tuitions/create')).location, '/request');
  } finally { await s.close(); }
});

test('branding: business name, logo, banner, tagline appear (both languages)', async () => {
  const s = await boot();
  try {
    let t = (await s.req('/')).text;
    assert.match(t, /ট্রাস্টেড টিউশন সার্ভিস কক্সবাজার/); assert.match(t, /সঠিক শিক্ষা, উজ্জ্বল ভবিষ্যৎ/);
    assert.match(t, /\/img\/logo-96\.png/); assert.match(t, /\/img\/banner-v4\.jpg/);
    await s.req('/lang/en');
    t = (await s.req('/')).text;
    assert.match(t, /Trusted Tuition Service Cox’s Bazar/); assert.match(t, /<title>.*Trusted Tuition Service Cox’s Bazar<\/title>/);
    assert.doesNotMatch(t, /Student Tuition Finder/);
  } finally { await s.close(); }
});

test('contact page: WhatsApp number, QR codes and Facebook link', async () => {
  const s = await boot();
  try {
    await s.req('/lang/en');
    const t = (await s.req('/contact')).text;
    assert.match(t, /01575866309/); assert.match(t, /https:\/\/wa\.me\/8801575866309/); assert.match(t, /tel:\+8801575866309/);
    assert.match(t, /\/img\/qr-whatsapp\.svg/); assert.match(t, /\/img\/qr-facebook\.svg/);
    assert.match(t, /https:\/\/www\.facebook\.com\/share\/19uds4JKv1\//);
    for (const f of ['/img/qr-whatsapp.svg', '/img/qr-facebook.svg', '/img/logo-96.png', '/img/logo-320.png', '/img/banner.jpg', '/img/banner-v4.jpg', '/img/banner-v4-768.jpg', '/img/favicon-64.png']) assert.equal((await s.req(f)).status, 200, f);
    const home = (await s.req('/')).text; const footerHasWa = home.includes('https://wa.me/8801575866309');
    assert.ok(footerHasWa, 'footer/home contact link');
    // QR hidden when the owner changes the number (the image would be wrong)
    const s2 = await boot(); s2.config.site.qrWhatsapp = false;
    assert.doesNotMatch((await s2.req('/contact')).text, /qr-whatsapp/); await s2.close();
  } finally { await s.close(); }
});

test('language: Bangla by default, switch to English, safe redirect', async () => {
  const s = await boot();
  try {
    let r = await s.req('/request');
    assert.match(r.text, /<html lang="bn">/); assert.match(r.text, /টিউটর চাই/);
    assert.equal((await s.req('/lang/en?next=/request')).location, '/request');
    r = await s.req('/request');
    assert.match(r.text, /<html lang="en">/); assert.match(r.text, /Request a Tutor/);
    assert.equal((await s.req('/lang/en?next=//evil.com')).location, '/');
    assert.equal((await s.req('/lang/xx')).status, 303);
    assert.match((await s.req('/request')).text, /<html lang="en">/, 'unknown language ignored');
    await s.req('/lang/bn');
    assert.match((await s.req('/request')).text, /<html lang="bn">/);
  } finally { await s.close(); }
});

test('area box: type or pick any place; known places are understood, other text is kept as typed', async () => {
  const s = await boot();
  try {
    await s.req('/lang/en');
    const t = (await s.req('/request')).text;
    assert.match(t, /name="area"[^>]*data-pick="area"/); assert.doesNotMatch(t, /name="areaOther"/, 'no extra "other place" box'); assert.doesNotMatch(t, /<select[^>]*id="f-area"/);
    const lists = JSON.parse(t.match(/id="pick-data">([\s\S]*?)<\/script>/)[1].replace(/\\u003c/g, '<'));
    const names = lists.area.map((x) => x.en);
    for (const place of ['Kolatoli', 'Laldighi', 'Bazar Ghata', 'Sugandha Point', 'Jhilongja', 'Khurushkul', 'Pokkhali']) assert.ok(names.includes(place), place);
    assert.ok(!names.some((n) => /Other place/.test(n)), 'no "Other place" entry in the list');
    await submitRequest(s, { area: 'Maijghata' });                                   // not in the list: accepted as typed
    assert.equal(s.fake.state.tuitions[0].area, 'Other'); assert.equal(s.fake.state.tuitions[0].areaOther, 'Maijghata');
    await submitRequest(s, { area: 'কলাতলী', subject: 'Physics' });                  // Bangla name of a listed place
    assert.equal(s.fake.state.tuitions[1].area, 'Kolatoli'); assert.equal(s.fake.state.tuitions[1].areaOther, '');
    assert.equal((await submitRequest(s, { area: '', subject: 'Chemistry' })).status, 422, 'an empty area is still refused');
    await s.req('/lang/bn');
  } finally { await s.close(); }
});

test('"Other place": guardians can write any place; it is required, shown publicly, and searchable', async () => {
  const s = await boot();
  try {
    await s.req('/lang/en');
    let r = await submitRequest(s, { area: 'Other', areaOther: '' });
    assert.equal(r.status, 422); assert.match(r.text, /field-error/); assert.equal(s.fake.state.tuitions.length, 0);
    r = await submitRequest(s, { area: 'Other', areaOther: 'Bhomoria Ghona, near the big pond' });
    assert.equal(r.status, 303); assert.equal(s.fake.state.tuitions[0].areaOther, 'Bhomoria Ghona, near the big pond');
    const det = (await s.req('/tuitions/1001')).text; assert.match(det, /Bhomoria Ghona, near the big pond/);
    assert.match((await s.req('/tuitions')).text, /Bhomoria Ghona/);
    assert.match((await s.req('/tuitions?q=bhomoria')).text, /1 tuitions found/);
    await submitRequest(s, { guardianPhone: '01811111111', subject: 'ICT', area: 'Kolatoli', areaOther: 'IGNORED TEXT' });
    assert.equal(s.fake.state.tuitions[1].areaOther, '', 'typed place is ignored when a listed area is chosen');
  } finally { await s.close(); }
});

test('institution lists: schools, colleges and universities are suggested, and any name can be typed', async () => {
  const s = await boot();
  try {
    await s.req('/lang/en');
    const form = (await s.req('/request')).text; const tutor = (await s.req('/apply')).text;
    // one search box per field: names travel in a JSON data block, the code is /institution-search.js (nothing inline, the CSP allows it)
    for (const t of [form, tutor]) {
      assert.ok(t.includes('Cox’s Bazar Govt. College')); assert.ok(t.includes('কক্সবাজার সরকারি কলেজ'));
      assert.match(t, /id="pick-data"/); assert.match(t, /src="\/institution-search\.js/); assert.doesNotMatch(t, /<datalist(?! id="class-options")/); assert.doesNotMatch(t, / style="/);
    }
    assert.ok(tutor.includes('Cox’s Bazar International University (CBIU)')); assert.ok(tutor.includes('Cox’s Bazar Govt. High School'));
    assert.match(form, /name="institution"[^>]*data-pick="inst:a"/); assert.match(form, /name="tutorDepartment"[^>]*data-pick="dept"/);
    assert.match(tutor, /name="location"[^>]*data-pick="area"/, 'tutor form: location box');
    assert.match(tutor, /name="university"[^>]*data-pick="inst:u"/); assert.match(tutor, /name="sscSchool"[^>]*data-pick="inst:s"/); assert.match(tutor, /name="hscCollege"[^>]*data-pick="inst:h"/); assert.match(tutor, /name="department"[^>]*data-pick="dept"/);
    assert.doesNotMatch(tutor, /<select/, 'tutor form: every list is a type-or-pick box'); assert.doesNotMatch(form, /<select[^>]*name="(?:tutorDepartment|area)"/);
    assert.equal((tutor.match(/class="hint"/g) || []).length, 1, 'the "type or pick" sentence appears once in the tutor form');
    assert.equal((form.match(/class="hint"/g) || []).length, 1, 'and once in the request form');
    for (const r of ['sscResult', 'hscResult']) assert.match(tutor, new RegExp('name="' + r + '"[^>]*data-gpa'));
    assert.equal((await s.req('/institution-search.js')).status, 200); assert.equal((await s.req('/institution-search.css')).status, 200);
    const r = await submitTutorFree();
    async function submitTutorFree() { await submitRequest(s); return submitTutor(s, { university: 'A Completely Unknown Institute', sscSchool: 'Some Village School' }); }
    assert.equal(r.status, 303); assert.equal(s.fake.state.apps[0].university, 'A Completely Unknown Institute', 'free text is accepted');
  } finally { await s.close(); }
});

test('guardian form: CSRF is enforced, errors keep the typed values, nothing saved on error', async () => {
  const s = await boot();
  try {
    await s.req('/request');
    assert.equal((await s.req('/request', { method: 'POST', form: guardianForm() })).status, 403, 'missing csrf token');
    assert.equal((await s.req('/request', { method: 'POST', form: { ...guardianForm(), _csrf: 'forged.token' } })).status, 403);
    const _csrf = await s.csrf();
    const r = await s.req('/request', { method: 'POST', form: { _csrf, ...guardianForm({ guardianPhone: '123', salary: '5' }) } });
    assert.equal(r.status, 422); assert.match(r.text, /Rahim Uddin/); assert.match(r.text, /field-error/);
    assert.equal(s.fake.state.tuitions.length, 0);
  } finally { await s.close(); }
});

test('AUTO-PUBLISH: guardian gets a Tuition ID at once and tutors see the post immediately', async () => {
  const s = await boot();
  try {
    const r = await submitRequest(s);
    assert.equal(r.status, 303); assert.equal(r.location.replace(/&wa=.*$/, ''), '/request/success?code=1001');
    assert.equal(s.fake.state.tuitions[0].status, 'open');
    await s.req('/lang/en');
    const ok = (await s.req(r.location)).text;
    assert.match(ok, /class="big-id">1001</); assert.match(ok, /now visible to tutors/); assert.match(ok, /href="\/tuitions\/1001"/);
    const list = (await s.req('/tuitions')).text;
    assert.match(list, /Higher Math/); assert.match(list, /ID 1001/); assert.match(list, /Kolatoli/);
    const det = (await s.req('/tuitions/1001')).text;
    for (const shown of ['Rahim Uddin', 'Higher Math', 'Class 9', 'Bangla Medium', 'Boy', 'Any tutor', '3 days/week', 'Kolatoli', '৳5,000', 'Exam preparation', 'Tuition ID: 1001']) assert.ok(det.includes(shown), 'visible: ' + shown);
    assert.ok(!det.includes(GUARDIAN_PHONE), 'phone hidden');
    assert.match(det, /\/apply\?code=1001/); assert.match(det, /wa\.me\/8801575866309\?text=/);
  } finally { await s.close(); }
});

test('guardian name can be hidden with SHOW_GUARDIAN_NAME=false', async () => {
  const s = await boot({ showGuardianName: false });
  try {
    await submitRequest(s);
    assert.ok(!(await s.req('/tuitions/1001')).text.includes('Rahim Uddin'));
  } finally { await s.close(); }
});

test('PRIVACY END-TO-END: phone numbers and tutor details never appear on any public page', async () => {
  const s = await boot();
  try {
    await submitRequest(s);
    let r = await submitTutor(s);
    assert.equal(r.status, 303); assert.equal(r.location.replace(/&wa=.*$/, ''), '/apply/success?done=1&dup=0');
    assert.equal(s.fake.state.apps.length, 1);
    for (const lang of ['bn', 'en']) {
      await s.req(`/lang/${lang}`);
      for (const p of ['/', '/tuitions', '/tuitions/1001', '/tuitions?q=math', '/tuitions?area=Kolatoli', '/request', '/apply', '/apply?code=1001', '/apply/success?done=1&dup=0', '/contact', '/privacy', '/request/success?code=1001']) {
        const page = (await s.req(p)).text;
        for (const secret of [GUARDIAN_PHONE, TUTOR_PHONE, '1712345678', '17123 45678', '98765 4321', '8801712345678', 'Karim', 'Zeta University', 'Alpha School', 'Beta College', 'GPA 4.83']) {
          assert.ok(!page.includes(secret), `${secret} leaked on ${p} (${lang})`);
        }
      }
    }
    await adminLogin(s);
    const dash = await s.req('/admin'); assert.match(dash.text, /01712 345678/); assert.match(dash.text, /Rahim Uddin/);
    const det = await s.req('/admin/tuitions/1001');
    for (const seen of ['01712345678', '01987654321', 'Karim Hossain', 'Zeta University', 'Alpha School', 'result: <strong>5.00</strong>', 'Beta College', 'result: <strong>4.83</strong>', '2 years of home tutoring', 'wa.me/8801712345678', 'tel:01987654321']) assert.ok(det.text.includes(seen), 'owner sees: ' + seen);
    assert.equal(det.headers.get('cache-control'), 'no-store');
  } finally { await s.close(); }
});

test('moderation mode (AUTO_PUBLISH=false): pending is hidden until the owner approves', async () => {
  const s = await boot({ autoPublish: false });
  try {
    const r = await submitRequest(s);
    assert.equal(s.fake.state.tuitions[0].status, 'pending');
    await s.req('/lang/en');
    assert.match((await s.req(r.location)).text, /after review|review your request/i);
    assert.equal((await s.req('/tuitions/1001')).status, 404);
    assert.doesNotMatch((await s.req('/tuitions')).text, /Higher Math/);
    assert.match((await submitTutor(s)).text, /ID|No open tuition/, 'tutors cannot apply to a pending post');
    assert.equal(s.fake.state.apps.length, 0);
    await adminLogin(s);
    assert.match((await adminPost(s, '/admin/tuitions/1001/status', { status: 'open' })).location, /ok=approved/);
    delete s.jar.tf_admin;
    assert.equal((await s.req('/tuitions/1001')).status, 200);
    assert.match((await s.req('/tuitions')).text, /Higher Math/);
  } finally { await s.close(); }
});

test('admin: no access without login (pages and actions), wrong password rejected, logout works', async () => {
  const s = await boot();
  try {
    await submitRequest(s);
    for (const p of ['/admin', '/admin/tuitions/1001']) { const r = await s.req(p); assert.equal(r.status, 303, p); assert.match(r.location, /^\/admin\/login/); }
    const _csrf = await s.csrf();
    for (const p of ['/admin/tuitions/1001/status', '/admin/tuitions/1001/delete', '/admin/applications/64b000000000000000000001/delete', '/admin/logout']) {
      const r = await s.req(p, { method: 'POST', form: { _csrf, status: 'rejected' } });
      assert.equal(r.status, 303, p); assert.match(r.location, /^\/admin\/login/, p);
    }
    assert.equal(s.fake.state.tuitions.length, 1, 'nothing was deleted');
    assert.equal(s.fake.state.tuitions[0].status, 'open', 'nothing was changed');
    s.jar.tf_admin = 'v1.99999999999999.forgedsignature';
    assert.equal((await s.req('/admin')).status, 303);
    delete s.jar.tf_admin;
    const c = await s.csrf('/admin/login');
    let r = await s.req('/admin/login', { method: 'POST', form: { _csrf: c, username: 'owner', password: 'wrong-password' } });
    assert.equal(r.status, 401); assert.match(r.text, /Wrong username or password/); assert.equal(s.jar.tf_admin, undefined);
    assert.equal((await s.req('/admin/login', { method: 'POST', form: { _csrf: c, username: 'owner', password: { $ne: '' } } })).status, 401);
    r = await adminLogin(s); assert.equal(r.location, '/admin'); assert.ok(s.jar.tf_admin);
    assert.equal((await s.req('/admin')).status, 200);
    r = await s.req('/admin/logout', { method: 'POST', form: { _csrf: await s.csrf('/admin') } });
    assert.match(r.location, /login/); assert.equal(s.jar.tf_admin, undefined);
    assert.equal((await s.req('/admin')).status, 303);
  } finally { await s.close(); }
});

test('admin login: open-redirect is blocked and brute force is rate limited', async () => {
  const s = await boot({ limits: { login: { windowMs: 60000, max: 3 } } });
  try {
    const c = await s.csrf('/admin/login');
    let r = await s.req('/admin/login', { method: 'POST', form: { _csrf: c, username: 'owner', password: 'correct-horse-battery', next: 'https://evil.com' } });
    assert.equal(r.location, '/admin');
    delete s.jar.tf_admin;
    for (let i = 0; i < 3; i++) await s.req('/admin/login', { method: 'POST', form: { _csrf: c, username: 'owner', password: 'bad' + i } });
    r = await s.req('/admin/login', { method: 'POST', form: { _csrf: c, username: 'owner', password: 'correct-horse-battery' } });
    assert.equal(r.status, 429); assert.ok(r.headers.get('retry-after'));
    assert.equal(s.jar.tf_admin, undefined, 'even the right password is refused while limited');
  } finally { await s.close(); }
});

test('tutor form: prefilled code, validation, unknown/closed IDs, several IDs, duplicates, honeypot', async () => {
  const s = await boot();
  try {
    await submitRequest(s); await submitRequest(s, { subject: 'English' });
    await s.req('/lang/en');
    assert.match((await s.req('/apply?code=1002')).text, /value="1002"/, 'code prefilled from the post');
    let r = await submitTutor(s, { tutorName: '', tutorPhone: 'abc', sscResult: '', tuitionCodes: '' });
    assert.equal(r.status, 422); assert.match(r.text, /field-error/); assert.equal(s.fake.state.apps.length, 0);
    r = await submitTutor(s, { tuitionCodes: '5555' });
    assert.equal(r.status, 422); assert.match(r.text, /No open tuition found with this ID: 5555/);
    r = await submitTutor(s, { tuitionCodes: '1001, 1002, 9999' });
    assert.equal(r.status, 422); assert.match(r.text, /9999/); assert.equal(s.fake.state.apps.length, 0, 'all-or-nothing');
    r = await submitTutor(s, { tuitionCodes: '1001, 1002' });
    assert.equal(r.location.replace(/&wa=.*$/, ''), '/apply/success?done=2&dup=0'); assert.equal(s.fake.state.apps.length, 2);
    assert.equal(s.fake.state.apps[0].tutorPhone, TUTOR_PHONE);
    assert.equal(s.fake.state.apps[0].university, 'Zeta University'); assert.equal(s.fake.state.apps[0].sscResult, '5.00', '"GPA 5.00" is stored as the number 5.00');
    r = await submitTutor(s, { tuitionCodes: '1001 1002' });
    assert.equal(r.location.replace(/&wa=.*$/, ''), '/apply/success?done=0&dup=2'); assert.equal(s.fake.state.apps.length, 2, 'duplicates not stored');
    assert.match((await s.req(r.location)).text, /already applied/);
    r = await submitTutor(s, { tutorPhone: '01611111111', website: 'spam.com' });
    assert.equal(r.status, 303); assert.equal(s.fake.state.apps.length, 2, 'bot ignored');
    r = await submitTutor(s, { tutorPhone: '+8801811111111', tuitionCodes: '১০০১' });
    assert.equal(r.location.replace(/&wa=.*$/, ''), '/apply/success?done=1&dup=0'); assert.equal(s.fake.state.apps.at(-1).tutorPhone, '01811111111', 'Bangla digits and +88 understood');
    assert.equal((await s.req('/apply', { method: 'POST', form: tutorForm() })).status, 403, 'csrf enforced');
  } finally { await s.close(); }
});

test('admin workflow: application status, mark filled, closed tuition refuses applications, delete cascades', async () => {
  const s = await boot();
  try {
    await submitRequest(s); await submitTutor(s);
    await adminLogin(s);
    const appId = s.fake.state.apps[0]._id;
    assert.match((await adminPost(s, `/admin/applications/${appId}/status`, { status: 'selected' })).location, /1001\?ok=app-updated/);
    assert.equal(s.fake.state.apps[0].status, 'selected');
    assert.equal((await adminPost(s, '/admin/tuitions/1001/status', { status: 'bogus' })).status, 404);
    assert.match((await adminPost(s, '/admin/tuitions/1001/status', { status: 'filled' })).location, /ok=filled/);
    const adminCookie = s.jar.tf_admin; delete s.jar.tf_admin; await s.req('/lang/en');
    const page = (await s.req('/tuitions/1001')).text;
    assert.match(page, /already been filled/); assert.doesNotMatch(page, /Apply with the tutor form/);
    assert.match((await submitTutor(s, { tutorPhone: '01611111111' })).text, /No open tuition found with this ID: 1001/);
    assert.doesNotMatch((await s.req('/tuitions')).text, /Higher Math/, 'filled is not in the open list');
    s.jar.tf_admin = adminCookie;
    assert.match((await adminPost(s, '/admin/tuitions/1001/delete')).location, /ok=deleted/);
    assert.equal(s.fake.state.tuitions.length, 0); assert.equal(s.fake.state.apps.length, 0, 'applications removed too');
    assert.equal((await s.req('/admin/tuitions/1001')).status, 404);
  } finally { await s.close(); }
});

test('spam & double-submit: honeypot ignored, quick duplicate not stored twice', async () => {
  const s = await boot();
  try {
    let r = await submitRequest(s, { website: 'http://spam.example' });
    assert.equal(r.status, 303); assert.equal(s.fake.state.tuitions.length, 0);
    await submitRequest(s); await submitRequest(s);
    assert.equal(s.fake.state.tuitions.length, 1);
    await submitRequest(s, { subject: 'English' });
    assert.equal(s.fake.state.tuitions.length, 2);
  } finally { await s.close(); }
});

test('XSS: HTML typed by users is escaped everywhere', async () => {
  const s = await boot();
  try {
    const evil = '<script>alert(1)</script><img src=x onerror=alert(2)>';
    await submitRequest(s, { subject: evil, details: evil, guardianName: evil });
    await submitTutor(s, { tutorName: evil, university: evil, experience: evil });
    const pub = (await s.req('/tuitions')).text + (await s.req('/tuitions/1001')).text + (await s.req('/')).text;
    assert.ok(!pub.includes('<script>alert') && !pub.includes('<img src=x'), 'public pages escape'); assert.match(pub, /&lt;script&gt;/);
    await adminLogin(s);
    const admin = (await s.req('/admin')).text + (await s.req('/admin/tuitions/1001')).text;
    assert.ok(!admin.includes('<script>alert') && !admin.includes('<img src=x'), 'admin pages escape');
    const bad = await s.req('/tuitions?q=%3Cscript%3E&classLevel=%27%22&area=%3Cb%3E'); assert.equal(bad.status, 200); assert.ok(!bad.text.includes('<script>'));
  } finally { await s.close(); }
});

test('listing: search, class/medium/AREA filters, sorting, pagination, hostile query strings', async () => {
  const s = await boot();
  try {
    for (let i = 1; i <= 12; i++) {
      await submitRequest(s, { guardianPhone: `0171234${String(1000 + i)}`, subject: i % 2 ? `Math ${i}` : `English ${i}`, salary: String(1000 * i), classLevel: i > 6 ? 'class-9' : 'class-5', area: i <= 4 ? 'Laldighi' : 'Kolatoli' });
    }
    await s.req('/lang/en');
    let r = await s.req('/tuitions'); assert.match(r.text, /12 tuitions found/); assert.match(r.text, /Page 1 of 2/);
    assert.match((await s.req('/tuitions?page=2')).text, /Page 2 of 2/);
    assert.match((await s.req('/tuitions?page=999')).text, /Page 2 of 2/, 'page clamped');
    assert.match((await s.req('/tuitions?page=abc')).text, /Page 1 of 2/);
    assert.match((await s.req('/tuitions?q=math')).text, /6 tuitions found/);
    assert.match((await s.req('/tuitions?classLevel=class-9')).text, /6 tuitions found/);
    assert.match((await s.req('/tuitions?area=Laldighi')).text, /4 tuitions found/);
    assert.match((await s.req('/tuitions?area=Kolatoli&classLevel=class-9')).text, /6 tuitions found/);
    assert.match((await s.req('/tuitions?area=Narnia')).text, /12 tuitions found/, 'unknown area ignored');
    assert.match((await s.req('/tuitions?q=zzzz')).text, /No tuitions match/);
    r = await s.req('/tuitions?sort=salary'); assert.ok(r.text.indexOf('12,000') > -1 && r.text.indexOf('12,000') < r.text.indexOf('4,000'), 'highest salary first');
    for (const q of ['?q[$ne]=1', '?q=a&q=b', '?classLevel[$gt]=', '?area[$ne]=x', `?q=${'x'.repeat(5000)}`, '?page=-1', '?sort[]=x']) assert.equal((await s.req('/tuitions' + q)).status, 200, q);
  } finally { await s.close(); }
});

test('resilience: database down => friendly 503 (site stays up); too-large and malformed bodies handled', async () => {
  const s = await boot({ dbReady: false });
  try {
    assert.equal(JSON.parse((await s.req('/healthz')).text).db, 'down');
    for (const p of ['/', '/tuitions', '/tuitions/1001']) { const r = await s.req(p); assert.equal(r.status, 503, p); assert.equal(r.headers.get('retry-after'), '10'); assert.match(r.text, /আমরা শীঘ্রই ফিরে আসছি/); }
    for (const p of ['/privacy', '/request', '/apply', '/contact']) assert.equal((await s.req(p)).status, 200, p + ' still opens');
    const c = await s.csrf();
    assert.equal((await s.req('/request', { method: 'POST', form: { _csrf: c, ...guardianForm() } })).status, 503);
    assert.equal((await s.req('/apply', { method: 'POST', form: { _csrf: c, ...tutorForm() } })).status, 503);
    s.setDb(true);
    assert.equal((await s.req('/tuitions')).status, 200, 'recovers by itself');
    assert.equal((await s.req('/request', { method: 'POST', raw: `_csrf=${c}&details=${'a'.repeat(40000)}` })).status, 413);
    assert.ok([403, 400].includes((await s.req('/request', { method: 'POST', raw: '%E0%A4%A&&&=&_csrf' })).status));
    assert.equal((await s.req('/tuitions')).status, 200, 'still alive after bad requests');
  } finally { await s.close(); }
});

test('global rate limit answers 429 with a friendly page', async () => {
  const s = await boot({ limits: { global: { windowMs: 60000, max: 5 } } });
  try {
    let last; for (let i = 0; i < 8; i++) last = await s.req('/privacy');
    assert.equal(last.status, 429); assert.match(last.text, /অনেক বেশি অনুরোধ/);
    assert.equal((await s.req('/style.css')).status, 200, 'static files are not limited');
  } finally { await s.close(); }
});

test('static files and robots.txt are served', async () => {
  const s = await boot();
  try {
    for (const p of ['/style.css', '/app.js', '/img/favicon-64.png']) assert.equal((await s.req(p)).status, 200, p);
    assert.match((await s.req('/robots.txt')).text, /Disallow: \/admin/);
  } finally { await s.close(); }
});

test('OWNER ALERTS: guardian and tutor submissions notify the owner; failures and bad input never do', async () => {
  const notifier = fakeNotifier();
  const s = await boot({ notifier });
  try {
    await submitRequest(s, { guardianPhone: '', subject: '' });          // invalid -> nothing
    await submitRequest(s, { website: 'http://spam.example' });          // bot -> nothing
    assert.equal(notifier.calls.guardian.length, 0);
    await submitRequest(s);
    assert.equal(notifier.calls.guardian.length, 1);
    const g = notifier.calls.guardian[0];
    assert.equal(g.code, 1001); assert.equal(g.guardianPhone, GUARDIAN_PHONE); assert.equal(g.areaLabel, 'Kolatoli'); assert.equal(g.classLabel, 'Class 9');
    await submitRequest(s);                                              // quick duplicate -> no second alert
    assert.equal(notifier.calls.guardian.length, 1);
    await submitTutor(s, { tutorName: '' });                             // invalid -> nothing
    assert.equal(notifier.calls.tutor.length, 0);
    await submitTutor(s);
    assert.equal(notifier.calls.tutor.length, 1);
    assert.deepEqual(notifier.calls.tutor[0].codes, [1001]); assert.equal(notifier.calls.tutor[0].tutorPhone, TUTOR_PHONE);
    await submitTutor(s);                                                // duplicate application -> no alert/SMS again
    assert.equal(notifier.calls.tutor.length, 1);
  } finally { await s.close(); }

  const broken = { enabled: {}, guardianRequested() { throw new Error('boom'); }, tutorApplied() { throw new Error('boom'); }, async sendAcceptSms() { throw new Error('boom'); } };
  const s2 = await boot({ notifier: broken });
  try {
    assert.equal((await submitRequest(s2)).status, 303, 'a notifier crash does not break the guardian form');
    assert.equal((await submitTutor(s2)).status, 303, 'nor the tutor form');
    assert.equal(s2.fake.state.tuitions.length, 1); assert.equal(s2.fake.state.apps.length, 1);
  } finally { await s2.close(); }
});

test('ACCEPT TUTOR (admin only): SMS carries tuition ID, location and guardian number; result is shown to the owner', async () => {
  const notifier = fakeNotifier();
  const s = await boot({ notifier });
  try {
    await submitRequest(s, { address: 'House 12, Road 3, near Kolatoli mosque' });
    await submitTutor(s);
    const appId = s.fake.state.apps[0]._id;
    // not signed in: nothing happens
    let r = await s.req(`/admin/applications/${appId}/accept`, { method: 'POST', form: { _csrf: await s.csrf() } });
    assert.equal(r.status, 303); assert.match(r.location, /^\/admin\/login/); assert.equal(notifier.calls.accept.length, 0);
    await adminLogin(s);
    assert.equal((await s.req(`/admin/applications/${appId}/accept`, { method: 'POST', form: { _csrf: 'forged.token' } })).status, 403, 'csrf enforced');
    assert.equal(notifier.calls.accept.length, 0);
    r = await adminPost(s, `/admin/applications/${appId}/accept`);
    assert.match(r.location, /\/admin\/tuitions\/1001\?ok=accepted-sms$/);
    const sent = notifier.calls.accept[0];
    assert.equal(sent.phone, TUTOR_PHONE); assert.equal(sent.code, 1001); assert.equal(sent.guardianName, 'Rahim Uddin');
    assert.equal(sent.guardianPhone, GUARDIAN_PHONE); assert.equal(sent.location, 'Kolatoli, House 12, Road 3, near Kolatoli mosque');
    assert.equal(s.fake.state.apps[0].status, 'selected'); assert.equal(s.fake.state.apps[0].lastSms.ok, true);
    const page = (await s.req('/admin/tuitions/1001?ok=accepted-sms')).text;
    assert.match(page, /Tutor accepted\. SMS sent/); assert.match(page, /SMS sent to the tutor/); assert.match(page, /House 12, Road 3/); assert.match(page, /Resend acceptance SMS/);
    assert.equal((await adminPost(s, '/admin/applications/64b000000000000000000999/accept')).status, 404);
  } finally { await s.close(); }

  for (const [result, flash] of [[{ ok: false, error: 'gateway code 1002' }, 'accepted-smsfail'], [{ ok: false, skipped: true, error: 'SMS is not set up' }, 'accepted-nosms']]) {
    const s2 = await boot({ notifier: fakeNotifier({ acceptResult: result }) });
    try {
      await submitRequest(s2); await submitTutor(s2); await adminLogin(s2);
      const r2 = await adminPost(s2, `/admin/applications/${s2.fake.state.apps[0]._id}/accept`);
      assert.match(r2.location, new RegExp(`ok=${flash}$`));
      assert.equal(s2.fake.state.apps[0].status, 'selected', 'tutor is still marked selected');
      const html = (await s2.req(r2.location)).text;
      if (flash === 'accepted-smsfail') { assert.match(html, /could NOT be sent/); assert.match(html, /gateway code 1002/); } else assert.match(html, /SMS is not set up/);
    } finally { await s2.close(); }
  }
});

test('PRIVATE ADDRESS: never on public pages; the public never learns what the SMS said', async () => {
  const s = await boot();
  try {
    await submitRequest(s, { address: 'House 12, Road 3, secret lane' });
    await submitTutor(s);
    for (const lang of ['en', 'bn']) {
      await s.req(`/lang/${lang}`);
      for (const p of ['/', '/tuitions', '/tuitions/1001', '/tuitions?q=secret', '/request/success?code=1001', '/apply/success?done=1&dup=0']) {
        const page = (await s.req(p)).text;
        assert.ok(!page.includes('secret lane') && !page.includes('House 12'), 'address leaked on ' + p);
      }
    }
    await adminLogin(s);
    assert.match((await s.req('/admin/tuitions/1001')).text, /House 12, Road 3, secret lane/);
  } finally { await s.close(); }
});

test('SPEED: pages are gzip-compressed when the browser supports it; static files use ETag caching', async () => {
  const s = await boot();
  try {
    await submitRequest(s);
    const plain = await rawGet(s.port, '/tuitions', { 'accept-encoding': 'identity' });
    assert.equal(plain.headers['content-encoding'], undefined);
    const gz = await rawGet(s.port, '/tuitions', { 'accept-encoding': 'gzip' });
    assert.equal(gz.headers['content-encoding'], 'gzip'); assert.match(gz.headers.vary || '', /Accept-Encoding/i);
    assert.ok(zlib.gunzipSync(gz.body).toString().includes('Higher Math'), 'decompressed page is the real page');
    assert.ok(gz.body.length < plain.body.length * 0.6, `gzip is much smaller (${gz.body.length} vs ${plain.body.length} bytes)`);
    const css = await rawGet(s.port, '/style.css', { 'accept-encoding': 'gzip' });
    assert.equal(css.headers['content-encoding'], 'gzip'); assert.match(css.headers['content-type'], /text\/css/); assert.ok(zlib.gunzipSync(css.body).toString().includes(':root'));
    const etag = css.headers.etag; assert.ok(etag);
    assert.equal((await rawGet(s.port, '/style.css', { 'accept-encoding': 'gzip', 'if-none-match': etag })).status, 304, 'unchanged file is not sent again');
    const noGz = await rawGet(s.port, '/style.css', { 'accept-encoding': 'identity' }); assert.equal(noGz.headers['content-encoding'], undefined); assert.ok(noGz.body.toString().includes(':root'));
    const js = await rawGet(s.port, '/app.js', { 'accept-encoding': 'gzip' }); assert.equal(js.headers['content-encoding'], 'gzip');
    assert.equal((await s.req('/robots.txt')).status, 200);
    // the same page through fetch (which unzips automatically) is still correct for everybody
    assert.match((await s.req('/tuitions')).text, /Higher Math/);
  } finally { await s.close(); }
});

test('CROWD PROTECTION: when far too many pages are requested at once, extras get a friendly "retry" page and the server stays healthy', async () => {
  const s = await boot({ maxInFlight: 3 });
  try {
    await submitRequest(s);
    s.fake.tuitions.latestOpen = () => new Promise((r) => setTimeout(() => r([]), 250)); // slow database
    const replies = await Promise.all(Array.from({ length: 12 }, () => s.req('/')));
    const ok = replies.filter((r) => r.status === 200).length; const busy = replies.filter((r) => r.status === 503);
    assert.ok(ok >= 3, 'the first ones are served normally'); assert.ok(busy.length >= 5, 'the extra ones are shed: ' + busy.length);
    assert.ok(busy.every((r) => r.headers.get('retry-after') === '5')); assert.match(busy[0].text, /আমরা শীঘ্রই ফিরে আসছি/);
    assert.equal(ok + busy.length, 12, 'nothing else went wrong (no 500s, no hangs)');
    assert.equal((await s.req('/healthz')).status, 200, 'health check is never shed');
    s.fake.tuitions.latestOpen = async () => [];
    assert.equal((await s.req('/')).status, 200, 'back to normal at once');
  } finally { await s.close(); }
});

test('PAGE CACHE: busy public pages are built once and shared; forms, admin and errors are never cached', async () => {
  const s = await boot({ pageCacheMs: 60000 });
  try {
    await submitRequest(s);
    let calls = 0; const orig = s.fake.tuitions.listPublic;
    s.fake.tuitions.listPublic = (...a) => { calls += 1; return orig(...a); };
    const first = await s.req('/tuitions'); const second = await s.req('/tuitions');
    assert.equal(first.headers.get('x-page-cache'), null); assert.equal(second.headers.get('x-page-cache'), 'HIT');
    assert.equal(calls, 1, 'the second visitor did not cost a database query');
    assert.equal(second.text, first.text);
    const gz = await rawGet(s.port, '/tuitions', { 'accept-encoding': 'gzip' }); assert.equal(gz.headers['x-page-cache'], 'HIT'); assert.equal(gz.headers['content-encoding'], 'gzip');
    assert.ok(zlib.gunzipSync(gz.body).toString().includes('Higher Math'));
    // each language and each address has its own entry
    await s.req('/lang/en'); const en = await s.req('/tuitions'); assert.match(en.text, /<html lang="en">/); assert.equal(en.headers.get('x-page-cache'), null);
    assert.equal((await s.req('/tuitions?q=math')).headers.get('x-page-cache'), null);
    // the cached pages contain no token, so sharing them is safe
    for (const p of ['/', '/tuitions', '/tuitions/1001']) { const r = await s.req(p); await s.req(p); const again = await s.req(p); assert.ok(!again.text.includes('_csrf'), 'no form token on ' + p); assert.equal(again.headers.get('x-page-cache'), 'HIT'); }
    // forms, errors and the admin panel are never served from the cache
    for (const p of ['/request', '/apply', '/contact', '/nope', '/tuitions/9999']) { await s.req(p); assert.equal((await s.req(p)).headers.get('x-page-cache'), null, p); }
    await adminLogin(s); await s.req('/admin'); assert.equal((await s.req('/admin')).headers.get('x-page-cache'), null);
    assert.equal((await s.req('/tuitions', { method: 'POST', form: {} })).headers.get('x-page-cache'), null);
    // every visitor still gets their own CSRF cookie even when the page itself came from the cache
    delete s.jar.tf_csrf; const withCookie = await s.req('/tuitions'); assert.equal(withCookie.headers.get('x-page-cache'), 'HIT'); assert.ok(s.jar.tf_csrf, 'csrf cookie set');
  } finally { await s.close(); }
});

test('ADMIN WHATSAPP BUTTONS: many tutors can apply to one tuition; guardian and tutor buttons carry the details', async () => {
  const s = await boot();
  try {
    await submitRequest(s, { address: 'House 12, Road 3' });
    await submitTutor(s);                                                              // Karim
    await submitTutor(s, { tutorName: 'Salma Akter', tutorPhone: '01811223344' });    // a second tutor on the SAME tuition
    await submitTutor(s, { tutorName: 'Nasir Uddin', tutorPhone: '01622334455' });    // and a third
    assert.equal(s.fake.state.apps.length, 3, 'many tutors can apply to one tuition');
    await submitTutor(s);                                                              // the SAME tutor again: not stored twice
    assert.equal(s.fake.state.apps.length, 3);
    await adminLogin(s);
    const det = (await s.req('/admin/tuitions/1001')).text;
    assert.match(det, /Chat with Guardian/); assert.match(det, /Send Tutor Full Details to Guardian/);
    assert.equal((det.match(/Chat with Tutor/g) || []).length, 3);
    assert.equal((det.match(/Send Tuition & Guardian Details to Tutor/g) || []).length, 3);
    const hrefs = [...det.matchAll(/href="(https:\/\/wa\.me\/88[^"]+)"/g)].map((m) => decodeURIComponent(m[1].replace(/&#39;/g, "'")));
    const toKarim = hrefs.filter((h) => h.startsWith('https://wa.me/88' + TUTOR_PHONE + '?text=')).join(' ');
    assert.ok(toKarim.includes(GUARDIAN_PHONE) && toKarim.includes('1001'), 'the tutor gets the guardian number and the tuition ID');
    assert.ok(!toKarim.includes('01811223344'), 'a tutor never gets another tutor\'s number');
  } finally { await s.close(); }
});

test('SUCCESS PAGES: only a plain WhatsApp link can be shown (a crafted address cannot inject another link)', async () => {
  const s = await boot();
  try {
    for (const p of ['/request/success?code=1001', '/apply/success?done=1&dup=0']) {
      for (const evil of ['javascript:alert(1)', 'https://evil.example/x', 'https://wa.me/8801575866309?text=a"onmouseover="x']) {
        const t = (await s.req(`${p}&wa=${encodeURIComponent(evil)}`)).text;
        assert.doesNotMatch(t, /href="(?:javascript:|https:\/\/evil)|onmouseover="/, evil); // (the language-switch link may echo the address-bar text, escaped, but never as a link target of its own)
      }
      const good = 'https://wa.me/8801575866309?text=' + encodeURIComponent('Hello Bangla: রহিম');
      assert.ok((await s.req(`${p}&wa=${encodeURIComponent(good)}`)).text.includes(good));
    }
  } finally { await s.close(); }
});

test('TUTOR LOCATION: the tutor form asks for it, it is stored, and the owner sees it', async () => {
  const s = await boot();
  try {
    await submitRequest(s);
    assert.equal((await submitTutor(s, { location: '' })).status, 422, 'location is required');
    assert.equal((await submitTutor(s, { location: 'কলাতলী' })).status, 303);
    assert.equal(s.fake.state.apps[0].location, 'Kolatoli', 'a Bangla name of a listed place is stored under its standard name');
    assert.equal((await submitTutor(s, { tutorName: 'Salma Akter', tutorPhone: '01811223344', location: 'Maijghata' })).status, 303);
    assert.equal(s.fake.state.apps[1].location, 'Maijghata', 'a place that is not in the list is kept as typed');
    await adminLogin(s);
    const det = (await s.req('/admin/tuitions/1001')).text;
    assert.match(det, /<dt>Location<\/dt><dd>Kolatoli<\/dd>/); assert.match(det, /<dt>Location<\/dt><dd>Maijghata<\/dd>/);
  } finally { await s.close(); }
});

test('HOME CONTACT CARD + FOOTER: WhatsApp, Facebook and QR buttons carry their logos; the new banner is used', async () => {
  const s = await boot();
  try {
    const home = (await s.req('/')).text;
    const card = home.slice(home.indexOf('btn btn-whatsapp btn-sm') - 60);
    const buttons = [...card.matchAll(/<a class="btn [^"]*"[^>]*>([\s\S]*?)<\/a>/g)].slice(0, 3).map((m) => m[1]);
    assert.equal(buttons.length, 3);
    for (const b of buttons) assert.match(b, /<svg[^>]*class="icon"/, 'each contact button has an icon');
    assert.match(buttons[1], /#1877F2/, 'Facebook button: the blue Facebook logo');
    assert.match(home, /\/img\/banner-v4\.jpg/); assert.match(home, /banner-v4-768\.jpg 768w/); assert.doesNotMatch(home, /banner-v[23]/);
    assert.equal((home.match(/<footer[\s\S]*<\/footer>/) || [''])[0].match(/<svg/g).length >= 3, true, 'footer: call, WhatsApp, Facebook icons');
  } finally { await s.close(); }
});

test('POSTER & FACEBOOK POST (admin only): made from one tuition, never with guardian details', async () => {
  const s = await boot();
  try {
    await submitRequest(s, { address: 'Secret Road 12', subject: 'পদার্থবিজ্ঞান', details: 'call me on 01700000000' });
    assert.equal((await s.req('/admin/poster?code=1001')).status, 303, 'login needed');
    assert.equal((await s.req('/admin/poster')).status, 303);
    await adminLogin(s);
    const page = (await s.req('/admin/poster?code=1001')).text;
    assert.match(page, /id="poster-data"/); assert.match(page, /id="post"/); assert.match(page, /src="\/poster-maker\.js/); assert.doesNotMatch(page, /<script>|<style>| style="/);
    assert.match(page, /টিউশন কোড: #1001/); assert.match(page, /\/apply\?code=1001/); assert.match(page, /chat\.whatsapp\.com\//); assert.match(page, /facebook\.com\//); assert.match(page, /মিডিয়া ফি: প্রথম মাসের বেতনের ৫০%/);
    for (const secret of [GUARDIAN_PHONE, 'Rahim', 'Secret Road', '01700000000']) assert.ok(!page.includes(secret), 'not on the poster page: ' + secret);
    assert.equal((await s.req('/admin/poster?code=9999')).status, 404, 'unknown tuition');
    assert.match((await s.req('/admin/poster')).text, /Tuition poster maker/);          // plain maker still opens
    assert.match((await s.req('/admin/tuitions/1001')).text, /href="\/admin\/poster\?code=1001"/);
    assert.match((await s.req('/admin')).text, /href="\/admin\/poster\?code=1001"/);
  } finally { await s.close(); }
});
