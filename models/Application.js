'use strict';
const mongoose = require('mongoose');
const O = require('../utils/options');

/**
 * A tutor's application for ONE tuition (a tutor who picks 3 tuition IDs creates 3 records).
 * Never shown publicly: the owner reads it in the admin panel.
 * The tutor's mobile number is stored encrypted (see models/Tuition.js for how it works).
 */
const applicationSchema = new mongoose.Schema(
  {
    tuition: { type: mongoose.Schema.Types.ObjectId, ref: 'Tuition', required: true },
    tuitionCode: { type: Number, required: true },
    tutorName: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    tutorPhoneEnc: { type: String, required: true, select: false },
    tutorPhoneHash: { type: String, required: true, select: false },
    university: { type: String, required: true, trim: true, minlength: 2, maxlength: 150 }, // college / university
    department: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 }, // <-- নতুন ডিপার্টমেন্ট ফিল্ড যুক্ত করা হলো
    location: { type: String, trim: true, maxlength: 80, default: '' }, // where the tutor is (a listed place, or the text the tutor typed)
    sscSchool: { type: String, required: true, trim: true, minlength: 2, maxlength: 150 },
    sscResult: { type: String, required: true, trim: true, maxlength: 30 },
    hscCollege: { type: String, required: true, trim: true, minlength: 2, maxlength: 150 },
    hscResult: { type: String, required: true, trim: true, maxlength: 30 },
    experience: { type: String, required: true, trim: true, maxlength: 200 },
    status: { type: String, enum: O.APPLICATION_STATUSES, default: 'new' },
    // result of the last SMS the owner triggered for this tutor (so you can see if it was delivered)
    lastSms: {
      kind: { type: String, maxlength: 20 },
      ok: { type: Boolean },
      at: { type: Date },
      error: { type: String, maxlength: 200 },
    },
  },
  { timestamps: true, toJSON: { transform(doc, ret) { delete ret.tutorPhoneEnc; delete ret.tutorPhoneHash; return ret; } } }
);


// One application per phone number per tuition (the database enforces this, even for double-clicks).
applicationSchema.index({ tuition: 1, tutorPhoneHash: 1 }, { unique: true });
applicationSchema.index({ status: 1 });

module.exports = mongoose.models.Application || mongoose.model('Application', applicationSchema, 'tutor_applications');
