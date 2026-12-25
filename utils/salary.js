'use strict';
/**
 * The monthly salary is whatever the guardian writes: 5000, 5000+, 4000-5000, "আলোচনা সাপেক্ষে", "Negotiable"...
 *  - a plain amount (5000, ৫০০০, 5,000 Tk) is stored as a number, exactly like before;
 *  - anything else is kept as typed in `salaryText`; if it starts with an amount (5000+), that amount is also stored
 *    as the number, so sorting by salary and the ledger still work.
 */
const { cleanLine } = require('./text');
const { LIMITS } = require('./options');

const BN = '০১২৩৪৫৬৭৮৯';
const toEn = (s) => String(s).replace(/[০-৯]/g, (d) => String(BN.indexOf(d)));
const PLAIN = /^(?:৳|tk\.?|taka|bdt)?\s*(\d[\d,]*)\s*(?:৳|tk\.?|taka|bdt|টাকা)?$/i;
const inRange = (n) => Number.isInteger(n) && n >= LIMITS.salaryMin && n <= LIMITS.salaryMax;

/** raw text -> { empty: true } or { salary: number | null, salaryText: string } */
function parseSalary(raw) {
  const text = cleanLine(raw).slice(0, 40);
  if (!text) return { empty: true };
  const en = toEn(text).trim();
  const plain = PLAIN.exec(en);
  if (plain) {
    const n = Number(plain[1].replace(/,/g, ''));
    if (inRange(n)) return { salary: n, salaryText: '' };
  }
  const lead = /^\D{0,3}(\d[\d,]*)/.exec(en);
  const n = lead ? Number(lead[1].replace(/,/g, '')) : NaN;
  return { salary: inRange(n) ? n : null, salaryText: text };
}

/** What to show: { text, perMonth }. `money` formats a number for the page language. */
function salaryDisplay(t, money) {
  const typed = t && t.salaryText ? String(t.salaryText) : '';
  if (typed) return { text: typed, perMonth: /[\d০-৯]/.test(typed) };
  return { text: money(t ? t.salary : 0), perMonth: true };
}

module.exports = { parseSalary, salaryDisplay };
