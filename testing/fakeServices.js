'use strict';
/**
 * In-memory stand-in for services/. Same function names and result shapes as the real ones,
 * so the whole website (routes, forms, security, pages) can be tested without MongoDB.
 */
const PUBLIC = ['code', 'guardianName', 'subject', 'classLevel', 'medium', 'institution', 'studentGender', 'tutorGender', 'area', 'areaOther', 'daysPerWeek', 'preferredTime', 'salary', 'details', 'status', 'createdAt'];
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => k in o).map((k) => [k, o[k]]));

function createFakeServices() {
  const state = { tuitions: [], apps: [], seq: 0, id: 0 };
  const newId = () => `64b0000000000000000${String(++state.id).padStart(5, '0')}`;
  const byNewest = (a, b) => b.createdAt - a.createdAt || b.code - a.code;

  const tuitions = {
    async create(data, { publish = false } = {}) {
      const doc = { ...data, _id: newId(), code: 1001 + state.seq++, status: publish ? 'open' : 'pending', createdAt: new Date() };
      state.tuitions.push(doc);
      return { ...doc };
    },
    async findRecentDuplicate({ phone, subject, classLevel, sinceMs = 600000 }) {
      const t = state.tuitions.find((x) => x.guardianPhone === phone && x.subject === subject && x.classLevel === classLevel && Date.now() - x.createdAt < sinceMs);
      return t ? { code: t.code } : null;
    },
    async listPublic({ q, classLevel, medium, area, sort, page } = {}) {
      let items = state.tuitions.filter((t) => t.status === 'open');
      if (q) { const l = q.toLowerCase(); items = items.filter((t) => [t.subject, t.area, t.areaOther, t.institution].some((s) => (s || '').toLowerCase().includes(l))); }
      if (classLevel) items = items.filter((t) => t.classLevel === classLevel);
      if (medium) items = items.filter((t) => t.medium === medium);
      if (area) items = items.filter((t) => t.area === area);
      items.sort(sort === 'salary' ? (a, b) => b.salary - a.salary : byNewest);
      const perPage = 9; const pages = Math.max(1, Math.ceil(items.length / perPage));
      const cur = Math.min(Math.max(1, page || 1), pages);
      return { items: items.slice((cur - 1) * perPage, cur * perPage).map((t) => pick(t, PUBLIC.concat('_id'))), total: items.length, page: cur, pages, perPage };
    },
    async latestOpen(n = 6) { return state.tuitions.filter((t) => t.status === 'open').sort(byNewest).slice(0, n).map((t) => pick(t, PUBLIC.concat('_id'))); },
    async getPublicByCode(code) { const t = state.tuitions.find((x) => x.code === code && ['open', 'filled'].includes(x.status)); return t ? pick(t, PUBLIC.concat('_id')) : null; },
    async findOpenByCodes(codes) { return state.tuitions.filter((t) => codes.includes(t.code) && t.status === 'open').map((t) => ({ _id: t._id, code: t.code })); },
    async countByStatus() { const o = { pending: 0, open: 0, filled: 0, rejected: 0 }; state.tuitions.forEach((t) => { o[t.status]++; }); return o; },
    async adminList({ status, q, page } = {}) {
      let items = state.tuitions.slice();
      if (status) items = items.filter((t) => t.status === status);
      if (q) { const l = q.toLowerCase(); items = items.filter((t) => [t.subject, t.area, t.areaOther, t.guardianName, t.guardianPhone, String(t.code)].some((s) => (s || '').toLowerCase().includes(l))); }
      items.sort(byNewest);
      const perPage = 20; const pages = Math.max(1, Math.ceil(items.length / perPage));
      const cur = Math.min(Math.max(1, page || 1), pages);
      return { items: items.slice((cur - 1) * perPage, cur * perPage).map((t) => ({ ...t })), total: items.length, page: cur, pages, perPage };
    },
    async adminGetByCode(code) { const t = state.tuitions.find((x) => x.code === code); return t ? { ...t } : null; },
    async setStatus(code, status) { const t = state.tuitions.find((x) => x.code === code); if (!t || !['pending', 'open', 'filled', 'rejected'].includes(status)) return null; t.status = status; return { ...t }; },
    async remove(code) { const i = state.tuitions.findIndex((x) => x.code === code); if (i < 0) return null; const [t] = state.tuitions.splice(i, 1); state.apps = state.apps.filter((a) => a.tuition !== t._id); return t; },
  };

  const applications = {
    async create({ tuition, tuitionCode, ...fields }) {
      if (state.apps.some((a) => a.tuition === tuition && a.tutorPhone === fields.tutorPhone)) return { ok: false, duplicate: true };
      state.apps.push({ ...fields, _id: newId(), tuition, tuitionCode, status: 'new', createdAt: new Date() });
      return { ok: true };
    },
    async getById(id) { const a = state.apps.find((x) => x._id === id); return a ? { ...a } : null; },
    async recordSms(id, { kind, ok, error }) { const a = state.apps.find((x) => x._id === id); if (!a) return null; a.lastSms = { kind, ok, at: new Date(), error: error || '' }; return { ...a }; },
    async listForTuition(id) { return state.apps.filter((a) => a.tuition === id).sort(byNewest).map((a) => ({ ...a })); },
    async listForTuitions(ids, perTuition = 8) { const o = {}; ids.forEach((id) => { o[String(id)] = state.apps.filter((a) => a.tuition === id).sort(byNewest).slice(0, perTuition).map((a) => ({ ...a })); }); return o; },
    async statsByTuition(ids) { const o = {}; ids.forEach((id) => { const l = state.apps.filter((a) => a.tuition === id); if (l.length) o[String(id)] = { total: l.length, fresh: l.filter((a) => a.status === 'new').length }; }); return o; },
    async countNew() { return state.apps.filter((a) => a.status === 'new').length; },
    async setStatus(id, status) { const a = state.apps.find((x) => x._id === id); if (!a || !['new', 'contacted', 'selected', 'rejected'].includes(status)) return null; a.status = status; return { ...a }; },
    async remove(id) { const i = state.apps.findIndex((x) => x._id === id); if (i < 0) return null; return state.apps.splice(i, 1)[0]; },
  };
  return { tuitions, applications, state };
}

module.exports = { createFakeServices };
