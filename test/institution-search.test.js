'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../public/institution-search.js');

const items = S.prepare([
  { type: 'college', en: 'Cox’s Bazar City College', bn: 'কক্সবাজার সিটি কলেজ' },
  { type: 'college', en: 'Cox’s Bazar Govt. College', bn: 'কক্সবাজার সরকারি কলেজ' },
  { type: 'college', en: 'Ramu Govt. College', bn: 'রামু সরকারি কলেজ' },
  { type: 'school', en: 'Ramu Khejari Govt. High School', bn: 'রামু খেজারী সরকারি উচ্চ বিদ্যালয়' },
  { type: 'higher', en: 'Cox’s Bazar International University (CBIU)', bn: 'কক্সবাজার ইন্টারন্যাশনাল ইউনিভার্সিটি' },
]);
const en = (q) => S.search(items, q).map((x) => x.en);

test('empty box shows the whole list', () => assert.equal(en('').length, 5));
test('English letters match any part of the name, any case', () => {
  assert.deepEqual(en('CITY'), ['Cox’s Bazar City College']);
  assert.deepEqual(en('sity'), ['Cox’s Bazar International University (CBIU)']);
});
test('Bangla letters match, even when the page is in English', () => {
  assert.deepEqual(en('রামু'), ['Ramu Govt. College', 'Ramu Khejari Govt. High School']);
  // "সিটি" is also a part of "ইউনিভার্সিটি", so the University is listed too, but the City College comes FIRST
  assert.deepEqual(en('কক্সবাজার সিটি'), ['Cox’s Bazar City College', 'Cox’s Bazar International University (CBIU)']);
});
test('word order, apostrophes and dots do not matter', () => {
  assert.deepEqual(en('govt ramu'), ['Ramu Govt. College', 'Ramu Khejari Govt. High School']);
  assert.equal(en('coxs bazar').length, 3);
  assert.equal(en("cox's").length, 3);
  assert.deepEqual(en('CBIU'), ['Cox’s Bazar International University (CBIU)']);
});
test('names that START with the typed letters come first', () => {
  assert.equal(en('ramu')[0], 'Ramu Govt. College');
  assert.equal(en('govt')[0], 'Cox’s Bazar Govt. College'); // contains the word, nothing starts with it: original order kept
});
test('no match gives an empty list (the typed text is kept by the page)', () => assert.deepEqual(en('zzz'), []));

test('department box: matches the short name, the full English name and the Bangla name', () => {
  const P = require('../utils/pickLists');
  const depts = S.prepare(P.departmentIndex());
  const find = (q) => S.search(depts, q).map((x) => x.v);
  assert.equal(find('cse')[0], 'CSE'); assert.equal(find('computer science')[0], 'CSE'); assert.equal(find('সিএসই')[0], 'CSE');
  assert.equal(find('electrical')[0], 'EEE'); assert.equal(find('ইইই')[0], 'EEE'); assert.ok(find('math').includes('Mathematics'));
  assert.deepEqual(find('zzzz'), []);
});

test('area box: matches English and Bangla names', () => {
  const P = require('../utils/pickLists');
  const areas = S.prepare(P.areaIndex());
  assert.ok(S.search(areas, 'kolat')[0].en === 'Kolatoli' && S.search(areas, 'কলাতলী')[0].en === 'Kolatoli');
});

test('Bangla spelling variants find the same place (ই/ঈ, ি/ী, উ/ূ, শ/ষ/স)', () => {
  const P = require('../utils/pickLists');
  const areas = S.prepare(P.areaIndex());
  for (const q of ['লালদিঘী', 'লালদীঘি', 'লালদিঘি']) assert.equal(S.search(areas, q)[0].en, 'Laldighi', q);
  assert.deepEqual(P.resolveArea('লালদীঘি'), { area: 'Laldighi', areaOther: '' });
  assert.equal(P.resolveArea('কলাতলি').area, 'Kolatoli');
});
