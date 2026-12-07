'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Tuition = require('../models/Tuition');
const Application = require('../models/Application');
const { createVault } = require('../utils/crypto');
const { createTuitionService } = require('../services/tuitionService');
const { createApplicationService } = require('../services/applicationService');
const { createServices } = require('../services');
const { loadConfig } = require('../config');

const vault = createVault('k'.repeat(40));
const tuitionService = createTuitionService({ vault });
const applicationService = createApplicationService({ vault });
const PHONE = '01712345678';

const valid = () => ({
  code: 1001, guardianName: 'Rahim', guardianPhoneEnc: vault.encrypt(PHONE), guardianPhoneHash: vault.hash(PHONE), subject: 'Math',
  classLevel: 'class-8', medium: 'bangla', studentGender: 'male', area: 'Kolatoli', daysPerWeek: 3, salary: 5000,
});

test('model: a valid tuition passes, status defaults to pending', () => {
  const d = new Tuition(valid());
  assert.equal(d.validateSync(), undefined);
  assert.equal(d.status, 'pending'); assert.equal(d.tutorGender, 'any'); assert.equal(d.areaOther, '');
});
test('model: bad data is rejected by the database layer too', () => {
  for (const patch of [{ guardianPhoneEnc: undefined }, { guardianPhoneHash: undefined }, { salary: 10 }, { salary: 999999 }, { daysPerWeek: 8 }, { classLevel: 'x' }, { status: 'hacked' }, { code: undefined }, { subject: '' }, { area: 'Mars' }]) {
    assert.ok(new Tuition({ ...valid(), ...patch }).validateSync(), JSON.stringify(patch));
  }
  assert.equal(new Tuition({ ...valid(), area: 'Other', areaOther: 'Some road' }).validateSync(), undefined);
});
test('PRIVACY: phone and address are encrypted fields with select:false, removed from toJSON', () => {
  for (const f of ['guardianPhoneEnc', 'guardianPhoneHash', 'addressEnc']) assert.equal(Tuition.schema.path(f).options.select, false, f);
  assert.equal(Tuition.schema.path('guardianPhone'), undefined, 'no plain phone field exists at all');
  assert.equal(Tuition.schema.path('address'), undefined, 'no plain address field exists at all');
  const json = new Tuition({ ...valid(), addressEnc: vault.encrypt('House 1') }).toJSON();
  for (const f of ['guardianPhoneEnc', 'guardianPhoneHash', 'addressEnc']) assert.equal(f in json, false, f);
  assert.equal(json.guardianName, 'Rahim');
});
test('PRIVACY: the public allow-list never contains private fields', () => {
  const fields = Tuition.PUBLIC_FIELDS.split(' ');
  assert.ok(!fields.some((f) => /phone|address|enc|hash/i.test(f)), fields.join(','));
  assert.ok(fields.includes('subject') && fields.includes('code') && fields.includes('guardianName') && fields.includes('areaOther'));
});
test('model: unique indexes protect against duplicate codes and duplicate applications', () => {
  const idx = (m) => m.schema.indexes().map(([k, o]) => JSON.stringify(k) + JSON.stringify(o || {}));
  assert.ok(Tuition.schema.path('code').options.unique);
  assert.ok(idx(Application).some((s) => s.includes('"tuition":1') && s.includes('"tutorPhoneHash":1') && s.includes('"unique":true')));
});
test('model: application validation (tutor fields, encrypted phone)', () => {
  const ok = {
    tuition: new mongoose.Types.ObjectId(), tuitionCode: 1001, tutorName: 'Karim', tutorPhoneEnc: vault.encrypt('01912345678'), tutorPhoneHash: vault.hash('01912345678'),
    university: 'CBIU', department: 'CSE', sscSchool: 'Town High', sscResult: 'GPA 5.00', hscCollege: 'City College', hscResult: 'GPA 4.8', experience: '2 years',
  };
  assert.equal(new Application(ok).validateSync(), undefined);
  for (const f of ['tutorPhoneEnc', 'tutorPhoneHash', 'university', 'department', 'sscSchool', 'sscResult', 'hscCollege', 'hscResult', 'experience']) assert.ok(new Application({ ...ok, [f]: '' }).validateSync(), f);
  for (const f of ['tutorPhoneEnc', 'tutorPhoneHash']) assert.equal(Application.schema.path(f).options.select, false);
});

// ---- capture what the REAL service layer would send to MongoDB (no database needed) ----
function captureQueries(run, canned = {}) {
  const calls = [];
  const origQ = mongoose.Query.prototype.exec; const origA = mongoose.Aggregate.prototype.exec;
  mongoose.Query.prototype.exec = async function exec() {
    calls.push({ model: this.model.modelName, op: this.op, filter: this.getFilter(), options: this.getOptions(), fields: this._fields || null, update: this.getUpdate() });
    const base = { countDocuments: 0, find: [], findOne: null, findOneAndUpdate: { seq: 1 }, findOneAndDelete: null, deleteMany: { deletedCount: 0 } };
    return (canned[this.op] ?? base[this.op]) ?? null;
  };
  mongoose.Aggregate.prototype.exec = async function exec() { calls.push({ op: 'aggregate', pipeline: this.pipeline() }); return []; };
  return Promise.resolve(run(calls)).finally(() => { mongoose.Query.prototype.exec = origQ; mongoose.Aggregate.prototype.exec = origA; });
}
const hasPrivate = (fields) => Object.keys(fields || {}).some((k) => /phone|address|enc|hash/i.test(k) && fields[k] !== 0);

test('PRIVACY: every PUBLIC query uses the allow-list projection (no phone, no address, no ciphertext)', async () => {
  await captureQueries(async (calls) => {
    await tuitionService.listPublic({ q: 'math', classLevel: 'class-8', medium: 'bangla', sort: 'salary', page: 2 });
    await tuitionService.latestOpen(6);
    await tuitionService.getPublicByCode(1001);
    const finds = calls.filter((c) => c.model === 'Tuition' && ['find', 'findOne'].includes(c.op));
    assert.equal(finds.length, 3);
    for (const c of finds) {
      assert.ok(c.fields && Object.keys(c.fields).length > 5, 'must be an inclusion list');
      assert.equal(hasPrivate(c.fields), false, JSON.stringify(c.fields));
    }
  });
});
test('public listing only asks for status "open", with safe filters and paging', async () => {
  await captureQueries(async (calls) => {
    await tuitionService.listPublic({ q: 'a.b(', classLevel: { $ne: 1 }, medium: 'evil', area: { $ne: 1 }, sort: 'x', page: -5 });
    const find = calls.find((c) => c.op === 'find');
    assert.equal(find.filter.status, 'open');
    assert.ok(find.filter.$or[0].subject instanceof RegExp);
    assert.equal(find.filter.$or[0].subject.test('xa.b(y'), true, 'regex input is escaped');
    for (const k of ['classLevel', 'medium', 'area']) assert.equal(k in find.filter, false, k + ' injection ignored');
    assert.equal(find.options.skip, 0); assert.equal(find.options.limit, 9);
  });
});
test('area filter, open-code lookup and detail visibility build correct queries', async () => {
  await captureQueries(async (calls) => {
    await tuitionService.listPublic({ area: 'Kolatoli' });
    assert.equal(calls.find((c) => c.op === 'find' && c.filter.area).filter.area, 'Kolatoli');
    await tuitionService.findOpenByCodes([1001, 1002]);
    const f = calls.at(-1);
    assert.deepEqual(f.filter, { code: { $in: [1001, 1002] }, status: 'open' }); assert.deepEqual(Object.keys(f.fields), ['code']);
    await tuitionService.getPublicByCode(1001);
    assert.deepEqual(calls.at(-1).filter.status, { $in: ['open', 'filled'] });
  });
});
test('SECURITY: duplicate check and phone search use the keyed hash, never the phone itself', async () => {
  await captureQueries(async (calls) => {
    await tuitionService.findRecentDuplicate({ phone: PHONE, subject: 'Math', classLevel: 'class-8' });
    const dup = calls.at(-1).filter;
    assert.equal(dup.guardianPhoneHash, vault.hash(PHONE)); assert.ok(!JSON.stringify(dup).includes(PHONE));
    await tuitionService.adminList({ q: PHONE });
    const f = calls.find((c) => c.op === 'find').filter;
    assert.ok(f.$or.some((x) => x.guardianPhoneHash === vault.hash(PHONE)), 'searches by hash');
    assert.ok(!JSON.stringify(f).includes(PHONE));
  });
});
test('ADMIN queries explicitly add the encrypted fields, and decrypt them for the owner', async () => {
  const row = { _id: 'x', code: 1001, guardianName: 'Rahim', guardianPhoneEnc: vault.encrypt(PHONE), guardianPhoneHash: vault.hash(PHONE), addressEnc: vault.encrypt('House 9, Road 2') };
  await captureQueries(async (calls) => {
    const list = await tuitionService.adminList({ status: 'pending', page: 1 });
    const one = await tuitionService.adminGetByCode(1001);
    for (const c of calls.filter((x) => ['find', 'findOne'].includes(x.op))) for (const f of ['+guardianPhoneEnc', '+guardianPhoneHash', '+addressEnc']) assert.equal(c.fields[f], 1, f);
    for (const r of [list.items[0], one]) {
      assert.equal(r.guardianPhone, PHONE); assert.equal(r.address, 'House 9, Road 2');
      for (const k of ['guardianPhoneEnc', 'guardianPhoneHash', 'addressEnc']) assert.equal(k in r, false, 'ciphertext not passed on: ' + k);
    }
  }, { find: [row], findOne: row, countDocuments: 1 });
});
test('SECURITY: damaged or wrong-key data is shown as empty, never crashes', async () => {
  const other = createTuitionService({ vault: createVault('z'.repeat(40)) });
  await captureQueries(async () => {
    const one = await other.adminGetByCode(1001);
    assert.equal(one.guardianPhone, ''); assert.equal(one.address, '');
  }, { findOne: { code: 1001, guardianName: 'A', guardianPhoneEnc: vault.encrypt(PHONE), addressEnc: 'garbage' } });
});
test('application service: tutor phone is decrypted for the owner only and status/id inputs are validated', async () => {
  const row = { _id: '64b000000000000000000001', tuitionCode: 1001, tutorName: 'K', tutorPhoneEnc: vault.encrypt('01912345678'), tutorPhoneHash: 'h' };
  await captureQueries(async (calls) => {
    const list = await applicationService.listForTuition(new mongoose.Types.ObjectId());
    assert.equal(list[0].tutorPhone, '01912345678'); assert.equal('tutorPhoneEnc' in list[0], false);
    assert.equal(calls[0].fields['+tutorPhoneEnc'], 1);
    assert.equal((await applicationService.getById('64b000000000000000000001')).tutorPhone, '01912345678');
    assert.equal(await applicationService.getById('../../x'), null);
  }, { find: [row], findOne: row });
});
test('service: status changes are whitelisted; bad ids/status never reach the database', async () => {
  await captureQueries(async (calls) => {
    assert.equal(await tuitionService.setStatus(1001, 'hacked'), null);
    assert.equal(await applicationService.setStatus('not-an-id', 'selected'), null);
    assert.equal(await applicationService.setStatus('64b000000000000000000001', 'hacked'), null);
    assert.equal(await applicationService.remove('../../etc'), null);
    assert.equal(await applicationService.recordSms('nope', { kind: 'accepted', ok: true }), null);
    assert.equal(calls.length, 0);
    await tuitionService.setStatus(1001, 'open');
    assert.equal(calls[0].op, 'findOneAndUpdate');
    await applicationService.recordSms('64b000000000000000000001', { kind: 'accepted', ok: false, error: 'x'.repeat(500) });
    assert.equal(calls.at(-1).update.$set.lastSms.error.length, 200);
  });
});
test('service: counter and aggregate queries build correctly', async () => {
  await captureQueries(async (calls) => {
    await tuitionService.countByStatus();
    await applicationService.statsByTuition([new mongoose.Types.ObjectId()]);
    assert.equal(calls.filter((c) => c.op === 'aggregate').length, 2);
    assert.equal(await require('../models/Counter').next('tuition'), 1);
    assert.equal(calls.at(-1).options.upsert, true);
  });
});

test('SPEED: 200 simultaneous visitors cost ONE database query; any change clears the cache', async () => {
  const services = createServices({ config: loadConfig({}), cacheTtlMs: 5000 });
  await captureQueries(async (calls) => {
    await Promise.all(Array.from({ length: 200 }, () => services.tuitions.listPublic({ page: 1 })));
    await Promise.all(Array.from({ length: 200 }, () => services.tuitions.latestOpen(6)));
    await Promise.all(Array.from({ length: 200 }, () => services.tuitions.getPublicByCode(1001)));
    assert.equal(calls.filter((c) => c.op === 'find' || c.op === 'findOne').length, 3, 'one query per kind of page data');
    assert.equal(calls.filter((c) => c.op === 'countDocuments').length, 1);
    await services.tuitions.setStatus(1001, 'open'); // a change...
    await services.tuitions.listPublic({ page: 1 }); // ...forces fresh data
    assert.equal(calls.filter((c) => c.op === 'find' && c.model === 'Tuition').length, 3, 'fresh query after the change (2 earlier + 1 new)');
  });
});
test('SPEED: failed queries are never cached', async () => {
  const { createCache } = require('../services/cache');
  const c = createCache({ ttlMs: 5000 }); let n = 0;
  await assert.rejects(c.memo('k', async () => { n += 1; throw new Error('db down'); }));
  assert.equal(await c.memo('k', async () => { n += 1; return 'ok'; }), 'ok'); assert.equal(n, 2);
});

test('SECURITY: saving a request writes ONLY encrypted phone/address; visitors can never choose the status', async () => {
  const Counter = require('../models/Counter');
  const origCreate = Tuition.create; const origNext = Counter.next;
  const saved = [];
  Tuition.create = async (d) => { saved.push(d); return d; };
  Counter.next = async () => 1;
  try {
    const base = { guardianName: 'Rahim', guardianPhone: PHONE, address: 'House 12 secret lane', subject: 'Math', classLevel: 'class-8', medium: 'bangla', studentGender: 'male', area: 'Kolatoli', daysPerWeek: 3, salary: 5000 };
    await tuitionService.create(base, { publish: true });
    await tuitionService.create({ ...base, status: 'open', code: 1 }, {}); // a hostile caller trying to choose the status / code
    const [published, hostile] = saved;
    for (const doc of saved) {
      const json = JSON.stringify(doc);
      assert.ok(!json.includes(PHONE), 'plain phone must not be saved'); assert.ok(!json.includes('secret lane'), 'plain address must not be saved');
      assert.equal('guardianPhone' in doc, false); assert.equal('address' in doc, false);
      assert.ok(doc.guardianPhoneEnc.startsWith('v1.')); assert.equal(vault.decrypt(doc.guardianPhoneEnc), PHONE);
      assert.equal(vault.decrypt(doc.addressEnc), 'House 12 secret lane'); assert.equal(doc.guardianPhoneHash, vault.hash(PHONE));
    }
    assert.equal(published.status, 'open'); assert.equal(published.code, 1001);
    assert.equal(hostile.status, 'pending', 'status comes from the server setting only'); assert.equal(hostile.code, 1001, 'code comes from the counter only');
    // a tutor application too
    const origApp = require('../models/Application').create; let appDoc;
    require('../models/Application').create = async (d) => { appDoc = d; return d; };
    await applicationService.create({ tuition: new mongoose.Types.ObjectId(), tuitionCode: 1001, tutorName: 'K', tutorPhone: '01987654321', university: 'U', sscSchool: 'S', sscResult: 'A', hscCollege: 'C', hscResult: 'A', experience: 'none' });
    require('../models/Application').create = origApp;
    assert.ok(!JSON.stringify(appDoc).includes('01987654321')); assert.equal(vault.decrypt(appDoc.tutorPhoneEnc), '01987654321'); assert.equal(appDoc.tutorPhoneHash, vault.hash('01987654321'));
  } finally { Tuition.create = origCreate; Counter.next = origNext; }
});
