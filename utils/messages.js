'use strict';
/**
 * Ready-made texts built from the stored data.
 *
 *  1. WhatsApp menus for the owner (admin panel only). The text goes inside a wa.me link:
 *     WhatsApp opens with the message already typed and the owner can edit it before sending.
 *  2. The detail lines of the alerts that reach the owner's own phone (see services/notifier.js).
 *
 * To change the wording, change this one file.
 */
const { optionLabel } = require('./options');
const { whatsappLink } = require('./phone');
const { encodedLength, clipEncoded } = require('./text');

const BRAND = 'Trusted Tuition Service Cox\'s Bazar';
// A very long link can be refused by phones. Keep the typed message inside this size (encoded).
const WA_BUDGET = 3000;

const placeOf = (t) => (t.area === 'Other' && t.areaOther ? t.areaOther : optionLabel('areas', t.area, 'en'));

/**
 * Details of a tuition request, most important first (the last lines are shortened first
 * if the message is too long). `withAddress` = include the private address.
 */
function tuitionDetailLines(t, { withAddress = true } = {}) {
  return [
    `Subject: ${t.subject}`,
    // 👈 এখানে ঠিকানার বদলে অভিভাবকের পছন্দের ডিপার্টমেন্ট বসিয়ে দেওয়া হলো:
    t.tutorDepartment ? `Preferred Tutor Department: ${t.tutorDepartment}` : '',
    `Class: ${optionLabel('classLevels', t.classLevel, 'en')}`,
    `Medium: ${optionLabel('mediums', t.medium, 'en')}`,
    `Area: ${placeOf(t)}`,
    // ঠিকানা ফিল্ডটি এখানে রিমুভ বা স্কিপ করা হলো, যাতে ঠিকানার জায়গায় আর ভুল লেখা না আসে
    `Student: ${optionLabel('studentGenders', t.studentGender, 'en')}`,
    `Tutor wanted: ${optionLabel('tutorGenders', t.tutorGender, 'en')}`,
    `Days per week: ${t.daysPerWeek}`,
    t.preferredTime ? `Preferred time: ${t.preferredTime}` : '',
    t.salaryText ? `Salary: ${t.salaryText}` : `Salary: ${t.salary} Tk / month`,
    t.institution ? `School / College: ${t.institution}` : '',
    t.details ? `Details: ${t.details}` : '',
  ].filter(Boolean);
}


/** A tutor's details, most important first. */
function applicationDetailLines(a) {
  return [
    a.location ? `Location: ${a.location}` : '',
    `College / University: ${a.university}`,
    `SSC: ${a.sscSchool} (result ${a.sscResult})`,
    `HSC: ${a.hscCollege} (result ${a.hscResult})`,
    `Experience: ${a.experience}`,
  ].filter(Boolean);
}

/** Message to a TUTOR: the full guardian + tuition details. */
function guardianDetailsMessage(t, max = WA_BUDGET) {
  const lines = [
    BRAND,
    `Tuition ID: ${t.code}`,
    `Guardian: ${t.guardianName}`,
    `Guardian mobile: ${t.guardianPhone}`,
    ...tuitionDetailLines(t),
    'Please call the guardian.',
  ];
  // Fill line by line; if the end does not fit, shorten the first line that does not (keeps the closing line only when it fits).
  const closing = lines.pop();
  const out = [];
  for (const line of lines) {
    if (encodedLength([...out, line, closing].join('\n')) <= max) { out.push(line); continue; }
    const room = max - encodedLength([...out, '', closing].join('\n'));
    if (room > 30) out.push(clipEncoded(line, room));
    break;
  }
  return [...out, closing].join('\n');
}

/** Message to a GUARDIAN: the full details of the tutors who applied (`total` = how many applied in all). */
function tutorsDetailsMessage(t, apps, total = apps.length, max = WA_BUDGET) {
  const header = [BRAND, `Tuition ID ${t.code}: ${t.subject}, ${optionLabel('classLevels', t.classLevel, 'en')}`, `${total} tutor${total === 1 ? '' : 's'} applied. Full details:`].join('\n');
  const footer = 'Please contact the tutor you prefer.';
  const blocks = apps.map((a, i) => [`${i + 1}) Name: ${a.tutorName}`, `Mobile: ${a.tutorPhone}`, ...applicationDetailLines(a)].join('\n'));
  const compose = (shown, hidden) => [
    header,
    shown.join('\n\n'),
    hidden > 0 ? `(+${hidden} more tutor${hidden === 1 ? '' : 's'}, please ask us)` : '',
    footer,
  ].filter(Boolean).join('\n\n');

  const shown = [];
  for (let i = 0; i < blocks.length; i += 1) {
    const hiddenAfter = total - shown.length - 1;
    if (encodedLength(compose([...shown, blocks[i]], hiddenAfter)) <= max) { shown.push(blocks[i]); continue; }
    if (!shown.length) { // a single very long tutor block: shorten it rather than send nothing
      // measure with a 1-letter placeholder so the separators around the block are counted too
      const room = max - encodedLength(compose(['x'], total - 1)) + 1;
      shown.push(clipEncoded(blocks[i], Math.max(room, 0)));
    }
    break;
  }
  return compose(shown, total - shown.length);
}

/** Menu under the guardian's WhatsApp button. `apps` = tutors (newest first), `total` = how many applied. */
function guardianMenu(tuition, apps = [], { total } = {}) {
  const list = (apps || []).filter((a) => a && a.tutorName);
  const n = Number.isInteger(total) && total >= list.length ? total : list.length;
  return {
    onlyLabel: 'Chat with guardian only',
    onlyHref: whatsappLink(tuition.guardianPhone),
    detailsLabel: n ? `Send full tutor details (${n})` : 'Send full tutor details',
    detailsHref: list.length ? whatsappLink(tuition.guardianPhone, tutorsDetailsMessage(tuition, list, n)) : '',
    note: 'no tutor has applied yet',
  };
}

/** Menu under a tutor's WhatsApp button. */
function tutorMenu(tuition, app) {
  return {
    onlyLabel: 'Chat with tutor only',
    onlyHref: whatsappLink(app.tutorPhone),
    detailsLabel: 'Send full guardian details',
    detailsHref: tuition && tuition.guardianPhone ? whatsappLink(app.tutorPhone, guardianDetailsMessage(tuition)) : '',
    note: 'guardian number unavailable',
  };
}

module.exports = {
  BRAND, WA_BUDGET, tuitionDetailLines, applicationDetailLines,
  guardianDetailsMessage, tutorsDetailsMessage, guardianMenu, tutorMenu,
};
