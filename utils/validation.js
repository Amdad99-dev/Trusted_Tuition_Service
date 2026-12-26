'use strict';
const { cleanLine, cleanMultiline } = require('./text');
const { normalizeBdMobile, toAsciiDigits } = require('./phone');
const O = require('./options');
const { parseSalary } = require('./salary');
/** "too short" (fewer than 11 digits) or just "not a valid number" */
const phoneError = (raw) => (toAsciiDigits(String(raw || '')).replace(/\D/g, '').length < 11 ? err('err.phoneShort') : err('err.phone'));
const { resolveArea, resolveDepartment } = require('./pickLists');

const err = (key, params = {}) => ({ key, params });
const isChecked = (v) => ['on', '1', 'true', 'yes'].includes(String(v || '').toLowerCase());

function parseWholeNumber(raw) {
  const s = toAsciiDigits(raw).replace(/[,\s]/g, '');
  return /^\d{1,9}$/.test(s) ? Number(s) : NaN;
}

function text(errors, field, value, { required = false, min = 0, max }) {
  if (!value) {
    if (required) errors[field] = err('err.required');
    return;
  }
  if (min && value.length < min) errors[field] = err('err.minLength', { min });
  else if (value.length > max) errors[field] = err('err.maxLength', { max });
}

function choice(errors, field, value, allowed, { required = true } = {}) {
  if (!value) {
    if (required) errors[field] = err('err.required');
  } else if (!allowed.includes(value)) {
    errors[field] = err('err.choice');
  }
}

/** SSC / HSC result (GPA): a number from 1.00 to 5.00. "GPA 4.83", "4,83" and Bangla digits are understood. Returns "4.83" or null. */
function parseGpa(raw) {
  const s = toAsciiDigits(raw).replace(/,/g, '.').replace(/\s+/g, '').replace(/^(?:gpa|জিপিএ)[:\-]?/i, '');
  if (!/^[1-5](?:\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 && n <= 5 ? n.toFixed(2) : null;
}

/** Guardian "request a tutor" form */
function validateGuardianRequest(body) {
  const b = body && typeof body === 'object' ? body : {};
  const errors = {};
  const values = {
    guardianName: cleanLine(b.guardianName),
    guardianPhone: cleanLine(b.guardianPhone),
    subject: cleanLine(b.subject),
    tutorDepartment: resolveDepartment(cleanLine(b.tutorDepartment)), // অভিভাবকের পছন্দের ডিপার্টমেন্ট (লিখুন বা বেছে নিন)
    classLevel: cleanLine(b.classLevel),
    medium: cleanLine(b.medium),
    institution: cleanLine(b.institution),
    studentGender: cleanLine(b.studentGender),
    tutorGender: cleanLine(b.tutorGender) || 'any',
    area: '',
    areaOther: '',
    areaText: cleanLine(b.area) === 'Other' ? cleanLine(b.areaOther) : cleanLine(b.area), // what was typed or picked
    address: cleanLine(b.address),
    daysPerWeek: cleanLine(b.daysPerWeek),
    preferredTime: cleanLine(b.preferredTime),
    salary: cleanLine(b.salary),
    details: cleanMultiline(b.details),
    consent: isChecked(b.consent),
  };

  text(errors, 'guardianName', values.guardianName, { required: true, min: 2, max: 80 });
  const phone = normalizeBdMobile(values.guardianPhone);
  if (!values.guardianPhone) errors.guardianPhone = err('err.required');
  else if (!phone) errors.guardianPhone = phoneError(values.guardianPhone);
  text(errors, 'subject', values.subject, { required: true, min: 2, max: 100 });
  text(errors, 'tutorDepartment', values.tutorDepartment, { max: 80 });
  text(errors, 'classLevel', values.classLevel, { required: true, max: 40 });
  if (!errors.classLevel) values.classLevel = O.resolveClassLevel(values.classLevel); // picked from the list or typed
  choice(errors, 'medium', values.medium, O.MEDIUM_VALUES);
  text(errors, 'institution', values.institution, { max: 120 });
  choice(errors, 'studentGender', values.studentGender, O.STUDENT_GENDER_VALUES);
  choice(errors, 'tutorGender', values.tutorGender, O.TUTOR_GENDER_VALUES);
  // The area box takes a typed or picked name. A known place is stored as that place, anything else is kept as typed.
  text(errors, 'area', values.areaText, { required: true, min: 2, max: 80 });
  const place = resolveArea(values.areaText);
  if (place) { values.area = place.area; values.areaOther = place.areaOther; }
  text(errors, 'address', values.address, { max: 150 });

  const days = parseWholeNumber(values.daysPerWeek);
  if (!values.daysPerWeek) errors.daysPerWeek = err('err.required');
  else if (!(days >= 1 && days <= 7)) errors.daysPerWeek = err('err.days');

  text(errors, 'preferredTime', values.preferredTime, { max: 60 });

  const pay = parseSalary(values.salary); // any text is fine: 5000, 5000+, "আলোচনা সাপেক্ষে"
  if (pay.empty) errors.salary = err('err.required');

  text(errors, 'details', values.details, { max: 1000 });
  if (!values.consent) errors.consent = err('err.consent');

  const ok = Object.keys(errors).length === 0;
  return {
    ok,
    errors,
    values,
    isBot: cleanLine(b.website) !== '',
    data: ok
      ? {
          guardianName: values.guardianName,
          guardianPhone: phone,
          subject: values.subject,
          tutorDepartment: values.tutorDepartment, // 👈 ডাটাবেজে সেভ হওয়ার জন্য এখানে পাস করা হলো
          classLevel: values.classLevel,
          medium: values.medium,
          institution: values.institution,
          studentGender: values.studentGender,
          tutorGender: values.tutorGender,
          area: values.area,
          areaOther: values.area === 'Other' ? values.areaOther : '',
          address: values.address,
          daysPerWeek: days,
          preferredTime: values.preferredTime,
          salary: pay.salary === undefined ? null : pay.salary,
          salaryText: pay.salaryText || '',
          details: values.details,
        }
      : null,
  };
}

function parseTuitionCodes(raw) {
  const cleaned = toAsciiDigits(raw);
  if (!cleaned) return { codes: [], error: err('err.required') };
  if (/[^\d\s,;.\-/।]/.test(cleaned)) return { codes: [], error: err('err.codesFormat') };
  const tokens = cleaned.split(/[\s,;.\-/।]+/).filter(Boolean);
  if (!tokens.length || tokens.some((t) => t.length > 9)) return { codes: [], error: err('err.codesFormat') };
  const codes = [...new Set(tokens.map(Number))];
  if (codes.length > MAX_CODES) return { codes: [], error: err('err.codesMax', { max: MAX_CODES }) };
  return { codes, error: null };
}
const MAX_CODES = 5;

/** Tutor application form */
function validateTutorApplication(body) {
  const b = body && typeof body === 'object' ? body : {};
  const errors = {};
  const values = {
    tutorName: cleanLine(b.tutorName),
    university: cleanLine(b.university),
    department: resolveDepartment(cleanLine(b.department)), // টিউটরের ডিপার্টমেন্ট (লিখুন বা বেছে নিন)
    location: cleanLine(b.location), // টিউটর কোথায় থাকেন (এলাকা: লিখুন বা বেছে নিন)
    tutorPhone: cleanLine(b.tutorPhone),
    sscSchool: cleanLine(b.sscSchool),
    sscResult: cleanLine(b.sscResult),
    hscCollege: cleanLine(b.hscCollege),
    hscResult: cleanLine(b.hscResult),
    experience: cleanLine(b.experience),
    tuitionCodes: cleanLine(b.tuitionCodes),
  };

  text(errors, 'tutorName', values.tutorName, { required: true, min: 2, max: 80 });
  text(errors, 'university', values.university, { required: true, min: 2, max: 150 });
  text(errors, 'department', values.department, { required: true, min: 2, max: 100 });
  text(errors, 'location', values.location, { required: true, min: 2, max: 80 });
  const where = resolveArea(values.location); // a listed place is stored under its standard name, other text as typed
  const location = where ? (where.area === 'Other' ? where.areaOther : where.area) : '';
  const phone = normalizeBdMobile(values.tutorPhone);
  if (!values.tutorPhone) errors.tutorPhone = err('err.required');
  else if (!phone) errors.tutorPhone = phoneError(values.tutorPhone);
  text(errors, 'sscSchool', values.sscSchool, { required: true, min: 2, max: 150 });
  const sscGpa = parseGpa(values.sscResult);
  if (!values.sscResult) errors.sscResult = err('err.required');
  else if (!sscGpa) errors.sscResult = err('err.gpa');
  text(errors, 'hscCollege', values.hscCollege, { required: true, min: 2, max: 150 });
  const hscGpa = parseGpa(values.hscResult);
  if (!values.hscResult) errors.hscResult = err('err.required');
  else if (!hscGpa) errors.hscResult = err('err.gpa');
  text(errors, 'experience', values.experience, { required: true, max: 200 });
  const parsed = parseTuitionCodes(values.tuitionCodes);
  if (parsed.error) errors.tuitionCodes = parsed.error;

  const ok = Object.keys(errors).length === 0;
  return {
    ok,
    errors,
    values,
    isBot: cleanLine(b.website) !== '',
    codes: parsed.codes,
    data: ok
      ? {
          tutorName: values.tutorName,
          tutorPhone: phone,
          university: values.university,
          department: values.department, // টিউটরের ডিপার্টমেন্ট ডাটাবেজে সেভ হওয়ার জন্য পাস করা হলো
          location,
          sscSchool: values.sscSchool,
          sscResult: sscGpa,
          hscCollege: values.hscCollege,
          hscResult: hscGpa,
          experience: values.experience,
        }
      : null,
  };
}

module.exports = { validateGuardianRequest, validateTutorApplication, parseWholeNumber, parseTuitionCodes, parseGpa };
