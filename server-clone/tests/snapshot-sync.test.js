'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { BSON } = require('mongoose').mongo;
const { EXCLUDED, SOURCE_ONLY_EXCLUDED, INCLUDED, parseArgs, databaseNames, runMigration } = require('../scripts/sync-from-server');

const raw = obj => BSON.serialize(obj);
const key = value => raw({ value }).toString('base64');
const doc = bytes => BSON.deserialize(bytes, { promoteValues:false, promoteBuffers:false, bsonRegExp:true });
const id = bytes => key(doc(bytes)._id);
const quiet = () => {};
const opts = extra => ({ mode:'apply', batchSize:2, delayMs:0, maxWrites:null, ...extra });

class Cursor {
  constructor(values) { this.values = values; }
  sort() { this.values = [...this.values].sort((a,b)=>id(a).localeCompare(id(b))); return this; }
  async *[Symbol.asyncIterator]() { for (const value of this.values) yield Buffer.from(value); }
  async close() {}
  async toArray() { return this.values; }
}
class FakeCollection {
  constructor(name, docs = [], options = {}) {
    this.name = name; this.docs = new Map(docs.map(d=>[id(d),Buffer.from(d)]));
    this.indexes = options.indexes || [{name:'_id_',key:{_id:1}}]; this.rejectInsert = options.rejectInsert; this.inserts = 0;
  }
  listIndexes() { return new Cursor(this.indexes); }
  async countDocuments() { return this.docs.size; }
  find(query, options) {
    assert.equal(options.raw,true);
    const ids = query._id ? new Set(query._id.$in.map(key)) : null;
    return new Cursor([...this.docs.entries()].filter(([k])=>!ids || ids.has(k)).map(([,v])=>v));
  }
  async insertOne(value, options) {
    assert.equal(options.writeConcern.w,'majority');
    if (this.rejectInsert) throw Error('simulated unique index conflict');
    const encoded=raw(value), k=id(encoded);
    if(this.docs.has(k)) throw Error('duplicate');
    this.docs.set(k,encoded); this.inserts++;
  }
}
class FakeDB {
  constructor(collections = {}, meta = {}) { this.cols = collections; this.meta=meta; }
  listCollections() { return new Cursor(Object.keys(this.cols).map(name=>({name,type:'collection',options:{},...this.meta[name]}))); }
  collection(name) { assert.ok(this.cols[name],`unexpected collection ${name}`); return this.cols[name]; }
}

const sourceRecord = (n) => raw({_id:new BSON.ObjectId(n.toString(16).padStart(24,'0')),createdAt:new Date('2026-11-01T06:00:00Z'), amount:new BSON.Decimal128('100.20'), n:new BSON.Int32(n), nested:{a:new BSON.Long(999), b:new BSON.Binary(Buffer.from([1,2,3]))}});
const countWrites = db => Object.values(db.cols).reduce((sum,c)=>sum+c.inserts,0);
const setup = () => {
  const source = new FakeDB({users:new FakeCollection('users',[sourceRecord(1),sourceRecord(2),sourceRecord(3)]),milkcollections:new FakeCollection('milkcollections',[sourceRecord(5)]),printsettings:new FakeCollection('printsettings',[sourceRecord(4)])});
  const target = new FakeDB({users:new FakeCollection('users'),printsettings:new FakeCollection('printsettings'),milkcollections:new FakeCollection('milkcollections')});
  return {source,target};
};

test('exclusions cover the entire agreed Collection section', () => {
  assert.deepEqual([...EXCLUDED].sort(),['advances','collectionmobilereservations','collectioncodereservations','farmers','milkcollections','milkratesettings','payments','purchasefarmers','ratecharts','ratechartsettings'].sort());
  assert.equal(EXCLUDED.has('printsettings'),false);
});

test('source model namespaces are explicitly classified, and included schemas do not reference excluded models', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const dir = path.resolve(__dirname, '../../server/models');
  const excludedModels = new Set(['Farmer', 'PurchaseFarmer', 'MilkCollection', 'Payment', 'Advance', 'RateChart', 'RateChartSettings', 'MilkRateSettings']);
  for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
    const model = require(path.join(dir, file));
    const name = model.collection.name;
    assert.equal([INCLUDED, EXCLUDED, SOURCE_ONLY_EXCLUDED].filter(group => group.has(name)).length, 1, `${file} must be classified exactly once`);
    if (INCLUDED.has(name)) {
      model.schema.eachPath((field, type) => {
        assert.ok(!excludedModels.has(type.options?.ref), `${file} ${field} references excluded data`);
      });
    }
  }
  const reservation = require('../models/CollectionMobileReservation');
  assert.ok(EXCLUDED.has(reservation.collection.name));
});

test('CLI defaults to audit and rejects destructive flags, bad limits and missing safety confirmations', () => {
  assert.equal(parseArgs(['--confirm-source-snapshot']).mode,'audit');
  assert.throws(()=>parseArgs(['--drop-target','--confirm-source-snapshot']),/Unknown option/);
  assert.throws(()=>parseArgs(['--apply','--confirm-source-snapshot']),/requires/);
  assert.throws(()=>parseArgs(['--dry-run','--apply','--confirm-source-snapshot']),/one mode/);
  assert.throws(()=>parseArgs(['--confirm-source-snapshot','--batch','0']),/range/);
  assert.throws(()=>parseArgs(['--confirm-source-snapshot','--max-writes','1']),/only works/);
  assert.throws(()=>parseArgs([]),/snapshot/);
  assert.throws(()=>databaseNames({SOURCE_DATABASE:'same',TARGET_DATABASE:'SAME',SOURCE_MONGODB_URI:'a',TARGET_MONGODB_URI:'b'}),/must differ/);
  assert.throws(()=>databaseNames({SOURCE_DATABASE:'x',TARGET_DATABASE:'y'}),/URI/);
});

test('audit is read-only, apply copies BSON exactly and excludes all Collection data', async () => {
  const {source,target}=setup();
  const before=Array.from(source.cols.users.docs.values()).map(x=>x.toString('hex'));
  await runMigration(source,target,opts({mode:'audit'}),quiet);
  assert.equal(countWrites(source),0); assert.equal(countWrites(target),0);
  const result=await runMigration(source,target,opts(),quiet);
  assert.equal(result.complete,true); assert.equal(result.written,4);
  for(const [k,value] of source.cols.users.docs) assert.ok(value.equals(target.cols.users.docs.get(k)));
  assert.equal(target.cols.milkcollections.docs.size,0);
  assert.deepEqual(Array.from(source.cols.users.docs.values()).map(x=>x.toString('hex')),before);
  await runMigration(source,target,opts({mode:'verify'}),quiet);
  assert.equal(countWrites(source),0);
});

test('admin collection is not copied, need not exist on clone, and existing clone admins are untouched', async () => {
  for (const existing of [false, true]) {
    const {source,target}=setup();
    source.cols.admins=new FakeCollection('admins',[sourceRecord(10),sourceRecord(11)]);
    if (existing) {
      const different=doc(sourceRecord(10)); different.n=new BSON.Int32(999);
      target.cols.admins=new FakeCollection('admins',[raw(different),sourceRecord(12)]);
    }
    const sourceBefore=Array.from(source.cols.admins.docs.values()).map(x=>x.toString('hex'));
    const targetBefore=existing ? Array.from(target.cols.admins.docs.values()).map(x=>x.toString('hex')) : null;
    const result=await runMigration(source,target,opts(),quiet);
    assert.equal(result.complete,true); assert.equal(result.written,4);
    assert.deepEqual(Array.from(source.cols.admins.docs.values()).map(x=>x.toString('hex')),sourceBefore);
    if (existing) {
      assert.deepEqual(Array.from(target.cols.admins.docs.values()).map(x=>x.toString('hex')),targetBefore);
      assert.equal(target.cols.admins.inserts,0);
    } else assert.equal(target.cols.admins,undefined);
  }
});

test('derived selling reservations stay on their own deployment and are never copied', async () => {
  const {source,target}=setup();
  source.cols.sellingmobilereservations=new FakeCollection('sellingmobilereservations',[sourceRecord(40)]);
  target.cols.sellingmobilereservations=new FakeCollection('sellingmobilereservations',[sourceRecord(41)]);
  const before=[...target.cols.sellingmobilereservations.docs.values()].map(x=>x.toString('hex'));
  await runMigration(source,target,opts({mode:'apply'}),quiet);
  assert.deepEqual([...target.cols.sellingmobilereservations.docs.values()].map(x=>x.toString('hex')),before);
  assert.equal(target.cols.sellingmobilereservations.inserts,0);
});

test('excluding admins never hides other missing target collections', async () => {
  const {source,target}=setup();
  source.cols.admins=new FakeCollection('admins',[sourceRecord(10)]);
  source.cols.appversions=new FakeCollection('appversions',[sourceRecord(11)]);
  await assert.rejects(()=>runMigration(source,target,opts(),quiet),/Target collection missing: appversions/);
  assert.equal(countWrites(target),0);
});

test('preflight prevents any insert if an existing target ID differs', async () => {
  const {source,target}=setup();
  const existing=doc(source.cols.users.docs.get(id(sourceRecord(1)))); existing.n=new BSON.Int32(44);
  target.cols.users.docs.set(key(existing._id),raw(existing));
  const before=Array.from(target.cols.users.docs.values()).map(x=>x.toString('hex'));
  await assert.rejects(()=>runMigration(source,target,opts(),quiet),/Conflicting/);
  assert.equal(countWrites(target),0); assert.deepEqual(Array.from(target.cols.users.docs.values()).map(x=>x.toString('hex')),before);
});

test('existing Collection data, unknown namespaces, missing targets and TTL indexes stop before inserts', async () => {
  for (const scenario of ['collection','unknown','missing','ttl','view','capped']) {
    const {source,target}=setup();
    if(scenario==='collection') target.cols.milkcollections.docs.set(id(sourceRecord(5)),sourceRecord(5));
    if(scenario==='unknown') source.cols.legacyunknown=new FakeCollection('legacyunknown');
    if(scenario==='missing') delete target.cols.users;
    if(scenario==='ttl') target.cols.users.indexes.push({name:'expires',expireAfterSeconds:1});
    if(scenario==='view') source.meta.users={type:'view'};
    if(scenario==='capped') target.meta.users={options:{capped:true}};
    await assert.rejects(()=>runMigration(source,target,opts(),quiet),undefined,scenario);
    assert.equal(countWrites(target),0,scenario); assert.equal(countWrites(source),0,scenario);
  }
});

test('bounded runs safely resume from identical documents and verify afterward', async () => {
  const {source,target}=setup();
  const result=await runMigration(source,target,opts({maxWrites:2}),quiet);
  assert.equal(result.complete,false); assert.equal(result.written,2);
  await assert.rejects(()=>runMigration(source,target,opts({mode:'verify'}),quiet),/missing/);
  const next=await runMigration(source,target,opts(),quiet);
  assert.equal(next.complete,true); assert.equal(next.written,2);
  assert.equal(target.cols.users.docs.size,3); assert.equal(target.cols.printsettings.docs.size,1);
  const again=await runMigration(source,target,opts(),quiet); assert.equal(again.written,0);
});

test('a target unique-index error is reported, never overwritten or falsely successful', async () => {
  const {source,target}=setup(); target.cols.users.rejectInsert=true;
  await assert.rejects(()=>runMigration(source,target,opts(),quiet),/unique index/);
  assert.equal(target.cols.users.docs.size,0); assert.equal(source.cols.users.docs.size,3);
  target.cols.users.rejectInsert=false;
  const retry=await runMigration(source,target,opts(),quiet); assert.equal(retry.complete,true);
});

test('changes in an allegedly immutable source snapshot abort final verification', async () => {
  const {source,target}=setup();
  let scans=0; const original=source.cols.users.find.bind(source.cols.users);
  source.cols.users.find=(query,options)=>{
    if (!query._id && ++scans===2) source.cols.users.docs.set(id(sourceRecord(6)),sourceRecord(6));
    return original(query,options);
  };
  await assert.rejects(()=>runMigration(source,target,opts(),quiet),/snapshot changed/);
  assert.equal(countWrites(source),0);
});
