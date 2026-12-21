'use strict';
const mongoose = require('mongoose');

/** Advice from visitors ("how can we make the service better?"). Read by the owner in the admin inbox. */
const suggestionSchema = new mongoose.Schema(
  {
    role: { type: String, required: true, enum: ['guardian', 'teacher', 'guest'], default: 'guest' },
    name: { type: String, trim: true, maxlength: 80, default: '' },
    phone: { type: String, trim: true, maxlength: 20, default: '' },
    message: { type: String, required: true, trim: true, minlength: 3, maxlength: 1000 },
    status: { type: String, enum: ['unread', 'read', 'resolved'], default: 'unread' },
  },
  { timestamps: true }
);

suggestionSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.models.Suggestion || mongoose.model('Suggestion', suggestionSchema, 'suggestions');
