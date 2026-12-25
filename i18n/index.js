'use strict';
const en = require('./en');
const bn = require('./bn');
const { toBanglaDigits } = require('../utils/phone');
const { OPTIONS, AREA_GROUPS, optionLabel } = require('../utils/options');
const { institutionNames } = require('../utils/institutions');
const { starString, ratingNumber, barClass, combineRatings } = require('../utils/stars');
const { salaryDisplay } = require('../utils/salary');

const dictionaries = { en, bn };
const SUPPORTED = Object.keys(dictionaries);
// en-IN / bn-BD use the lakh grouping Bangladeshis are used to (1,00,000).
const NUMBER_LOCALE = { en: 'en-IN', bn: 'bn-BD' };
const DATE_LOCALE = { en: 'en-GB', bn: 'bn-BD' };

const formatNumber = (value, lang) => new Intl.NumberFormat(NUMBER_LOCALE[lang] || 'en-IN').format(value);

/** Translate a key. Numbers in params are formatted for the language; strings are used as-is. */
function translate(lang, key, params = {}) {
  const text = (dictionaries[lang] && dictionaries[lang][key]) ?? en[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (match, name) => {
    if (!(name in params)) return match;
    const v = params[name];
    return typeof v === 'number' ? formatNumber(v, lang) : String(v);
  });
}

/** "3 days ago" / "৩ দিন আগে" */
function timeAgo(date, lang, now = Date.now()) {
  const t = new Date(date).getTime();
  if (!Number.isFinite(t)) return '';
  const diff = Math.round((t - now) / 1000); // negative = in the past
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat(lang === 'bn' ? 'bn' : 'en', { numeric: 'auto' });
  if (abs < 60) return rtf.format(0, 'second');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 86400 * 7) return rtf.format(Math.round(diff / 86400), 'day');
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / (86400 * 7)), 'week');
  if (abs < 86400 * 365) return rtf.format(Math.round(diff / (86400 * 30)), 'month');
  return rtf.format(Math.round(diff / (86400 * 365)), 'year');
}

/** Dates are always shown in Bangladesh time (servers usually run in UTC). */
function formatDate(date, lang, withTime = false) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const opts = { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short', year: 'numeric' };
  if (withTime) Object.assign(opts, { hour: 'numeric', minute: '2-digit' });
  return new Intl.DateTimeFormat(DATE_LOCALE[lang] || 'en-GB', opts).format(d);
}

/** Everything the EJS templates need for one language. */
function buildLocals(lang, config) {
  const l = SUPPORTED.includes(lang) ? lang : 'en';
  const other = l === 'bn' ? 'en' : 'bn';
  return {
    lang: l,
    otherLang: other,
    t: (key, params) => translate(l, key, params),
    tAlt: (key, params) => translate(other, key, params),
    n: (v) => formatNumber(v, l),
    digits: (s) => (l === 'bn' ? toBanglaDigits(s) : String(s)),
    money: (v) => `৳${formatNumber(v, l)}`,
    salaryOf: (t) => salaryDisplay(t, (v) => `৳${formatNumber(v, l)}`), // { text, perMonth }: a number or whatever the guardian wrote
    timeAgo: (d) => timeAgo(d, l),
    formatDate: (d, withTime) => formatDate(d, l, withTime),
    opt: (group, value) => optionLabel(group, value, l),
    optionList: (group) => (OPTIONS[group] || []).map((x) => ({ value: x.value, label: x[l] })),
    place: (item) => (item && item.area === 'Other' && item.areaOther ? item.areaOther : optionLabel('areas', item && item.area, l)),
    institutions: (types) => institutionNames(types),
    areaGroups: () => AREA_GROUPS.map((g) => ({ label: g[l], options: g.items.map((x) => ({ value: x.value, label: x[l] })) })),
    optionListAlt: (group) => (OPTIONS[group] || []).map((x) => ({ value: x.value, label: x[other] })),
    stars: starString, // 4 -> ★★★★☆
    ratingNumber: (v) => (l === 'bn' ? toBanglaDigits(ratingNumber(v)) : ratingNumber(v)), // 4.76 -> 4.8 / ৪.৮
    barClass,
    combineRatings,
    site: config.site,
    assetVersion: config.assetVersion,
    year: new Date().getFullYear(),
  };
}

module.exports = { SUPPORTED, dictionaries, translate, timeAgo, formatDate, formatNumber, buildLocals };
