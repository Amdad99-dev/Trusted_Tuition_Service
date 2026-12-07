'use strict';
const { createVault } = require('../utils/crypto');
const { createCache } = require('./cache');
const { createTuitionService } = require('./tuitionService');
const { createApplicationService } = require('./applicationService');

/**
 * Builds the services the website uses.
 * Public reads are cached for a few seconds (and cleared on every change), so a crowd of
 * visitors costs the database only a handful of queries.
 */
function createServices({ config, vault = createVault(config.dataKey), cacheTtlMs = 10000 }) {
  const raw = createTuitionService({ vault });
  const applications = createApplicationService({ vault });
  const cache = createCache({ ttlMs: cacheTtlMs });
  const afterWrite = (fn) => async (...args) => { try { return await fn(...args); } finally { cache.clear(); } };

  const tuitions = {
    ...raw,
    countByStatus: () => cache.memo('counts', raw.countByStatus),
    latestOpen: (n = 6) => cache.memo(`latest:${n}`, () => raw.latestOpen(n)),
    listPublic: (args = {}) => cache.memo(`list:${JSON.stringify(args)}`, () => raw.listPublic(args)),
    getPublicByCode: (code) => cache.memo(`code:${code}`, () => raw.getPublicByCode(code)),
    create: afterWrite(raw.create),
    setStatus: afterWrite(raw.setStatus),
    remove: afterWrite(raw.remove),
  };
  return { tuitions, applications, vault, cache };
}

module.exports = { createServices };
