'use strict';
/**
 * The owner's Ledger (filled tuitions, tutors, media fees). Admin only.
 * Phones are encrypted in the database and decrypted here, so the owner can search ANY part of a number.
 * (A sheet of a few thousand rows is small, so filtering is done in memory.)
 */
const mongoose = require('mongoose');
const LedgerEntry = require('../models/LedgerEntry');
const defaultLog = require('../logger');
const { optionLabel } = require('../utils/options');
const { parseSalary } = require('../utils/salary');

const SECRET = '+guardianPhoneEnc +teacherPhoneEnc';
const MAX_ROWS = 5000;
const validId = (id) => mongoose.isValidObjectId(id) && /^[a-f\d]{24}$/i.test(String(id));
const PHONE_COLUMN = { guardianPhone: 'guardianPhoneEnc', teacherPhone: 'teacherPhoneEnc' };

function createLedgerService({ vault }) {
  const reveal = (doc) => {
    if (!doc) return doc;
    const { guardianPhoneEnc, teacherPhoneEnc, ...rest } = doc;
    return { ...rest, guardianPhone: guardianPhoneEnc ? vault.decrypt(guardianPhoneEnc) || '' : '', teacherPhone: teacherPhoneEnc ? vault.decrypt(teacherPhoneEnc) || '' : '' };
  };

  async function list() {
    const docs = await LedgerEntry.find().select(SECRET).sort({ filledAt: -1, _id: -1 }).limit(MAX_ROWS).lean();
    return docs.map(reveal);
  }

  /** Adds the row of a filled tuition, or fills the EMPTY cells of the row that already exists (typed values are never overwritten). */
  async function fillFrom({ tuition, app }) {
    const data = {
      tuitionCode: tuition.code, guardianName: tuition.guardianName || '', guardianPhone: tuition.guardianPhone || '',
      area: tuition.area === 'Other' && tuition.areaOther ? tuition.areaOther : optionLabel('areas', tuition.area, 'en'),
      salary: typeof tuition.salary === 'number' ? tuition.salary : null, salaryText: tuition.salaryText || '',
      teacherName: app ? app.tutorName || '' : '', teacherPhone: app ? app.tutorPhone || '' : '', teacherAddress: app ? app.location || '' : '',
      teacherInfo: app ? [app.university, app.department].filter(Boolean).join(', ') : '',
    };
    const existing = await LedgerEntry.findOne({ tuitionId: tuition._id }).select(SECRET).lean();
    if (!existing) {
      return reveal((await LedgerEntry.create({
        tuitionId: tuition._id, tuitionCode: data.tuitionCode, guardianName: data.guardianName, guardianPhoneEnc: data.guardianPhone ? vault.encrypt(data.guardianPhone) : undefined,
        teacherName: data.teacherName, teacherPhoneEnc: data.teacherPhone ? vault.encrypt(data.teacherPhone) : undefined, teacherAddress: data.teacherAddress,
        teacherInfo: data.teacherInfo, area: data.area, salary: data.salary, salaryText: data.salaryText, filledAt: new Date(),
      })).toObject());
    }
    const cur = reveal(existing);
    const $set = {};
    for (const k of ['guardianName', 'teacherName', 'teacherAddress', 'teacherInfo', 'area']) if (!cur[k] && data[k]) $set[k] = data[k];
    if (!cur.guardianPhone && data.guardianPhone) $set.guardianPhoneEnc = vault.encrypt(data.guardianPhone);
    if (!cur.teacherPhone && data.teacherPhone) $set.teacherPhoneEnc = vault.encrypt(data.teacherPhone);
    if ((cur.salary === null || cur.salary === undefined) && data.salary !== null) $set.salary = data.salary;
    if (!cur.salaryText && (cur.salary === null || cur.salary === undefined) && data.salaryText) $set.salaryText = data.salaryText;
    if (Object.keys($set).length) await LedgerEntry.updateOne({ _id: existing._id }, { $set });
    return cur;
  }

  /** A row the owner adds by hand (old tuitions). `fields` are already checked by utils/ledger.validateField. */
  async function createManual(fields = {}) {
    const { guardianPhone, teacherPhone, ...rest } = fields;
    const doc = await LedgerEntry.create({
      ...rest, manual: true, filledAt: rest.filledAt || new Date(),
      guardianPhoneEnc: guardianPhone ? vault.encrypt(guardianPhone) : undefined, teacherPhoneEnc: teacherPhone ? vault.encrypt(teacherPhone) : undefined,
    });
    return reveal(doc.toObject());
  }

  /** Changes ONE cell (value already checked). Returns the stored value or null when the row does not exist. */
  async function updateField(id, field, value) {
    if (!validId(id)) return null;
    if (field === 'salary') { const p = parseSalary(value); value = { salary: p.empty ? null : p.salary, salaryText: p.empty ? '' : p.salaryText }; }
    const update = field === 'salary' ? { $set: value } : PHONE_COLUMN[field]
      ? (value ? { $set: { [PHONE_COLUMN[field]]: vault.encrypt(value) } } : { $unset: { [PHONE_COLUMN[field]]: '' } })
      : { $set: { [field]: value } };
    const doc = await LedgerEntry.findByIdAndUpdate(id, update, { returnDocument: 'after', runValidators: true }).select(SECRET).lean();
    return doc ? reveal(doc) : null;
  }

  /** Changes the name / address of a tutor in EVERY row that has this mobile number. */
  async function updateTeacherAll(phone, { name, address }) {
    const docs = await LedgerEntry.find().select('+teacherPhoneEnc').limit(MAX_ROWS).lean();
    const ids = docs.filter((d) => d.teacherPhoneEnc && vault.decrypt(d.teacherPhoneEnc) === phone).map((d) => d._id);
    const $set = {};
    if (name !== undefined) $set.teacherName = name;
    if (address !== undefined) $set.teacherAddress = address;
    if (ids.length && Object.keys($set).length) await LedgerEntry.updateMany({ _id: { $in: ids } }, { $set });
    return ids.length;
  }

  function remove(id) {
    if (!validId(id)) return Promise.resolve(null);
    return LedgerEntry.findByIdAndDelete(id).lean();
  }

  return { list, fillFrom, createManual, updateField, updateTeacherAll, remove, MAX_ROWS };
}

/**
 * "Mark as filled" / "tutor selected" -> the row appears in the Ledger by itself.
 * Only a FILLED tuition gets a row; the selected tutor's number, name and address come with it. Never throws.
 */
function createLedgerSync({ ledger, tuitions, applications, log = defaultLog }) {
  async function fill(code) {
    try {
      const tuition = await tuitions.adminGetByCode(code);
      if (!tuition || tuition.status !== 'filled') return { ok: false };
      const apps = await applications.listForTuition(tuition._id);
      const app = apps.find((a) => a.status === 'selected') || null;
      await ledger.fillFrom({ tuition, app });
      return { ok: true };
    } catch (e) {
      log.warn(`ledger sync failed: ${e && e.message}`);
      return { ok: false };
    }
  }
  return { fill };
}

module.exports = { createLedgerService, createLedgerSync };
