'use strict';
/**
 * Saves a copy of ALL your data to a file on your computer.   Run:  npm run backup
 * Phone numbers and addresses stay ENCRYPTED in the file, so you need your DATA_KEY to read them:
 * keep the DATA_KEY safely (a password manager), separately from the backup file.
 * Never upload the "backups" folder to GitHub (it is already ignored).
 */
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const dns = require('dns');
const mongoose = require('mongoose');
const { loadConfig } = require('../config');
const { explain } = require('../db');

const COLLECTIONS = ['tuition_requests', 'tutor_applications', 'counters'];

(async () => {
  const config = loadConfig();
  if (!config.mongoUri) { console.error('MONGODB_URI is not set.'); process.exit(1); }
  if (config.publicDns) { try { dns.setServers(['8.8.8.8', '1.1.1.1']); } catch { /* ignore */ } }
  try {
    await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 10000 });
    const out = { exportedAt: new Date().toISOString(), collections: {} };
    for (const name of COLLECTIONS) {
      out.collections[name] = await mongoose.connection.db.collection(name).find({}).toArray();
      console.log(`${name}: ${out.collections[name].length} record(s)`);
    }
    const dir = path.join(__dirname, '..', 'backups');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `backup-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.json`);
    fs.writeFileSync(file, JSON.stringify(out), { mode: 0o600 });
    console.log(`\nSaved: ${file}\nKeep this file private. Phone numbers inside are encrypted.`);
  } catch (err) {
    console.error('Backup failed:', explain(err));
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
})();
