'use strict';

// Control characters and invisible "bidi spoofing" characters.
// NOTE: U+200C / U+200D (ZWNJ / ZWJ) are deliberately KEPT: Bangla conjunct letters need them.
const BAD_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

/** Single-line text: strips bad characters and collapses all whitespace. Non-strings become ''. */
function cleanLine(value) {
  if (typeof value !== 'string') return '';
  return value.replace(BAD_CHARS, '').replace(/\s+/g, ' ').trim();
}

/** Multi-line text: keeps line breaks (max 1 blank line in a row). Non-strings become ''. */
function cleanMultiline(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\r\n?/g, '\n')
    .replace(BAD_CHARS, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Only allow same-site relative redirects (prevents open-redirect attacks). */
function safeNext(value, prefix = '/') {
  if (typeof value !== 'string') return null;
  if (value.length > 300 || !value.startsWith(prefix)) return null;
  if (value.startsWith('//') || value.includes('\\') || /[\u0000-\u001F]/.test(value)) return null;
  return value;
}

/** Build "?a=1&b=2" from an object, skipping empty values. */
function buildQuery(params = {}) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

/** Length of a text once it is put inside a web address (Bangla letters take 9 characters each). */
const encodedLength = (text) => encodeURIComponent(String(text ?? '').toWellFormed()).length;

/** Shorten a text (adding "…") so that its web-address size stays within `max`. */
function clipEncoded(text, max) {
  const clean = String(text ?? '').toWellFormed();
  if (encodedLength(clean) <= max) return clean;
  const chars = Array.from(clean);
  let lo = 0;
  let hi = chars.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (encodedLength(`${chars.slice(0, mid).join('').trimEnd()}…`) <= max) lo = mid; else hi = mid - 1;
  }
  return `${chars.slice(0, lo).join('').trimEnd()}…`;
}

module.exports = { cleanLine, cleanMultiline, escapeRegex, safeNext, buildQuery, encodedLength, clipEncoded };
