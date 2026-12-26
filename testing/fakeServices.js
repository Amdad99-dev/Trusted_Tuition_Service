'use strict';
/**
 * In-memory stand-in for services/. Same function names and result shapes as the real ones,
 * so the whole website (routes, forms, security, pages) can be tested without MongoDB.
 */
const PUBLIC = ['code', 'guardianName', 'subject', 'classLevel', 'medium', 'institution', 'studentGender', 'tutorGender', 'area', 'areaOther', 'daysPerWeek', 'preferredTime', 'salary', 'salaryText', 'details', 'status', 'createdAt'];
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
      items.sort(sort === 'salary' ? (a, b) => (b.salary || 0) - (a.salary || 0) : byNewest);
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
    async adminUpdate(code, data) { const t = state.tuitions.find((x) => x.code === code); if (!t) return null; Object.assign(t, data); if (!data.address) delete t.address; return { ...t }; },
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
    async adminUpdate(id, fields) {
      const a = state.apps.find((x) => x._id === id); if (!a) return { ok: false };
      if (state.apps.some((x) => x !== a && x.tuition === a.tuition && x.tutorPhone === fields.tutorPhone)) return { ok: false, duplicate: true };
      Object.assign(a, fields); return { ok: true, app: { ...a } };
    },
    async recordSms(id, { kind, ok, error }) { const a = state.apps.find((x) => x._id === id); if (!a) return null; a.lastSms = { kind, ok, at: new Date(), error: error || '' }; return { ...a }; },
    async listForTuition(id) { return state.apps.filter((a) => a.tuition === id).sort(byNewest).map((a) => ({ ...a })); },
    async listForTuitions(ids, perTuition = 8) { const o = {}; ids.forEach((id) => { o[String(id)] = state.apps.filter((a) => a.tuition === id).sort(byNewest).slice(0, perTuition).map((a) => ({ ...a })); }); return o; },
    async statsByTuition(ids) { const o = {}; ids.forEach((id) => { const l = state.apps.filter((a) => a.tuition === id); if (l.length) o[String(id)] = { total: l.length, fresh: l.filter((a) => a.status === 'new').length }; }); return o; },
    async countNew() { return state.apps.filter((a) => a.status === 'new').length; },
    async setStatus(id, status) { const a = state.apps.find((x) => x._id === id); if (!a || !['new', 'contacted', 'selected', 'rejected'].includes(status)) return null; a.status = status; return { ...a }; },
    async remove(id) { const i = state.apps.findIndex((x) => x._id === id); if (i < 0) return null; return state.apps.splice(i, 1)[0]; },
  };
  // ---- ratings, invites, suggestions (same rules as services/reviewService.js)
  state.reviews = []; state.invites = []; state.suggestions = [];
  const blank = () => ({ count: 0, sum: 0, average: 0, dist: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } });
  const stateOf = (i) => (i.usedAt ? 'used' : i.expiresAt.getTime() <= Date.now() ? 'expired' : 'ok');
  const TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;
  let tokenSeq = 0;
  const reviews = {
    async create(r) { const doc = { _id: newId(), isVerified: false, source: 'public_form', isApproved: false, comment: '', reviewerName: '', ...r, createdAt: new Date() }; state.reviews.push(doc); return { ...doc }; },
    async summary() {
      const out = { all: blank(), guardian: blank(), teacher: blank(), native: blank() };
      state.reviews.filter((r) => r.isApproved).forEach((r) => { [out.all, out[r.role], r.source === 'facebook' ? null : out.native].filter(Boolean).forEach((b) => { b.count++; b.sum += r.rating; b.dist[r.rating]++; }); });
      Object.values(out).forEach((b) => { b.average = b.count ? Math.round((b.sum / b.count) * 10) / 10 : 0; });
      return out;
    },
    async listPublic({ role, page } = {}) {
      let items = state.reviews.filter((r) => r.isApproved && (!['guardian', 'teacher'].includes(role) || r.role === role)).sort((a, b) => b.createdAt - a.createdAt);
      const perPage = 10; const pages = Math.max(1, Math.ceil(items.length / perPage)); const cur = Math.min(Math.max(1, page || 1), pages);
      return { items: items.slice((cur - 1) * perPage, cur * perPage).map((r) => ({ ...r })), total: items.length, page: cur, pages, perPage };
    },
    async adminList({ status, page } = {}) {
      let items = state.reviews.filter((r) => (status === 'pending' ? !r.isApproved : status === 'approved' ? r.isApproved : true)).sort((a, b) => b.createdAt - a.createdAt);
      const perPage = 20; const pages = Math.max(1, Math.ceil(items.length / perPage)); const cur = Math.min(Math.max(1, page || 1), pages);
      return { items: items.slice((cur - 1) * perPage, cur * perPage).map((r) => ({ ...r })), total: items.length, page: cur, pages, perPage };
    },
    async countPending() { return state.reviews.filter((r) => !r.isApproved).length; },
    async setApproved(id, approved) { const r = state.reviews.find((x) => x._id === id); if (!r) return null; r.isApproved = Boolean(approved); return { ...r }; },
    async remove(id) { const i = state.reviews.findIndex((x) => x._id === id); return i < 0 ? null : state.reviews.splice(i, 1)[0]; },
    async issueInvites({ tuition, recipients, ttlDays = 7, regenerate = false }) {
      const out = [];
      for (const { role, phone } of recipients) {
        if (!phone) continue;
        const live = state.invites.filter((i) => i.tuitionId === tuition._id && i.role === role && !i.usedAt && i.expiresAt.getTime() > Date.now());
        if (regenerate) live.forEach((i) => { i.expiresAt = new Date(); });
        else if (live.length && live[live.length - 1].recipientPhone === phone) { out.push({ ...live[live.length - 1], isNew: false }); continue; }
        const inv = { _id: newId(), token: `tok${String(++tokenSeq).padStart(3, '0')}${'x'.repeat(24)}`, tuitionId: tuition._id, tuitionCode: tuition.code, role, recipientPhone: phone, expiresAt: new Date(Date.now() + ttlDays * 86400000), usedAt: null, createdAt: new Date() };
        state.invites.push(inv); out.push({ ...inv, isNew: true });
      }
      return out;
    },
    async listInvitesForTuition(tuitionId) {
      const seen = new Set(); const out = [];
      [...state.invites].filter((i) => i.tuitionId === tuitionId).reverse().forEach((i) => { if (!seen.has(i.role)) { seen.add(i.role); out.push({ ...i, state: stateOf(i) }); } });
      return out;
    },
    async getInvite(token) {
      if (typeof token !== 'string' || !TOKEN_RE.test(token)) return { state: 'invalid', invite: null };
      const i = state.invites.find((x) => x.token === token); if (!i) return { state: 'invalid', invite: null };
      return { state: stateOf(i), invite: { role: i.role, tuitionCode: i.tuitionCode } };
    },
    async submitInvite(token, { rating, comment = '', reviewerName = '' }) {
      const i = state.invites.find((x) => x.token === token);
      if (!i) return { ok: false, state: 'invalid' };
      if (stateOf(i) !== 'ok') return { ok: false, state: stateOf(i) };
      i.usedAt = new Date();
      await reviews.create({ role: i.role, rating, comment, reviewerName, tuitionRef: i.tuitionId, tuitionCode: i.tuitionCode, isVerified: true, source: 'fillup_invite', isApproved: true });
      return { ok: true, role: i.role, tuitionCode: i.tuitionCode };
    },
    async recordSend(id, { ok, error }) { const i = state.invites.find((x) => x._id === id); if (!i) return null; i.lastSend = { ok: Boolean(ok), at: new Date(), error: error || '' }; return { ...i }; },
  };
  const suggestions = {
    async create(s) { const doc = { _id: newId(), status: 'unread', name: '', phone: '', ...s, createdAt: new Date() }; state.suggestions.push(doc); return { ...doc }; },
    async adminList({ status, page } = {}) {
      let items = state.suggestions.filter((s) => !status || s.status === status).sort((a, b) => b.createdAt - a.createdAt);
      return { items: items.map((s) => ({ ...s })), total: items.length, page: 1, pages: 1, perPage: 20 };
    },
    async countByStatus() { const o = { unread: 0, read: 0, resolved: 0 }; state.suggestions.forEach((s) => { o[s.status]++; }); return o; },
    async setStatus(id, status) { const s = state.suggestions.find((x) => x._id === id); if (!s || !['unread', 'read', 'resolved'].includes(status)) return null; s.status = status; return { ...s }; },
    async remove(id) { const i = state.suggestions.findIndex((x) => x._id === id); return i < 0 ? null : state.suggestions.splice(i, 1)[0]; },
  };
  // ---- ledger (same rules as services/ledgerService.js)
  state.ledger = [];
  const ledger = {
    async list() { return [...state.ledger].sort((a, b) => b.filledAt - a.filledAt).map((r) => ({ ...r })); },
    async fillFrom({ tuition, app }) {
      const data = {
        tuitionCode: tuition.code, guardianName: tuition.guardianName || '', guardianPhone: tuition.guardianPhone || '', area: tuition.area === 'Other' && tuition.areaOther ? tuition.areaOther : String(tuition.area),
        salary: typeof tuition.salary === 'number' ? tuition.salary : null, salaryText: tuition.salaryText || '', teacherName: app ? app.tutorName || '' : '', teacherPhone: app ? app.tutorPhone || '' : '',
        teacherAddress: app ? app.location || '' : '', teacherInfo: app ? [app.university, app.department].filter(Boolean).join(', ') : '',
      };
      const cur = state.ledger.find((r) => r.tuitionId === tuition._id);
      if (!cur) { const doc = { _id: newId(), tuitionId: tuition._id, mediaFee: null, note: '', manual: false, filledAt: new Date(), ...data }; state.ledger.push(doc); return { ...doc }; }
      for (const k of ['guardianName', 'guardianPhone', 'teacherName', 'teacherPhone', 'teacherAddress', 'teacherInfo', 'area']) if (!cur[k] && data[k]) cur[k] = data[k];
      if ((cur.salary === null || cur.salary === undefined) && data.salary !== null) cur.salary = data.salary;
      return { ...cur };
    },
    async createManual(f = {}) { const doc = { _id: newId(), tuitionCode: null, guardianName: '', guardianPhone: '', teacherName: '', teacherPhone: '', teacherAddress: '', teacherInfo: '', area: '', salary: null, mediaFee: null, note: '', manual: true, filledAt: new Date(), ...f }; state.ledger.push(doc); return { ...doc }; },
    async updateField(id, field, value) { const r = state.ledger.find((x) => x._id === id); if (!r) return null; if (field === 'salary') { const p = require('../utils/salary').parseSalary(value); r.salary = p.empty ? null : p.salary; r.salaryText = p.empty ? '' : p.salaryText; } else r[field] = value; return { ...r }; },
    async updateTeacherAll(phone, { name, address }) { const rows = state.ledger.filter((r) => r.teacherPhone === phone); rows.forEach((r) => { if (name !== undefined) r.teacherName = name; if (address !== undefined) r.teacherAddress = address; }); return rows.length; },
    async remove(id) { const i = state.ledger.findIndex((x) => x._id === id); return i < 0 ? null : state.ledger.splice(i, 1)[0]; },
  };
  return { tuitions, applications, reviews, suggestions, ledger, state };
}

module.exports = { createFakeServices };
