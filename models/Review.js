'use strict';
const mongoose = require('mongoose');

/**
 * A website rating + optional comment (independent from Facebook's own page rating).
 *  - Verified reviews come from the one-time link sent on WhatsApp after a tuition is filled: they go live at once.
 *  - Public / guest reviews wait for the owner's approval (isApproved) so spam never shows on the site.
 *  - The name is stored MASKED (e.g. "R***") unless the reviewer ticks "show my full name"; reviews the owner copies from Facebook keep the name exactly as Facebook shows it.
 */
const reviewSchema = new mongoose.Schema(
  {
    role: { type: String, required: true, enum: ['guardian', 'teacher', 'guest'] },
    rating: {
      type: Number, required: true, min: 1, max: 5,
      validate: { validator: Number.isInteger, message: 'rating must be a whole number' },
    },
    comment: { type: String, trim: true, maxlength: 600, default: '' },
    reviewerName: { type: String, trim: true, maxlength: 60, default: '' },
    tuitionRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Tuition' },
    tuitionCode: { type: Number }, // for display ("Verified Tuition #104"); the private data stays in the tuition itself
    isVerified: { type: Boolean, default: false },
    source: { type: String, enum: ['fillup_invite', 'public_form', 'facebook'], default: 'public_form' }, // 'facebook' = copied from our Facebook page by the owner
    isApproved: { type: Boolean, default: false },
  },
  { timestamps: true }
);

reviewSchema.index({ isApproved: 1, role: 1, createdAt: -1 });
reviewSchema.index({ isApproved: 1, createdAt: -1 });

module.exports = mongoose.models.Review || mongoose.model('Review', reviewSchema, 'reviews');
