'use strict';
const crypto = require('crypto');
const { normalizeBdMobile } = require('./utils/phone');
const pkg = require('./package.json');

const truthy = (v) => ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase());

/**
 * Reads and checks every setting once, at start-up.
 * Problems become friendly warnings instead of crashes whenever the site can still run safely.
 */
function loadConfig(env = process.env) {
  const warnings = [];
  const nodeEnv = env.NODE_ENV || 'development';
  const isProd = nodeEnv === 'production';

  let port = parseInt(env.PORT, 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) port = 3000;

  const adminUser = (env.ADMIN_USER || '').trim();
  const adminPassword = env.ADMIN_PASSWORD || '';
  const adminEnabled = adminUser.length > 0 && adminPassword.length >= 8;
  if (!adminEnabled) {
    warnings.push('Admin panel is DISABLED. Set ADMIN_USER and ADMIN_PASSWORD (at least 8 characters) to enable it.');
  }

  if (adminEnabled && adminPassword.length < 12) {
    warnings.push('ADMIN_PASSWORD is short. Use 12 or more characters (a sentence is best): it protects every phone number.');
  }

  let sessionSecret = env.SESSION_SECRET || '';
  if (sessionSecret.length < 16) {
    sessionSecret = crypto.randomBytes(32).toString('hex');
    warnings.push('SESSION_SECRET is missing or too short. A temporary one is used, so admin logins reset on every restart. Set a long random SESSION_SECRET.');
  }

  // DATA_KEY encrypts phone numbers and addresses inside the database. Never put it in GitHub.
  let dataKey = env.DATA_KEY || '';
  let dataKeyReady = dataKey.length >= 32;
  if (!dataKeyReady && !isProd) {
    dataKey = 'dev-only-insecure-data-key-change-me-0123456789';
    dataKeyReady = true;
    warnings.push('DATA_KEY is not set: using an INSECURE development key. Set a long DATA_KEY in .env (see .env.example).');
  } else if (!dataKeyReady) {
    warnings.push('DATA_KEY is missing or shorter than 32 characters. The server will not start in production without it.');
  }

  // ---- alerts / SMS (all optional) ----
  const ownerPhoneRaw = (env.OWNER_PHONE || '').trim();
  const ownerPhone = ownerPhoneRaw ? normalizeBdMobile(ownerPhoneRaw) : null;
  if (ownerPhoneRaw && !ownerPhone) warnings.push('OWNER_PHONE is not a valid Bangladeshi mobile number and was ignored.');
  const smsProvider = (env.SMS_PROVIDER || 'none').trim().toLowerCase();
  const smsApiKey = (env.SMS_API_KEY || '').trim();
  const smsSenderId = (env.SMS_SENDER_ID || '').trim();
  const smsEnabled = smsProvider === 'bulksmsbd' && Boolean(smsApiKey && smsSenderId);
  if (smsProvider !== 'none' && !smsEnabled) warnings.push('SMS is OFF: set SMS_PROVIDER=bulksmsbd together with SMS_API_KEY and SMS_SENDER_ID.');
  const callmebotKey = (env.CALLMEBOT_APIKEY || '').trim();
  const telegramToken = (env.TELEGRAM_BOT_TOKEN || '').trim();
  const telegramChatId = (env.TELEGRAM_CHAT_ID || '').trim();
  const perHour = parseInt(env.SMS_MAX_PER_HOUR, 10);
  const notify = {
    ownerPhone,
    smsEnabled,
    smsApiKey,
    smsSenderId,
    smsApiUrl: (env.SMS_API_URL || 'https://bulksmsbd.net/api/smsapi').trim(),
    ownerSmsEnabled: smsEnabled && Boolean(ownerPhone),
    whatsappEnabled: Boolean(ownerPhone && callmebotKey),
    callmebotKey,
    callmebotUrl: (env.CALLMEBOT_URL || 'https://api.callmebot.com/whatsapp.php').trim(),
    telegramEnabled: Boolean(telegramToken && telegramChatId),
    telegramToken,
    telegramChatId,
    telegramApiUrl: (env.TELEGRAM_API_URL || 'https://api.telegram.org').trim().replace(/\/+$/, ''),
    includePhone: env.NOTIFY_INCLUDE_PHONE === undefined || env.NOTIFY_INCLUDE_PHONE === '' ? true : truthy(env.NOTIFY_INCLUDE_PHONE),
    ownerAlertsPerHour: 40,
    smsPerHour: Number.isInteger(perHour) && perHour > 0 ? perHour : 60,
    acceptPerHour: 200, // owner-triggered 'accepted' SMS per hour (separate budget)
    siteUrl: (env.SITE_URL || '').trim().replace(/\/+$/, ''),
  };
  if (!(notify.ownerSmsEnabled || notify.whatsappEnabled || notify.telegramEnabled)) {
    warnings.push('Owner alerts are OFF (no SMS/WhatsApp/Telegram alert is set up). See ALERTS.md to turn them on.');
  }

  const contactPhoneRaw = (env.CONTACT_PHONE || '').trim();
  const contactPhone = contactPhoneRaw ? normalizeBdMobile(contactPhoneRaw) : null;
  if (contactPhoneRaw && !contactPhone) warnings.push('CONTACT_PHONE is not a valid Bangladeshi mobile number and was ignored.');

  const siteUrl = (env.SITE_URL || '').trim().replace(/\/+$/, '');
  const defaultLang = env.DEFAULT_LANG === 'en' ? 'en' : 'bn';

  // How many reverse proxies sit in front of the app (Render/Railway/etc = 1).
  let trustProxy = false;
  if (env.TRUST_PROXY !== undefined && env.TRUST_PROXY !== '') {
    const n = parseInt(env.TRUST_PROXY, 10);
    trustProxy = Number.isInteger(n) ? n : truthy(env.TRUST_PROXY) ? 1 : false;
  } else if (isProd) {
    trustProxy = 1;
  }

  // Local Windows/router DNS often refuses SRV lookups (querySrv ECONNREFUSED). Public DNS fixes it.
  const publicDns = env.USE_PUBLIC_DNS !== undefined && env.USE_PUBLIC_DNS !== '' ? truthy(env.USE_PUBLIC_DNS) : !isProd;

  const mongoUri = (env.MONGODB_URI || '').trim();
  if (!mongoUri) warnings.push('MONGODB_URI is not set. The site will start but show a "temporarily unavailable" page until you add it.');

  return {
    nodeEnv, isProd, port, mongoUri, publicDns, trustProxy, defaultLang, dataKey, dataKeyReady, notify,
    pageCacheMs: (Number.isFinite(parseFloat(env.PAGE_CACHE_SECONDS)) && parseFloat(env.PAGE_CACHE_SECONDS) >= 0 ? parseFloat(env.PAGE_CACHE_SECONDS) : 8) * 1000,
    maxInFlight: Number.isInteger(parseInt(env.MAX_INFLIGHT, 10)) && parseInt(env.MAX_INFLIGHT, 10) > 0 ? parseInt(env.MAX_INFLIGHT, 10) : 200,
    adminEnabled, adminUser, adminPassword, sessionSecret,
    adminSessionMs: 12 * 60 * 60 * 1000,
    assetVersion: `${pkg.version}-${Date.now().toString(36)}`,
    // Show a new request to tutors immediately (true) or wait for the owner to approve it (false).
    autoPublish: env.AUTO_PUBLISH === undefined || env.AUTO_PUBLISH === '' ? true : truthy(env.AUTO_PUBLISH),
    site: {
      name: 'Trusted Tuition Service Cox’s Bazar',
      url: siteUrl,
      contactPhone: contactPhone || '01575866309',
      facebookUrl: (env.FACEBOOK_URL || 'https://www.facebook.com/share/19uds4JKv1/').trim(),
      whatsappGroupUrl: (env.WHATSAPP_GROUP_URL || 'https://chat.whatsapp.com/HSoDR9mLwbKCDeSA3TKwsZ?s=cl&p=a&iam=2').trim(), // WhatsApp group invite link used in the Facebook post
      mediaFeePercent: Math.min(100, Math.max(0, parseInt(env.MEDIA_FEE_PERCENT || '50', 10) || 0)), // shown in the Facebook post and on the poster
      contactEmail: (env.CONTACT_EMAIL || '').trim().slice(0, 120),
      // The QR images in public/img were made for these exact values; hide them if the owner changes the value.
      qrWhatsapp: !contactPhone || contactPhone === '01575866309',
      qrFacebook: !env.FACEBOOK_URL || env.FACEBOOK_URL.trim() === 'https://www.facebook.com/share/19uds4JKv1/',
      // Guardian's NAME is shown on the public tuition post (the mobile number never is).
      showGuardianName: env.SHOW_GUARDIAN_NAME === undefined || env.SHOW_GUARDIAN_NAME === '' ? true : truthy(env.SHOW_GUARDIAN_NAME),
    },
    limits: {
      // Many people in Bangladesh share one mobile-network or campus IP, so the page limit is generous
      // (the server-wide crowd protection handles real floods). Forms and login stay strict.
      global: { windowMs: 60 * 1000, max: 3000 },
      login: { windowMs: 15 * 60 * 1000, max: 10 },
      forms: { windowMs: 60 * 60 * 1000, max: 40 },
    },
    warnings,
  };
}

module.exports = { loadConfig };
