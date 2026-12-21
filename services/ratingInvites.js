'use strict';
/**
 * Glue for "Mark as filled": makes the guardian + teacher rating links, tries to send them with the
 * WhatsApp Cloud API (only if it is set up) and builds what the admin page shows
 * (copyable message + wa.me link, which always work).
 */
const { whatsappLink } = require('../utils/phone');
const { ratingInviteText, honorific } = require('../utils/ratingMessages');

function createRatingInvites({ reviews, tuitions, applications, config, whatsappCloud, log = console }) {
  const ttlDays = config.ratingInviteTtlDays;

  /** The guardian is the tuition's guardian; the teacher is the tutor the owner marked "selected" (newest first). */
  function recipientsOf(tuition, apps) {
    const picked = (apps || []).find((a) => a.status === 'selected');
    return {
      guardian: { role: 'guardian', phone: tuition.guardianPhone || '', name: tuition.guardianName },
      teacher: { role: 'teacher', phone: picked ? picked.tutorPhone : '', name: picked ? picked.tutorName : '' },
    };
  }

  const linkOf = (base, token) => `${base}/reviews/invite/${token}`;
  const messageOf = (inv, who, tuition, base) => ratingInviteText({
    role: inv.role, name: who.name, address: inv.role === 'teacher' ? honorific(tuition.tutorGender) : '', mode: config.ratingInviteMode,
    code: tuition.code, link: linkOf(base, inv.token), ttlDays,
    hotline: config.site.contactPhone, facebookReviewsUrl: config.site.facebookReviewsUrl || config.site.facebookPageUrl,
  });

  /** Called when a tuition is marked filled (and by the "new links" button). Never throws. */
  async function issue(code, { base, regenerate = false } = {}) {
    try {
      const tuition = await tuitions.adminGetByCode(code);
      if (!tuition) return { ok: false, invites: [] };
      const apps = await applications.listForTuition(tuition._id);
      const who = recipientsOf(tuition, apps);
      const invites = await reviews.issueInvites({
        tuition, ttlDays, regenerate, recipients: [who.guardian, who.teacher].map(({ role, phone }) => ({ role, phone })),
      });
      for (const inv of invites) {
        if (!inv.isNew || !whatsappCloud.enabled) continue;
        const text = messageOf(inv, who[inv.role], tuition, base);
        const r = await whatsappCloud.send({ phone: inv.recipientPhone, text });
        await reviews.recordSend(inv._id, r);
      }
      return { ok: true, invites };
    } catch (e) {
      log.warn(`rating invites failed: ${e && e.message}`);
      return { ok: false, invites: [] };
    }
  }

  /** Everything the admin tuition page shows for the rating links of ONE filled tuition. */
  async function panel(tuition, apps, { base }) {
    const who = recipientsOf(tuition, apps);
    const rows = await reviews.listInvitesForTuition(tuition._id);
    const items = ['guardian', 'teacher'].map((role) => {
      const inv = rows.find((r) => r.role === role);
      if (!inv) return { role, state: 'none', hasPhone: Boolean(who[role].phone) };
      const text = messageOf(inv, who[role], tuition, base);
      return {
        role, state: inv.state, expiresAt: inv.expiresAt, usedAt: inv.usedAt, link: linkOf(base, inv.token),
        message: text, waHref: whatsappLink(inv.recipientPhone, text), phone: inv.recipientPhone, lastSend: inv.lastSend || null, hasPhone: true,
      };
    });
    return { items, cloudEnabled: Boolean(whatsappCloud.enabled), ttlDays, teacherMissing: !who.teacher.phone };
  }

  return { issue, panel, recipientsOf };
}

module.exports = { createRatingInvites };
