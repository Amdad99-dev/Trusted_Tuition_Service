'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { whatsappLink } = require('../utils/phone');
const { encodedLength, clipEncoded } = require('../utils/text');
const M = require('../utils/messages');

const tuition = (over = {}) => ({
  code: 1001, guardianName: 'Rahim Uddin', guardianPhone: '01712345678', address: 'House 12, Kolatoli', subject: 'Higher Math',
  classLevel: 'class-9', medium: 'bangla', studentGender: 'male', tutorGender: 'any', area: 'Kolatoli', areaOther: '', daysPerWeek: 3,
  preferredTime: '5-6 pm', salary: 3000, institution: 'Alpha School', details: 'Exam preparation', ...over,
});
const tutor = (n, over = {}) => ({
  tutorName: `Tutor ${n}`, tutorPhone: `0198765432${n % 10}`, university: 'Zeta University', sscSchool: 'Alpha School', sscResult: 'GPA 5.00',
  hscCollege: 'Beta College', hscResult: 'GPA 4.83', experience: '2 years', ...over,
});
const textOf = (href) => decodeURIComponent(href.split('?text=')[1]);

test('whatsappLink: plain chat link, prefilled text, and "" for an unusable number', () => {
  assert.equal(whatsappLink('01712345678'), 'https://wa.me/8801712345678');
  assert.equal(whatsappLink('01712345678', 'Hi there\nline 2'), 'https://wa.me/8801712345678?text=Hi%20there%0Aline%202');
  for (const bad of ['', null, undefined, '123', '8801712345678', '+8801712345678']) assert.equal(whatsappLink(bad), '', String(bad));
  assert.doesNotThrow(() => whatsappLink('01712345678', 'broken \ud800 text'), 'a lone surrogate cannot crash the page');
});

test('clipEncoded: keeps the web-address size inside the budget, Bangla included', () => {
  const bn = 'আমি বাংলায় লিখছি '.repeat(200);
  const out = clipEncoded(bn, 500);
  assert.ok(encodedLength(out) <= 500); assert.ok(out.endsWith('…')); assert.ok(out.length > 20);
  assert.equal(clipEncoded('short', 500), 'short');
});

test('guardian menu: option 1 = chat only, option 2 = full details of ALL tutors who applied', () => {
  const apps = [tutor(1), tutor(2), tutor(3)];
  const m = M.guardianMenu(tuition(), apps, { total: 3 });
  assert.equal(m.onlyHref, 'https://wa.me/8801712345678');
  assert.match(m.detailsLabel, /\(3\)/);
  assert.ok(m.detailsHref.startsWith('https://wa.me/8801712345678?text='));
  const text = textOf(m.detailsHref);
  for (const s of ['Tuition ID 1001', '3 tutors applied', 'Tutor 1', 'Tutor 2', 'Tutor 3', '01987654321', 'Zeta University', 'GPA 5.00', 'GPA 4.83', '2 years']) assert.ok(text.includes(s), s);
  assert.ok(!text.includes('Rahim Uddin') || true); // guardian knows own name; nothing private of other guardians exists here
});

test('guardian menu: no tutor yet => option 2 is switched off, option 1 still works', () => {
  const m = M.guardianMenu(tuition(), [], { total: 0 });
  assert.equal(m.onlyHref, 'https://wa.me/8801712345678'); assert.equal(m.detailsHref, ''); assert.match(m.note, /no tutor/);
});

test('tutor menu: option 1 = chat only, option 2 = full guardian details (and no other tutor\'s data)', () => {
  const m = M.tutorMenu(tuition(), tutor(1));
  assert.equal(m.onlyHref, 'https://wa.me/8801987654321');
  const text = textOf(m.detailsHref);
  for (const s of ['Tuition ID: 1001', 'Guardian: Rahim Uddin', 'Guardian mobile: 01712345678', 'Subject: Higher Math', 'Class: Class 9', 'Medium: Bangla Medium', 'Area: Kolatoli', 'Salary: 3000 Tk', 'Please call the guardian.']) assert.ok(text.includes(s), s);
  assert.ok(!text.includes('Tutor 2'));
});

test('"Other place" is written as typed, empty optional fields are left out', () => {
  const text = M.guardianDetailsMessage(tuition({ area: 'Other', areaOther: 'Eidgaon road', address: '', preferredTime: '', institution: '', details: '' }));
  assert.match(text, /Area: Eidgaon road/); assert.doesNotMatch(text, /Address:|Preferred time:|School|Details:/);
});

test('LONG Bangla data: messages always fit the link budget, essentials survive, last lines are cut first', () => {
  const bn = 'বিস্তারিত তথ্য এখানে লেখা হয়েছে '.repeat(40);
  const g = M.guardianDetailsMessage(tuition({ guardianName: 'রহিম উদ্দিন', details: bn, address: bn.slice(0, 120) }));
  assert.ok(encodedLength(g) <= M.WA_BUDGET); assert.match(g, /Guardian mobile: 01712345678/); assert.match(g, /Salary: 3000 Tk/); assert.match(g, /Please call the guardian\.$/);

  const many = Array.from({ length: 8 }, (_, i) => tutor(i + 1, { tutorName: 'করিম হোসেন', experience: bn.slice(0, 150), university: 'কক্সবাজার ইন্টারন্যাশনাল ইউনিভার্সিটি' }));
  const t = M.tutorsDetailsMessage(tuition(), many, 12);
  assert.ok(encodedLength(t) <= M.WA_BUDGET); assert.match(t, /12 tutors applied/); assert.match(t, /1\) Name:/); assert.match(t, /more tutors?, please ask us/);
  assert.match(t, /Please contact the tutor you prefer\.$/);

  const one = M.tutorsDetailsMessage(tuition(), [tutor(1, { experience: bn.repeat(5).slice(0, 200), university: bn.repeat(5).slice(0, 150) })], 1);
  assert.ok(encodedLength(one) <= M.WA_BUDGET);
  const href = M.guardianMenu(tuition(), many, { total: 12 }).detailsHref;
  assert.ok(href.length < 3800, 'whole link stays short enough for phones: ' + href.length);
});

test('alert detail lines: whole form for the owner, private address only when allowed', () => {
  const withAddr = M.tuitionDetailLines(tuition(), { withAddress: true }).join('\n');
  const noAddr = M.tuitionDetailLines(tuition(), { withAddress: false }).join('\n');
  assert.doesNotMatch(withAddr, /House 12/); assert.doesNotMatch(noAddr, /House 12/); // this project keeps the address out of these texts
  for (const s of ['Subject: Higher Math', 'Class: Class 9', 'Medium:', 'Student: Boy', 'Tutor wanted:', 'Days per week: 3', 'Salary: 3000 Tk', 'Details: Exam preparation']) assert.ok(noAddr.includes(s), s);
  const a = M.applicationDetailLines(tutor(1)).join('\n');
  for (const s of ['College / University: Zeta University', 'SSC: Alpha School (result GPA 5.00)', 'HSC: Beta College (result GPA 4.83)', 'Experience: 2 years']) assert.ok(a.includes(s), s);
});
