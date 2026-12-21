'use strict';
/** Small helpers for showing ratings. No HTML is produced here: templates escape everything. */

/** 4 -> "★★★★☆" (rounded to the nearest whole star) */
function starString(value) {
  const n = Math.max(0, Math.min(5, Math.round(Number(value) || 0)));
  return '★'.repeat(n) + '☆'.repeat(5 - n);
}

/** 4.76 -> "4.8" */
function ratingNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? (Math.round(n * 10) / 10).toFixed(1) : '0.0';
}

/** A name is stored and shown masked: "Rahim Uddin" -> "R***". Empty stays empty. */
function maskName(name) {
  const s = String(name == null ? '' : name).replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!s) return '';
  const letters = typeof Intl.Segmenter === 'function'
    ? Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s), (x) => x.segment)
    : Array.from(s);
  return `${letters[0]}***`;
}

/** The pages may not use inline styles (security policy), so bar widths are CSS classes in steps of 5%. */
function barClass(count, total) {
  const pct = total > 0 ? Math.round(((count / total) * 100) / 5) * 5 : 0;
  return `w-${Math.max(0, Math.min(100, pct))}`;
}

/**
 * One overall rating from the website reviews + Facebook's rating, weighted by how many people rated.
 * Only when BOTH exist; otherwise null (each is then shown on its own).
 */
function combineRatings(web, fb) {
  if (!web || !web.count || !fb || !(fb.average >= 1)) return null;
  const wf = Math.max(1, Number(fb.count) || 0);
  const count = web.count + wf;
  return { average: Math.round(((web.average * web.count + fb.average * wf) / count) * 10) / 10, count };
}

module.exports = { starString, ratingNumber, maskName, barClass, combineRatings };
