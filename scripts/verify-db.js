'use strict';
/**
 * Checks the REAL database with your .env settings.   Run:  npm run verify-db
 * It creates one test request, proves the privacy rules work (including that phone numbers are
 * stored ENCRYPTED), then deletes it.
 */
require('dotenv').config({ quiet: true });
const dns = require('dns');
const mongoose = require('mongoose');
const { loadConfig } = require('../config');
const { explain } = require('../db');
const { createServices } = require('../services');

const results = [];
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  -> ' + extra : ''}`); };
const PRIVATE_KEYS = ['guardianPhone', 'guardianPhoneEnc', 'guardianPhoneHash', 'addressEnc', 'address'];
const leaks = (o) => PRIVATE_KEYS.filter((k) => o && k in o);
const PHONE = '01999990001';
const ADDRESS = 'Verify house 99';

(async () => {
  const config = loadConfig();
  if (!config.mongoUri) { console.error('MONGODB_URI is not set. Copy .env.example to .env and fill it in.'); process.exit(1); }
  if (config.publicDns) { try { dns.setServers(['8.8.8.8', '1.1.1.1']); } catch { /* ignore */ } }
  const { tuitions, applications } = createServices({ config, cacheTtlMs: 0 });

  let code = null;
  try {
    await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 10000 });
    check('Connected to MongoDB', true);
    await Promise.all([require('../models/Tuition').init(), require('../models/Application').init()]);
    check('Indexes created', true);

    const created = await tuitions.create({
      guardianName: 'Verify Test', guardianPhone: PHONE, address: ADDRESS, subject: 'Verify subject', classLevel: 'class-5', medium: 'bangla',
      institution: '', studentGender: 'male', tutorGender: 'any', area: 'Kolatoli', areaOther: '', daysPerWeek: 2, preferredTime: '', salary: 1000, details: '',
    });
    code = created.code;
    check('Created a test request', Number.isInteger(code), `ID ${code}`);
    check('New request starts as pending', created.status === 'pending');
    check('Pending request is invisible to the public', (await tuitions.getPublicByCode(code)) === null);

    const raw = await mongoose.connection.db.collection('tuition_requests').findOne({ code });
    const rawText = JSON.stringify(raw);
    check('SECURITY: the phone number is NOT readable inside the database', !rawText.includes(PHONE) && !('guardianPhone' in raw));
    check('SECURITY: the address is NOT readable inside the database', !rawText.includes(ADDRESS));

    await tuitions.setStatus(code, 'open');
    const pub = await tuitions.getPublicByCode(code);
    check('Open request is visible publicly', !!pub);
    check('PRIVACY: public detail has NO phone/address', leaks(pub).length === 0, leaks(pub).join(','));
    const list = await tuitions.listPublic({ q: 'Verify subject' });
    check('Public listing finds it', list.items.some((i) => i.code === code));
    check('PRIVACY: public listing has NO phone/address', list.items.every((i) => leaks(i).length === 0));
    const latest = await tuitions.latestOpen(50);
    check('PRIVACY: homepage list has NO phone/address', latest.every((i) => leaks(i).length === 0));
    const admin = await tuitions.adminGetByCode(code);
    check('Owner query decrypts the phone correctly', admin && admin.guardianPhone === PHONE);
    check('Owner query decrypts the address correctly', admin && admin.address === ADDRESS);
    check('Owner can search by exact phone number', (await tuitions.adminList({ q: PHONE })).items.some((i) => i.code === code));
    check('Duplicate-submit check works', !!(await tuitions.findRecentDuplicate({ phone: PHONE, subject: 'Verify subject', classLevel: 'class-5' })));

    const app = {
      tuition: admin._id, tuitionCode: code, tutorName: 'Verify Tutor', tutorPhone: '01999990002', university: 'Test University',
      sscSchool: 'Test School', sscResult: 'GPA 5.00', hscCollege: 'Test College', hscResult: 'GPA 5.00', experience: 'None',
    };
    check('Tutor application saved', (await applications.create(app)).ok === true);
    check('Same tutor cannot apply twice (database rule)', (await applications.create(app)).duplicate === true);
    const apps = await applications.listForTuition(admin._id);
    check('Owner sees the application with the decrypted tutor phone', apps.length === 1 && apps[0].tutorPhone === '01999990002');
    const rawApp = JSON.stringify(await mongoose.connection.db.collection('tutor_applications').findOne({ tuitionCode: code }));
    check('SECURITY: the tutor phone is NOT readable inside the database', !rawApp.includes('01999990002'));
  } catch (err) {
    check('No unexpected error', false, explain(err));
  } finally {
    try { if (code) { await tuitions.remove(code); console.log(`Cleaned up test request ${code}.`); } } catch (e) { console.log('Could not clean up test data:', explain(e)); }
    await mongoose.disconnect().catch(() => {});
  }
  const failed = results.filter((x) => !x).length;
  console.log(failed ? `\n${failed} check(s) FAILED.` : '\nALL CHECKS PASSED. Your database is ready.');
  process.exit(failed ? 1 : 0);
})();
