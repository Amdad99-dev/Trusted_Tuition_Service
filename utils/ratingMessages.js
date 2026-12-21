'use strict';
/** Bangla WhatsApp texts for the owner: the "you are selected" chat opener and the rating invites. */
const { whatsappLink } = require('./phone');
const { combineRatings } = require('./stars');

const one = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
const hotlineText = (p) => (/^01\d{9}$/.test(p || '') ? `${p.slice(0, 5)}-${p.slice(5)}` : one(p) || '01575-866309');
const bnNum = (n) => { try { return Number(n).toLocaleString('bn-BD', { useGrouping: false }); } catch (e) { return String(n); } };

/** Message 1: first chat message to a tutor the team has picked. */
function tutorSelectedChatText({ name, code, hotline } = {}) {
  const who = one(name);
  return [
    `আসসালামু আলাইকুম${who ? ` ${who}` : ''} 🌸`,
    'আমি Trusted Tuition Service, কক্সবাজার থেকে বলছি।',
    '',
    `আপনার আবেদনকৃত টিউশন আইডি ${code} সম্পর্কে আপনার সাথে কথা বলতে চাই। 🎉 আমাদের টিম আপনার প্রোফাইল দেখে আপনাকে সিলেক্ট করেছে।`,
    '',
    'আপনি এখন ফ্রি থাকলে অনুগ্রহ করে এই মেসেজে Response করুন, আমরা পরবর্তী ধাপ জানিয়ে দিচ্ছি।',
    'ধন্যবাদ। 🙏',
    `📞 হটলাইন: ${hotlineText(hotline)}`,
  ].join('\n');
}

/** "ভাই" for a male tutor, "বোন" for a female one; nothing when the tuition accepts both (we do not know). */
const honorific = (tutorGender) => ({ male: 'ভাই', female: 'বোন' }[tutorGender] || '');

/**
 * The message sent when a tuition is marked filled.
 * mode 'both' (default): step 1 = rating on our Facebook page, step 2 = the one-time website link.
 * mode 'facebook': only the Facebook link.  mode 'website': only the one-time website link.
 */
function ratingInviteText({ role, name, address = '', code, link, ttlDays = 7, hotline, facebookReviewsUrl = '', mode = 'both' }) {
  const who = [one(name), one(address)].filter(Boolean).join(' ');
  const teacher = role === 'teacher';
  const useFb = Boolean(facebookReviewsUrl) && mode !== 'website';
  const useWeb = !useFb || mode !== 'facebook';
  const lines = [
    `আসসালামু আলাইকুম${who ? ` ${who}` : ''} 🌸`,
    'Trusted Tuition Service, কক্সবাজার থেকে বলছি।',
    '',
    teacher
      ? `টিউশন আইডি ${code} সফলভাবে শুরু হয়েছে, আলহামদুলিল্লাহ! 🎉 আমাদের সাথে আপনার অভিজ্ঞতা আমাদের কাছে অনেক মূল্যবান।`
      : `আপনার টিউশন (আইডি ${code}) সফলভাবে সম্পন্ন হয়েছে, আলহামদুলিল্লাহ! 🎉 আমাদের সার্ভিস সম্পর্কে আপনার মতামত আমাদের কাছে অনেক মূল্যবান।`,
    '',
  ];
  if (useFb) lines.push(`⭐ ${useWeb ? '১) ' : ''}আমাদের ফেসবুক পেজে সরাসরি রেটিং ও রিভিউ দিন (১ মিনিট):`, `👉 ${facebookReviewsUrl}`, '');
  if (useWeb) {
    lines.push(
      `🌐 ${useFb ? '২) চাইলে আমাদের ওয়েবসাইটেও রেটিং দিতে পারেন' : 'আমাদের ওয়েবসাইটে রেটিং ও মন্তব্য দিন'} (লিংকটি ${bnNum(ttlDays)} দিন পর্যন্ত কাজ করবে এবং একবারই ব্যবহার করা যাবে):`,
      `👉 ${link}`,
      ''
    );
  }
  lines.push(
    useFb && useWeb ? 'আপনার রেটিং ফেসবুক ও ওয়েবসাইট দুই জায়গাতেই সবাই দেখতে পাবে। 💙'
      : useFb ? 'আপনার রেটিং ফেসবুকে ও আমাদের ওয়েবসাইটে সবাই দেখতে পাবে। 💙' : 'আপনার রেটিং আমাদের ওয়েবসাইটে সবাই দেখতে পাবে। 💙',
    'ধন্যবাদ।',
    `📞 হটলাইন: ${hotlineText(hotline)}`,
  );
  return lines.join('\n');
}

/** Visitor whose link expired: opens WhatsApp to the owner with a ready request. */
function newLinkRequestLink(contactPhone, code) {
  return whatsappLink(contactPhone, `আসসালামু আলাইকুম, টিউশন আইডি ${code} এর রেটিং লিংকটির মেয়াদ শেষ হয়ে গেছে। অনুগ্রহ করে নতুন একটি লিংক পাঠান।`);
}

/** { average, count } of the approved website reviews, or null (also when the database fails: a post must never break). */
async function websiteRating(reviews, facebookRating = null) {
  try {
    const s = reviews && (await reviews.summary());
    const pick = (b) => (b && b.count ? { average: b.average, count: b.count } : null);
    const fb = facebookRating ? await facebookRating.get().catch(() => null) : null;
    return combineRatings(pick(s && s.native), fb) || pick(s && s.all); // the same number the website shows as "overall"
  } catch (e) { return null; }
}

module.exports = { honorific, websiteRating, tutorSelectedChatText, ratingInviteText, newLinkRequestLink, hotlineText };
