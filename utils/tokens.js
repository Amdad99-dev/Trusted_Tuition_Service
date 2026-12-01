'use strict';
const crypto = require('crypto');

const hmac = (secret, data) => crypto.createHmac('sha256', secret).update(data).digest('base64url');

/** Constant-time string comparison (hashes first so lengths never leak). */
function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

/** Signed, expiring admin session token: v1.<expiryMs>.<signature> */
function createAdminToken(secret, ttlMs, now = Date.now()) {
  const body = `v1.${now + ttlMs}`;
  return `${body}.${hmac(secret, body)}`;
}

function verifyAdminToken(secret, token, now = Date.now()) {
  if (typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return false;
  const [version, exp, sig] = parts;
  if (!safeEqual(sig, hmac(secret, `${version}.${exp}`))) return false;
  const expires = Number(exp);
  return Number.isFinite(expires) && expires > now;
}

/** CSRF token: <random>.<signature>. Stored in a cookie AND in a hidden form field. */
function createCsrfToken(secret) {
  const rand = crypto.randomBytes(24).toString('base64url');
  return `${rand}.${hmac(secret, `csrf.${rand}`)}`;
}

function isValidCsrfToken(secret, token) {
  if (typeof token !== 'string') return false;
  const i = token.indexOf('.');
  if (i < 1) return false;
  return safeEqual(token.slice(i + 1), hmac(secret, `csrf.${token.slice(0, i)}`));
}

module.exports = { safeEqual, createAdminToken, verifyAdminToken, createCsrfToken, isValidCsrfToken };
