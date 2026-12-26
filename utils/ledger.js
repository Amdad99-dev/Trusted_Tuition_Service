'use strict';
/** Pure helpers for the Ledger sheet: checking one edited cell, searching, tutor summary, CSV. */
const { cleanLine, cleanMultiline } = require('./text');
const { normalizeBdMobile, toAsciiDigits } = require('./phone');

const DHAKA_MS = 6 * 3600 * 1000; // Bangladesh time is UTC+6

const TEXT_FIELDS = { guardianName: 80, teacherName: 80, teacherAddress: 150, teacherInfo: 150, area: 80, note: 300 };
const PHONE_FIELDS = ['guardianPhone', 'teacherPhone'];
const MONEY_FIELDS = ['mediaFee'];
const EDITABLE = [...Object.keys(TEXT_FIELDS), ...PHONE_FIELDS, ...MONEY_FIELDS, 'salary', 'tuitionCode', 'filledAt'];

/** Day shown in the sheet (Bangladesh time) as YYYY-MM-DD. */
const dayOf = (d) => (d ? new Date(new Date(d).getTime() + DHAKA_MS).toISOString().slice(0, 10) : '');

/**
 * Checks ONE edited cell. { ok: true, value } (value is ready to store: '' / null for "empty")
 * or { ok: false, error }.
 */
function validateField(field, raw) {
  if (!EDITABLE.includes(field)) return { ok: false, error: 'Unknown column.' };
  const input = raw == null ? '' : String(raw);
  if (PHONE_FIELDS.includes(field)) {
    if (!cleanLine(input)) return { ok: true, value: '' };
    const phone = normalizeBdMobile(input);
    return phone ? { ok: true, value: phone } : { ok: false, error: 'Enter a valid mobile number (01XXXXXXXXX).' };
  }
  if (MONEY_FIELDS.includes(field) || field === 'tuitionCode') {
    const digits = toAsciiDigits(input).replace(/[,\s৳]|tk|taka/gi, '');
    if (digits === '') return { ok: true, value: null };
    if (!/^\d{1,9}$/.test(digits)) return { ok: false, error: 'Write a whole number, for example 1500.' };
    const n = Number(digits);
    if (field === 'tuitionCode' && n < 1) return { ok: false, error: 'The tuition ID must be 1 or more.' };
    return { ok: true, value: n };
  }
  if (field === 'salary') return { ok: true, value: cleanLine(input).slice(0, 40) }; // an amount or any words; split into number / text when stored
  if (field === 'filledAt') {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(toAsciiDigits(input).trim());
    if (!m) return { ok: false, error: 'Choose a date.' };
    const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const d = new Date(t);
    if (d.getUTCFullYear() !== Number(m[1]) || d.getUTCMonth() !== Number(m[2]) - 1 || d.getUTCDate() !== Number(m[3])) return { ok: false, error: 'This date does not exist.' };
    return { ok: true, value: new Date(t - DHAKA_MS + 12 * 3600 * 1000) }; // noon of that day in Bangladesh
  }
  const max = TEXT_FIELDS[field];
  const text = field === 'note' ? cleanMultiline(input) : cleanLine(input);
  if (text.length > max) return { ok: false, error: `Maximum ${max} characters.` };
  return { ok: true, value: text };
}

const haystack = (r) => [
  r.tuitionCode, r.guardianName, r.guardianPhone, r.teacherName, r.teacherPhone, r.teacherAddress, r.teacherInfo, r.area, r.note, r.salary, r.salaryText, r.mediaFee, dayOf(r.filledAt),
].filter((x) => x !== null && x !== undefined && x !== '').join(' \n ').toLowerCase();

/** Every word of the search must appear somewhere in the row (name, ANY part of a number, address, area, ID, note...). */
function filterRows(rows, q) {
  const words = toAsciiDigits(String(q || '')).toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);
  if (!words.length) return rows;
  return rows.filter((r) => { const h = haystack(r); return words.every((w) => h.includes(w)); });
}

/** One line per tutor, found by the mobile number (the tutor's ID). */
function teacherSummary(rows) {
  const byPhone = new Map();
  for (const r of rows) {
    if (!r.teacherPhone) continue;
    let t = byPhone.get(r.teacherPhone);
    if (!t) { t = { phone: r.teacherPhone, name: '', address: '', info: '', count: 0, codes: [], totalFee: 0, feeCount: 0, lastAt: null }; byPhone.set(r.teacherPhone, t); }
    t.count += 1;
    if (r.tuitionCode) t.codes.push(r.tuitionCode);
    if (typeof r.mediaFee === 'number') { t.totalFee += r.mediaFee; t.feeCount += 1; }
    // rows come newest first: the first non-empty value is the latest one
    if (!t.name && r.teacherName) t.name = r.teacherName;
    if (!t.address && r.teacherAddress) t.address = r.teacherAddress;
    if (!t.info && r.teacherInfo) t.info = r.teacherInfo;
    if (!t.lastAt || new Date(r.filledAt) > new Date(t.lastAt)) t.lastAt = r.filledAt;
  }
  return [...byPhone.values()].sort((a, b) => new Date(b.lastAt) - new Date(a.lastAt));
}

const totals = (rows) => ({
  count: rows.length,
  fee: rows.reduce((s, r) => s + (typeof r.mediaFee === 'number' ? r.mediaFee : 0), 0),
  missingFee: rows.filter((r) => typeof r.mediaFee !== 'number').length,
});

/** A guess of the media fee to show as a hint in an empty cell. */
const suggestedFee = (salary, percent) => (salary && percent ? Math.round((salary * percent) / 100) : null);

const csvCell = (v) => {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // a spreadsheet must never run text as a formula
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function toCsv(rows) {
  const head = ['Tuition ID', 'Date', 'Guardian name', 'Guardian number', 'Teacher name', 'Teacher number (ID)', 'Teacher address', 'University / department', 'Area', 'Salary', 'Media fee paid', 'Note'];
  const lines = rows.map((r) => [r.tuitionCode, dayOf(r.filledAt), r.guardianName, r.guardianPhone, r.teacherName, r.teacherPhone, r.teacherAddress, r.teacherInfo, r.area, r.salaryText || r.salary, r.mediaFee, r.note].map(csvCell).join(','));
  return `\ufeff${[head.map(csvCell).join(','), ...lines].join('\r\n')}\r\n`; // BOM: Excel / Google Sheets read Bangla correctly
}

module.exports = { validateField, filterRows, teacherSummary, totals, suggestedFee, toCsv, dayOf, EDITABLE };
