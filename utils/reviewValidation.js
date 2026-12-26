'use strict';
const { cleanLine, cleanMultiline } = require('./text');
const { normalizeBdMobile } = require('./phone');
const { maskName } = require('./stars');
const { toAsciiDigits } = require('./phone');

const err = (key, params = {}) => ({ key, params });
const ROLES = ['guardian', 'teacher', 'guest'];

/** Rating form. `fixedRole` is set for invite links (the role comes from the link, never from the visitor). */
function validateReview(body, { fixedRole } = {}) {
  const b = body && typeof body === 'object' ? body : {};
  const values = {
    role: fixedRole || cleanLine(b.role),
    rating: cleanLine(b.rating),
    comment: cleanMultiline(b.comment),
    reviewerName: cleanLine(b.reviewerName),
    showName: ['1', 'on', 'true', 'yes'].includes(String(b.showName || '').toLowerCase()),
  };
  const errors = {};
  if (!ROLES.includes(values.role)) errors.role = err('err.choice');
  const rating = Number(toAsciiDigits(values.rating));
  if (!/^[1-5]$/.test(toAsciiDigits(values.rating)) || !Number.isInteger(rating)) errors.rating = err('rv.errRating');
  if (values.comment.length > 600) errors.comment = err('err.maxLength', { max: 600 });
  if (values.reviewerName.length > 40) errors.reviewerName = err('err.maxLength', { max: 40 });
  const ok = Object.keys(errors).length === 0;
  return {
    ok, errors, values, isBot: cleanLine(b.website) !== '',
    data: ok ? { role: values.role, rating, comment: values.comment, reviewerName: values.showName ? values.reviewerName : maskName(values.reviewerName) } : null,
  };
}

/** Suggestion form. */
function validateSuggestion(body) {
  const b = body && typeof body === 'object' ? body : {};
  const values = { role: cleanLine(b.role) || 'guest', name: cleanLine(b.name), phone: cleanLine(b.phone), message: cleanMultiline(b.message) };
  const errors = {};
  if (!ROLES.includes(values.role)) errors.role = err('err.choice');
  if (values.name.length > 80) errors.name = err('err.maxLength', { max: 80 });
  let phone = '';
  if (values.phone) { phone = normalizeBdMobile(values.phone); if (!phone) errors.phone = toAsciiDigits(values.phone).replace(/\D/g, '').length < 11 ? err('err.phoneShort') : err('err.phone'); }
  if (!values.message) errors.message = err('err.required');
  else if (values.message.length < 3) errors.message = err('err.minLength', { min: 3 });
  else if (values.message.length > 1000) errors.message = err('err.maxLength', { max: 1000 });
  const ok = Object.keys(errors).length === 0;
  return {
    ok, errors, values, isBot: cleanLine(b.website) !== '',
    data: ok ? { role: values.role, name: values.name, phone, message: values.message } : null,
  };
}

/** Owner copies a review from Facebook to the website: the name and the text stay exactly as written there. */
function validateFacebookReview(body) {
  const b = body && typeof body === 'object' ? body : {};
  const values = { role: cleanLine(b.role) || 'guest', rating: cleanLine(b.rating), comment: cleanMultiline(b.comment), reviewerName: cleanLine(b.reviewerName) };
  const errors = {};
  if (!ROLES.includes(values.role)) errors.role = err('err.choice');
  if (!/^[1-5]$/.test(toAsciiDigits(values.rating))) errors.rating = err('rv.errRating');
  if (!values.reviewerName) errors.reviewerName = err('err.required');
  else if (values.reviewerName.length > 60) errors.reviewerName = err('err.maxLength', { max: 60 });
  if (values.comment.length > 600) errors.comment = err('err.maxLength', { max: 600 });
  const ok = Object.keys(errors).length === 0;
  return { ok, errors, values, data: ok ? { role: values.role, rating: Number(toAsciiDigits(values.rating)), comment: values.comment, reviewerName: values.reviewerName } : null };
}

module.exports = { validateReview, validateSuggestion, validateFacebookReview, ROLES };
