'use strict';
const mongoose = require('mongoose');

mongoose.set('strictQuery', true);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isDbReady = () => mongoose.connection.readyState === 1;

/** Turn scary driver errors into one clear sentence (and never print the password). */
function explain(err) {
  const raw = String((err && err.message) || err || 'unknown error').replace(/mongodb(\+srv)?:\/\/[^@\s]+@/gi, 'mongodb$1://***@');
  if (/bad auth|authentication failed/i.test(raw)) {
    return 'Login rejected by MongoDB. Check the database USER and PASSWORD inside MONGODB_URI (a password with special characters like @ # / must be URL-encoded).';
  }
  if (/querySrv|ENOTFOUND|EAI_AGAIN/i.test(raw)) {
    return 'Cannot find the MongoDB server. Check your internet and the cluster address in MONGODB_URI. On your own PC set USE_PUBLIC_DNS=true.';
  }
  if (/server selection|ReplicaSetNoPrimary|timed out|ECONNREFUSED/i.test(raw)) {
    return 'MongoDB did not answer in time. In MongoDB Atlas > Network Access, allow your IP (use 0.0.0.0/0 for a hosting service).';
  }
  return raw.slice(0, 300);
}

/**
 * Connects in the background and keeps retrying, so a slow or wrong database never kills the website.
 * While it is not connected, pages show a friendly "try again" message.
 */
function startDatabase(uri, log) {
  let stopped = false;

  mongoose.connection.on('disconnected', () => log.warn('MongoDB disconnected (the driver will reconnect automatically)'));
  mongoose.connection.on('reconnected', () => log.info('MongoDB reconnected'));

  (async () => {
    if (!uri) return;
    let attempt = 0;
    while (!stopped) {
      try {
        await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000, socketTimeoutMS: 20000, maxPoolSize: 20 });
        log.info('MongoDB connected');
        return;
      } catch (err) {
        attempt += 1;
        const delay = Math.min(30000, 3000 * attempt);
        log.error(`MongoDB connection failed (attempt ${attempt}): ${explain(err)}`);
        log.warn(`Retrying in ${delay / 1000}s. The website stays online meanwhile.`);
        await sleep(delay);
      }
    }
  })();

  return { stop: () => { stopped = true; } };
}

async function stopDatabase() {
  try {
    await mongoose.disconnect();
  } catch {
    /* already closed */
  }
}

module.exports = { isDbReady, startDatabase, stopDatabase, explain };
