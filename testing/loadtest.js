'use strict';
/**
 * Crowd simulation:  npm run loadtest            (default: 6000 requests, 150 at the same time)
 *                    node testing/loadtest.js 20000 400
 * Runs the REAL website (all middleware, pages, security) against an in-memory fake database,
 * so it measures YOUR CODE, not your internet or MongoDB Atlas. Real speed also depends on the host
 * (a free host is much weaker than a normal computer) and on the database plan.
 */
const { loadConfig } = require('../config');
const { createApp } = require('../createApp');
const { createFakeServices } = require('./fakeServices');

const TOTAL = Number(process.argv[2]) || 6000;
const CONCURRENCY = Number(process.argv[3]) || 150;

(async () => {
  const config = loadConfig({ ADMIN_USER: 'owner', ADMIN_PASSWORD: 'load-test-password-123', SESSION_SECRET: 'l'.repeat(40) });
  config.limits.global = { windowMs: 60000, max: 1e9 }; // the per-visitor limit would stop a single-machine test
  config.maxInFlight = 100000;                           // measure raw capacity (crowd protection tested separately)
  const fake = createFakeServices();
  const areas = ['Kolatoli', 'Laldighi', 'Bazar Ghata', 'Sugandha Point', 'Jhilongja', 'Link Road'];
  for (let i = 0; i < 60; i += 1) {
    await fake.tuitions.create({
      guardianName: `Guardian ${i}`, guardianPhone: `0171${String(1000000 + i)}`, address: '', subject: i % 2 ? `Math ${i}` : `English ${i}`,
      classLevel: i % 3 ? 'class-8' : 'ssc', medium: 'bangla', institution: '', studentGender: 'male', tutorGender: 'any',
      area: areas[i % areas.length], areaOther: '', daysPerWeek: 3, preferredTime: '', salary: 2000 + i * 100, details: 'Load test',
    }, { publish: true });
  }
  // Like the real service layer, public reads share one answer for identical questions during a few seconds.
  const dbCalls = { n: 0 };
  const slowDb = (fn) => async (...a) => { dbCalls.n += 1; await new Promise((r) => setTimeout(r, 5)); return fn(...a); }; // pretend each query takes 5 ms
  const raw = fake.tuitions;
  const { createCache } = require('../services/cache');
  const cache = createCache({ ttlMs: 10000 });
  const tuitions = {
    ...raw,
    countByStatus: () => cache.memo('c', slowDb(raw.countByStatus)),
    latestOpen: (n) => cache.memo(`l${n}`, () => slowDb(raw.latestOpen)(n)),
    listPublic: (a) => cache.memo(`p${JSON.stringify(a)}`, () => slowDb(raw.listPublic)(a)),
    getPublicByCode: (c) => cache.memo(`g${c}`, () => slowDb(raw.getPublicByCode)(c)),
  };
  const app = createApp({ config, services: { tuitions, applications: fake.applications }, isDbReady: () => true });
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;

  const paths = ['/', '/tuitions', '/tuitions?page=2', '/tuitions?area=Kolatoli', '/tuitions?q=math', '/tuitions/1001', '/tuitions/1020', '/request', '/apply', '/contact', '/style.css'];
  const lat = []; const codes = {}; let next = 0; let bytes = 0;
  const memStart = process.memoryUsage().rss;
  const t0 = process.hrtime.bigint();
  async function worker() {
    while (true) {
      const i = next++; if (i >= TOTAL) return;
      const p = paths[i % paths.length]; const s = process.hrtime.bigint();
      try {
        const res = await fetch(base + p, { headers: { 'accept-encoding': 'gzip', cookie: `lang=${i % 2 ? 'bn' : 'en'}` } });
        bytes += (await res.arrayBuffer()).byteLength;
        codes[res.status] = (codes[res.status] || 0) + 1;
      } catch (e) { codes[e.cause && e.cause.code ? e.cause.code : 'error'] = (codes[e.cause && e.cause.code ? e.cause.code : 'error'] || 0) + 1; }
      lat.push(Number(process.hrtime.bigint() - s) / 1e6);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  const secs = Number(process.hrtime.bigint() - t0) / 1e9;
  lat.sort((a, b) => a - b);
  const pct = (q) => lat[Math.min(lat.length - 1, Math.floor(lat.length * q))].toFixed(1);
  const memMb = (process.memoryUsage().rss - memStart) / 1048576;
  const bad = Object.entries(codes).filter(([k]) => k !== '200');

  console.log(`\nRequests: ${TOTAL}  at once: ${CONCURRENCY}  time: ${secs.toFixed(1)} s  speed: ${Math.round(TOTAL / secs)} requests/second`);
  console.log(`Answer time (ms): median ${pct(0.5)} | 95% under ${pct(0.95)} | 99% under ${pct(0.99)} | slowest ${lat[lat.length - 1].toFixed(0)}`);
  console.log(`Status codes: ${JSON.stringify(codes)}   data sent: ${(bytes / 1048576).toFixed(1)} MB   memory growth: ${memMb.toFixed(0)} MB`);
  console.log(`Database questions asked: ${dbCalls.n} for ${TOTAL} page views (the cache shares answers)`);
  console.log(bad.length ? `\nPROBLEM: ${bad.length} kind(s) of failed answers` : '\nNo failed requests.');
  server.close(); process.exit(bad.length ? 1 : 0);
})();
