'use strict';
/**
 * Optional: sends a WhatsApp message through the WhatsApp Cloud API when WHATSAPP_CLOUD_TOKEN and
 * WHATSAPP_PHONE_NUMBER_ID are set. It never throws and never logs the token or a phone number:
 * the admin page always shows the copyable message and a wa.me link as the fallback.
 * (Meta only allows free text to people who messaged the business in the last 24 hours;
 *  otherwise the API answers with an error, which is reported to the owner and the wa.me link is used.)
 */
const defaultLog = require('../logger');

function createWhatsAppCloud({ config, log = defaultLog, fetchImpl = globalThis.fetch, timeoutMs = 8000 }) {
  const c = config.whatsappCloud || {};
  const scrub = (text) => {
    let t = String(text == null ? '' : text);
    if (c.token) t = t.split(c.token).join('***');
    return t.replace(/\b(?:\+?88)?01[3-9]\d{8}\b/g, '***').slice(0, 200);
  };

  async function send({ phone, text }) {
    if (!c.enabled) return { ok: false, skipped: true, error: 'WhatsApp Cloud API is not set up' };
    if (!/^01[3-9]\d{8}$/.test(String(phone || ''))) return { ok: false, error: 'invalid phone' };
    if (typeof fetchImpl !== 'function') return { ok: false, error: 'fetch is not available' };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetchImpl(`${c.apiUrl}/${encodeURIComponent(c.phoneNumberId)}/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${c.token}` },
        body: JSON.stringify({ messaging_product: 'whatsapp', to: `88${phone}`, type: 'text', text: { preview_url: true, body: String(text).slice(0, 4000) } }),
        signal: ctrl.signal,
      });
      const raw = (await res.text()).slice(0, 2000);
      if (res.status >= 200 && res.status < 300) return { ok: true };
      let why = raw;
      try { const j = JSON.parse(raw); why = (j.error && j.error.message) || raw; } catch (e) { /* not JSON */ }
      const error = scrub(`WhatsApp Cloud ${res.status}: ${why}`);
      log.warn(`whatsapp cloud send failed: ${error}`);
      return { ok: false, error };
    } catch (e) {
      const error = e && e.name === 'AbortError' ? 'timeout' : scrub(e && e.message);
      log.warn(`whatsapp cloud send failed: ${error}`);
      return { ok: false, error };
    } finally {
      clearTimeout(timer);
    }
  }

  return { enabled: Boolean(c.enabled), send };
}

const disabledWhatsAppCloud = { enabled: false, async send() { return { ok: false, skipped: true, error: 'WhatsApp Cloud API is not set up' }; } };

module.exports = { createWhatsAppCloud, disabledWhatsAppCloud };
