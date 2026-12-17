'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { loadConfig } = require('../config');
const { createNotifier, ascii } = require('../services/notifier');

const quiet = { info() {}, warn() {}, error() {} };
const noSleep = () => Promise.resolve();

/** A local fake of the SMS gateway, CallMeBot and Telegram. Records every request. */
async function mockServer(handler) {
  const hits = [];
  const server = http.createServer((req, res) => {
    let body = ''; req.on('data', (c) => { body += c; });
    req.on('end', async () => {
      const hit = { method: req.method, path: req.url.split('?')[0], query: Object.fromEntries(new URL(req.url, 'http://x').searchParams), body };
      hits.push(hit);
      const out = await handler(hit, hits.length); // a handler may return a never-resolving promise = "server never answers"
      res.writeHead(out.status || 200, { 'content-type': out.type || 'application/json' }); res.end(out.body ?? '{}');
    });
  });
  await new Promise((r) => server.listen(0, r));
  const url = `http://127.0.0.1:${server.address().port}`;
  return { hits, url, close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) };
}

function makeConfig(url, over = {}) {
  const c = loadConfig({
    OWNER_PHONE: '01711111111', SMS_PROVIDER: 'bulksmsbd', SMS_API_KEY: 'SECRETKEY123', SMS_SENDER_ID: '8809600000000',
    CALLMEBOT_APIKEY: 'CMBKEY', TELEGRAM_BOT_TOKEN: 'TGTOKEN', TELEGRAM_CHAT_ID: '555', SITE_URL: 'https://tts.example.com',
  });
  Object.assign(c.notify, { smsApiUrl: `${url}/api/smsapi`, callmebotUrl: `${url}/whatsapp.php`, telegramApiUrl: url }, over);
  return c;
}
const settle = () => new Promise((r) => setTimeout(r, 80));
const smsOk = () => ({ body: JSON.stringify({ response_code: 202, success_message: 'SMS Submitted Successfully 1' }) });

test('ascii(): SMS text is plain ASCII, curly apostrophes become normal ones', () => {
  assert.equal(ascii('Cox’s Bazar'), "Cox's Bazar"); assert.equal(ascii('কক্সবাজার Kolatoli'), 'Kolatoli'); assert.equal(ascii(null), '');
});

test('SMS gateway request matches the BulkSMSBD format and success code 202', async () => {
  const m = await mockServer(smsOk);
  const n = createNotifier({ config: makeConfig(m.url), log: quiet });
  const r = await n.sendAcceptSms({ phone: '01912345678', code: 1001, guardianName: 'Rahim Uddin', guardianPhone: '01712345678', location: 'Kolatoli, House 12' });
  assert.equal(r.ok, true);
  const h = m.hits[0];
  assert.equal(h.method, 'GET'); assert.equal(h.path, '/api/smsapi');
  assert.equal(h.query.api_key, 'SECRETKEY123'); assert.equal(h.query.senderid, '8809600000000'); assert.equal(h.query.type, 'text'); assert.equal(h.query.number, '8801912345678');
  assert.match(h.query.message, /^Trusted Tuition Service Cox's Bazar: SELECTED for Tuition ID 1001\./);
  assert.match(h.query.message, /Location: Kolatoli, House 12\./); assert.match(h.query.message, /Guardian: Rahim Uddin 01712345678\./);
  await m.close();
});
test('accepted-tutor SMS: Bangla guardian name falls back safely, gateway errors are reported', async () => {
  const m = await mockServer(() => ({ body: JSON.stringify({ response_code: 1002, error_message: 'Sender Id not correct' }) }));
  const n = createNotifier({ config: makeConfig(m.url), log: quiet });
  const r = await n.sendAcceptSms({ phone: '01912345678', code: 1001, guardianName: 'রহিম উদ্দিন', guardianPhone: '01712345678', location: 'Kolatoli' });
  assert.equal(r.ok, false); assert.match(r.error, /1002/); assert.ok(!r.error.includes('SECRETKEY123'));
  assert.match(m.hits[0].query.message, /Guardian: Guardian 01712345678/);
  await m.close();
});
test('SMS not set up: accept returns "skipped" and sends nothing', async () => {
  const c = loadConfig({}); const n = createNotifier({ config: c, log: quiet });
  assert.deepEqual(await n.sendAcceptSms({ phone: '01912345678', code: 1, guardianName: 'A', guardianPhone: '01712345678', location: '' }), { ok: false, skipped: true, error: 'SMS is not set up' });
});

test('guardian request: owner gets SMS + WhatsApp + Telegram alerts with the phone number', async () => {
  const m = await mockServer((h) => (h.path === '/api/smsapi' ? smsOk() : h.path.startsWith('/bot') ? { body: '{"ok":true}' } : { type: 'text/html', body: 'Message queued. You will receive it in a few seconds' }));
  const n = createNotifier({ config: makeConfig(m.url), log: quiet });
  n.guardianRequested({ code: 1001, subject: 'Higher Math', classLabel: 'Class 9', areaLabel: 'Kolatoli', guardianName: 'রহিম', guardianPhone: '01712345678' });
  await settle();
  const sms = m.hits.find((h) => h.path === '/api/smsapi'); const wa = m.hits.find((h) => h.path === '/whatsapp.php'); const tg = m.hits.find((h) => h.path.startsWith('/bot'));
  assert.equal(sms.query.number, '8801711111111'); assert.match(sms.query.message, /ID 1001.*Guardian 01712345678.*https:\/\/tts\.example\.com\/admin\/tuitions\/1001/);
  assert.equal(wa.query.phone, '+8801711111111'); assert.equal(wa.query.apikey, 'CMBKEY'); assert.match(wa.query.text, /Phone: 01712345678/); assert.match(wa.query.text, /রহিম/, 'WhatsApp keeps Bangla');
  assert.equal(tg.method, 'POST'); assert.equal(tg.path, '/botTGTOKEN/sendMessage'); assert.deepEqual(Object.keys(JSON.parse(tg.body)).sort(), ['chat_id', 'text']);
  await m.close();
});
test('NOTIFY_INCLUDE_PHONE=false keeps numbers out of the alerts', async () => {
  const m = await mockServer(smsOk);
  const n = createNotifier({ config: makeConfig(m.url, { includePhone: false, whatsappEnabled: false, telegramEnabled: false }), log: quiet });
  n.guardianRequested({ code: 7, subject: 'Math', classLabel: 'Class 5', areaLabel: 'Laldighi', guardianName: 'A', guardianPhone: '01712345678' });
  await settle();
  assert.ok(!m.hits[0].query.message.includes('01712345678')); await m.close();
});
test('tutor applied: tutor gets ONLY the business name and tuition code; owner is alerted', async () => {
  const m = await mockServer(smsOk);
  const n = createNotifier({ config: makeConfig(m.url, { whatsappEnabled: false, telegramEnabled: false }), log: quiet });
  n.tutorApplied({ codes: [1001, 1002], tutorName: 'Karim', tutorPhone: '01987654321', university: 'CBIU' });
  await settle();
  const toTutor = m.hits.find((h) => h.query.number === '8801987654321'); const toOwner = m.hits.find((h) => h.query.number === '8801711111111');
  assert.equal(toTutor.query.message, "Trusted Tuition Service Cox's Bazar: Application received for Tuition ID 1001, 1002.");
  assert.ok(!/guardian|01712345678|Kolatoli/i.test(toTutor.query.message), 'no private data in the confirmation');
  assert.match(toOwner.query.message, /tutor application for ID 1001, 1002\. Tutor 01987654321/); await m.close();
});

test('ANTI-ABUSE: one confirmation SMS per tutor phone, hourly SMS cap, owner-alert digest', async () => {
  const m = await mockServer(smsOk);
  const cfg = makeConfig(m.url, { whatsappEnabled: false, telegramEnabled: false, ownerSmsEnabled: false, smsPerHour: 3 });
  const n = createNotifier({ config: cfg, log: quiet });
  for (let i = 0; i < 4; i++) n.tutorApplied({ codes: [1001], tutorName: 'K', tutorPhone: '01987654321', university: 'U' });
  await settle(); assert.equal(m.hits.length, 1, 'same phone twice => one SMS');
  for (const p of ['01911111111', '01922222222', '01933333333']) n.tutorApplied({ codes: [1], tutorName: 'K', tutorPhone: p, university: 'U' });
  await settle(); assert.equal(m.hits.length, 3, 'hourly cap of 3 reached');
  // spam on the public forms must NOT block the owner's own "Accept" SMS
  const r = await n.sendAcceptSms({ phone: '01944444444', code: 1, guardianName: 'A', guardianPhone: '01712345678', location: '' });
  assert.equal(r.ok, true, 'owner-triggered SMS has its own budget');
  const n1 = createNotifier({ config: makeConfig(m.url, { acceptPerHour: 1, whatsappEnabled: false, telegramEnabled: false }), log: quiet });
  assert.equal((await n1.sendAcceptSms({ phone: '01955555555', code: 1, guardianName: 'A', guardianPhone: '01712345678', location: '' })).ok, true);
  const over = await n1.sendAcceptSms({ phone: '01966666666', code: 1, guardianName: 'A', guardianPhone: '01712345678', location: '' });
  assert.equal(over.ok, false); assert.match(over.error, /limit/); await m.close();

  const m2 = await mockServer(() => ({ body: '{"ok":true}' }));
  const n2 = createNotifier({ config: makeConfig(m2.url, { ownerSmsEnabled: false, whatsappEnabled: false, ownerAlertsPerHour: 2 }), log: quiet });
  for (let i = 0; i < 6; i++) n2.guardianRequested({ code: i, subject: 'S', classLabel: 'C', areaLabel: 'A', guardianName: 'N', guardianPhone: '01712345678' });
  await settle();
  assert.equal(m2.hits.length, 3, '2 normal alerts + 1 digest, the rest dropped');
  assert.match(JSON.parse(m2.hits[2].body).text, /Many new requests/); await m2.close();
});

test('RELIABILITY: 5xx answers are retried, then succeed; timeouts and dead servers are survived', async () => {
  let n = 0;
  const m = await mockServer(() => (++n < 3 ? { status: 503, body: 'busy' } : smsOk()));
  const notifier = createNotifier({ config: makeConfig(m.url), log: quiet, sleep: noSleep });
  assert.equal((await notifier.sendAcceptSms({ phone: '01912345678', code: 1, guardianName: 'A', guardianPhone: '01712345678', location: '' })).ok, true);
  assert.equal(m.hits.length, 3, 'two retries'); await m.close();

  const slow = await mockServer(() => new Promise(() => {})); // never answers
  const cfgSlow = makeConfig(slow.url);
  const n2 = createNotifier({ config: cfgSlow, log: quiet, sleep: noSleep, timeoutMs: 100, retryDelays: [] });
  const r = await n2.sendAcceptSms({ phone: '01912345678', code: 1, guardianName: 'A', guardianPhone: '01712345678', location: '' });
  assert.equal(r.ok, false); assert.equal(r.error, 'timeout'); slow.hits.length = 0;
  slow.close().catch(() => {});

  const dead = makeConfig('http://127.0.0.1:1');
  const n3 = createNotifier({ config: dead, log: quiet, sleep: noSleep, retryDelays: [] });
  const r3 = await n3.sendAcceptSms({ phone: '01912345678', code: 1, guardianName: 'A', guardianPhone: '01712345678', location: '' });
  assert.equal(r3.ok, false); assert.ok(!String(r3.error).includes('SECRETKEY123'));
  assert.doesNotThrow(() => n3.guardianRequested({ code: 1, subject: 'S', classLabel: 'C', areaLabel: 'A', guardianName: 'N', guardianPhone: '01712345678' }));
  await settle();
});
test('SECURITY: secrets never appear in log lines', async () => {
  const lines = []; const log = { info: (...a) => lines.push(a.join(' ')), warn: (...a) => lines.push(a.join(' ')), error: (...a) => lines.push(a.join(' ')) };
  const n = createNotifier({ config: makeConfig('http://127.0.0.1:1'), log, sleep: noSleep, retryDelays: [] });
  n.guardianRequested({ code: 1, subject: 'S', classLabel: 'C', areaLabel: 'A', guardianName: 'N', guardianPhone: '01712345678' });
  await n.sendAcceptSms({ phone: '01912345678', code: 1, guardianName: 'A', guardianPhone: '01712345678', location: '' });
  await settle();
  const all = lines.join('\n'); assert.ok(lines.length > 0);
  for (const secret of ['SECRETKEY123', 'CMBKEY', 'TGTOKEN', '01912345678']) assert.ok(!all.includes(secret), 'leaked in logs: ' + secret);
});
test('queue: a flood of messages cannot grow without limit', async () => {
  const m = await mockServer(() => new Promise(() => {}));
  const n = createNotifier({ config: makeConfig(m.url, { ownerAlertsPerHour: 100000, smsPerHour: 100000, whatsappEnabled: false, telegramEnabled: false }), log: quiet, timeoutMs: 50, retryDelays: [] });
  for (let i = 0; i < 400; i++) n.guardianRequested({ code: i, subject: 'S', classLabel: 'C', areaLabel: 'A', guardianName: 'N', guardianPhone: '01712345678' });
  await settle(); assert.ok(n._state.queue.length <= 200); m.close().catch(() => {});
});

test('OWNER WHATSAPP: the whole guardian form and the whole tutor form reach the owner (Bangla kept, size capped)', async () => {
  const m = await mockServer((h) => (h.path === '/whatsapp.php' ? { type: 'text/html', body: 'Message queued. You will receive it in a few seconds' } : { body: '{}' }));
  const n = createNotifier({ config: makeConfig(m.url, { ownerSmsEnabled: false, telegramEnabled: false }), log: quiet });
  n.guardianRequested({
    code: 1001, subject: 'Math', classLabel: 'Class 9', areaLabel: 'Kolatoli', guardianName: 'রহিম', guardianPhone: '01712345678',
    extraLines: ['Subject: Math', 'Class: Class 9', 'Medium: Bangla Medium', 'Area: Kolatoli', 'Salary: 3000 Tk / month', 'Details: ' + 'বিস্তারিত '.repeat(400)],
  });
  n.tutorApplied({ codes: [1001, 1002], tutorName: 'Karim', tutorPhone: '01987654321', university: 'Zeta University', extraLines: ['College / University: Zeta University', 'SSC: Alpha School (result GPA 5.00)', 'HSC: Beta College (result GPA 4.83)', 'Experience: 2 years'] });
  await settle(); await settle();
  const texts = m.hits.filter((h) => h.path === '/whatsapp.php').map((h) => h.query.text);
  assert.equal(texts.length, 2);
  const g = texts.find((t) => t.startsWith('New tuition request')); const t = texts.find((t) => t.startsWith('New tutor application'));
  assert.match(g, /ID: 1001/); assert.match(g, /Phone: 01712345678/); assert.match(g, /Medium: Bangla Medium/); assert.match(g, /Salary: 3000 Tk/);
  assert.ok(encodeURIComponent(g).length <= 2800, 'huge Bangla details are cut to a safe size');
  assert.match(t, /Tuition ID: 1001, 1002/); assert.match(t, /Phone: 01987654321/); assert.match(t, /SSC: Alpha School \(result GPA 5\.00\)/); assert.match(t, /HSC: Beta College/); assert.match(t, /Experience: 2 years/);
  await m.close();
});

test('TELEGRAM: the finished Facebook post comes below the private lines; the WhatsApp alert stays short', async () => {
  const m = await mockServer((h) => (h.path === '/whatsapp.php' ? { type: 'text/html', body: 'Message queued' } : { body: '{"ok":true}' }));
  const n = createNotifier({ config: makeConfig(m.url, { ownerSmsEnabled: false }), log: quiet });
  const post = '━━━━\n🎓 টিউটর আবশ্যক\n📌 টিউশন কোড: #1001\n👉 আবেদন করুন: https://example.com/apply?code=1001\n━━━━';
  n.guardianRequested({ code: 1001, subject: 'Math', classLabel: 'Class 9', areaLabel: 'Kolatoli', guardianName: 'Rahim', guardianPhone: '01712345678', extraLines: ['Subject: Math'], postText: post });
  await settle(); await settle();
  const tg = JSON.parse(m.hits.find((h) => h.path.endsWith('/sendMessage')).body).text;
  const top = tg.indexOf('Phone: 01712345678'), mark = tg.indexOf('FACEBOOK POST'), start = tg.indexOf('🎓 টিউটর আবশ্যক');
  assert.ok(top > -1 && mark > top && start > mark, 'private lines first, then the marker, then the post');
  assert.ok(!tg.slice(start).includes('01712345678') && !tg.slice(start).includes('Rahim'), 'nothing private after the marker');
  assert.ok(tg.endsWith(post), 'the post is the last part, so it is easy to select and copy');
  const wa = m.hits.find((h) => h.path === '/whatsapp.php').query.text;
  assert.ok(!wa.includes('টিউটর আবশ্যক') && wa.includes('Phone: 01712345678'), 'WhatsApp alert keeps the short English text');
  await m.close();
});
