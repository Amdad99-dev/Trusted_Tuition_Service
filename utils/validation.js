'use strict';
const { cleanLine, cleanMultiline } = require('./text');
const { normalizeBdMobile, toAsciiDigits } = require('./phone');
const O = require('./options');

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

/** Guardian "request a tutor" form */
function validateGuardianRequest(body) {
  const b = body && typeof body === 'object' ? body : {};
  const errors = {};
  const values = {
    guardianName: cleanLine(b.guardianName),
    guardianPhone: cleanLine(b.guardianPhone),
    subject: cleanLine(b.subject),
    tutorDepartment: cleanLine(b.tutorDepartment), // অভিভাবকের পছন্দের ডিপার্টমেন্ট
    classLevel: cleanLine(b.classLevel),
    medium: cleanLine(b.medium),
    institution: cleanLine(b.institution),
    studentGender: cleanLine(b.studentGender),
    tutorGender: cleanLine(b.tutorGender) || 'any',
    area: cleanLine(b.area),
    areaOther: cleanLine(b.areaOther),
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
  else if (!phone) errors.guardianPhone = err('err.phone');
  text(errors, 'subject', values.subject, { required: true, min: 2, max: 100 });
  text(errors, 'tutorDepartment', values.tutorDepartment, { max: 80 });
  choice(errors, 'classLevel', values.classLevel, O.CLASS_LEVEL_VALUES);
  choice(errors, 'medium', values.medium, O.MEDIUM_VALUES);
  text(errors, 'institution', values.institution, { max: 120 });
  choice(errors, 'studentGender', values.studentGender, O.STUDENT_GENDER_VALUES);
  choice(errors, 'tutorGender', values.tutorGender, O.TUTOR_GENDER_VALUES);
  choice(errors, 'area', values.area, O.AREA_VALUES);
  if (values.area === 'Other') text(errors, 'areaOther', values.areaOther, { required: true, min: 2, max: 80 });
  text(errors, 'address', values.address, { max: 150 });

  const days = parseWholeNumber(values.daysPerWeek);
  if (!values.daysPerWeek) errors.daysPerWeek = err('err.required');
  else if (!(days >= 1 && days <= 7)) errors.daysPerWeek = err('err.days');

  text(errors, 'preferredTime', values.preferredTime, { max: 60 });

  const salary = parseWholeNumber(values.salary);
  if (!values.salary) errors.salary = err('err.required');
  else if (!(salary >= O.LIMITS.salaryMin && salary <= O.LIMITS.salaryMax)) {
    errors.salary = err('err.salary', { min: O.LIMITS.salaryMin, max: O.LIMITS.salaryMax });
  }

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
          salary,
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
    department: cleanLine(b.department), // টিউটরের ডিপার্টমেন্ট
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
  const phone = normalizeBdMobile(values.tutorPhone);
  if (!values.tutorPhone) errors.tutorPhone = err('err.required');
  else if (!phone) errors.tutorPhone = err('err.phone');
  text(errors, 'sscSchool', values.sscSchool, { required: true, min: 2, max: 150 });
  text(errors, 'sscResult', values.sscResult, { required: true, max: 30 });
  text(errors, 'hscCollege', values.hscCollege, { required: true, min: 2, max: 150 });
  text(errors, 'hscResult', values.hscResult, { required: true, max: 30 });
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
          sscSchool: values.sscSchool,
          sscResult: values.sscResult,
          hscCollege: values.hscCollege,
          hscResult: values.hscResult,
          experience: values.experience,
        }
      : null,
  };
}

module.exports = { validateGuardianRequest, validateTutorApplication, parseWholeNumber, parseTuitionCodes };
