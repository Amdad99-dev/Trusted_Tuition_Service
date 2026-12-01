'use strict';
require('dotenv').config({ quiet: true });

const dns = require('dns');
const { loadConfig } = require('./config');
const logger = require('./logger');
const { startDatabase, stopDatabase, isDbReady } = require('./db');
const { createApp } = require('./createApp');
const { createServices } = require('./services');
const { createNotifier } = require('./services/notifier');

const config = loadConfig();
for (const w of config.warnings) logger.warn(w);

if (config.publicDns) {
  try { dns.setServers(['8.8.8.8', '1.1.1.1']); } catch (e) { logger.warn('Could not set public DNS:', e.message); }
}

if (!config.dataKeyReady) {
  logger.error('DATA_KEY is missing or too short (needs 32+ characters). Add it in your hosting settings, then deploy again. Stopping so that no phone number is ever saved unprotected.');
  process.exit(1);
}

const services = createServices({ config });
const notifier = createNotifier({ config });
const app = createApp({ config, services, isDbReady, notifier });
const database = startDatabase(config.mongoUri, logger);

const server = app.listen(config.port, '0.0.0.0', () => {
  logger.info(`Server running on http://localhost:${config.port} (${config.nodeEnv})`);
});
server.requestTimeout = 30 * 1000; // a slow or stuck request cannot hold a connection forever
server.keepAliveTimeout = 65 * 1000; // longer than most proxies' idle timeout (avoids random 502s)
server.headersTimeout = 66 * 1000;

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') logger.error(`Port ${config.port} is already in use. Close the other program or change PORT.`);
  else logger.error('Server error:', err.message);
  process.exit(1);
});

let shuttingDown = false;
async function shutdown(reason, code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`Shutting down (${reason})...`);
  database.stop();
  setTimeout(() => process.exit(code), 10000).unref(); // never hang
  server.close(async () => {
    await Promise.race([stopDatabase(), new Promise((r) => setTimeout(r, 2000))]);
    process.exit(code);
  });
  if (server.closeIdleConnections) server.closeIdleConnections(); // don't wait for idle keep-alive sockets
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// A rejected promise is logged and the site keeps running.
process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection:', reason && reason.message ? reason.message : reason);
});
// An uncaught exception means unknown state: finish current work, exit, and let the host restart us.
process.on('uncaughtException', (err) => {
  logger.error('Uncaught exception:', err && err.stack ? err.stack.split('\n').slice(0, 4).join(' | ') : err);
  shutdown('uncaughtException', 1);
});
