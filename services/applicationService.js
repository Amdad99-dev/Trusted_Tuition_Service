'use strict';
const mongoose = require('mongoose');
const Application = require('../models/Application');
const { APPLICATION_STATUSES } = require('../utils/options');

const validId = (id) => mongoose.isValidObjectId(id) && /^[a-f\d]{24}$/i.test(String(id));
const SECRET = '+tutorPhoneEnc';

function createApplicationService({ vault }) {
  const reveal = (doc) => {
    if (!doc) return doc;
    const { tutorPhoneEnc, tutorPhoneHash, ...rest } = doc;
    return { ...rest, tutorPhone: tutorPhoneEnc ? vault.decrypt(tutorPhoneEnc) || '' : '' };
  };

  /** Returns { ok: true } or { ok: false, duplicate: true }. Other errors are thrown. */
  async function create({ tuition, tuitionCode, tutorPhone, ...fields }) {
    try {
      await Application.create({
        ...fields, tuition, tuitionCode,
        tutorPhoneEnc: vault.encrypt(tutorPhone),
        tutorPhoneHash: vault.hash(tutorPhone),
      });
      return { ok: true };
    } catch (err) {
      if (err && err.code === 11000) return { ok: false, duplicate: true };
      throw err;
    }
  }

  /** Owner edit of a tutor's form (tuition link and status stay). { ok: true, app } or { ok: false, duplicate: true } */
  async function adminUpdate(id, { tutorPhone, ...fields }) {
    if (!validId(id)) return { ok: false };
    try {
      const doc = await Application.findByIdAndUpdate(
        id,
        { $set: { ...fields, tutorPhoneEnc: vault.encrypt(tutorPhone), tutorPhoneHash: vault.hash(tutorPhone) } },
        { returnDocument: 'after', runValidators: true }
      ).select(SECRET).lean();
      return doc ? { ok: true, app: reveal(doc) } : { ok: false };
    } catch (err) {
      if (err && err.code === 11000) return { ok: false, duplicate: true }; // another tutor form of this tuition already has that number
      throw err;
    }
  }

  async function listForTuition(tuitionId) {
    const rows = await Application.find({ tuition: tuitionId }).select(SECRET).sort({ createdAt: -1 }).lean();
    return rows.map(reveal);
  }

  /** { "<tuitionId>": [latest tutors...] } for several tuitions (admin dashboard WhatsApp menu). */
  async function listForTuitions(ids, perTuition = 8) {
    const out = {};
    await Promise.all((ids || []).map(async (id) => {
      const rows = await Application.find({ tuition: id }).select(SECRET).sort({ createdAt: -1 }).limit(perTuition).lean();
      out[String(id)] = rows.map(reveal);
    }));
    return out;
  }

  async function getById(id) {
    if (!validId(id)) return null;
    return reveal(await Application.findById(id).select(SECRET).lean());
  }

  /** { "<tuitionId>": { total, fresh } } for a set of tuitions (one query for the whole page). */
  async function statsByTuition(ids) {
    if (!ids.length) return {};
    const rows = await Application.aggregate([
      { $match: { tuition: { $in: ids } } },
      { $group: { _id: '$tuition', total: { $sum: 1 }, fresh: { $sum: { $cond: [{ $eq: ['$status', 'new'] }, 1, 0] } } } },
    ]);
    const out = {};
    for (const r of rows) out[String(r._id)] = { total: r.total, fresh: r.fresh };
    return out;
  }

  const countNew = () => Application.countDocuments({ status: 'new' });

  function setStatus(id, status) {
    if (!validId(id) || !APPLICATION_STATUSES.includes(status)) return Promise.resolve(null);
    return Application.findByIdAndUpdate(id, { $set: { status } }, { returnDocument: 'after', runValidators: true }).lean();
  }

  /** Remember how the last SMS to this tutor went (shown to the owner). */
  function recordSms(id, { kind, ok, error }) {
    if (!validId(id)) return Promise.resolve(null);
    return Application.findByIdAndUpdate(
      id,
      { $set: { lastSms: { kind: String(kind).slice(0, 20), ok: Boolean(ok), at: new Date(), error: String(error || '').slice(0, 200) } } },
      { returnDocument: 'after' }
    ).lean();
  }

  function remove(id) {
    if (!validId(id)) return Promise.resolve(null);
    return Application.findByIdAndDelete(id).lean();
  }

  return { create, adminUpdate, listForTuition, listForTuitions, getById, statsByTuition, countNew, setStatus, recordSms, remove };
}

module.exports = { createApplicationService };
