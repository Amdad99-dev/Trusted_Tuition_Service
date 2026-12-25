'use strict';
const mongoose = require('mongoose');
const O = require('../utils/options');

/**
 * A guardian's "tutor wanted" request.
 *
 * PRIVACY
 *  - The mobile number and the detailed address are stored ENCRYPTED (AES-256-GCM), with `select: false`:
 *    even if someone copies the whole database they cannot read them without DATA_KEY,
 *    and MongoDB never returns them unless the code asks by name (only the admin service does).
 *  - guardianPhoneHash is a keyed "blind index" used only to find duplicates / search by number.
 *  - Everything else the guardian typed (name, class, area, salary...) is shown on the public post.
 */
const tuitionSchema = new mongoose.Schema(
  {
    code: { type: Number, required: true, unique: true }, // public ID shown as "1001"

    guardianName: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },

    // ---------- PRIVATE (owner only, encrypted) ----------
    guardianPhoneEnc: { type: String, required: true, select: false },
    guardianPhoneHash: { type: String, required: true, select: false },
    addressEnc: { type: String, select: false },

    // ---------- PUBLIC ----------
    subject: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    tutorDepartment: { type: String, trim: true, maxlength: 80, default: '' }, // অভিভাবকের পছন্দের ডিপার্টমেন্ট এখানে যোগ করা হলো
    classLevel: { type: String, required: true, trim: true, maxlength: 40 }, // a listed class value ("class-9", "ssc-2027") or the class the guardian typed
    medium: { type: String, required: true, enum: O.MEDIUM_VALUES },
    institution: { type: String, trim: true, maxlength: 120, default: '' },
    studentGender: { type: String, required: true, enum: O.STUDENT_GENDER_VALUES },
    tutorGender: { type: String, enum: O.TUTOR_GENDER_VALUES, default: 'any' },
    area: { type: String, required: true, enum: O.AREA_VALUES }, // Sadar list, or "Other"
    areaOther: { type: String, trim: true, maxlength: 80, default: '' }, // the place typed when area = "Other"
    daysPerWeek: { type: Number, required: true, min: 1, max: 7 },
    preferredTime: { type: String, trim: true, maxlength: 60, default: '' },
    salary: { type: Number, min: O.LIMITS.salaryMin, max: O.LIMITS.salaryMax }, // the amount when the guardian wrote one (empty for "negotiable")
    salaryText: { type: String, trim: true, maxlength: 40, default: '' }, // what was written when it is not a plain amount: "5000+", "আলোচনা সাপেক্ষে"
    details: { type: String, trim: true, maxlength: 1000, default: '' },

    // pending = waiting for owner review, open = visible to tutors,
    // filled = tutor found, rejected = hidden
    status: { type: String, enum: O.TUITION_STATUSES, default: 'pending' },
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        delete ret.guardianPhoneEnc;
        delete ret.guardianPhoneHash;
        delete ret.addressEnc;
        return ret;
      },
    },
  }
);

// Fast listing / filtering
tuitionSchema.index({ status: 1, createdAt: -1 });
tuitionSchema.index({ status: 1, salary: -1, createdAt: -1 });
tuitionSchema.index({ status: 1, area: 1, createdAt: -1 });
// Duplicate-submission check
tuitionSchema.index({ guardianPhoneHash: 1, createdAt: -1 });

/** The ONLY fields public pages may read (an allow-list, not a block-list). */
tuitionSchema.statics.PUBLIC_FIELDS =
  'code guardianName subject tutorDepartment classLevel medium institution studentGender tutorGender area areaOther daysPerWeek preferredTime salary salaryText details status createdAt';
tuitionSchema.statics.PRIVATE_FIELDS = '+guardianPhoneEnc +guardianPhoneHash +addressEnc';

// Separate collection name: old test data in the previous "tuitions" collection can never clash.
module.exports = mongoose.models.Tuition || mongoose.model('Tuition', tuitionSchema, 'tuition_requests');
