'use strict';
const mongoose = require('mongoose');

/**
 * One row of the owner's "Ledger" sheet: a FILLED tuition, who taught it and how much media fee the tutor paid.
 * Both phone numbers are encrypted like every other phone in this project. The tutor's mobile number is the tutor's ID:
 * rows with the same number belong to the same tutor.
 */
const ledgerSchema = new mongoose.Schema(
  {
    tuitionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tuition' }, // empty for rows the owner adds by hand
    tuitionCode: { type: Number },
    guardianName: { type: String, trim: true, maxlength: 80, default: '' },
    guardianPhoneEnc: { type: String, select: false },
    teacherName: { type: String, trim: true, maxlength: 80, default: '' },
    teacherPhoneEnc: { type: String, select: false },
    teacherAddress: { type: String, trim: true, maxlength: 150, default: '' },
    teacherInfo: { type: String, trim: true, maxlength: 150, default: '' }, // university / department
    area: { type: String, trim: true, maxlength: 80, default: '' }, // area of the tuition
    salary: { type: Number, min: 0, max: 10000000, default: null },
    salaryText: { type: String, trim: true, maxlength: 40, default: '' }, // salary written in words, e.g. "আলোচনা সাপেক্ষে"
    mediaFee: { type: Number, min: 0, max: 10000000, default: null }, // what the tutor paid us; typed by the owner
    note: { type: String, trim: true, maxlength: 300, default: '' },
    filledAt: { type: Date, default: Date.now },
    manual: { type: Boolean, default: false },
  },
  { timestamps: true }
);

ledgerSchema.index({ tuitionId: 1 }, { unique: true, partialFilterExpression: { tuitionId: { $type: 'objectId' } } }); // one row per tuition
ledgerSchema.index({ filledAt: -1 });

module.exports = mongoose.models.LedgerEntry || mongoose.model('LedgerEntry', ledgerSchema, 'ledger_entries');
