'use strict';
/**
 * All tuition database access lives here.
 *  - "public" functions use an ALLOW-LIST projection (PUBLIC_FIELDS): private data can't leak.
 *  - "admin" functions explicitly add the private (encrypted) fields and decrypt them.
 */
const Tuition = require('../models/Tuition');
const Application = require('../models/Application');
const Counter = require('../models/Counter');
const { CLASS_LEVEL_VALUES, MEDIUM_VALUES, AREA_VALUES, TUITION_STATUSES } = require('../utils/options');
const { escapeRegex } = require('../utils/text');
const { normalizeBdMobile } = require('../utils/phone');

const PER_PAGE = 9;
const ADMIN_PER_PAGE = 20;

const toPage = (page, pages) => {
  const p = Number.isInteger(page) && page > 0 ? page : 1;
  return Math.min(p, pages);
};

function createTuitionService({ vault }) {
  /** encrypted fields -> readable { guardianPhone, address } (admin only) */
  const reveal = (doc) => {
    if (!doc) return doc;
    const { guardianPhoneEnc, guardianPhoneHash, addressEnc, ...rest } = doc;
    return {
      ...rest,
      guardianPhone: guardianPhoneEnc ? vault.decrypt(guardianPhoneEnc) || '' : '',
      address: addressEnc ? vault.decrypt(addressEnc) || '' : '',
    };
  };

  // ---------------------------------------------------------------- public

  /** `publish` comes from the server setting AUTO_PUBLISH, never from the visitor. */
  async function create(data, { publish = false } = {}) {
    const { guardianPhone, address, ...rest } = data;
    const seq = await Counter.next('tuition');
    return Tuition.create({
      ...rest,
      guardianPhoneEnc: vault.encrypt(guardianPhone),
      guardianPhoneHash: vault.hash(guardianPhone),
      addressEnc: address ? vault.encrypt(address) : undefined,
      code: 100 + seq,
      status: publish ? 'open' : 'pending', // a visitor can never choose the status
    });
  }

  /** Same phone + subject + class in the last few minutes = accidental double submit. */
  async function findRecentDuplicate({ phone, subject, classLevel, sinceMs = 10 * 60 * 1000 }) {
    return Tuition.findOne({
      guardianPhoneHash: vault.hash(phone),
      subject,
      classLevel,
      createdAt: { $gte: new Date(Date.now() - sinceMs) },
    })
      .select('code')
      .lean();
  }

  async function listPublic({ q, classLevel, medium, area, sort, page } = {}) {
    const filter = { status: 'open' };
    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ subject: rx }, { area: rx }, { areaOther: rx }, { institution: rx }];
    }
    if (CLASS_LEVEL_VALUES.includes(classLevel)) filter.classLevel = classLevel;
    if (MEDIUM_VALUES.includes(medium)) filter.medium = medium;
    if (AREA_VALUES.includes(area)) filter.area = area;

    const total = await Tuition.countDocuments(filter);
    const pages = Math.max(1, Math.ceil(total / PER_PAGE));
    const current = toPage(page, pages);
    const order = sort === 'salary' ? { salary: -1, createdAt: -1 } : { createdAt: -1 };

    const items = await Tuition.find(filter)
      .select(Tuition.PUBLIC_FIELDS)
      .sort(order)
      .skip((current - 1) * PER_PAGE)
      .limit(PER_PAGE)
      .lean();
    return { items, total, page: current, pages, perPage: PER_PAGE };
  }

  function latestOpen(limit = 6) {
    return Tuition.find({ status: 'open' }).select(Tuition.PUBLIC_FIELDS).sort({ createdAt: -1 }).limit(limit).lean();
  }

  /** Public detail page. Pending/rejected requests are invisible (null => 404). */
  function getPublicByCode(code) {
    return Tuition.findOne({ code, status: { $in: ['open', 'filled'] } }).select(Tuition.PUBLIC_FIELDS).lean();
  }

  /** Which of these tuition codes are open right now? -> [{ _id, code }] */
  function findOpenByCodes(codes) {
    return Tuition.find({ code: { $in: codes }, status: 'open' }).select('code').lean();
  }

  async function countByStatus() {
    const rows = await Tuition.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]);
    const out = { pending: 0, open: 0, filled: 0, rejected: 0 };
    for (const r of rows) if (r._id in out) out[r._id] = r.n;
    return out;
  }

  // ----------------------------------------------------------------- admin

  async function adminList({ status, q, page } = {}) {
    const filter = {};
    if (TUITION_STATUSES.includes(status)) filter.status = status;
    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ subject: rx }, { area: rx }, { areaOther: rx }, { guardianName: rx }];
      const phone = normalizeBdMobile(q);
      if (phone) filter.$or.push({ guardianPhoneHash: vault.hash(phone) }); // exact number search
      if (/^\d{1,9}$/.test(q)) filter.$or.push({ code: Number(q) });
    }
    const total = await Tuition.countDocuments(filter);
    const pages = Math.max(1, Math.ceil(total / ADMIN_PER_PAGE));
    const current = toPage(page, pages);
    const rows = await Tuition.find(filter)
      .select(Tuition.PRIVATE_FIELDS)
      .sort({ createdAt: -1 })
      .skip((current - 1) * ADMIN_PER_PAGE)
      .limit(ADMIN_PER_PAGE)
      .lean();
    return { items: rows.map(reveal), total, page: current, pages, perPage: ADMIN_PER_PAGE };
  }

  async function adminGetByCode(code) {
    return reveal(await Tuition.findOne({ code }).select(Tuition.PRIVATE_FIELDS).lean());
  }

  /**
   * Owner edit of a whole request. Only the form fields change: code, status and createdAt stay as they are.
   * Phone and address are re-encrypted. Returns the readable request (admin only) or null.
   */
  async function adminUpdate(code, data) {
    const { guardianPhone, address, ...rest } = data;
    const $set = { ...rest, guardianPhoneEnc: vault.encrypt(guardianPhone), guardianPhoneHash: vault.hash(guardianPhone) };
    const update = { $set };
    if (address) $set.addressEnc = vault.encrypt(address);
    else update.$unset = { addressEnc: '' };
    const doc = await Tuition.findOneAndUpdate({ code }, update, { returnDocument: 'after', runValidators: true })
      .select(Tuition.PRIVATE_FIELDS)
      .lean();
    return reveal(doc);
  }

  function setStatus(code, status) {
    if (!TUITION_STATUSES.includes(status)) return Promise.resolve(null);
    return Tuition.findOneAndUpdate(
      { code },
      { $set: { status } },
      { returnDocument: 'after', runValidators: true }
    ).lean();
  }

  async function remove(code) {
    const doc = await Tuition.findOneAndDelete({ code }).lean();
    if (doc) await Application.deleteMany({ tuition: doc._id });
    return doc;
  }

  return {
    create, findRecentDuplicate, listPublic, latestOpen, getPublicByCode, findOpenByCodes, countByStatus,
    adminList, adminGetByCode, adminUpdate, setStatus, remove, PER_PAGE, ADMIN_PER_PAGE,
  };
}

module.exports = { createTuitionService, PER_PAGE, ADMIN_PER_PAGE };
