'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { parseArgs, inspectDatabase, runBackup, fileHash } = require('../scripts/backup');

const URI='mongodb://username:secret-password@example.invalid/?authSource=admin';
const env={SOURCE_MONGODB_URI:URI,SOURCE_DATABASE:'milkey'};
const quiet=()=>{};
const options=(out, extra={})=>({uri:URI,database:'milkey',output:out,dryRun:false,...extra});
function fakeDb({ttl=false,view=false,empty=false,changing=false}={}) {
  let passes=0;
  return {
    listCollections() { passes++; return {toArray:async()=>empty?[]:[{name:'users',type:view?'view':'collection',options:{}}]}; },
    collection(name) { assert.equal(name,'users'); return {
      listIndexes:()=>({toArray:async()=>ttl?[{name:'ttl',expireAfterSeconds:60}]:[{name:'_id_',key:{_id:1}}]}),
      countDocuments:async()=>changing && passes>1?2:1,
    }; },
  };
}
async function temp(t) { const dir=await fs.mkdtemp(path.join(os.tmpdir(),'backup-test-')); t.after(()=>fs.rm(dir,{recursive:true,force:true})); return dir; }

test('requires explicit DB, URI and write-freeze assertion; rejects legacy unsafe options',()=>{
  assert.throws(()=>parseArgs([],env),/Stop all source writes/);
  assert.throws(()=>parseArgs(['--confirm-writes-stopped'],{...env,SOURCE_DATABASE:'admin'}),/database name/);
  assert.throws(()=>parseArgs(['--confirm-writes-stopped'],{SOURCE_DATABASE:'milkey'}),/URI/);
  for(const flag of ['--all','--uri','--drop']) assert.throws(()=>parseArgs(['--confirm-writes-stopped',flag],env),/Unknown/);
  assert.equal(parseArgs(['--dry-run','--confirm-writes-stopped'],env).dryRun,true);
});

test('rejects TTL, views and empty database before backup',async()=>{
  await assert.rejects(()=>inspectDatabase(fakeDb({ttl:true})),/TTL/);
  await assert.rejects(()=>inspectDatabase(fakeDb({view:true})),/view/);
  await assert.rejects(()=>inspectDatabase(fakeDb({empty:true})),/No application/);
});

test('dry run does not create files or invoke mongodump',async t=>{
  const dir=await temp(t); let called=false;
  const result=await runBackup(fakeDb(),options(dir,{dryRun:true}),async()=>{called=true;},quiet);
  assert.equal(result.dryRun,true); assert.equal(called,false); assert.deepEqual(await fs.readdir(dir),[]);
});

test('archive creation hides URI from arguments, cleans credential file and records SHA-256',async t=>{
  const dir=await temp(t); let configPath;
  const result=await runBackup(fakeDb(),options(dir),async args=>{
    assert.ok(args.every(arg=>!arg.includes('secret-password')));
    assert.ok(args.includes('--db=milkey')); assert.ok(args.includes('--numParallelCollections=1'));
    configPath=args.find(arg=>arg.startsWith('--config=')).slice(9);
    assert.ok((await fs.readFile(configPath,'utf8')).includes('secret-password'));
    const file=args.find(arg=>arg.startsWith('--archive=')).slice(10);
    await fs.writeFile(file,'fake mongodump archive');
  },quiet);
  await assert.rejects(()=>fs.access(configPath));
  assert.equal(await fileHash(result.archive),result.manifest.sha256);
  assert.equal(result.manifest.status,'created-not-restore-verified');
  assert.ok(!(await fs.readFile(path.join(result.dir,'MANIFEST.json'),'utf8')).includes('secret-password'));
  assert.deepEqual((await fs.readdir(result.dir)).sort(),['MANIFEST.json','backup.archive.gz']);
});

test('failed dumps and source changes leave no completed manifest and remove credentials',async t=>{
  for (const changing of [false,true]) {
    const dir=await temp(t); let configPath;
    await assert.rejects(()=>runBackup(fakeDb({changing}),options(dir),async args=>{
      configPath=args.find(arg=>arg.startsWith('--config=')).slice(9);
      await fs.writeFile(args.find(arg=>arg.startsWith('--archive=')).slice(10),'partial data');
      if(!changing) throw Error('dump failed');
    },quiet));
    await assert.rejects(()=>fs.access(configPath));
    const [child]=await fs.readdir(dir);
    const files=await fs.readdir(path.join(dir,child));
    assert.ok(files.includes('INCOMPLETE.archive.gz'));
    assert.ok(!files.includes('MANIFEST.json')); assert.ok(!files.includes('backup.archive.gz'));
  }
});
