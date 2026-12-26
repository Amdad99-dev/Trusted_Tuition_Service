'use strict';
/** Admin "Ledger": a sheet of filled tuitions + a one-line-per-tutor summary, editable cell by cell. */
const { validateField, filterRows, teacherSummary, totals, suggestedFee, toCsv, dayOf, EDITABLE } = require('../utils/ledger');
const { cleanLine } = require('../utils/text');
const { normalizeBdMobile } = require('../utils/phone');

const ID_RE = /^[a-f\d]{24}$/i;
const wantsJson = (req) => req.get('x-requested-with') === 'fetch';
const FLASH = {
  added: 'Row added. Fill the cells you need: every change is saved by itself.',
  deleted: 'Row deleted.',
  teacher: 'Tutor details updated in all rows of this number.',
  invalid: 'That change was not saved: please check the values.',
};

function createLedgerController({ ledger, config }) {
  const percent = config.site.mediaFeePercent;
  return {
    async page(req, res) {
      const q = cleanLine(req.query.q).slice(0, 80);
      const view = req.query.view === 'teachers' ? 'teachers' : 'tuitions';
      const all = await ledger.list();
      const rows = filterRows(all, q);
      const shown = rows.slice(0, 500).map((r) => ({ ...r, dateInput: dayOf(r.filledAt), feeHint: suggestedFee(r.salary, percent) }));
      res.set('Cache-Control', 'no-store');
      return res.render('admin/ledger', {
        q, view, rows: shown, matched: rows.length, cut: rows.length > shown.length, totalRows: all.length,
        teachers: teacherSummary(rows), sum: totals(rows), flash: FLASH[req.query.ok] || '', mediaFeePercent: percent, noindex: true,
      });
    },

    /** One edited cell (the sheet saves it as soon as you leave the cell). */
    async saveCell(req, res, next) {
      if (!ID_RE.test(req.params.id)) return next();
      const field = String(req.body && req.body.field);
      const v = validateField(field, req.body && req.body.value);
      if (!v.ok) return wantsJson(req) ? res.status(422).json({ ok: false, error: v.error }) : res.redirect(303, '/admin/ledger?ok=invalid');
      const row = await ledger.updateField(req.params.id, field, v.value);
      if (!row) return wantsJson(req) ? res.status(404).json({ ok: false, error: 'This row no longer exists.' }) : next();
      const shown = field === 'filledAt' ? dayOf(row.filledAt) : field === 'salary' ? String(row.salaryText || (row.salary === null || row.salary === undefined ? '' : row.salary)) : row[field] === null || row[field] === undefined ? '' : String(row[field]);
      return wantsJson(req) ? res.json({ ok: true, value: shown }) : res.redirect(303, '/admin/ledger');
    },

    async addRow(req, res) {
      const body = req.body || {};
      const fields = {};
      for (const f of ['tuitionCode', 'teacherName', 'teacherPhone', 'teacherAddress', 'mediaFee']) {
        if (body[f] === undefined || cleanLine(body[f]) === '') continue;
        const v = validateField(f, body[f]);
        if (v.ok && v.value !== null && v.value !== '') fields[f] = v.value;
      }
      await ledger.createManual(fields);
      return res.redirect(303, '/admin/ledger?ok=added');
    },

    async removeRow(req, res, next) {
      if (!ID_RE.test(req.params.id)) return next();
      const gone = await ledger.remove(req.params.id);
      return gone ? res.redirect(303, '/admin/ledger?ok=deleted') : next();
    },

    /** Name / address of a tutor changed in the "Tutors" tab: all rows of that mobile number follow. */
    async saveTeacher(req, res) {
      const phone = normalizeBdMobile(req.body && req.body.phone);
      const field = req.body && req.body.field;
      if (!phone || !['teacherName', 'teacherAddress'].includes(field)) return wantsJson(req) ? res.status(422).json({ ok: false, error: 'Unknown tutor.' }) : res.redirect(303, '/admin/ledger?view=teachers&ok=invalid');
      const v = validateField(field, req.body.value);
      if (!v.ok) return wantsJson(req) ? res.status(422).json({ ok: false, error: v.error }) : res.redirect(303, '/admin/ledger?view=teachers&ok=invalid');
      await ledger.updateTeacherAll(phone, { [field === 'teacherName' ? 'name' : 'address']: v.value });
      return wantsJson(req) ? res.json({ ok: true, value: v.value }) : res.redirect(303, '/admin/ledger?view=teachers&ok=teacher');
    },

    async csv(req, res) {
      const rows = filterRows(await ledger.list(), cleanLine(req.query.q).slice(0, 80));
      res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="ledger.csv"', 'Cache-Control': 'no-store' });
      return res.send(toCsv(rows));
    },
  };
}

module.exports = { createLedgerController, EDITABLE };
