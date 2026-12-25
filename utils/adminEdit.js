'use strict';
/**
 * Owner edits are NEVER blocked: the owner is always right, and anything odd can be fixed later.
 * Every field that can be used is saved exactly as written; a field that cannot be stored at all
 * (for example a salary that is not a number) simply keeps its old value. No error is ever shown.
 */
const { cleanLine, cleanMultiline } = require('./text');
const { normalizeBdMobile } = require('./phone');
const O = require('./options');
const { resolveArea, resolveDepartment } = require('./pickLists');
const { parseWholeNumber, parseGpa } = require('./validation');
const { parseSalary } = require('./salary');

const has = (b, k) => Object.prototype.hasOwnProperty.call(b, k);

/** helpers: each returns the new value, or the current one when the new one cannot be used */
const required = (raw, cur, min, max) => { const v = cleanLine(raw); return v.length >= min ? v.slice(0, max) : cur; };
const optional = (raw, max) => cleanLine(raw).slice(0, max);
const phoneOf = (raw, cur) => normalizeBdMobile(cleanLine(raw)) || cur;
const oneOf = (raw, allowed, cur) => (allowed.includes(cleanLine(raw)) ? cleanLine(raw) : cur);

/** The whole guardian form -> data for services/tuitionService.adminUpdate. `cur` = the saved request. */
function adminTuitionData(body, cur) {
  const b = body && typeof body === 'object' ? body : {};
  const typed = cleanLine(b.area) === 'Other' ? cleanLine(b.areaOther) : cleanLine(b.area); // the area box
  const place = typed ? resolveArea(typed) : null;
  const days = parseWholeNumber(b.daysPerWeek);
  const pay = parseSalary(b.salary);
  return {
    guardianName: required(b.guardianName, cur.guardianName, 2, 80),
    guardianPhone: phoneOf(b.guardianPhone, cur.guardianPhone),
    subject: required(b.subject, cur.subject, 2, 100),
    tutorDepartment: resolveDepartment(optional(b.tutorDepartment, 80)),
    classLevel: O.resolveClassLevel(cleanLine(b.classLevel)) || cur.classLevel,
    medium: oneOf(b.medium, O.MEDIUM_VALUES, cur.medium),
    institution: optional(b.institution, 120),
    studentGender: oneOf(b.studentGender, O.STUDENT_GENDER_VALUES, cur.studentGender),
    tutorGender: oneOf(b.tutorGender, O.TUTOR_GENDER_VALUES, cur.tutorGender || 'any'),
    area: place ? place.area : cur.area,
    areaOther: place ? (place.area === 'Other' ? place.areaOther : '') : cur.areaOther || '',
    address: optional(b.address, 150),
    daysPerWeek: days >= 1 && days <= 7 ? days : cur.daysPerWeek,
    preferredTime: optional(b.preferredTime, 60),
    salary: pay.empty ? cur.salary : pay.salary,
    salaryText: pay.empty ? cur.salaryText || '' : pay.salaryText,
    details: cleanMultiline(b.details).slice(0, 1000),
  };
}

/** The whole tutor form -> data for services/applicationService.adminUpdate. `cur` = the saved form. */
function adminApplicationData(body, cur) {
  const b = body && typeof body === 'object' ? body : {};
  const result = (raw, old) => { const v = cleanLine(raw).slice(0, 30); return v ? parseGpa(v) || v : old; }; // "GPA 4,83" -> 4.83, "A+" stays "A+"
  return {
    tutorName: required(b.tutorName, cur.tutorName, 2, 80),
    tutorPhone: phoneOf(b.tutorPhone, cur.tutorPhone),
    university: required(b.university, cur.university, 2, 150),
    department: required(resolveDepartment(cleanLine(b.department)), cur.department, 2, 100),
    location: has(b, 'location') ? optional(b.location, 80) : cur.location || '',
    sscSchool: required(b.sscSchool, cur.sscSchool, 2, 150),
    sscResult: result(b.sscResult, cur.sscResult),
    hscCollege: required(b.hscCollege, cur.hscCollege, 2, 150),
    hscResult: result(b.hscResult, cur.hscResult),
    experience: optional(b.experience, 200) || cur.experience,
  };
}

/**
 * Runs the save. If the database still refuses some fields, those fields go back to their old value and it is tried once more.
 * `fields` is the data object, `cur` the saved record.
 */
async function saveAnyway(run, fields, cur) {
  try {
    return await run(fields);
  } catch (e) {
    if (!e || e.name !== 'ValidationError' || !e.errors) throw e;
    const fixed = { ...fields };
    for (const key of Object.keys(e.errors)) if (key in fixed) fixed[key] = cur[key];
    return run(fixed);
  }
}

module.exports = { adminTuitionData, adminApplicationData, saveAnyway };
