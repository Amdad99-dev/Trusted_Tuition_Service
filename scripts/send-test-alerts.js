'use strict';
/**
 * Sends a TEST alert to you through every channel you set up in .env.   Run:  npm run test-alerts
 * (No real tutor or guardian is contacted.)
 */
require('dotenv').config({ quiet: true });
const { loadConfig } = require('../config');
const { createNotifier } = require('../services/notifier');

(async () => {
  const config = loadConfig();
  const notifier = createNotifier({ config, log: { info() {}, warn: (...a) => console.log('  note:', ...a), error: console.error } });
  const e = notifier.enabled;
  console.log('Channels switched on:', Object.entries(e).filter(([, v]) => v).map(([k]) => k).join(', ') || 'NONE');
  if (!(e.ownerSms || e.whatsapp || e.telegram)) {
    console.log('\nNothing is set up yet. Open ALERTS.md and add OWNER_PHONE plus SMS_*, CALLMEBOT_APIKEY or TELEGRAM_* to your .env.');
    process.exit(1);
  }
  const results = await notifier.testOwner();
  for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.channel}${r.ok ? '' : '  -> ' + r.error}`);
  console.log(results.every((r) => r.ok) ? '\nAll channels work. Check your phone now.' : '\nFix the FAIL line(s), then run this again.');
  process.exit(results.every((r) => r.ok) ? 0 : 1);
})();
