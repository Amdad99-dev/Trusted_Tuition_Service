'use strict';
/**
 * Ready-to-post text for Facebook / WhatsApp groups, and the details the poster maker draws.
 * Both are built from ONE tuition request and NEVER contain the guardian's name, mobile number,
 * address or free-text details (those stay private). Change the wording of the post in this file.
 */
const { optionLabel } = require('./options');

// The two "must" links of the post. They live here (not in another file), so the post is always complete.
// They can be changed on the server with WHATSAPP_GROUP_URL and POST_FACEBOOK_URL.
const DEFAULT_WA_GROUP = 'https://chat.whatsapp.com/HSoDR9mLwbKCDeSA3TKwsZ?s=cl&p=a&iam=2';
const DEFAULT_FB_PAGE = 'https://www.facebook.com/profile.php?id=61593080285593';
const HASHTAGS = '#TrustedTuitionService #CoxsBazarTuition #কক্সবাজার_টিউশন #CoxsBazar #HomeTutor #TuitionAvailable #টিউটর_চাই #গৃহশিক্ষক';

const one = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
const bnNum = (n) => { try { return Number(n).toLocaleString('bn-BD'); } catch (e) { return String(n); } };
const hotline = (p) => (/^01\d{9}$/.test(p || '') ? `${p.slice(0, 5)}-${p.slice(5)}` : one(p));
const trimUrl = (u) => one(u).replace(/\/+$/, '');

const place = (t, lang) => (t.area === 'Other' && t.areaOther ? one(t.areaOther) : optionLabel('areas', t.area, lang));

const TUTOR_BN = { any: 'পুরুষ / মহিলা', male: 'পুরুষ শিক্ষক', female: 'মহিলা শিক্ষক' };
// who is invited to apply / asked to share: teachers (boy student wants a male tutor), women teachers, or both
const WHO_APPLY = { any: 'শিক্ষক/ শিক্ষিকাগণ', male: 'শিক্ষকগণ', female: 'শিক্ষিকাগণ' };
const WHO_FRIENDS = { any: 'শিক্ষক/ শিক্ষিকা বন্ধুদের', male: 'শিক্ষক বন্ধুদের', female: 'শিক্ষিকা বন্ধুদের' };
const bnStars = (v) => { const n = Math.max(0, Math.min(5, Math.round(Number(v) || 0))); return '★'.repeat(n) + '☆'.repeat(5 - n); };
const bnRating = (v) => { try { return Number(v).toLocaleString('bn-BD', { minimumFractionDigits: 1, maximumFractionDigits: 1 }); } catch (e) { return String(v); } };

const TUTOR_EN = { any: 'Male / Female Tutor Required', male: 'Male Tutor Required', female: 'Female Tutor Required' };
const STUDENT_BN = { male: 'ছেলে', female: 'মেয়ে' };

/** The post (Bangla). `o`: { siteUrl, whatsappGroupUrl, facebookUrl, hotline, mediaFeePercent } */
function buildPost(t, o = {}) {
  const site = trimUrl(o.siteUrl);
  const bar = '━━━━━━━━━━━━━━━━━━━━';
  const klass = optionLabel('classLevels', t.classLevel, 'bn');
  const medium = optionLabel('mediums', t.medium, 'bn');
  const fee = Number.isFinite(Number(o.mediaFeePercent)) && o.mediaFeePercent !== '' ? `প্রথম মাসের বেতনের ${bnNum(o.mediaFeePercent)}%` : 'আলোচনা সাপেক্ষে';
  const lines = [
    bar,
    '🎓 টিউটর আবশ্যক',
    `📌 টিউশন কোড: #${t.code}`,
    bar,
    `🏫 ক্লাস: ${klass}${medium ? ` (${medium})` : ''}`,
    t.subject ? `📚 বিষয়: ${one(t.subject)}` : '',
    STUDENT_BN[t.studentGender] ? `🧑‍🎓 শিক্ষার্থী: ${STUDENT_BN[t.studentGender]}` : '',
    t.institution ? `🏛️ শিক্ষার্থীর প্রতিষ্ঠান: ${one(t.institution)}` : '',
    `👨‍🏫 শিক্ষক: ${TUTOR_BN[t.tutorGender] || TUTOR_BN.any}`,
    t.tutorDepartment ? `🎓 পছন্দের বিভাগ: ${one(t.tutorDepartment)}` : '',
    `📍 লোকেশন: ${place(t, 'bn')}, কক্সবাজার`,
    `🗓️ সপ্তাহে: ${bnNum(t.daysPerWeek)} দিন`,
    `⏰ সময়: ${one(t.preferredTime) || 'আলোচনা সাপেক্ষে'}`,
    t.salaryText ? `💸 সম্মানী: ${t.salaryText}${/[\d০-৯]/.test(t.salaryText) ? ' (মাসিক)' : ''}` : `💸 সম্মানী: ${bnNum(t.salary)} টাকা (মাসিক)`,
    `🤝 মিডিয়া ফি: ${fee}`,
    bar,
    `✅ পড়াতে আগ্রহী ${WHO_APPLY[t.tutorGender] || WHO_APPLY.any} আবেদন করবেন যেভাবে:`,
    `১) নিচের লিংকে ঢুকুন\n২) টিউশন কোড #${t.code} এর জন্য ফর্মটি পূরণ করে দিন\n\nআমরা আপনার ডিটেইলস ও অভিজ্ঞতা দেখে আপনাকে ফোন / মেসেজ করব।`,
    site ? `👉 আবেদন করুন: ${site}/apply?code=${t.code}` : '',
    `👥 টিউশনটি আপনার পরিচিত ${WHO_FRIENDS[t.tutorGender] || WHO_FRIENDS.any} কাছেও শেয়ার করে দিন, কেউ আগ্রহী হলে সহজেই আবেদন করতে পারবেন। 🙏`,
    bar,
    [
      site ? `🌐 ওয়েবসাইট (সব আপডেট): ${site}` : '',
      // website rating (only when there are approved reviews): `o.rating` = { average, count }
      o.rating && o.rating.count ? `⭐ আমাদের রেটিং: ${bnStars(o.rating.average)} ${bnRating(o.rating.average)}/৫.০${site ? `\n👉 রিভিউ দেখুন: ${site}/reviews` : ''}` : '',
      // short invitations next to the links. Facebook Pages have a "Follow" button now (the old "Like" button is gone)
      `🔔 নতুন টিউশনের খবর সবার আগে পেতে:\n📢 WhatsApp গ্রুপে Join করুন: ${one(process.env.WHATSAPP_GROUP_URL) || DEFAULT_WA_GROUP}\n📘 ফেসবুক পেজ Follow করুন: ${one(process.env.POST_FACEBOOK_URL) || DEFAULT_FB_PAGE}`,
      `☎️ হটলাইন / WhatsApp: ${hotline(o.hotline || process.env.CONTACT_PHONE || '01575866309')}`,
    ].filter(Boolean).join('\n\n'),
    `\n${HASHTAGS}`,
  ];
  return lines.filter(Boolean).join('\n');
}

/** Details for the poster maker (English labels, as on the poster). */
function posterFields(t) {
  const klass = optionLabel('classLevels', t.classLevel, 'en');
  const medium = optionLabel('mediums', t.medium, 'en');
  return {
    id: String(t.code),
    cls: medium ? `${klass} (${medium})` : klass,
    subject: one(t.subject),
    school: one(t.institution),
    student: '',
    sgender: optionLabel('studentGenders', t.studentGender, 'en') === t.studentGender ? '' : optionLabel('studentGenders', t.studentGender, 'en'),
    dept: one(t.tutorDepartment),
    tutor: TUTOR_EN[t.tutorGender] || TUTOR_EN.any,
    days: String(t.daysPerWeek),
    salary: t.salaryText ? String(t.salaryText) : String(t.salary),
    time: one(t.preferredTime) || 'Discuss',
    location: `${place(t, 'en')}, Cox’s Bazar`,
  };
}

/** The site's own address: SITE_URL if it is set, otherwise the address this request came to (so the links always work). */
const siteBase = (configured, req) => trimUrl(configured) || (req && req.get && req.get('host') ? `${req.protocol}://${req.get('host')}` : '');

/**
 * A very short caption to paste in a WhatsApp group together with the poster picture:
 * the code, the apply link, "share with friends", the website (updates) and the page to follow.
 */
function buildWhatsappPost(t, o = {}) {
  const site = trimUrl(o.siteUrl);
  const friends = WHO_FRIENDS[t.tutorGender] || WHO_FRIENDS.any;
  const who = {
    male: '📌 শুধুমাত্র আগ্রহী ছেলে শিক্ষকগণ এই লিংকে আবেদন করুন।',
    female: '📌 শুধুমাত্র আগ্রহী মেয়ে শিক্ষিকাগণ এই লিংকে আবেদন করুন।',
  }[t.tutorGender] || '📌 ছেলে ও মেয়ে, উভয় শিক্ষক/ শিক্ষিকাই এই লিংকে আবেদন করতে পারবেন।';
  return [
    `📢 টিউশন কোড #${t.code}`,
    who,
    site ? `✅ আবেদন করুন: ${site}/apply?code=${t.code}` : '',
    `👥 পরিচিত ${friends} সাথে শেয়ার করুন 🙏`,
    site ? `🌐 নতুন টিউশনের আপডেট: ${site}` : '',
    o.facebookUrl ? `📘 ফেসবুক পেজ Follow করুন: ${o.facebookUrl}` : '',
  ].filter(Boolean).join('\n');
}

module.exports = { buildPost, buildWhatsappPost, posterFields, siteBase };
