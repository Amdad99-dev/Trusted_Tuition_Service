'use strict';
const crypto = require('crypto');

const b64 = (buf) => Buffer.from(buf).toString('base64url');

/**
 * Protects private data (phone numbers, addresses) INSIDE the database.
 *  - encrypt/decrypt: AES-256-GCM (authenticated: tampering is detected)
 *  - hash: keyed HMAC "blind index", so we can still find a phone number
 *    (duplicate checks, owner search) without ever storing it in readable form.
 * The secret (DATA_KEY) lives only in your server settings, never in the database or GitHub.
 */
function createVault(secret) {
  if (typeof secret !== 'string' || secret.length < 32) throw new Error('DATA_KEY must be at least 32 characters long');
  const derive = (info) =>
    Buffer.from(crypto.hkdfSync('sha256', Buffer.from(secret), Buffer.from('tuition-vault-salt-v1'), Buffer.from(info), 32));
  const encKey = derive('field-encryption-v1');
  const macKey = derive('blind-index-v1');

  return {
    encrypt(plain) {
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', encKey, iv);
      const ct = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
      return `v1.${b64(iv)}.${b64(ct)}.${b64(cipher.getAuthTag())}`;
    },
    /** Returns the original text, or null if the data is damaged or the key is wrong (never throws). */
    decrypt(token) {
      try {
        const [v, iv, ct, tag] = String(token).split('.');
        if (v !== 'v1' || !iv || !tag) return null;
        const d = crypto.createDecipheriv('aes-256-gcm', encKey, Buffer.from(iv, 'base64url'));
        d.setAuthTag(Buffer.from(tag, 'base64url'));
        return Buffer.concat([d.update(Buffer.from(ct || '', 'base64url')), d.final()]).toString('utf8');
      } catch {
        return null;
      }
    },
    hash(plain) {
      return crypto.createHmac('sha256', macKey).update(String(plain)).digest('hex');
    },
  };
}

module.exports = { createVault };
