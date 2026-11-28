'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { BSON } = require('mongoose').mongo;
const { fileStem, csvCell, inventory, decode, exportDatabase } = require('../scripts/export-data');
const raw = doc => BSON.serialize(doc);
const key = id => BSON.serialize({ _id: id }, { ignoreUndefined: false }).toString('base64');
function cursor(data) { return { async *[Symbol.asyncIterator]() { for (const v of data) yield v; }, async close() {} }; }
function fakeDb(docs, options = {}) {
  let inventories = 0, verifications = 0;
  const calls = [];
  const db = {
    databaseName: 'test', calls,
    listCollections() { inventories++; return { async toArray() { return Object.keys(docs).map(name => ({ name, type: options.view ? 'view' : 'collection', options: {} })); } }; },
    collection(name) { return {
      listIndexes: () => ({ toArray: async () => options.ttl ? [{ expireAfterSeconds: 1 }] : [{ name: '_id_', key: { _id: 1 } }] }),
      countDocuments: async () => docs[name].length + (options.changedCount && inventories > 1 ? 1 : 0),
      find(query, read) {
        calls.push({ name, query, read });
        if (!query._id) return cursor(docs[name].map(raw));
        verifications++;
        if (options.failVerify) throw new Error('simulated read error');
        const ids = new Set(query._id.$in.map(key));
        const selected = options.missing ? [] : docs[name].filter(doc => ids.has(key(doc._id))).map(doc => raw(options.mutate ? { ...doc, modified: true } : doc));
        return cursor(selected);
      },
    }; },
    get verifications() { return verifications; },
  };
  return db;
}
async function temp(t) { const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'milkey-export-test-')); t.after(() => fs.rm(dir, { recursive: true, force: true })); return dir; }
async function sha(file) { return crypto.createHash('sha256').update(await fs.readFile(file)).digest('hex'); }

test('separate named JSON and CSV exports cover all fields and BSON types', async t => {
  const dir = await temp(t);
  const documents = [
    { _id: new BSON.ObjectId('64b64c0123456789abcdef01'), name: 'दीपक,"नया"\nLine', empty:'', nil:null, nested: { a: [1, 'x'] }, long: BSON.Long.fromString('9007199254740993'), decimal: BSON.Decimal128.fromString('3.40'), date: new Date('2025-01-02T03:04:05Z') },
    { _id: 'second', onlySecond: true, amount: new BSON.Double(1.5) },
  ];
  const db = fakeDb({ users: documents, Users: [{ _id: 3, unsafe: '=2+2' }], 'names:odd': [], admins: [{ _id: 'admin', hidden: false }] });
  const { directory, manifest } = await exportDatabase(db, dir, () => {});
  assert.equal(manifest.collections.length, 4);
  const user = manifest.collections.find(c => c.name === 'users');
  assert.equal(user.count, 2); assert.ok(user.columns.includes('onlySecond')); assert.ok(user.columns.includes('nested'));
  assert.notEqual(fileStem('users').toLowerCase(), fileStem('Users').toLowerCase());
  const json = JSON.parse(await fs.readFile(path.join(directory, user.json), 'utf8'));
  assert.equal(json[0].name, documents[0].name); assert.equal(json[0].long.$numberLong, '9007199254740993');
  assert.equal(json[0].decimal.$numberDecimal, '3.40'); assert.equal(json[0].date.$date.$numberLong, String(+documents[0].date));
  for (let i=0; i<documents.length; i++) assert.deepEqual(BSON.serialize(BSON.EJSON.parse(JSON.stringify(json[i]), { relaxed: false }), { ignoreUndefined:false }), raw(documents[i]));
  const csv = await fs.readFile(path.join(directory, user.csv), 'utf8');
  assert.ok(csv.includes('दीपक,""नया""\nLine')); assert.ok(csv.includes('"onlySecond"')); assert.ok(csv.includes('""$numberLong""'));
  for (const entry of manifest.collections) {
    assert.equal(await sha(path.join(directory, entry.json)), entry.jsonSha256);
    assert.equal(await sha(path.join(directory, entry.csv)), entry.csvSha256);
  }
  assert.ok((await fs.readFile(path.join(directory, 'MANIFEST.json'), 'utf8')).includes('admins'));
  assert.ok((await fs.readdir(directory)).every(name => !name.endsWith('.tmp-bson')));
  assert.ok(db.calls.every(c => c.read.raw === true));
});

test('verification batches large collections without losing rows', async t => {
  const db = fakeDb({ entries: Array.from({length: 205}, (_, i) => ({ _id: i, v: i })) });
  const { manifest } = await exportDatabase(db, await temp(t), () => {});
  assert.equal(manifest.collections[0].count, 205); assert.equal(db.verifications, 3);
});

test('changed source, read failures and inventory changes leave no success manifest', async t => {
  for (const options of [{mutate:true}, {missing:true}, {failVerify:true}, {changedCount:true}]) {
    const dir = await temp(t);
    await assert.rejects(() => exportDatabase(fakeDb({foo:[{_id:1,x:'x'}]}, options), dir, () => {}));
    const [child] = await fs.readdir(dir);
    assert.ok(child); assert.ok(!(await fs.readdir(path.join(dir, child))).includes('MANIFEST.json'));
  }
});

test('unsupported namespaces, TTL and empty databases stop instead of silently skipping', async () => {
  await assert.rejects(() => inventory(fakeDb({ foo: [] }, { view:true })), /Unsupported/);
  await assert.rejects(() => inventory(fakeDb({ 'system.profile': [] })), /Unsupported/);
  await assert.rejects(() => inventory(fakeDb({ foo: [] }, { ttl:true })), /TTL/);
  await assert.rejects(() => inventory(fakeDb({})), /No collections/);
});

test('ambiguous Extended JSON is rejected and CSV quotes data without silently changing it', () => {
  assert.throws(() => decode(raw({ _id: 'x', value: { $oid: '64b64c0123456789abcdef01' } })), /round-trip/);
  assert.equal(csvCell('=2+2'), '"=2+2"');
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
});
