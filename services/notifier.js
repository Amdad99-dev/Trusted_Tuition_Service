'use strict';
/**
 * Messages sent by the website:
 *   1. Owner alert (SMS + WhatsApp via CallMeBot + Telegram) when a guardian or tutor applies.
 *   2. SMS to the tutor after applying: only the tuition ID(s) and the business name.
 *   3. SMS to the tutor when the owner ACCEPTS them: tuition ID, location, guardian name and number.
 *
 * Safety rules built in:
 *   - Sending never slows or breaks a page: it runs in the background with a time limit and a queue.
 *   - Every provider failure is caught and logged WITHOUT phone numbers or API keys.
 *   - Abuse limits: one confirmation SMS per phone per 12 h, hourly caps for SMS and owner alerts.
 */
const defaultLog = require('../logger');
const { clipEncoded } = require('../utils/text');

const BRAND = 'Trusted Tuition Service Cox\'s Bazar';
const HOUR = 3600 * 1000;

/** SMS gateways are cheapest and most reliable with plain ASCII text. */
const ascii = (s) =>
  String(s ?? '')
    .replace(/[\u2018\u2019]/g, '\'')
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const mask = (phone) => `***${String(phone || '').slice(-3)}`;

function createNotifier({
  config,
  log = defaultLog,
  fetchImpl = globalThis.fetch,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  timeoutMs = 8000,
  retryDelays = [500, 1500],
}) {
  const n = config.notify;
  const state = {
    running: 0, queue: [],
    owner: { start: 0, count: 0, digestSent: false },
    sms: { start: 0, count: 0 },
    accept: { start: 0, count: 0 },
    cooldown: new Map(),
  };
  const MAX_CONCURRENT = 3;
  const MAX_QUEUE = 200;

  /** Remove secrets from any text before it can reach a log or the admin screen. */
  const clean = (text) => {
    let t = String(text ?? '');
    for (const secret of [n.smsApiKey, n.callmebotKey, n.telegramToken]) if (secret) t = t.split(secret).join('***');
    return t.replace(/\b(?:\+?88)?01[3-9]\d{8}\b/g, '***').slice(0, 200);
  };

  // ------------------------------------------------------------ queue + http
  function enqueue(job) {
    return new Promise((resolve) => {
      if (state.queue.length >= MAX_QUEUE) {
        log.warn('notify: queue full, message dropped');
        return resolve({ ok: false, error: 'queue full' });
      }
      state.queue.push({ job, resolve });
      pump();
    });
  }
  function pump() {
    while (state.running < MAX_CONCURRENT && state.queue.length) {
      const { job, resolve } = state.queue.shift();
      state.running += 1;
      Promise.resolve()
        .then(job)
        .then((r) => resolve(r), (e) => resolve({ ok: false, error: clean(e && e.message) }))
        .finally(() => { state.running -= 1; pump(); });
    }
  }

  async function http(url, { method = 'GET', headers, body } = {}) {
    if (typeof fetchImpl !== 'function') throw new Error('fetch is not available');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, { method, headers, body, signal: ctrl.signal });
      return { status: res.status, text: (await res.text()).slice(0, 2000) };
    } finally {
      clearTimeout(timer);
    }
  }

  /** Retry only for network problems and 5xx errors (never for "wrong key" style answers). */
  async function withRetry(attempt) {
    let last = { ok: false, error: 'not sent' };
    for (let i = 0; i <= retryDelays.length; i += 1) {
      try {
        last = await attempt();
        if (last.ok || !last.retry) return last;
      } catch (e) {
        last = { ok: false, error: e && e.name === 'AbortError' ? 'timeout' : clean(e && e.message) };
      }
      if (i < retryDelays.length) await sleep(retryDelays[i]);
    }
    return last;
  }

  // -------------------------------------------------------------- providers
  async function smsRaw(phone, text) {
    const url = new URL(n.smsApiUrl);
    url.search = new URLSearchParams({
      api_key: n.smsApiKey, type: 'text', number: `88${phone}`, senderid: n.smsSenderId, message: ascii(text).slice(0, 450),
    }).toString();
    return withRetry(async () => {
      const r = await http(url);
      if (r.status >= 500) return { ok: false, retry: true, error: `gateway HTTP ${r.status}` };
      let j = null;
      try { j = JSON.parse(r.text); } catch { /* not JSON */ }
      const code = j ? Number(j.response_code ?? j.status_code ?? j.code) : NaN;
      if (code === 202 || (!j && r.status < 300 && /\b202\b/.test(r.text))) return { ok: true };
      const why = j ? j.error_message || j.message || j.success_message || '' : r.text;
      return { ok: false, error: clean(`gateway code ${Number.isNaN(code) ? r.status : code}: ${why}`) };
    });
  }

  async function whatsappRaw(text) {
    const url = new URL(n.callmebotUrl);
    url.search = new URLSearchParams({ phone: `+88${n.ownerPhone}`, text: clipEncoded(String(text), 2800), apikey: n.callmebotKey }).toString();
    return withRetry(async () => {
      const r = await http(url);
      if (r.status >= 500) return { ok: false, retry: true, error: `HTTP ${r.status}` };
      const bad = /\b(error|invalid|wrong|not\s+valid|failed|not\s+activated)\b/i.test(r.text);
      return r.status < 300 && !bad ? { ok: true } : { ok: false, error: clean(`CallMeBot ${r.status}: ${r.text.replace(/<[^>]*>/g, ' ')}`) };
    });
  }

  async function telegramRaw(text) {
    return withRetry(async () => {
      const r = await http(`${n.telegramApiUrl}/bot${n.telegramToken}/sendMessage`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: n.telegramChatId, text: String(text).slice(0, 3500) }),
      });
      if (r.status >= 500) return { ok: false, retry: true, error: `HTTP ${r.status}` };
      let j = null;
      try { j = JSON.parse(r.text); } catch { /* ignore */ }
      return j && j.ok ? { ok: true } : { ok: false, error: clean(`Telegram ${r.status}: ${j && j.description ? j.description : r.text}`) };
    });
  }

  // -------------------------------------------------------------- abuse limits
  function windowAllows(w, max) {
    const now = Date.now();
    if (now - w.start > HOUR) { w.start = now; w.count = 0; w.digestSent = false; }
    w.count += 1;
    return w.count <= max;
  }
  function allowOwnerAlert() {
    const w = state.owner;
    if (windowAllows(w, n.ownerAlertsPerHour)) return 'ok';
    if (!w.digestSent) { w.digestSent = true; return 'digest'; }
    return 'drop';
  }
  function allowTutorSms(phone) {
    const now = Date.now();
    const last = state.cooldown.get(phone);
    if (last && now - last < 12 * HOUR) return false; // one confirmation SMS per number per 12 hours
    if (!windowAllows(state.sms, n.smsPerHour)) return false;
    state.cooldown.set(phone, now);
    if (state.cooldown.size > 5000) state.cooldown.delete(state.cooldown.keys().next().value);
    return true;
  }

  // ------------------------------------------------------------------ public
  const adminLink = (code) => (n.siteUrl ? `${n.siteUrl}/admin${code ? `/tuitions/${code}` : ''}` : '/admin');

  /** Fire-and-forget wrapper: a notification problem must never reach the visitor. */
  function background(kind, fn) {
    Promise.resolve()
      .then(fn)
      .catch((e) => log.warn(`notify(${kind}) failed: ${clean(e && e.message)}`));
  }

  async function sendOwnerAlert(kind, { rich, sms, telegram }) {
    const decision = allowOwnerAlert();
    if (decision === 'drop') return;
    if (decision === 'digest') {
      rich = sms = telegram = `Many new requests this hour. Please open the admin panel: ${adminLink()}`;
    }
    const jobs = [];
    if (n.ownerSmsEnabled && sms) jobs.push(['sms', enqueue(() => smsRaw(n.ownerPhone, sms))]); // no `sms` text = no SMS (e.g. edit notices)
    if (n.whatsappEnabled) jobs.push(['whatsapp', enqueue(() => whatsappRaw(rich))]);
    if (n.telegramEnabled) jobs.push(['telegram', enqueue(() => telegramRaw(telegram || rich))]);
    for (const [channel, p] of jobs) {
      const r = await p;
      if (!r.ok) log.warn(`notify(${kind}) ${channel} failed: ${clean(r.error)}`);
    }
  }

  const who = (phone) => (n.includePhone ? ` ${phone}` : '');

  return {
    enabled: { ownerSms: n.ownerSmsEnabled, whatsapp: n.whatsappEnabled, telegram: n.telegramEnabled, tutorSms: n.smsEnabled },

    /** A guardian posted a request. */
    guardianRequested({ code, subject, classLabel, areaLabel, guardianName, guardianPhone, extraLines = [], postText = '' }) {
      const body = extraLines.length ? extraLines.join('\n') : `${subject} | ${classLabel} | ${areaLabel}`;
      background('guardian', () => sendOwnerAlert('guardian', {
        rich: `New tuition request\nID: ${code}\nGuardian: ${guardianName}${n.includePhone ? `\nPhone: ${guardianPhone}` : ''}\n${body}\n${adminLink(code)}`,
        // Telegram gets the finished Facebook post too (below the private lines: cut the top part, copy the rest)
        telegram: postText ? `New tuition request\nID: ${code}\nGuardian: ${guardianName}${n.includePhone ? `\nPhone: ${guardianPhone}` : ''}\n${adminLink(code)}\n\n⬇️ FACEBOOK POST: copy from here (it has no guardian details) ⬇️\n${postText}` : undefined,
        sms: ascii(`New tuition request ID ${code}: ${subject}, ${classLabel}, ${areaLabel}. Guardian${ascii(guardianName) ? ` ${ascii(guardianName)}` : ''}${who(guardianPhone)}. ${adminLink(code)}`),
      }));
    },

    /**
     * The owner edited a request (for example a raised salary). Telegram gets the corrected Facebook post
     * (no guardian details in it), WhatsApp gets a short note. No SMS is sent for the owner's own edits.
     */
    tuitionUpdated({ code, postText = '' }) {
      background('tuition-updated', () => sendOwnerAlert('update', {
        rich: `✏️ Tuition ID ${code} was updated by the owner.\n${adminLink(code)}`,
        sms: '',
        telegram: postText
          ? `✏️ Tuition ID ${code} was UPDATED\n${adminLink(code)}\n\n⬇️ UPDATED FACEBOOK POST: replace the old post with this one ⬇️\n${postText}`
          : undefined,
      }));
    },

    /** A tutor applied (codes = only the NEW applications). Alerts the owner and confirms to the tutor. */
    tutorApplied({ codes, tutorName, tutorPhone, university, department, extraLines = [] }) {
      const list = codes.join(', ');
      const body = extraLines.length ? extraLines.join('\n') : university;
      background('tutor-owner', () => sendOwnerAlert('tutor', {
        rich: `New tutor application\nTuition ID: ${list}\nTutor: ${tutorName}${n.includePhone ? `\nPhone: ${tutorPhone}` : ''}\n${department ? `Department: ${department}\n` : ''}${body}\n${adminLink(codes[0])}`,
        sms: ascii(`New tutor application for ID ${list}.${n.includePhone ? ` Tutor ${tutorPhone}.` : ''} Dept: ${department || 'N/A'}. ${adminLink(codes[0])}`),
      }));
      
      if (n.smsEnabled) {
        background('tutor-confirm', async () => {
          if (!allowTutorSms(tutorPhone)) return;
          const r = await enqueue(() => smsRaw(tutorPhone, `${BRAND}: Application received for Tuition ID ${list}.`));
          if (!r.ok) log.warn(`notify(tutor-confirm) failed for ${mask(tutorPhone)}: ${clean(r.error)}`);
        });
      }
    },

    /** Owner accepted a tutor: SMS with location + guardian contact. Awaited, so the owner sees the result. */
    async sendAcceptSms({ phone, code, guardianName, guardianPhone, location }) {
      if (!n.smsEnabled) return { ok: false, skipped: true, error: 'SMS is not set up' };
      if (!windowAllows(state.accept, n.acceptPerHour)) return { ok: false, error: 'hourly SMS limit reached' };
      const text = `${BRAND}: SELECTED for Tuition ID ${code}. Location: ${ascii(location) || 'see guardian'}. Guardian: ${ascii(guardianName) || 'Guardian'} ${guardianPhone}. Please call the guardian.`;
      const r = await enqueue(() => smsRaw(phone, text));
      if (!r.ok) log.warn(`notify(accept) failed for ${mask(phone)}: ${clean(r.error)}`);
      return r;
    },

    /** Used by `npm run test-alerts`: one test message per switched-on channel -> [{ channel, ok, error }]. */
    async testOwner() {
      const text = `${BRAND}: test message from your website. If you can read this, alerts work.`;
      const jobs = [];
      if (n.ownerSmsEnabled) jobs.push(['SMS to OWNER_PHONE', enqueue(() => smsRaw(n.ownerPhone, text))]);
      if (n.whatsappEnabled) jobs.push(['WhatsApp (CallMeBot)', enqueue(() => whatsappRaw(text))]);
      if (n.telegramEnabled) jobs.push(['Telegram', enqueue(() => telegramRaw(text))]);
      const out = [];
      for (const [channel, p] of jobs) { const r = await p; out.push({ channel, ok: Boolean(r.ok), error: r.ok ? '' : clean(r.error) }); }
      return out;
    },
    _state: state,
  };
}

/** Does nothing (used when a notifier is not provided, e.g. in some tests). */
const silentNotifier = {
  enabled: {}, guardianRequested() {}, tutorApplied() {}, tuitionUpdated() {},
  async sendAcceptSms() { return { ok: false, skipped: true, error: 'SMS is not set up' }; },
  async testOwner() { return []; },
};

module.exports = { createNotifier, silentNotifier, noopNotifier: silentNotifier, ascii, BRAND };
