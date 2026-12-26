'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeBdMobile, toBanglaDigits, whatsappLink, telLink, formatBdMobile } = require('../utils/phone');
const { cleanLine, cleanMultiline, escapeRegex, safeNext, buildQuery } = require('../utils/text');
const T = require('../utils/tokens');
const { validateGuardianRequest, validateTutorApplication, parseTuitionCodes } = require('../utils/validation');
const { dictionaries, translate, timeAgo } = require('../i18n');
const { loadConfig } = require('../config');

test('phone: accepts every normal way Bangladeshis type a number', () => {
  for (const ok of ['01712345678', '1712345678', '+8801712345678', '8801712345678', '008801712345678', '0171-234 5678', '০১৭১২৩৪৫৬৭৮', '+৮৮০১৭১২৩৪৫৬৭৮']) {
    assert.equal(normalizeBdMobile(ok), '01712345678', ok);
  }
});
test('phone: rejects bad numbers', () => {
  for (const bad of ['', 'abc', '0171234567', '017123456789', '01212345678', '02-9556677', null, undefined, '8801212345678']) {
    assert.equal(normalizeBdMobile(bad), null, String(bad));
  }
});
test('phone: links and formatting', () => {
  assert.equal(whatsappLink('01712345678'), 'https://wa.me/8801712345678');
  assert.equal(telLink('01712345678'), 'tel:+8801712345678');
  assert.equal(formatBdMobile('01712345678'), '01712 345678');
  assert.equal(toBanglaDigits('2026'), '২০২৬');
});

test('text: cleaning keeps Bangla joiners, removes control/bidi characters', () => {
  assert.equal(cleanLine('  a \n\t b  '), 'a b');
  assert.equal(cleanLine('x\u202Ey\u0000z'), 'xyz');
  assert.equal(cleanLine(['a']), '');
  assert.equal(cleanLine({ $ne: 1 }), '');
  assert.ok(cleanLine('র\u200Dযাব').includes('\u200D'), 'ZWJ must survive');
  assert.equal(cleanMultiline('a\r\n\r\n\r\n\r\nb  c'), 'a\n\nb c');
});
test('text: regex escaping, safe redirects, query builder', () => {
  assert.equal(new RegExp(escapeRegex('a.b(c)*')).test('a.b(c)*'), true);
  assert.equal(new RegExp(escapeRegex('a.b')).test('axb'), false);
  assert.equal(safeNext('/tuitions?x=1'), '/tuitions?x=1');
  for (const bad of ['//evil.com', 'https://evil.com', '/\\evil.com', 'javascript:alert(1)', '/a\nb', 'x', null, '/admin'.padEnd(400, 'a')]) assert.equal(safeNext(bad), null, String(bad));
  assert.equal(safeNext('/other', '/admin'), null);
  assert.equal(buildQuery({ a: '1', b: '', c: undefined, d: 'x y' }), '?a=1&d=x+y');
});

test('tokens: admin token signs, expires and cannot be forged', () => {
  const s = 'secret-secret-secret';
  const tok = T.createAdminToken(s, 1000, 5000);
  assert.equal(T.verifyAdminToken(s, tok, 5500), true);
  assert.equal(T.verifyAdminToken(s, tok, 6001), false, 'expired');
  assert.equal(T.verifyAdminToken('other-secret-secret!', tok, 5500), false, 'wrong secret');
  const [v, , sig] = tok.split('.');
  assert.equal(T.verifyAdminToken(s, `${v}.99999999999999.${sig}`, 5500), false, 'tampered expiry');
  for (const junk of [undefined, null, '', 'a.b', 'v1.x.y', 123]) assert.equal(T.verifyAdminToken(s, junk, 0), false);
});
test('tokens: csrf token validates only when signed by our secret', () => {
  const s = 'secret-secret-secret';
  const t = T.createCsrfToken(s);
  assert.equal(T.isValidCsrfToken(s, t), true);
  assert.equal(T.isValidCsrfToken('another-secret-123456', t), false);
  assert.equal(T.isValidCsrfToken(s, 'abc.def'), false);
  assert.equal(T.isValidCsrfToken(s, undefined), false);
});

const goodGuardian = () => ({
  guardianName: 'Rahim Uddin', guardianPhone: '01712345678', subject: 'Math', classLevel: 'class-8', medium: 'bangla',
  studentGender: 'male', tutorGender: 'any', area: 'Kolatoli', daysPerWeek: '3', salary: '5,000', consent: 'on',
});
test('validation: valid guardian form produces typed data', () => {
  const v = validateGuardianRequest(goodGuardian());
  assert.equal(v.ok, true);
  assert.equal(v.data.salary, 5000);
  assert.equal(v.data.daysPerWeek, 3);
  assert.equal(v.data.guardianPhone, '01712345678');
  assert.equal(v.isBot, false);
});
test('validation: Bangla digits in salary/days/phone are understood', () => {
  const v = validateGuardianRequest({ ...goodGuardian(), salary: '৫,০০০', daysPerWeek: '৪', guardianPhone: '০১৮১২৩৪৫৬৭৮' });
  assert.equal(v.ok, true);
  assert.equal(v.data.salary, 5000); assert.equal(v.data.daysPerWeek, 4); assert.equal(v.data.guardianPhone, '01812345678');
});
test('validation: each bad field gets its own error key', () => {
  const v = validateGuardianRequest({ guardianName: 'a', guardianPhone: '123', subject: '', classLevel: '', medium: '', studentGender: 'x', tutorGender: 'robot', area: '', daysPerWeek: '9', salary: '', details: 'x'.repeat(1001) });
  assert.equal(v.ok, false);
  for (const f of ['guardianName', 'guardianPhone', 'subject', 'classLevel', 'medium', 'studentGender', 'tutorGender', 'area', 'daysPerWeek', 'salary', 'details', 'consent']) assert.ok(v.errors[f], `expected error for ${f}`);
  assert.equal(v.data, null);
});
test('validation: unknown fields (status, code, _id) are never copied', () => {
  const v = validateGuardianRequest({ ...goodGuardian(), status: 'open', code: 1, _id: 'x', isAdmin: 'true' });
  assert.deepEqual(Object.keys(v.data).sort(), ['address', 'area', 'areaOther', 'classLevel', 'daysPerWeek', 'details', 'guardianName', 'guardianPhone', 'institution', 'medium', 'preferredTime', 'salary', 'salaryText', 'studentGender', 'subject', 'tutorDepartment', 'tutorGender']);
});
test('validation: NoSQL-injection style values become plain errors, not queries', () => {
  const v = validateGuardianRequest({ ...goodGuardian(), guardianPhone: { $ne: '' }, subject: ['a', 'b'] });
  assert.equal(v.ok, false);
  assert.ok(v.errors.guardianPhone && v.errors.subject);
});
const goodTutor = () => ({
  tutorName: 'Karim Hossain', university: 'Cox Bazar International University', tutorPhone: '01912345678', sscSchool: 'Town High School',
  department: 'CSE', location: 'Kolatoli', sscResult: 'GPA 5.00', hscCollege: 'City College', hscResult: 'GPA 4.83', experience: '2 years', tuitionCodes: '1001, ১০০২',
});
test('validation: honeypot flags bots; tutor form works with every new field', () => {
  assert.equal(validateGuardianRequest({ ...goodGuardian(), website: 'http://spam' }).isBot, true);
  const ok = validateTutorApplication(goodTutor());
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.codes, [1001, 1002]);
  assert.deepEqual(Object.keys(ok.data).sort(), ['department', 'experience', 'hscCollege', 'hscResult', 'location', 'sscResult', 'sscSchool', 'tutorName', 'tutorPhone', 'university']);
  assert.equal(ok.data.tutorPhone, '01912345678');
  const bad = validateTutorApplication({});
  assert.deepEqual(Object.keys(bad.errors).sort(), ['department', 'experience', 'hscCollege', 'hscResult', 'location', 'sscResult', 'sscSchool', 'tuitionCodes', 'tutorName', 'tutorPhone', 'university']);
  assert.equal(validateTutorApplication({ ...goodTutor(), tutorPhone: '123' }).errors.tutorPhone.key, 'err.phoneShort', 'fewer than 11 digits = the number is short');
  assert.equal(validateTutorApplication({ ...goodTutor(), tutorPhone: '02123456789' }).errors.tutorPhone.key, 'err.phone', '11 digits but not a mobile number = not valid');
});
test('validation: tuition code list parsing', () => {
  assert.deepEqual(parseTuitionCodes('1001').codes, [1001]);
  assert.deepEqual(parseTuitionCodes('1001,1001 ১০০২;1003').codes, [1001, 1002, 1003]);
  assert.equal(parseTuitionCodes('').error.key, 'err.required');
  assert.equal(parseTuitionCodes('abc').error.key, 'err.codesFormat');
  assert.equal(parseTuitionCodes('1 2 3 4 5 6').error.key, 'err.codesMax');
  assert.equal(parseTuitionCodes('12345678901').error.key, 'err.codesFormat');
});
test('validation: the area is typed or picked; a known place is stored as that place, other text is kept as typed', () => {
  const area = (a, extra = {}) => validateGuardianRequest({ ...goodGuardian(), area: a, ...extra });
  assert.equal(area('Pahartali').data.area, 'Pahartali');
  assert.equal(area('kolatoli').data.area, 'Kolatoli', 'any letter case');
  assert.equal(area('কলাতলী').data.area, 'Kolatoli', 'Bangla name of a place');
  const typed = area('Dhaka'); assert.equal(typed.ok, true); assert.equal(typed.data.area, 'Other'); assert.equal(typed.data.areaOther, 'Dhaka');
  assert.equal(area('').errors.area.key, 'err.required');
  assert.equal(area('x'.repeat(81)).errors.area.key, 'err.maxLength');
  const old = area('Other', { areaOther: 'Eidgaon bazar, near the bridge' });                 // an old form post still works
  assert.equal(old.ok, true); assert.equal(old.data.areaOther, 'Eidgaon bazar, near the bridge');
  assert.equal(area('Other', { areaOther: '' }).errors.area.key, 'err.required');
  assert.equal(area('Kolatoli', { areaOther: 'ignored text' }).data.areaOther, '');
});
test('validation: private address is optional and limited', () => {
  assert.equal(validateGuardianRequest({ ...goodGuardian(), address: 'House 12, Road 3' }).data.address, 'House 12, Road 3');
  assert.equal(validateGuardianRequest({ ...goodGuardian() }).data.address, '');
  assert.equal(validateGuardianRequest({ ...goodGuardian(), address: 'x'.repeat(151) }).errors.address.key, 'err.maxLength');
});
test('options: area list is unique and bilingual, and has Cox’s Bazar places and "Other"', () => {
  const O = require('../utils/options');
  assert.equal(new Set(O.AREA_VALUES).size, O.AREA_VALUES.length);
  assert.ok(O.OPTIONS.areas.every((a) => a.en && a.bn && a.value));
  for (const need of ['Kolatoli', 'Laldighi', 'Bazar Ghata', 'Sugandha Point', 'Jhilongja', 'Khurushkul', 'Pokkhali', 'Other']) assert.ok(O.AREA_VALUES.includes(need), need);
});
test('institutions: suggestion lists for schools, colleges and universities', () => {
  const { INSTITUTIONS, institutionNames } = require('../utils/institutions');
  assert.ok(INSTITUTIONS.length >= 25);
  assert.ok(INSTITUTIONS.every((x) => ['kindergarten', 'primary', 'school', 'madrasah', 'college', 'higher'].includes(x.type) && x.en));
  const higher = institutionNames(['higher', 'college'], 'en');
  assert.ok(higher.includes('Cox’s Bazar International University (CBIU)') && institutionNames(['higher', 'college'], 'bn').includes('কক্সবাজার সরকারি কলেজ'));
  assert.ok(institutionNames(['school'], 'en').some((n) => /High School/.test(n)));
  assert.ok(!institutionNames(['school'], 'en').some((n) => /University/.test(n)));
});
test('crypto: AES-GCM round trip, tamper detection, wrong key, keyed hash', () => {
  const { createVault } = require('../utils/crypto');
  const v = createVault('a'.repeat(40)); const t = v.encrypt('01712345678');
  assert.equal(v.decrypt(t), '01712345678'); assert.ok(!t.includes('0171')); assert.notEqual(v.encrypt('01712345678'), t, 'fresh random IV every time');
  assert.equal(v.decrypt(t.slice(0, -2) + 'AA'), null, 'tampering detected');
  assert.equal(createVault('b'.repeat(40)).decrypt(t), null, 'wrong key');
  for (const junk of [undefined, null, '', 'v1.a', 'plain text', 'v2.a.b.c']) assert.equal(v.decrypt(junk), null);
  assert.equal(v.hash('01712345678'), v.hash('01712345678')); assert.notEqual(v.hash('01712345678'), createVault('b'.repeat(40)).hash('01712345678'));
  assert.equal(v.decrypt(v.encrypt('বাংলা ঠিকানা')), 'বাংলা ঠিকানা', 'Bangla survives');
  assert.throws(() => createVault('short'));
});

test('i18n: English and Bangla have exactly the same keys and placeholders', () => {
  const en = Object.keys(dictionaries.en); const bn = Object.keys(dictionaries.bn);
  assert.deepEqual(en.filter((k) => !(k in dictionaries.bn)), [], 'missing in bn');
  assert.deepEqual(bn.filter((k) => !(k in dictionaries.en)), [], 'missing in en');
  const ph = (s) => (s.match(/\{\w+\}/g) || []).sort().join(',');
  for (const k of en) {
    assert.equal(ph(dictionaries.bn[k]), ph(dictionaries.en[k]), `placeholders differ in ${k}`);
    assert.ok(dictionaries.bn[k].trim().length > 0 && dictionaries.en[k].trim().length > 0, `empty text ${k}`);
  }
});
test('i18n: numbers are formatted per language; strings untouched', () => {
  assert.equal(translate('en', 'list.count', { count: 12 }), '12 tuitions found');
  assert.equal(translate('bn', 'list.count', { count: 12 }), '১২টি টিউশন পাওয়া গেছে');
  assert.equal(translate('bn', 'req.successText', { code: '1001' }).includes('1001'), true);
  assert.equal(translate('en', 'no.such.key'), 'no.such.key');
  assert.match(timeAgo(new Date(Date.now() - 3 * 86400000), 'en'), /3 days ago/);
  assert.match(timeAgo(new Date(Date.now() - 3 * 86400000), 'bn'), /৩ দিন আগে/);
});

test('config: safe defaults and clear warnings, never a crash', () => {
  const c = loadConfig({});
  assert.equal(c.port, 3000); assert.equal(c.adminEnabled, false); assert.ok(c.sessionSecret.length >= 32);
  assert.ok(c.warnings.length >= 2); assert.equal(c.defaultLang, 'bn'); assert.equal(c.trustProxy, false);
  assert.equal(loadConfig({ PORT: 'abc' }).port, 3000);
  assert.equal(loadConfig({ NODE_ENV: 'production' }).trustProxy, 1);
  assert.equal(loadConfig({ NODE_ENV: 'production' }).publicDns, false);
  assert.equal(loadConfig({}).publicDns, true);
  assert.equal(loadConfig({ ADMIN_USER: 'o', ADMIN_PASSWORD: 'short' }).adminEnabled, false);
  assert.equal(loadConfig({ ADMIN_USER: 'o', ADMIN_PASSWORD: 'long-enough-pw' }).adminEnabled, true);
  assert.equal(loadConfig({ CONTACT_PHONE: '+8801712345678' }).site.contactPhone, '01712345678');
  assert.equal(loadConfig({ CONTACT_PHONE: 'abc' }).site.contactPhone, '01575866309', 'bad value falls back to the business number');
  const d = loadConfig({});
  assert.equal(d.site.contactPhone, '01575866309');
  assert.equal(d.site.facebookUrl, 'https://www.facebook.com/share/19uds4JKv1/');
  assert.equal(d.autoPublish, true); assert.equal(d.site.showGuardianName, true);
  assert.equal(d.site.qrWhatsapp, true); assert.equal(d.site.qrFacebook, true);
  assert.equal(loadConfig({ AUTO_PUBLISH: 'false' }).autoPublish, false);
  assert.equal(loadConfig({ SHOW_GUARDIAN_NAME: 'false' }).site.showGuardianName, false);
  assert.equal(loadConfig({ CONTACT_PHONE: '01711111111' }).site.qrWhatsapp, false, 'QR hidden when the number changes');
  assert.equal(loadConfig({ FACEBOOK_URL: 'https://facebook.com/other' }).site.qrFacebook, false);
});

test('config: DATA_KEY rules and alert channels', () => {
  const dev = loadConfig({}); assert.equal(dev.dataKeyReady, true); assert.ok(dev.warnings.some((w) => /DATA_KEY/.test(w)));
  const prodNoKey = loadConfig({ NODE_ENV: 'production' }); assert.equal(prodNoKey.dataKeyReady, false);
  assert.equal(loadConfig({ NODE_ENV: 'production', DATA_KEY: 'k'.repeat(32) }).dataKeyReady, true);
  assert.equal(loadConfig({ NODE_ENV: 'production', DATA_KEY: 'short' }).dataKeyReady, false);
  const n0 = loadConfig({}).notify; assert.equal(n0.smsEnabled, false); assert.equal(n0.whatsappEnabled, false); assert.equal(n0.telegramEnabled, false);
  const n1 = loadConfig({ OWNER_PHONE: '+8801711111111', SMS_PROVIDER: 'bulksmsbd', SMS_API_KEY: 'k', SMS_SENDER_ID: 's', CALLMEBOT_APIKEY: 'c', TELEGRAM_BOT_TOKEN: 't', TELEGRAM_CHAT_ID: '1' }).notify;
  assert.equal(n1.ownerPhone, '01711111111'); assert.ok(n1.ownerSmsEnabled && n1.whatsappEnabled && n1.telegramEnabled && n1.smsEnabled);
  assert.equal(loadConfig({ SMS_PROVIDER: 'bulksmsbd' }).notify.smsEnabled, false, 'key and sender id are required');
  assert.ok(loadConfig({ SMS_PROVIDER: 'bulksmsbd' }).warnings.some((w) => /SMS is OFF/.test(w)));
  assert.equal(loadConfig({ NOTIFY_INCLUDE_PHONE: 'false' }).notify.includePhone, false);
  assert.ok(loadConfig({ ADMIN_USER: 'o', ADMIN_PASSWORD: 'short-pass' }).warnings.some((w) => /ADMIN_PASSWORD is short/.test(w)));
  assert.equal(loadConfig({ MAX_INFLIGHT: '50' }).maxInFlight, 50); assert.equal(loadConfig({ MAX_INFLIGHT: 'x' }).maxInFlight, 200);
});

test('validation: SSC / HSC result must be a number from 1.00 to 5.00 (stored with two decimals)', () => {
  const { parseGpa } = require('../utils/validation');
  for (const [raw, stored] of [['5', '5.00'], ['5.00', '5.00'], ['1', '1.00'], ['1.00', '1.00'], ['4.83', '4.83'], ['4,83', '4.83'], ['GPA 4.83', '4.83'], ['৪.৮৩', '4.83'], [' 3.5 ', '3.50']]) assert.equal(parseGpa(raw), stored, raw);
  for (const bad of ['', '0', '0.99', '5.01', '5.5', '6', '10', '4.833', 'A+', 'first division', '-3']) assert.equal(parseGpa(bad), null, bad);
  const bad = validateTutorApplication({ ...goodTutor(), sscResult: '5.01', hscResult: '0.99' });
  assert.equal(bad.errors.sscResult.key, 'err.gpa'); assert.equal(bad.errors.hscResult.key, 'err.gpa');
  assert.equal(validateTutorApplication({ ...goodTutor(), sscResult: '', hscResult: '' }).errors.sscResult.key, 'err.required');
  const ok = validateTutorApplication({ ...goodTutor(), sscResult: 'GPA 5', hscResult: '৪.৮' });
  assert.equal(ok.ok, true); assert.equal(ok.data.sscResult, '5.00'); assert.equal(ok.data.hscResult, '4.80');
});

test('departments: typed text is understood (any letter case, Bangla or English); unknown departments are kept as typed', () => {
  const P = require('../utils/pickLists');
  assert.equal(P.resolveDepartment('cse'), 'CSE');
  assert.equal(P.resolveDepartment('সিএসই (CSE) – Computer Science & Engineering'), 'CSE');
  assert.equal(P.resolveDepartment('EEE – Electrical & Electronic Engineering'), 'EEE');
  assert.equal(P.resolveDepartment('Fine Arts'), 'Fine Arts');
  assert.equal(P.resolveDepartment(''), '');
  const cse = P.DEPARTMENTS.find((x) => x.value === 'CSE'); const eee = P.DEPARTMENTS.find((x) => x.value === 'EEE');
  assert.match(cse.bn, /সিএসই \(CSE\) – Computer Science & Engineering/); assert.match(eee.bn, /ইইই \(EEE\) – Electrical & Electronic Engineering/);
  assert.equal(validateTutorApplication({ ...goodTutor(), department: 'cse' }).data.department, 'CSE');
  assert.equal(validateTutorApplication({ ...goodTutor(), department: 'Fine Arts' }).data.department, 'Fine Arts');
  assert.equal(validateGuardianRequest({ ...goodGuardian(), tutorDepartment: 'eee' }).data.tutorDepartment, 'EEE');
});

test('pick lists: each tutor box shows only the right kind of institution', () => {
  const { institutionIndex } = require('../utils/pickLists');
  const all = institutionIndex();
  const of = (k) => all.filter((x) => x.k.includes(k));
  const types = (k) => [...new Set(of(k).map((x) => x.t))].sort();
  assert.equal(of('a').length, all.length, 'request form: every kind of institution');
  assert.deepEqual(types('u'), ['higher'], 'University box: universities / higher institutes only');
  assert.ok(!types('h').some((t) => ['kindergarten', 'primary', 'school', 'higher'].includes(t)), 'HSC box: no KG, primary, school or university');
  assert.deepEqual(types('h'), ['college', 'madrasah']);
  assert.ok(of('h').filter((x) => x.t === 'madrasah').every((x) => /alim|fazil|kamil|আলিম|ফাজিল|কামিল/i.test(x.en + x.bn)), 'HSC box: only madrasahs that run Alim / Fazil / Kamil');
  assert.ok(!types('s').some((t) => ['kindergarten', 'primary', 'higher'].includes(t)), 'SSC box: no KG, primary or university');
  assert.ok(of('s').filter((x) => x.t === 'college').every((x) => /school|স্কুল|বিদ্যালয়/i.test(x.en + x.bn)), 'SSC box: a college only if it is also a school ("School & College")');
  assert.ok(of('s').some((x) => x.t === 'school') && of('s').some((x) => x.t === 'madrasah'));
  assert.ok(!of('u').some((x) => /High School$/.test(x.en)) && !of('h').some((x) => /High School$/.test(x.en)));
});

test('tutor location: typed or picked; a listed place is stored under its standard name, other text as typed; required', () => {
  const loc = (v) => validateTutorApplication({ ...goodTutor(), location: v });
  assert.equal(loc('kolatoli').data.location, 'Kolatoli'); assert.equal(loc('কলাতলী').data.location, 'Kolatoli');
  assert.equal(loc('Maijghata, near the bridge').data.location, 'Maijghata, near the bridge');
  assert.equal(loc('').errors.location.key, 'err.required'); assert.equal(loc('x'.repeat(81)).errors.location.key, 'err.maxLength');
});

test('facebook post: complete, in Bangla, with the apply link, WhatsApp group and page, and no private data', () => {
  const { buildPost, posterFields } = require('../utils/facebookPost');
  const t = { code: 1001, classLevel: 'hsc', medium: 'bangla', subject: 'পদার্থবিজ্ঞান, রসায়ন', studentGender: 'female', tutorGender: 'any', tutorDepartment: 'Medical',
    area: 'Other', areaOther: 'তারাবনিয়ারছড়া', daysPerWeek: 4, preferredTime: 'বিকেল', salary: 7000, institution: 'কক্সবাজার সরকারি কলেজ',
    guardianName: 'Rahim', guardianPhone: '01712345678', address: 'Secret Road 12', details: 'call 01700000000' };
  const o = { siteUrl: 'https://example.com/', hotline: '01575866309', mediaFeePercent: 50 };
  const post = buildPost(t, o);
  for (const want of ['টিউটর আবশ্যক', 'টিউশন কোড: #1001', 'এইচএসসি (বাংলা মাধ্যম)', 'বিষয়: পদার্থবিজ্ঞান, রসায়ন', 'শিক্ষার্থী: মেয়ে', 'পুরুষ / মহিলা', 'পছন্দের বিভাগ: Medical',
    'লোকেশন: তারাবনিয়ারছড়া, কক্সবাজার', 'সপ্তাহে: ৪ দিন', 'সময়: বিকেল', 'সম্মানী: ৭,০০০ টাকা', 'মিডিয়া ফি: প্রথম মাসের বেতনের ৫০%',
    '১) নিচের লিংকে ঢুকুন\n২) টিউশন কোড #1001 এর জন্য ফর্মটি পূরণ করে দিন\n\nআমরা আপনার ডিটেইলস ও অভিজ্ঞতা দেখে আপনাকে ফোন / মেসেজ করব।',
    '👉 আবেদন করুন: https://example.com/apply?code=1001', '🌐 ওয়েবসাইট (সব আপডেট): https://example.com',
    '🔔 নতুন টিউশনের খবর সবার আগে পেতে:',
    '📢 WhatsApp গ্রুপে Join করুন: https://chat.whatsapp.com/HSoDR9mLwbKCDeSA3TKwsZ?s=cl&p=a&iam=2',
    '📘 ফেসবুক পেজ Follow করুন: https://www.facebook.com/profile.php?id=61593080285593',
    '☎️ হটলাইন / WhatsApp: 01575-866309', '#TrustedTuitionService', '#কক্সবাজার_টিউশন']) assert.ok(post.includes(want), want);
  assert.ok(!post.includes('কমেন্টে বা ইনবক্সে'), 'the old sentence is gone');
  assert.ok(post.indexOf('🌐') < post.indexOf('📢') && post.indexOf('📢') < post.indexOf('📘') && post.indexOf('📘') < post.indexOf('☎️') && post.indexOf('☎️') < post.indexOf('#TrustedTuitionService'), 'order: website, WhatsApp group, Facebook page, hotline, hashtags');
  const poster = JSON.stringify(posterFields(t));
  for (const secret of ['01712345678', 'Rahim', 'Secret Road', '01700000000']) assert.ok(!post.includes(secret) && !poster.includes(secret), 'private: ' + secret);
  assert.equal(posterFields(t).tutor, 'Male / Female Tutor Required'); assert.equal(posterFields(t).sgender, 'Girl');
  assert.match(buildPost({ ...t, tutorGender: 'male', preferredTime: '' }, { ...o, mediaFeePercent: '' }), /পুরুষ শিক্ষক[\s\S]*সময়: আলোচনা সাপেক্ষে[\s\S]*মিডিয়া ফি: আলোচনা সাপেক্ষে/);
});
