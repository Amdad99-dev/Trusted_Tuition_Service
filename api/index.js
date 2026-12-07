'use strict';
require('dotenv').config({ quiet: true });

const dns = require('dns');
const { loadConfig } = require('../config');
const logger = require('./logger');
const { startDatabase, isDbReady } = require('./db');
const { createApp } = require('./createApp');
const { createServices } = require('./services');
const { createNotifier } = require('./services/notifier');

const config = loadConfig();

if (config.publicDns) {
  try {
    dns.setServers(['8.8.8.8', '1.1.1.1']);
  } catch (e) {
    logger.warn('Could not set public DNS:', e.message);
  }
}

const services = createServices({ config });
const notifier = createNotifier({ config });
const app = createApp({ config, services, isDbReady, notifier });

let dbStarted = false;
function ensureDb() {
  if (!dbStarted) {
    dbStarted = true;
    startDatabase(config.mongoUri, logger);
  }
}
ensureDb();

module.exports = async (req, res) => {
  ensureDb();

  // MongoDB কানেক্ট হওয়ার জন্য সর্বোচ্চ ২ সেকেন্ড (10 বার × 200ms) অপেক্ষা করবে
  if (!isDbReady()) {
    for (let i = 0; i < 10; i++) {
      await new Promise((resolve) => setTimeout(resolve, 200));
      if (isDbReady()) break;
    }
  }

  return app(req, res);
};
