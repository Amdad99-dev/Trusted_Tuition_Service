'use strict';
/**
 * Reviews and the one-time rating invites. All database access for ratings lives here.
 * Public functions only ever read APPROVED reviews and never return phone numbers.
 */
const crypto = require('crypto');
const mongoose = require('mongoose');
const Review = require('../models/Review');
const RatingInvite = require('../models/RatingInvite');

const PER_PAGE = 10;
const ADMIN_PER_PAGE = 20;
const FILTER_ROLES = ['guardian', 'teacher'];
const TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;
const PUBLIC_FIELDS = 'role rating comment reviewerName isVerified tuitionCode source createdAt';

const validId = (id) => mongoose.isValidObjectId(id) && /^[a-f\d]{24}$/i.test(String(id));
const newToken = () => crypto.randomBytes(24).toString('base64url');
const toPage = (page, pages) => Math.min(Number.isInteger(page) && page > 0 ? page : 1, pages);

const blank = () => ({ count: 0, sum: 0, average: 0, dist: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } });
function addTo(bucket, rating, n) {
  bucket.count += n; bucket.sum += rating * n;
  if (bucket.dist[rating] !== undefined) bucket.dist[rating] += n;
}

function createReviewService({ vault, now = () => new Date() }) {
  // ------------------------------------------------------------- reviews
  function create({ role, rating, comment = '', reviewerName = '', tuitionRef, tuitionCode, isVerified = false, source = 'public_form', isApproved = false }) {
    return Review.create({ role, rating, comment, reviewerName, tuitionRef, tuitionCode, isVerified, source, isApproved });
  }

  /** { all, guardian, teacher } -> { count, average, dist } for APPROVED reviews (one query). */
  async function summary() {
    const rows = await Review.aggregate([
      { $match: { isApproved: true } },
      { $group: { _id: { role: '$role', rating: '$rating', fb: { $eq: ['$source', 'facebook'] } }, n: { $sum: 1 } } },
    ]);
    // all = every public review (what the page shows); native = without the ones copied from Facebook
    const out = { all: blank(), guardian: blank(), teacher: blank(), native: blank() };
    for (const r of rows) {
      addTo(out.all, r._id.rating, r.n);
      if (!r._id.fb) addTo(out.native, r._id.rating, r.n);
      if (out[r._id.role]) addTo(out[r._id.role], r._id.rating, r.n);
    }
    for (const k of Object.keys(out)) out[k].average = out[k].count ? Math.round((out[k].sum / out[k].count) * 10) / 10 : 0;
    return out;
  }

  async function listPublic({ role, page } = {}) {
    const filter = { isApproved: true };
    if (FILTER_ROLES.includes(role)) filter.role = role;
    const total = await Review.countDocuments(filter);
    const pages = Math.max(1, Math.ceil(total / PER_PAGE));
    const current = toPage(page, pages);
    const items = await Review.find(filter).select(PUBLIC_FIELDS).sort({ createdAt: -1 }).skip((current - 1) * PER_PAGE).limit(PER_PAGE).lean();
    return { items, total, page: current, pages, perPage: PER_PAGE };
  }

  async function adminList({ status, page } = {}) {
    const filter = {};
    if (status === 'pending') filter.isApproved = false;
    if (status === 'approved') filter.isApproved = true;
    const total = await Review.countDocuments(filter);
    const pages = Math.max(1, Math.ceil(total / ADMIN_PER_PAGE));
    const current = toPage(page, pages);
    const items = await Review.find(filter).sort({ createdAt: -1 }).skip((current - 1) * ADMIN_PER_PAGE).limit(ADMIN_PER_PAGE).lean();
    return { items, total, page: current, pages, perPage: ADMIN_PER_PAGE };
  }

  const countPending = () => Review.countDocuments({ isApproved: false });

  function setApproved(id, approved) {
    if (!validId(id)) return Promise.resolve(null);
    return Review.findByIdAndUpdate(id, { $set: { isApproved: Boolean(approved) } }, { returnDocument: 'after' }).lean();
  }

  function remove(id) {
    if (!validId(id)) return Promise.resolve(null);
    return Review.findByIdAndDelete(id).lean();
  }

  // ------------------------------------------------------------- invites
  const reveal = (doc) => {
    if (!doc) return doc;
    const { recipientPhoneEnc, ...rest } = doc;
    return { ...rest, recipientPhone: recipientPhoneEnc ? vault.decrypt(recipientPhoneEnc) || '' : '' };
  };
  const stateOf = (inv) => (inv.usedAt ? 'used' : new Date(inv.expiresAt).getTime() <= now().getTime() ? 'expired' : 'ok');

  /**
   * Makes the guardian + teacher links of ONE filled tuition.
   * recipients: [{ role: 'guardian' | 'teacher', phone }]. A role without a phone number is skipped.
   * A still-valid link for the same person is reused (isNew: false) unless `regenerate` is true,
   * in which case the old unused link stops working at once.
   */
  async function issueInvites({ tuition, recipients, ttlDays = 7, regenerate = false }) {
    const out = [];
    for (const { role, phone } of recipients) {
      if (!phone || !['guardian', 'teacher'].includes(role)) continue;
      const nowDate = now();
      const live = { tuitionId: tuition._id, role, usedAt: null, expiresAt: { $gt: nowDate } };
      if (regenerate) await RatingInvite.updateMany(live, { $set: { expiresAt: nowDate } });
      else {
        const existing = await RatingInvite.findOne(live).select('+recipientPhoneEnc').sort({ createdAt: -1 }).lean();
        if (existing && reveal(existing).recipientPhone === phone) { out.push({ ...reveal(existing), isNew: false }); continue; }
      }
      const doc = await RatingInvite.create({
        token: newToken(), tuitionId: tuition._id, tuitionCode: tuition.code, role,
        recipientPhoneEnc: vault.encrypt(phone), expiresAt: new Date(nowDate.getTime() + ttlDays * 86400000),
      });
      out.push({ ...reveal(doc.toObject()), isNew: true });
    }
    return out;
  }

  /** Latest link of each role for a tuition (admin page), with a ready-made `state`. */
  async function listInvitesForTuition(tuitionId) {
    if (!tuitionId) return [];
    const rows = await RatingInvite.find({ tuitionId }).select('+recipientPhoneEnc').sort({ createdAt: -1 }).lean();
    const seen = new Set();
    const out = [];
    for (const r of rows) {
      if (seen.has(r.role)) continue;
      seen.add(r.role);
      out.push({ ...reveal(r), state: stateOf(r) });
    }
    return out;
  }

  /** What a visitor holding a link may see: { state: 'ok' | 'used' | 'expired' | 'invalid', invite: { role, tuitionCode } } */
  async function getInvite(token) {
    if (typeof token !== 'string' || !TOKEN_RE.test(token)) return { state: 'invalid', invite: null };
    const inv = await RatingInvite.findOne({ token }).select('role tuitionCode usedAt expiresAt').lean();
    if (!inv) return { state: 'invalid', invite: null };
    return { state: stateOf(inv), invite: { role: inv.role, tuitionCode: inv.tuitionCode } };
  }

  /** Saves the rating and burns the link. The link is claimed first, so a double click can never rate twice. */
  async function submitInvite(token, { rating, comment = '', reviewerName = '' }) {
    if (typeof token !== 'string' || !TOKEN_RE.test(token)) return { ok: false, state: 'invalid' };
    const claimed = await RatingInvite.findOneAndUpdate(
      { token, usedAt: null, expiresAt: { $gt: now() } },
      { $set: { usedAt: now() } },
      { returnDocument: 'after' }
    ).lean();
    if (!claimed) return { ok: false, state: (await getInvite(token)).state };
    try {
      await create({
        role: claimed.role, rating, comment, reviewerName, tuitionRef: claimed.tuitionId, tuitionCode: claimed.tuitionCode,
        isVerified: true, source: 'fillup_invite', isApproved: true,
      });
    } catch (err) {
      await RatingInvite.updateOne({ _id: claimed._id }, { $set: { usedAt: null } }); // let them try again
      throw err;
    }
    return { ok: true, role: claimed.role, tuitionCode: claimed.tuitionCode };
  }

  function recordSend(id, { ok, error }) {
    if (!validId(id)) return Promise.resolve(null);
    return RatingInvite.findByIdAndUpdate(
      id, { $set: { lastSend: { ok: Boolean(ok), at: now(), error: String(error || '').slice(0, 200) } } }, { returnDocument: 'after' }
    ).lean();
  }

  return {
    create, summary, listPublic, adminList, countPending, setApproved, remove,
    issueInvites, listInvitesForTuition, getInvite, submitInvite, recordSend, PER_PAGE, ADMIN_PER_PAGE,
  };
}

module.exports = { createReviewService, PER_PAGE, ADMIN_PER_PAGE, TOKEN_RE };
