'use strict';
const mongoose = require('mongoose');

/**
 * A one-time, expiring link that lets ONE guardian or tutor rate a filled tuition.
 * The phone number is stored encrypted like every other phone in this project (see models/Tuition.js).
 */
const ratingInviteSchema = new mongoose.Schema(
  {
    token: { type: String, required: true, unique: true }, // random, unguessable; part of /reviews/invite/:token
    tuitionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tuition', required: true },
    tuitionCode: { type: Number, required: true },
    role: { type: String, required: true, enum: ['guardian', 'teacher'] },
    recipientPhoneEnc: { type: String, select: false },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
    lastSend: { // result of the last automatic WhatsApp Cloud API attempt (if it is set up)
      ok: { type: Boolean },
      at: { type: Date },
      error: { type: String, maxlength: 200 },
    },
  },
  { timestamps: true }
);

ratingInviteSchema.index({ tuitionId: 1, role: 1, createdAt: -1 });

module.exports = mongoose.models.RatingInvite || mongoose.model('RatingInvite', ratingInviteSchema, 'rating_invites');
