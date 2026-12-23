'use strict';
/**
 * Lists for the "type OR pick" search boxes (institutions, area, department)
 * and the helpers the server uses to understand what the visitor typed.
 *
 * Institution kinds (which box shows which names):
 *   a = any school / madrasah / college / university  (the student's institution on the Request form)
 *   u = university and other higher institutes        (tutor: University)
 *   s = schools + madrasahs + "School & College" ones  (tutor: SSC)
 *   h = colleges + madrasahs that run Alim / Fazil / Kamil  (tutor: HSC)
 */
const { INSTITUTIONS } = require('./institutions');
const { AREA_GROUPS } = require('./options');

// ---------------- institutions ----------------
const HSC_MADRASAH = /\b(alim|fazil|kamil)\b|আলিম|ফাজিল|কামিল/i;
const SCHOOL_NAMED = /\bschool\b|স্কুল|বিদ্যালয়/i;

function kindsOf(x) {
  const text = `${x.en} ${x.bn || ''}`;
  let k = 'a';
  if (x.type === 'higher') k += 'u';
  if (x.type === 'school' || x.type === 'madrasah' || (x.type === 'college' && SCHOOL_NAMED.test(text))) k += 's';
  if (x.type === 'college' || (x.type === 'madrasah' && HSC_MADRASAH.test(text))) k += 'h';
  return k;
}
const institutionIndex = () => INSTITUTIONS.map((x) => ({ en: x.en, bn: x.bn || x.en, t: x.type, k: kindsOf(x) }));

// ---------------- departments ----------------
// [stored value, short Bangla name, English full name]  (an abbreviation is shown as "বাংলা (ABBR) – full name")
const d = (value, bn, full, abbr) => ({
  value,
  en: abbr ? `${abbr} – ${full}` : full,
  bn: abbr ? `${bn} (${abbr}) – ${full}` : `${bn} (${full})`,
});
const DEPARTMENTS = [
  d('CSE', 'সিএসই', 'Computer Science & Engineering', 'CSE'),
  d('EEE', 'ইইই', 'Electrical & Electronic Engineering', 'EEE'),
  d('Civil Engineering', 'সিভিল ইঞ্জিনিয়ারিং', 'Civil Engineering'),
  d('Mechanical Engineering', 'মেকানিক্যাল ইঞ্জিনিয়ারিং', 'Mechanical Engineering'),
  d('Software Engineering', 'সফটওয়্যার ইঞ্জিনিয়ারিং', 'Software Engineering'),
  d('ICT', 'আইসিটি', 'Information & Communication Technology', 'ICT'),
  d('Textile Engineering', 'টেক্সটাইল ইঞ্জিনিয়ারিং', 'Textile Engineering'),
  d('Architecture', 'আর্কিটেকচার', 'Architecture'),
  d('Computer Technology (Diploma)', 'কম্পিউটার টেকনোলজি (ডিপ্লোমা)', 'Computer Technology (Diploma)'),
  d('Tourism & Hospitality', 'ট্যুরিজম অ্যান্ড হসপিটালিটি ম্যানেজমেন্ট', 'Tourism & Hospitality Management'),
  d('MBBS / Medical', 'এমবিবিএস / মেডিকেল', 'Medical', 'MBBS'),
  d('Nursing & Midwifery', 'নার্সিং ও মিডওয়াইফারি', 'Nursing & Midwifery'),
  d('Pharmacy', 'ফার্মেসি', 'Pharmacy'),
  d('Physics', 'পদার্থবিজ্ঞান', 'Physics'),
  d('Chemistry', 'রসায়ন', 'Chemistry'),
  d('Mathematics', 'গণিত', 'Mathematics'),
  d('Botany', 'উদ্ভিদবিজ্ঞান', 'Botany'),
  d('Zoology', 'প্রাণিবিজ্ঞান', 'Zoology'),
  d('Statistics', 'পরিসংখ্যান', 'Statistics'),
  d('Biochemistry', 'বায়োকেমিস্ট্রি', 'Biochemistry'),
  d('Microbiology', 'মাইক্রোবায়োলজি', 'Microbiology'),
  d('Agriculture', 'কৃষি', 'Agriculture'),
  d('Fisheries', 'মৎস্যবিজ্ঞান', 'Fisheries'),
  d('Geography & Environment', 'ভূগোল ও পরিবেশ', 'Geography & Environment'),
  d('BBA', 'বিবিএ', 'Business Administration', 'BBA'),
  d('Accounting', 'হিসাববিজ্ঞান', 'Accounting'),
  d('Management', 'ব্যবস্থাপনা', 'Management'),
  d('Finance & Banking', 'ফিন্যান্স ও ব্যাংকিং', 'Finance & Banking'),
  d('Marketing', 'মার্কেটিং', 'Marketing'),
  d('English', 'ইংরেজি', 'English'),
  d('Bangla', 'বাংলা', 'Bangla'),
  d('Arabic', 'আরবি', 'Arabic'),
  d('Law / LLB', 'আইন / এলএলবি', 'Law', 'LLB'),
  d('Economics', 'অর্থনীতি', 'Economics'),
  d('Political Science', 'রাষ্ট্রবিজ্ঞান', 'Political Science'),
  d('Public Administration', 'লোক প্রশাসন', 'Public Administration'),
  d('Sociology', 'সমাজবিজ্ঞান', 'Sociology'),
  d('Social Work', 'সমাজকর্ম', 'Social Work'),
  d('Psychology', 'মনোবিজ্ঞান', 'Psychology'),
  d('Education', 'শিক্ষা', 'Education'),
  d('History', 'ইতিহাস', 'History'),
  d('Islamic History & Culture', 'ইসলামের ইতিহাস ও সংস্কৃতি', 'Islamic History & Culture'),
  d('Islamic Studies / Madrasah', 'ইসলামিক স্টাডিজ / কামিল / ফাজিল', 'Islamic Studies / Kamil / Fazil'),
  d('Philosophy', 'দর্শন', 'Philosophy'),
];
const departmentIndex = () => DEPARTMENTS.map((x) => ({ en: x.en, bn: x.bn, v: x.value }));

// ---------------- areas ----------------
const areaIndex = () => AREA_GROUPS.flatMap((g) => g.items
  .filter((x) => x.value !== 'Other')
  .map((x) => ({ en: x.en, bn: x.bn, g: [g.en.replace(/\s*\(.*\)\s*$/, ''), g.bn] })));

// ---------------- understanding typed text ----------------
// Same Bangla spelling folding as public/institution-search.js (ী/ি, ূ/ু, ঈ/ই, ঊ/উ, শ/ষ/স, ণ/ন, য়/য)
const foldBangla = (s) => s.replace(/\u09C0/g, '\u09BF').replace(/\u09C2/g, '\u09C1').replace(/\u0988/g, '\u0987').replace(/\u098A/g, '\u0989')
  .replace(/[\u09B6\u09B7]/g, '\u09B8').replace(/\u09A3/g, '\u09A8').replace(/\u09DF/g, '\u09AF').replace(/\u09AF\u09BC/g, '\u09AF');
const squash = (s) => foldBangla(String(s == null ? '' : s).normalize('NFC').replace(/[\u200c\u200d]/g, '').toLowerCase()).replace(/[^\p{L}\p{M}\p{N}]+/gu, '');

/** What the visitor typed or picked -> { area, areaOther }. Names that are not in the list are accepted as typed. */
function resolveArea(text) {
  const t = String(text == null ? '' : text).trim();
  if (!t) return null;
  const key = squash(t);
  const hit = AREA_GROUPS.flatMap((g) => g.items).find((x) => x.value !== 'Other' && [x.value, x.en, x.bn].some((n) => squash(n) === key));
  return hit ? { area: hit.value, areaOther: '' } : { area: 'Other', areaOther: t };
}

/** A picked or typed department -> the stored name (known ones are written the same way every time). */
function resolveDepartment(text) {
  const t = String(text == null ? '' : text).trim();
  if (!t) return '';
  const key = squash(t);
  const hit = DEPARTMENTS.find((x) => [x.value, x.en, x.bn].some((n) => squash(n) === key));
  return hit ? hit.value : t;
}

/** Classes for the "type OR pick" box: the fixed classes + SSC / HSC for the next two years (the years roll by themselves). */
function classIndex() {
  const { OPTIONS } = require('./options');
  return OPTIONS.classLevels.map((x) => ({ en: x.en, bn: x.bn }));
}

module.exports = { institutionIndex, departmentIndex, areaIndex, classIndex, resolveArea, resolveDepartment, DEPARTMENTS, kindsOf };
