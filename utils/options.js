'use strict';
/**
 * All dropdown choices live here (value stored in DB + English + Bangla label).
 * To add a class, medium or area suggestion, add one line below.
 */
const o = (value, en, bn) => ({ value, en, bn });

const OPTIONS = {
  classLevels: [
    o('pre', 'Play / Nursery / KG', 'প্লে / নার্সারি / কেজি'),
    o('class-1', 'Class 1', 'প্রথম শ্রেণি'),
    o('class-2', 'Class 2', 'দ্বিতীয় শ্রেণি'),
    o('class-3', 'Class 3', 'তৃতীয় শ্রেণি'),
    o('class-4', 'Class 4', 'চতুর্থ শ্রেণি'),
    o('class-5', 'Class 5', 'পঞ্চম শ্রেণি'),
    o('class-6', 'Class 6', 'ষষ্ঠ শ্রেণি'),
    o('class-7', 'Class 7', 'সপ্তম শ্রেণি'),
    o('class-8', 'Class 8', 'অষ্টম শ্রেণি'),
    o('class-9', 'Class 9', 'নবম শ্রেণি'),
    o('class-10', 'Class 10', 'দশম শ্রেণি'),
    o('class-11', 'Class 11', 'একাদশ শ্রেণি'),
    o('class-12', 'Class 12', 'দ্বাদশ শ্রেণি'),
    o('ssc', 'SSC', 'এসএসসি'),
    o('hsc', 'HSC', 'এইচএসসি'),
    o('honours', 'Honours / University', 'অনার্স / বিশ্ববিদ্যালয়'),
    o('admission', 'Admission preparation', 'ভর্তি প্রস্তুতি'),
    o('other', 'Other', 'অন্যান্য'),
  ],
  mediums: [
    o('bangla', 'Bangla Medium', 'বাংলা মাধ্যম'),
    o('english-version', 'English Version', 'ইংরেজি ভার্সন'),
    o('english-medium', 'English Medium', 'ইংলিশ মিডিয়াম'),
    o('madrasa', 'Madrasa', 'মাদ্রাসা'),
  ],
  studentGenders: [o('male', 'Boy', 'ছেলে'), o('female', 'Girl', 'মেয়ে')],
  tutorGenders: [
    o('any', 'Any tutor', 'যে কেউ'),
    o('male', 'Male tutor', 'পুরুষ শিক্ষক'),
    o('female', 'Female tutor', 'মহিলা শিক্ষক'),
  ],
};

// ---- All Areas of Cox's Bazar District (Town, Sadar Unions & All Upazilas) ----
const group = (en, bn, items) => ({ en, bn, items });
const AREA_GROUPS = [
  group('Cox’s Bazar Town (কক্সবাজার শহর)', 'কক্সবাজার শহর', [
    o('Cox Bazar Town', 'Cox’s Bazar Town (General)', 'কক্সবাজার শহর (সাধারণ)'),
    o('Hospital Road', 'Hospital Road', 'হাসপাতাল রোড'),
    o('Main Road', 'Main Road', 'মেইন রোড'),
    o('Kolatoli', 'Kolatoli', 'কলাতলী'),
    o('Laldighi', 'Laldighi', 'লালদিঘী'),
    o('Bazar Ghata', 'Bazar Ghata', 'বাজারঘাটা'),
    o('Sugandha Point', 'Sugandha Point', 'সুগন্ধা পয়েন্ট'),
    o('Laboni Point', 'Laboni Point', 'লাবণী পয়েন্ট'),
    o('Hotel Motel Zone', 'Hotel-Motel Zone', 'হোটেল-মোটেল জোন'),
    o('Link Road', 'Link Road', 'লিংক রোড'),
    o('Bus Terminal Area', 'Bus Terminal Area', 'বাস টার্মিনাল এলাকা'),
    o('Kalur Dokan', 'Kalur Dokan', 'কালুর দোকান'),
    o('Tekpara', 'Tekpara', 'টেকপাড়া'),
    o('Boro Bazar', 'Boro Bazar', 'বড় বাজার'),
    o('Baharchhara', 'Baharchhara', 'বাহারছড়া'),
    o('Rumaliarchhara', 'Rumaliarchhara', 'রুমালিয়ারছড়া'),
    o('Nuniachhara', 'Nuniachhara', 'নুনিয়াছড়া'),
    o('Nazirartek', 'Nazirartek', 'নাজিরারটেক'),
    o('Samiti Para', 'Samiti Para', 'সমিতি পাড়া'),
    o('Kutubdia Para', 'Kutubdia Para', 'কুতুবদিয়া পাড়া'),
    o('Kosturaghat', 'Kosturaghat', 'কস্তুরাঘাট'),
    o('Burmese Market', 'Burmese Market', 'বার্মিজ মার্কেট'),
    o('Pahartali', 'Pahartali', 'পাহাড়তলী'),
    o('Ghonapara', 'Ghonapara', 'ঘোনারপাড়া'),
    o('Larpara', 'Larpara', 'লারপাড়া'),
    o('Khwaja Manzil', 'Khwaja Manzil', 'খাজা মঞ্জিল'),
    o('Radar Station', 'Radar Station', 'রাডার স্টেশন'),
    o('Baidyaghona', 'Baidyaghona', 'বৈদ্যঘোনা'),
    o('Alirjahal', 'Alirjahal', 'আলীরজাহাল'),
    o('Tarabaniyachhara', 'Tarabaniyachhara', 'তারাবনিয়াছড়া'),
    o('Adarshagram', 'Adarshagram', 'আদর্শগ্রাম'),
    o('Airport Road', 'Airport Road', 'বিমানবন্দর সড়ক'),
    o('Circuit House Area', 'Circuit House Area', 'সার্কিট হাউজ এলাকা'),
    o('Dolar Mor', 'Dolar Mor', 'ডলার মোড়'),
    o('Holiday Mor', 'Holiday Mor', 'হলিডে মোড়'),
  ]),
  group('Sadar Unions (সদর উপজেলার ইউনিয়ন)', 'সদর উপজেলার ইউনিয়ন', [
    o('Jhilongja', 'Jhilongja', 'ঝিলংজা'),
    o('Khurushkul', 'Khurushkul', 'খুরুশকুল'),
    o('Pokkhali', 'Pokkhali', 'পোকখালী'),
    o('Chowfaldandi', 'Chowfaldandi', 'চৌফলদণ্ডী'),
    o('Varuakhali', 'Varuakhali', 'ভারুয়াখালী'),
    o('PM Khali', 'PM Khali', 'পিএমখালী'),
  ]),
  group('Other Upazilas of Cox’s Bazar (অন্যান্য উপজেলা)', 'কক্সবাজারের অন্যান্য উপজেলা', [
    o('Eidgaon', 'Eidgaon Upazila', 'ঈদগাঁও উপজেলা'),
    o('Ramu', 'Ramu Upazila (Town / Cantonment / Panerchhara)', 'রামু উপজেলা'),
    o('Chakaria', 'Chakaria Upazila (Chiringa / Dulahazara / Harbang)', 'চকরিয়া উপজেলা'),
    o('Pekua', 'Pekua Upazila', 'পেকুয়া উপজেলা'),
    o('Maheshkhali', 'Maheshkhali Upazila (Gorokghata / Matarbari)', 'মহেশখালী উপজেলা'),
    o('Kutubdia', 'Kutubdia Upazila', 'কুতুবদিয়া উপজেলা'),
    o('Ukhiya', 'Ukhiya Upazila (Court Bazar / Inani / Marishbunia)', 'উখিয়া উপজেলা'),
    o('Teknaf', 'Teknaf Upazila (Whykong / Nhilla / Shahporir Dwip)', 'টেকনাফ উপজেলা'),
  ]),
  group('Other place (অন্য স্থান)', 'অন্য স্থান', [
    o('Other', 'Other place (write it below)', 'অন্য স্থান (নিচে লিখুন)'),
  ]),
];
OPTIONS.areas = AREA_GROUPS.flatMap((g) => g.items);

// ---- Classes: the fixed list + "SSC / HSC <year>" for the NEXT TWO years. The years roll by themselves:
// in 2026 the list shows 2027 and 2028, when 2027 arrives it shows 2028 and 2029. People may also type any class.
const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
const toBn = (n) => String(n).replace(/\d/g, (d) => BN_DIGITS[d]);
const toEn = (s) => String(s).replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
const EXAM_RE = /^(ssc|hsc)-(\d{4})$/;
const EXAM_NAME = { ssc: { en: 'SSC', bn: 'এসএসসি' }, hsc: { en: 'HSC', bn: 'এইচএসসি' } };
const examOption = (kind, year) => o(`${kind}-${year}`, `${EXAM_NAME[kind].en} ${year} examinee`, `${EXAM_NAME[kind].bn} ${toBn(year)} পরীক্ষার্থী`);
function withExamYears(list, now = new Date()) {
  const y = now.getFullYear();
  return list.flatMap((x) => (x.value === 'ssc' || x.value === 'hsc' ? [x, examOption(x.value, y + 1), examOption(x.value, y + 2)] : [x]));
}
const CLASS_FIXED = OPTIONS.classLevels;
Object.defineProperty(OPTIONS, 'classLevels', { enumerable: true, configurable: true, get: () => withExamYears(CLASS_FIXED) });

/** True for a listed class (including an SSC/HSC exam year); used to check the class filter on the tuition list. */
function isClassValue(v, now = new Date()) {
  if (typeof v !== 'string') return false;
  if (CLASS_FIXED.some((x) => x.value === v)) return true;
  const m = EXAM_RE.exec(v);
  return Boolean(m) && Math.abs(Number(m[2]) - now.getFullYear()) <= 10;
}

/**
 * What the guardian typed or picked in the class box -> the value to store.
 * A listed class (by value, English or Bangla name) becomes its value; "SSC 27", "ssc 2027", "এসএসসি ২৭" become ssc-2027;
 * anything else is kept exactly as typed (so "Class 11 Science" or "Diploma 2nd year" are fine).
 */
function resolveClassLevel(raw, now = new Date()) {
  const s = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
  if (!s) return '';
  const key = s.toLowerCase();
  const hit = OPTIONS.classLevels.find((x) => x.value === key || x.en.toLowerCase() === key || x.bn === s);
  if (hit) return hit.value;
  const m = /^(ssc|hsc|এসএসসি|এইচএসসি)\D{0,3}(\d{2}|\d{4})$/.exec(toEn(key));
  if (m) {
    const kind = m[1] === 'ssc' || m[1] === 'এসএসসি' ? 'ssc' : 'hsc';
    const year = m[2].length === 2 ? 2000 + Number(m[2]) : Number(m[2]);
    if (Math.abs(year - now.getFullYear()) <= 10) return `${kind}-${year}`;
  }
  return s.slice(0, 40);
}

const values = (group) => OPTIONS[group].map((x) => x.value);

const CLASS_LEVEL_VALUES = values('classLevels');
const MEDIUM_VALUES = values('mediums');
const STUDENT_GENDER_VALUES = values('studentGenders');
const TUTOR_GENDER_VALUES = values('tutorGenders');
const AREA_VALUES = values('areas');

const TUITION_STATUSES = ['pending', 'open', 'filled', 'rejected'];
const APPLICATION_STATUSES = ['new', 'contacted', 'selected', 'rejected'];

const LIMITS = { salaryMin: 500, salaryMax: 100000 };

/** Label for a stored value in the given language (falls back to the raw value). */
function optionLabel(group, value, lang = 'en') {
  const found = (OPTIONS[group] || []).find((x) => x.value === value);
  if (!found && group === 'classLevels') {
    const m = EXAM_RE.exec(String(value));
    if (m) { const x = examOption(m[1], m[2]); return x[lang] || x.en; } // an exam year that is no longer in the list
  }
  return found ? found[lang] || found.en : String(value ?? '');
}

module.exports = {
  OPTIONS, optionLabel, isClassValue, resolveClassLevel, CLASS_LEVEL_VALUES, MEDIUM_VALUES, STUDENT_GENDER_VALUES,
  TUTOR_GENDER_VALUES, AREA_VALUES, AREA_GROUPS, TUITION_STATUSES, APPLICATION_STATUSES, LIMITS,
};
