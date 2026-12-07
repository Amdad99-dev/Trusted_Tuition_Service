'use strict';

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

/** Convert Bangla digits (০-৯) to ASCII digits (0-9). */
function toAsciiDigits(value) {
  return String(value ?? '').replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
}

/** Convert ASCII digits to Bangla digits. */
function toBanglaDigits(value) {
  return String(value ?? '').replace(/\d/g, (d) => BN_DIGITS[Number(d)]);
}

/**
 * Normalise a Bangladeshi mobile number to the local 11-digit form (01XXXXXXXXX).
 * Accepts: 01712345678, 1712345678, +8801712345678, 8801712345678, 008801712345678,
 * spaces/dashes, and Bangla digits. Returns null when it is not a valid BD mobile number.
 */
function normalizeBdMobile(input) {
  let s = toAsciiDigits(input).trim().replace(/[\s\-().]/g, '');
  if (s.startsWith('+88')) s = s.slice(3);
  else if (s.startsWith('0088')) s = s.slice(4);
  else if (s.startsWith('88') && s.length === 13) s = s.slice(2);
  if (/^1[3-9]\d{8}$/.test(s)) s = '0' + s;
  return /^01[3-9]\d{8}$/.test(s) ? s : null;
}

/** 01712345678 -> "01712 345678" (easier to read / dial). */
function formatBdMobile(phone) {
  return /^01\d{9}$/.test(phone || '') ? `${phone.slice(0, 5)} ${phone.slice(5)}` : String(phone || '');
}

const telLink = (phone) => `tel:+88${phone}`;
/**
 * WhatsApp chat link. With `text`, WhatsApp opens with that message already typed
 * (the sender can still edit it before pressing Send). Returns '' for an unusable number.
 */
function whatsappLink(phone, text) {
  if (!/^01[3-9]\d{8}$/.test(String(phone || ''))) return '';
  const base = `https://wa.me/88${phone}`;
  if (!text) return base;
  return `${base}?text=${encodeURIComponent(String(text).toWellFormed())}`;
}

module.exports = { toAsciiDigits, toBanglaDigits, normalizeBdMobile, formatBdMobile, telLink, whatsappLink };
