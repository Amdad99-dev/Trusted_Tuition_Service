'use strict';
/**
 * Demo data for trying the site on YOUR computer.
 *   npm run seed            -> adds 8 sample open tuitions (fake phone numbers 017000000xx)
 *   npm run seed -- --clear -> removes every sample record again
 * Refuses to run when NODE_ENV=production (unless you add --force).
 */
require('dotenv').config({ quiet: true });
const dns = require('dns');
const mongoose = require('mongoose');
const { loadConfig } = require('../config');
const { explain } = require('../db');
const { createServices } = require('../services');
const Tuition = require('../models/Tuition');
const Application = require('../models/Application');

const SAMPLES = [
  ['Higher Math', 'class-9', 'bangla', 'Kolatoli', 4, 4500, 'female', 'Exam preparation.'],
  ['English', 'class-6', 'english-version', 'Laldighi', 3, 3000, 'any', ''],
  ['Physics and Chemistry', 'hsc', 'bangla', 'Link Road', 5, 8000, 'male', 'Admission test preparation.'],
  ['All subjects', 'class-3', 'english-medium', 'Sugandha Point', 6, 6000, 'female', ''],
  ['ICT', 'ssc', 'bangla', 'Bazar Ghata', 2, 2500, 'any', ''],
  ['Bangla and English', 'class-5', 'bangla', 'Jhilongja', 3, 3500, 'any', ''],
  ['Biology', 'ssc', 'bangla', 'Kosturaghat', 3, 4000, 'any', ''],
  ['Mathematics', 'class-8', 'english-version', 'Khurushkul', 4, 3800, 'male', ''],
];
const demoPhone = (i) => `017000000${String(10 + i)}`;

(async () => {
  const config = loadConfig();
  const force = process.argv.includes('--force');
  if (config.isProd && !force) { console.error('Refusing to add demo data in production. (Use --force only if you really mean it.)'); process.exit(1); }
  if (!config.mongoUri) { console.error('MONGODB_URI is not set. Copy .env.example to .env and fill it in.'); process.exit(1); }
  if (config.publicDns) { try { dns.setServers(['8.8.8.8', '1.1.1.1']); } catch { /* ignore */ } }
  const { tuitions, vault } = createServices({ config });
  try {
    await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 10000 });
    if (process.argv.includes('--clear')) {
      const hashes = SAMPLES.map((_, i) => vault.hash(demoPhone(i)));
      const docs = await Tuition.find({ guardianPhoneHash: { $in: hashes } }).select('_id').lean();
      await Application.deleteMany({ tuition: { $in: docs.map((d) => d._id) } });
      const r = await Tuition.deleteMany({ guardianPhoneHash: { $in: hashes } });
      console.log(`Removed ${r.deletedCount} demo tuition(s).`);
    } else {
      for (const [i, s] of SAMPLES.entries()) {
        await tuitions.create({
          guardianName: `Demo Guardian ${i + 1}`, guardianPhone: demoPhone(i), address: '', subject: s[0], classLevel: s[1], medium: s[2],
          institution: '', studentGender: i % 2 ? 'female' : 'male', tutorGender: s[6], area: s[3], areaOther: '', daysPerWeek: s[4],
          preferredTime: 'Evening', salary: s[5], details: s[7],
        }, { publish: true });
      }
      console.log(`Added ${SAMPLES.length} demo tuitions. Remove them later with: npm run seed -- --clear`);
    }
  } catch (err) {
    console.error('Failed:', explain(err));
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
})();
