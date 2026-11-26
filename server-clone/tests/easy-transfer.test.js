'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { BSON } = require('mongoose').mongo;
const { createSession, transferSession, openSnapshot, verifyFiles, snapshot, formatFailure } = require('../scripts/easy-transfer');
const { restoreTest } = require('../scripts/restore-easy-backup');
const { backupServer } = require('../../server/scripts/easy-backup');
const { cloneSchemas, indexMatches } = require('../scripts/provision-clone');
const crypto = require('node:crypto');
const quiet = () => {};
const raw = obj => BSON.serialize(obj);
const key = obj => BSON.serialize({ value: obj }).toString('base64');
const doc = raw => BSON.deserialize(raw, { promoteValues:false, promoteBuffers:false, bsonRegExp:true });
const rec = (id, amount = id) => raw({
  _id: new BSON.ObjectId(id.toString(16).padStart(24, '0')),
  amount: new BSON.Decimal128(`${amount}.25`), date: new Date('2026-10-15T00:00:00Z'),
  phone: String(id).padStart(10,'0'), owner: new BSON.ObjectId((id+1000).toString(16).padStart(24,'0')),
  member: new BSON.ObjectId((id+2000).toString(16).padStart(24,'0')),
  orderNumber: `order-${id}`, key:`key-${id}`,
});
const id = raw => key(doc(raw)._id);
const options = extra => ({mode:'apply',batchSize:2,delayMs:0,maxWrites:null,...extra});
class Cursor {
  constructor(items) { this.items=items; }
  sort() { this.items=[...this.items].sort((a,b)=>id(a).localeCompare(id(b))); return this; }
  async *[Symbol.asyncIterator]() { for(const item of this.items) yield Buffer.from(item); }
  async close() {}
  async toArray() { return this.items; }
}
function fakeIndex(key, options = {}) {
  const name=options.name || Object.entries(key).map(([k,v])=>`${k}_${v}`).join('_');
  const text=Object.entries(key).filter(([,v])=>v==='text');
  const result={name,key:text.length?{_fts:'text',_ftsx:1}:{...key}};
  if (options.unique) result.unique=true;
  if (options.sparse) result.sparse=true;
  if (text.length) { result.weights=Object.fromEntries(text.map(([k])=>[k,1])); result.default_language='english'; result.language_override='language'; }
  return result;
}
function modelIndexes(name) { return [{name:'_id_',key:{_id:1}},...cloneSchemas()[name].map(x=>fakeIndex(x.key,x.options))]; }
class Collection {
  constructor(docs=[], indexes=[{name:'_id_',key:{_id:1}}]) { this.docs=new Map(docs.map(r=>[id(r),Buffer.from(r)])); this.indexes=indexes; this.writes=0; this.indexWrites=0; this.uuid=new BSON.Binary(crypto.randomBytes(16),4); }
  listIndexes() { return new Cursor(this.indexes); }
  async countDocuments() { return this.docs.size; }
  find(query) { const wanted=query._id?new Set(query._id.$in.map(key)):null; return new Cursor([...this.docs].filter(([k])=>!wanted || wanted.has(k)).map(([,v])=>v)); }
  async insertOne(value) {
    const encoded=raw(value); if(this.docs.has(id(encoded))) throw Error('duplicate');
    for (const index of this.indexes.filter(i=>i.unique)) {
      const signature = document => {
        const fields=Object.keys(index.key);
        const values=fields.map(field=>field.split('.').reduce((cur,part)=>cur?.[part],document));
        if (index.sparse && values.every(v=>v===undefined)) return null;
        return raw({values:values.map(v=>v===undefined?null:v)}).toString('hex');
      };
      const valueKey=signature(value);
      if (valueKey!==null && [...this.docs.values()].some(existing=>signature(doc(existing))===valueKey)) throw Error('duplicate unique index');
    }
    this.docs.set(id(encoded),encoded); this.writes++;
  }
  async createIndex(key,options) { this.indexes.push(fakeIndex(key,options)); this.indexWrites++; }
  async createIndexes(indexes) { this.indexes.push(...indexes); }
}
class DB {
  constructor(name, collections) { this.databaseName=name; this.cols=collections; this.creates=0; }
  listCollections(filter = {}) { return new Cursor(Object.keys(this.cols).filter(name=>!filter.name||filter.name===name).map(name=>({name,type:'collection',options:{},info:{uuid:this.cols[name].uuid}}))); }
  collection(name) { if (!this.cols[name]) throw Error('missing collection'); return this.cols[name]; }
  async createCollection(name) { if (this.cols[name]) throw Error('exists'); this.creates++; return this.cols[name]=new Collection(); }
}
class Client {
  constructor(setName, db) { this.setName=setName; this.database=db; }
  db(name) { return name==='admin'?{command:async()=>({setName:this.setName})}:this.database; }
}
const setup = () => {
  const source=new DB('test',{admins:new Collection([rec(6)]),users:new Collection([rec(1),rec(2),rec(3)]),farmers:new Collection([rec(5)]),printsettings:new Collection([rec(4)])});
  const target=new DB('test',{users:new Collection([rec(9)],modelIndexes('users')),farmers:new Collection(),printsettings:new Collection([],modelIndexes('printsettings'))});
  return { source, target, src:new Client('old-cluster',source), dst:new Client('clone-cluster',target) };
};
async function temp(t) { const dir=await fs.mkdtemp(path.join(os.tmpdir(),'easy-transfer-test-')); t.after(()=>fs.rm(dir,{recursive:true,force:true})); return dir; }

test('two distinct clusters with the same default database get full local backups and excluded data stays out',async t=>{
  const root=await temp(t); const {source,target,src,dst}=setup();
  const session=await createSession(src,dst,quiet,root);
  const oldBackup=await openSnapshot(path.join(session,'source'));
  const cloneBackup=await openSnapshot(path.join(session,'target'));
  assert.equal(oldBackup.manifest.entries.find(x=>x.name==='farmers').count,1);
  assert.equal(oldBackup.manifest.entries.find(x=>x.name==='admins').count,1);
  assert.equal(cloneBackup.manifest.entries.find(x=>x.name==='users').count,1);
  await verifyFiles(oldBackup); await verifyFiles(cloneBackup);
  const existing=target.cols.users.docs.get(id(rec(9)));
  const result=await transferSession(session,dst,options(),quiet);
  assert.equal(result.complete,true); assert.equal(result.written,4);
  assert.equal(target.cols.farmers.docs.size,0);
  assert.equal(target.cols.admins,undefined);
  assert.ok(existing.equals(target.cols.users.docs.get(id(rec(9)))));
  assert.equal(source.cols.users.writes,0); assert.equal(source.cols.farmers.writes,0);
  for(const [k,v] of source.cols.users.docs) assert.ok(v.equals(target.cols.users.docs.get(k)));
});

test('empty clone gets every included source collection with clone-model indexes, not excluded collections',async t=>{
  const root=await temp(t); const {source,src}=setup();
  source.cols.appversions=new Collection([rec(20)]);
  source.cols.banners=new Collection([rec(21)]);
  source.cols.sellingentries=new Collection([rec(22)]);
  const target=new DB('test',{}), dst=new Client('clone-cluster',target);
  const session=await createSession(src,dst,quiet,root);
  const result=await transferSession(session,dst,options(),quiet);
  assert.equal(result.complete,true);
  assert.deepEqual(Object.keys(target.cols).sort(),['appversions','banners','printsettings','sellingentries','users'].sort());
  const schemas=cloneSchemas();
  for (const name of Object.keys(target.cols)) {
    for (const expected of schemas[name]) assert.ok(target.cols[name].indexes.some(actual=>indexMatches(expected,actual)),name);
  }
  assert.equal(target.cols.users.docs.size,3);
  assert.equal(target.cols.appversions.docs.size,1);
  assert.equal(target.cols.admins,undefined); assert.equal(target.cols.farmers,undefined);
  assert.ok(target.cols.users.indexes.some(i=>i.key.phone===1 && i.unique));
  assert.ok(target.cols.sellingentries.indexes.some(i=>i.key.owner===1 && i.key.member===1 && i.key.date===1 && i.unique));
  assert.ok(target.cols.banners.indexes.some(i=>i.key._fts==='text' && i.weights.title===1));
  assert.equal(source.cols.users.writes,0);
});

test('all included source model collections can be provisioned from clone schemas',async t=>{
  const root=await temp(t); const schemas=cloneSchemas(); const sourceCols={}; let i=1;
  for(const name of Object.keys(schemas)) sourceCols[name]=new Collection([rec(i++)]);
  sourceCols.admins=new Collection([rec(100)]); sourceCols.farmers=new Collection([rec(101)]);
  const source=new DB('test',sourceCols), target=new DB('test',{});
  const session=await createSession(new Client('old-cluster',source),new Client('clone-cluster',target),quiet,root);
  const result=await transferSession(session,new Client('clone-cluster',target),options(),quiet);
  assert.equal(result.complete,true); assert.equal(result.written,Object.keys(schemas).length);
  assert.deepEqual(Object.keys(target.cols).sort(),Object.keys(schemas).sort());
  for(const [name,wanted] of Object.entries(schemas)) for(const index of wanted) assert.ok(target.cols[name].indexes.some(actual=>indexMatches(index,actual)),name);
});

test('duplicate source values stop on the clone unique index without overwriting existing data',async t=>{
  const root=await temp(t); const {source,src}=setup();
  const second=doc(source.cols.users.docs.get(id(rec(2)))); second.phone=doc(rec(1)).phone;
  source.cols.users.docs.set(key(second._id),raw(second));
  const before=[...source.cols.users.docs.values()].map(x=>x.toString('hex'));
  const target=new DB('test',{}), dst=new Client('clone-cluster',target);
  const session=await createSession(src,dst,quiet,root);
  await assert.rejects(()=>transferSession(session,dst,options(),quiet),/duplicate unique index/);
  assert.equal(target.cols.users.docs.size,1);
  assert.ok(target.cols.users.indexes.some(i=>i.key.phone===1 && i.unique));
  assert.deepEqual([...source.cols.users.docs.values()].map(x=>x.toString('hex')),before);
  assert.equal(source.cols.users.writes,0);
});

test('missing collections are created but pre-existing collections and indexes are not modified',async t=>{
  const root=await temp(t); const {source,target,src,dst}=setup();
  source.cols.appversions=new Collection([rec(20)]);
  const old=target.cols.users.docs.get(id(rec(9))).toString('hex');
  const indexes=JSON.stringify(target.cols.users.indexes);
  const session=await createSession(src,dst,quiet,root);
  const result=await transferSession(session,dst,options(),quiet);
  assert.equal(result.complete,true); assert.equal(target.creates,1);
  assert.equal(target.cols.users.docs.get(id(rec(9))).toString('hex'),old);
  assert.equal(JSON.stringify(target.cols.users.indexes),indexes);
  assert.equal(target.cols.users.indexWrites,0); assert.equal(target.cols.printsettings.indexWrites,0);
});

test('clone admin accounts stay untouched even if their IDs conflict with source admin accounts',async t=>{
  const root=await temp(t); const {source,target,src,dst}=setup();
  target.cols.admins=new Collection([rec(6,999),rec(7)]);
  const before=[...target.cols.admins.docs.values()].map(v=>v.toString('hex'));
  const session=await createSession(src,dst,quiet,root);
  const result=await transferSession(session,dst,options(),quiet);
  assert.equal(result.complete,true);
  assert.deepEqual([...target.cols.admins.docs.values()].map(v=>v.toString('hex')),before);
  assert.equal(target.cols.admins.writes,0); assert.equal(source.cols.admins.writes,0);
});

test('resume reuses the original immutable backup even when source changes later',async t=>{
  const root=await temp(t); const {source,target,src,dst}=setup();
  const session=await createSession(src,dst,quiet,root);
  const partial=await transferSession(session,dst,options({maxWrites:2}),quiet);
  assert.equal(partial.complete,false); assert.equal(partial.written,2);
  source.cols.users.docs.set(id(rec(20)),rec(20));
  const done=await transferSession(session,dst,options(),quiet);
  assert.equal(done.complete,true); assert.equal(done.written,2);
  assert.equal(target.cols.users.docs.has(id(rec(20))),false);
});

test('resume after partial inserts reuses provisioned collections without rebuilding indexes',async t=>{
  const root=await temp(t); const {src}=setup(); const target=new DB('test',{}), dst=new Client('clone-cluster',target);
  const session=await createSession(src,dst,quiet,root);
  const first=await transferSession(session,dst,options({maxWrites:2}),quiet);
  assert.equal(first.complete,false);
  const creates=target.creates, indexWrites=Object.values(target.cols).reduce((n,c)=>n+c.indexWrites,0);
  const done=await transferSession(session,dst,options(),quiet);
  assert.equal(done.complete,true); assert.equal(target.creates,creates);
  assert.equal(Object.values(target.cols).reduce((n,c)=>n+c.indexWrites,0),indexWrites);
  assert.equal(target.cols.users.docs.size,3); assert.equal(target.cols.printsettings.docs.size,1);
});

test('excluded clone data and identical cluster identities stop without writes',async t=>{
  const root=await temp(t); const {source,target,src,dst}=setup();
  target.cols.farmers.docs.set(id(rec(7)),rec(7));
  await assert.rejects(()=>createSession(src,dst,quiet,root),/already has Collection/);
  assert.equal(target.cols.farmers.writes,0); assert.equal(target.cols.farmers.docs.size,1);
  target.cols.farmers.docs.clear(); dst.setName=src.setName;
  await assert.rejects(()=>createSession(src,dst,quiet,root),/same deployment/);
  assert.equal(source.cols.users.writes,0); assert.equal(target.cols.users.writes,0);
});

test('index-build interruption resumes only on its own empty collection',async t=>{
  const root=await temp(t); const {source,src}=setup();
  const target=new DB('test',{}), dst=new Client('clone-cluster',target);
  const create=target.createCollection.bind(target); let fail=true;
  target.createCollection=async (name,options)=>{
    const col=await create(name,options); const build=col.createIndex.bind(col);
    col.createIndex=async (...args)=>{ if(fail){fail=false;throw Error('simulated index failure');} return build(...args); };
    return col;
  };
  const session=await createSession(src,dst,quiet,root);
  await assert.rejects(()=>transferSession(session,dst,options(),quiet),/simulated index failure/);
  assert.equal(target.cols.printsettings.docs.size,0); assert.equal(target.cols.printsettings.writes,0);
  const state=JSON.parse(await fs.readFile(path.join(session,'provisioning.json'),'utf8'));
  assert.equal(state.entries.printsettings.phase,'created');
  const result=await transferSession(session,dst,options(),quiet);
  assert.equal(result.complete,true); assert.equal(target.cols.users.docs.size,source.cols.users.docs.size);
  assert.equal(target.creates,2);
});

test('an ambiguous create or changed collection identity stops without modifying it',async t=>{
  for (const scenario of ['uncertain','identity','external-record']) {
    const root=await temp(t); const {src}=setup();
    const target=new DB('test',{}), dst=new Client('clone-cluster',target);
    const create=target.createCollection.bind(target);
    target.createCollection=async (name,options)=>{
      const col=await create(name,options);
      if(scenario==='uncertain') throw Error('lost create acknowledgement');
      col.createIndex=async()=>{ throw Error('interrupted before index'); };
      return col;
    };
    const session=await createSession(src,dst,quiet,root);
    await assert.rejects(()=>transferSession(session,dst,options(),quiet));
    const c=target.cols.printsettings;
    if(scenario==='identity') c.uuid=new BSON.Binary(crypto.randomBytes(16),4);
    if(scenario==='external-record') c.docs.set(id(rec(44)),rec(44));
    await assert.rejects(()=>transferSession(session,dst,options(),quiet),/Cannot prove|changed identity|no longer empty/);
    assert.equal(c.indexWrites,0); assert.equal(c.writes,0);
  }
});

test('preflight conflicts and bad existing indexes stop before creating any missing collection',async t=>{
  for (const scenario of ['index','conflict','unknown']) {
    const root=await temp(t); const {source,target,src,dst}=setup();
    source.cols.appversions=new Collection([rec(20)]);
    if(scenario==='index') target.cols.users.indexes=[{name:'_id_',key:{_id:1}}];
    if(scenario==='conflict') target.cols.users.docs.set(id(rec(1)),rec(1,999));
    if(scenario==='unknown') source.cols.unexpected=new Collection([rec(30)]);
    const before=[...target.cols.users.docs.values()].map(v=>v.toString('hex'));
    const session=await createSession(src,dst,quiet,root);
    await assert.rejects(()=>transferSession(session,dst,options(),quiet),/indexes missing|Conflicting|unknown namespace/);
    assert.equal(target.creates,0); assert.equal(target.cols.appversions,undefined);
    assert.deepEqual([...target.cols.users.docs.values()].map(v=>v.toString('hex')),before);
    assert.equal(target.cols.users.indexWrites,0);
  }
});

test('audit mode cannot create missing clone collections',async t=>{
  const root=await temp(t); const {source,src}=setup();
  source.cols.appversions=new Collection([rec(20)]);
  const target=new DB('test',{}), dst=new Client('clone-cluster',target);
  const session=await createSession(src,dst,quiet,root);
  await assert.rejects(()=>transferSession(session,dst,options({mode:'audit'}),quiet),/Target collection missing/);
  assert.equal(target.creates,0);
});

test('modified backup data or a different clone prevents copying',async t=>{
  const root=await temp(t); const {target,src,dst}=setup(); const session=await createSession(src,dst,quiet,root);
  dst.setName='some-other-cluster';
  await assert.rejects(()=>transferSession(session,dst,options(),quiet),/does not match/);
  dst.setName='clone-cluster';
  const manifest=(await openSnapshot(path.join(session,'source'))).manifest;
  const file=path.join(session,'source',manifest.entries.find(x=>x.count>0).file);
  await fs.appendFile(file,Buffer.from([1]));
  await assert.rejects(()=>transferSession(session,dst,options(),quiet),/Truncated|checksum|Invalid/);
  assert.equal(target.cols.users.writes,0);
});

test('pre-existing conflicts and TTL indexes stop rather than overwrite',async t=>{
  const root=await temp(t); const {target,src,dst}=setup();
  target.cols.users.docs.set(id(rec(1)),rec(1,123));
  const session=await createSession(src,dst,quiet,root);
  await assert.rejects(()=>transferSession(session,dst,options(),quiet),/Conflicting/);
  assert.equal(target.cols.users.writes,0); assert.ok(target.cols.users.docs.get(id(rec(1))).equals(rec(1,123)));
  const ttl=new DB('db',{users:new Collection([rec(1)],[{name:'ttl',expireAfterSeconds:10}])});
  await assert.rejects(()=>snapshot(ttl,path.join(root,'ttl'),'source',quiet),/TTL/);
});

test('server-only backup needs no clone and restores only to a separate deployment',async t=>{
  const root=await temp(t); const {source,src}=setup();
  const session=await backupServer(src,quiet,root);
  const manifest=JSON.parse(await fs.readFile(path.join(session,'session.json'),'utf8'));
  assert.equal(manifest.format,'milkey-easy-backup-v1');
  assert.equal(manifest.sourceDatabase,'test');
  assert.equal(Object.hasOwn(manifest,'targetSet'),false);
  assert.deepEqual((await fs.readdir(session)).sort(),['session.json','source']);
  const backup=await openSnapshot(path.join(session,'source')); await verifyFiles(backup);
  assert.equal(backup.manifest.entries.find(x=>x.name==='farmers').count,1);
  await assert.rejects(()=>restoreTest(session,'source',src,quiet),/separate replica-set/);
  const restoredDb=new DB('restore',{}), restored=new Client('test-cluster',restoredDb);
  await assert.rejects(()=>restoreTest(session,'target',restored,quiet),/no target backup/);
  await restoreTest(session,'source',restored,quiet);
  for (const name of Object.keys(source.cols)) {
    for (const [k,v] of source.cols[name].docs) assert.ok(v.equals(restoredDb.cols[name].docs.get(k)));
    assert.equal(source.cols[name].writes,0);
  }
});

test('backups can be restored and compared on a third empty deployment, never old or clone',async t=>{
  const root=await temp(t); const {source,target,src,dst}=setup();
  const session=await createSession(src,dst,quiet,root);
  await assert.rejects(()=>restoreTest(session,'source',src,quiet),/separate replica-set/);
  await assert.rejects(()=>restoreTest(session,'target',dst,quiet),/separate replica-set/);
  const isolatedDb=new DB('restoretest',{}), isolated=new Client('isolated-cluster',isolatedDb);
  await restoreTest(session,'source',isolated,quiet);
  for (const name of Object.keys(source.cols)) {
    assert.equal(isolatedDb.cols[name].docs.size,source.cols[name].docs.size);
    for(const [k,v] of source.cols[name].docs) assert.ok(v.equals(isolatedDb.cols[name].docs.get(k)));
  }
  await assert.rejects(()=>restoreTest(session,'target',isolated,quiet),/not completely empty/);
  assert.equal(target.cols.users.writes,0); assert.equal(source.cols.users.writes,0);
});

test('backup comparison reports missing, differing BSON and live count without exposing records',async t=>{
  for (const scenario of ['missing','different','added']) {
    const root=await temp(t), {source}=setup();
    const col=source.cols.users, find=col.find.bind(col); let changed=false;
    col.find=(query,opts)=>{
      if(query._id && !changed) {
        changed=true;
        if(scenario==='missing') col.docs.delete(id(rec(1)));
        if(scenario==='different') col.docs.set(id(rec(1)),rec(1,987654));
        if(scenario==='added') col.docs.set(id(rec(99)),rec(99));
      }
      return find(query,opts);
    };
    await assert.rejects(()=>snapshot(source,path.join(root,scenario),'source',quiet),error=>{
      assert.match(error.message,/Backup comparison failed for source\/users/);
      assert.match(error.message,/backup=3, scanned=3/);
      assert.match(error.message,scenario==='missing'?/live=2, exact=2, missing-in-live=1, different-BSON=0/:scenario==='different'?/live=3, exact=2, missing-in-live=0, different-BSON=1/:/live=4, exact=3, missing-in-live=0, different-BSON=0/);
      assert.match(error.message,/do not prove the cause/);
      assert.doesNotMatch(error.message,/987654|000000000000000000000001/);
      return true;
    });
    assert.equal(col.writes,0);
  }
});

test('backup reports the collection and counts when data changes during file creation',async t=>{
  const root=await temp(t), {source}=setup(), col=source.cols.users, find=col.find.bind(col);
  col.find=(query,opts)=>{const cursor=find(query,opts);col.docs.set(id(rec(99)),rec(99));return cursor;};
  await assert.rejects(()=>snapshot(source,path.join(root,'count'),'source',quiet),/users: count 3 -> 4|users, before=3, saved=4/);
});

test('safe operational errors show allowlisted codes and phase but never raw message or customer data',()=>{
  for(const [code,expected] of [['ENOENT',/required local file/],['ENOSPC',/disk is full/],[11000,/duplicate key/],[13,/permissions/],[121,/validation/],['secret-code',/exact cause is unknown/]]) {
    const e=new Error('mongodb+srv://user:SECRET@host/customer-record'); e.code=code;
    const message=formatFailure(e,'backup creation or comparison');
    assert.match(message,expected); assert.match(message,/backup creation or comparison/);
    assert.doesNotMatch(message,/SECRET|customer-record|mongodb\+srv|secret-code/);
  }
  const e=new Error('secret'); e.name='MongoServerSelectionError';
  assert.match(formatFailure(e,'clone connection'),/connection or network selection failed/);
  assert.doesNotMatch(formatFailure(e,'clone connection'),/secret/);
});

test('snapshot creation rejects a changed source while backing up',async t=>{
  const root=await temp(t); const {source}=setup();
  const col=source.cols.users; const original=col.find.bind(col); let calls=0;
  col.find=(q,o)=>{const result=original(q,o); if(++calls===1) col.docs.set(id(rec(99)),rec(99)); return result;};
  await assert.rejects(()=>snapshot(source,path.join(root,'changed'),'source',quiet),/changed/);
  await assert.rejects(()=>fs.access(path.join(root,'changed','manifest.json')));
});
