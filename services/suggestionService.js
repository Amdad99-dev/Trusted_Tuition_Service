'use strict';
/** Suggestions / advice inbox (MongoDB only: nothing is sent to Telegram or anywhere else). */
const mongoose = require('mongoose');
const Suggestion = require('../models/Suggestion');

const STATUSES = ['unread', 'read', 'resolved'];
const ADMIN_PER_PAGE = 20;
const validId = (id) => mongoose.isValidObjectId(id) && /^[a-f\d]{24}$/i.test(String(id));

function createSuggestionService() {
  const create = ({ role, name = '', phone = '', message }) => Suggestion.create({ role, name, phone, message });

  async function adminList({ status, page } = {}) {
    const filter = STATUSES.includes(status) ? { status } : {};
    const total = await Suggestion.countDocuments(filter);
    const pages = Math.max(1, Math.ceil(total / ADMIN_PER_PAGE));
    const current = Math.min(Number.isInteger(page) && page > 0 ? page : 1, pages);
    const items = await Suggestion.find(filter).sort({ createdAt: -1 }).skip((current - 1) * ADMIN_PER_PAGE).limit(ADMIN_PER_PAGE).lean();
    return { items, total, page: current, pages, perPage: ADMIN_PER_PAGE };
  }

  async function countByStatus() {
    const rows = await Suggestion.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]);
    const out = { unread: 0, read: 0, resolved: 0 };
    for (const r of rows) if (r._id in out) out[r._id] = r.n;
    return out;
  }

  function setStatus(id, status) {
    if (!validId(id) || !STATUSES.includes(status)) return Promise.resolve(null);
    return Suggestion.findByIdAndUpdate(id, { $set: { status } }, { returnDocument: 'after', runValidators: true }).lean();
  }

  function remove(id) {
    if (!validId(id)) return Promise.resolve(null);
    return Suggestion.findByIdAndDelete(id).lean();
  }

  return { create, adminList, countByStatus, setStatus, remove, STATUSES, ADMIN_PER_PAGE };
}

module.exports = { createSuggestionService, STATUSES };
