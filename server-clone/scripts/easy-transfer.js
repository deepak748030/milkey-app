'use strict';

// Two-URI workflow. Creates missing clone collections/indexes and inserts
// documents only on the clone. Never updates/deletes existing records.
// This is NOT an online-consistent backup: the operator must stop all writers.
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const readline = require('node:readline');
const { MongoClient, BSON } = require('./mongoose-loader').mongo;
const { runMigration, scanCollection, EXCLUDED, SafeStop } = require('./sync-from-server');

const ROOT = path.resolve(__dirname, '../../backups');
const READ = { raw: true, readConcern: { level: 'majority' }, batchSize: 100 };
const OPTIONS = { mode: 'apply', batchSize: 100, delayMs: 250, maxWrites: null };
const MAX_BSON = 16 * 1024 * 1024;
const stop = message => { throw new SafeStop(message); };
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const metadata = value => BSON.EJSON.stringify(value, { relaxed: false });

// Report only collection names and counts, never records, credentials or IDs.
function inventoryDifference(before, after) {
  const old = new Map(before.map(item => [item.name, item]));
  const current = new Map(after.map(item => [item.name, item]));
  const differences = [];
  for (const name of new Set([...old.keys(), ...current.keys()])) {
    const a = old.get(name), b = current.get(name);
    if (!a) differences.push(`${name}: collection appeared`);
    else if (!b) differences.push(`${name}: collection disappeared`);
    else {
      if (a.count !== b.count) differences.push(`${name}: count ${a.count} -> ${b.count}`);
      if (a.options !== b.options) differences.push(`${name}: collection options differ`);
      if (a.indexes !== b.indexes) differences.push(`${name}: index metadata differs`);
    }
  }
  return differences.join('; ');
}

function comparisonFailure(label, name, expected, result, liveCount) {
  const counts = `backup=${expected}, scanned=${result.count}, live=${liveCount}, exact=${result.matched}, missing-in-live=${result.missing}, different-BSON=${result.conflicts}`;
  return `Backup comparison failed for ${label}/${name}: ${counts}. ` +
    'Missing means a backed-up ID was not found during comparison; different-BSON means the same ID had different bytes. ' +
    'A live count difference can include additions or deletions; matching counts do not rule out changes. ' +
    'These observations do not prove the cause: concurrent writes, field order/BSON differences or other changes may be involved. ' +
    'Keep writers stopped and investigate; this backup session is incomplete.';
}

async function inventory(db) {
  const info = await db.listCollections({}, { nameOnly: false }).toArray();
  const result = [];
  for (const c of info.filter(c => !c.name.startsWith('system.')).sort((a, b) => a.name.localeCompare(b.name))) {
    if ((c.type && c.type !== 'collection') || c.options?.capped || c.options?.timeseries) stop('View, capped or time-series collection found; review it before continuing.');
    const col = db.collection(c.name);
    const indexes = await col.listIndexes().toArray();
    if (indexes.some(i => i.expireAfterSeconds !== undefined)) stop(`TTL index found in ${c.name}; automatic deletion must not run during backup.`);
    const count = await col.countDocuments({}, { readConcern: { level: 'majority' } });
    result.push({ name: c.name, options: metadata(c.options || {}), indexes: metadata(indexes), count });
  }
  return result;
}

async function writeAll(handle, data) {
  let offset = 0;
  while (offset < data.length) {
    const { bytesWritten } = await handle.write(data, offset, data.length - offset, null);
    if (!bytesWritten) stop('Could not write backup file.');
    offset += bytesWritten;
  }
}

async function snapshot(db, directory, label, log = console.log) {
  const before = await inventory(db);
  if (label === 'source' && !before.length) stop('Source database has no application collections. Check the URI.');
  await fsp.mkdir(directory, { mode: 0o700 });
  const entries = [];
  for (let i = 0; i < before.length; i++) {
    const entry = before[i], filename = `${i.toString().padStart(6, '0')}.bson`;
    const file = await fsp.open(path.join(directory, filename), 'wx', 0o600);
    const hash = crypto.createHash('sha256');
    const cursor = db.collection(entry.name).find({}, READ);
    let count = 0;
    try {
      for await (const raw of cursor) {
        if (!Buffer.isBuffer(raw) || raw.length < 5 || raw.length > MAX_BSON || raw.readInt32LE(0) !== raw.length) stop('Invalid raw BSON returned by database.');
        await writeAll(file, raw); hash.update(raw); count++;
        if (count % 5000 === 0) log(`${label}: ${entry.name} — ${count} records saved so far`);
      }
      await file.sync();
    } finally { await cursor.close(); await file.close(); }
    if (count !== entry.count) stop(`A collection changed while the backup was being made: ${label}/${entry.name}, before=${entry.count}, saved=${count}. This backup session is incomplete.`);
    entries.push({ ...entry, file: filename, sha256: hash.digest('hex') });
    log(`${label}: ${entry.name} — ${count} records saved`);
  }
  const after = await inventory(db);
  if (JSON.stringify(before) !== JSON.stringify(after)) stop(`Database metadata or counts changed during ${label} backup: ${inventoryDifference(before, after) || 'inventory ordering differs'}. This backup session is incomplete.`);
  const manifest = { format: 'milkey-raw-bson-v1', database: db.databaseName, createdAt: new Date().toISOString(), entries };
  await fsp.writeFile(path.join(directory, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
  const fileDb = await openSnapshot(directory);
  // Compare each backed-up document against the live, still-quiescent database.
  for (const entry of entries) {
    log(`${label}: ${entry.name} backup ki jaanch shuru.`);
    const result = await scanCollection(fileDb.collection(entry.name), db.collection(entry.name), { batchSize: 100, delayMs: 0 }, null, log);
    const count = await db.collection(entry.name).countDocuments({}, { readConcern: { level: 'majority' } });
    if (result.count !== entry.count || count !== entry.count || result.missing || result.conflicts) stop(comparisonFailure(label, entry.name, entry.count, result, count));
  }
  const afterComparison = await inventory(db);
  if (JSON.stringify(before) !== JSON.stringify(afterComparison)) stop(`Database metadata or counts changed during ${label} backup comparison: ${inventoryDifference(before, afterComparison) || 'inventory ordering differs'}. This backup session is incomplete.`);
  log(`${label}: all backed-up records compared exactly. A separate restore test is still required.`);
  return fileDb;
}

async function* readDocuments(file, expected) {
  const handle = await fsp.open(file, 'r');
  let offset = 0, count = 0;
  const hash = crypto.createHash('sha256');
  try {
    const header = Buffer.alloc(4);
    while (true) {
      const first = await handle.read(header, 0, 4, offset);
      if (first.bytesRead === 0) break;
      if (first.bytesRead !== 4) stop('Truncated backup BSON header.');
      const size = header.readInt32LE(0);
      if (size < 5 || size > MAX_BSON) stop('Invalid backup BSON length.');
      const raw = Buffer.alloc(size); header.copy(raw);
      let at = 4;
      while (at < size) {
        const result = await handle.read(raw, at, size - at, offset + at);
        if (!result.bytesRead) stop('Truncated backup BSON document.');
        at += result.bytesRead;
      }
      if (raw[size - 1] !== 0) stop('Invalid backup BSON document.');
      hash.update(raw); offset += size; count++;
      yield raw;
    }
    if (count !== expected.count || hash.digest('hex') !== expected.sha256) stop('Backup checksum or record count does not match.');
  } finally { await handle.close(); }
}

class FileCursor {
  constructor(file, entry) { this.file = file; this.entry = entry; }
  sort() { return this; } // File order is immutable and deterministic across passes.
  [Symbol.asyncIterator]() { return readDocuments(this.file, this.entry); }
  async close() {}
}

async function openSnapshot(directory) {
  const manifest = JSON.parse(await fsp.readFile(path.join(directory, 'manifest.json'), 'utf8'));
  if (manifest.format !== 'milkey-raw-bson-v1' || !Array.isArray(manifest.entries)) stop('Incomplete or incompatible backup.');
  const entries = new Map();
  for (const e of manifest.entries) {
    if (typeof e.name !== 'string' || entries.has(e.name) || !/^\d{6}\.bson$/.test(e.file) || !Number.isSafeInteger(e.count) || e.count < 0 || !/^[a-f0-9]{64}$/.test(e.sha256)) stop('Invalid backup manifest.');
    entries.set(e.name, e);
  }
  return {
    databaseName: manifest.database,
    listCollections() { return { toArray: async () => [...entries.values()].map(e => ({ name: e.name, type: 'collection', options: BSON.EJSON.parse(e.options) })) }; },
    collection(name) {
      const e = entries.get(name);
      if (!e) stop('Snapshot collection missing.');
      return {
        find() { return new FileCursor(path.join(directory, e.file), e); },
        listIndexes() { return { toArray: async () => BSON.EJSON.parse(e.indexes) }; },
      };
    },
    manifest,
  };
}

async function verifyFiles(fileDb) {
  for (const e of fileDb.manifest.entries) {
    const cursor = fileDb.collection(e.name).find();
    for await (const ignored of cursor) { /* stream and verify every byte */ }
  }
}

function endpoint(client) {
  const host = client.options.srvHost || client.options.hosts?.map(item => item.toString()).join(', ');
  return host || '(host unavailable)';
}

async function identity(client) {
  const hello = await client.db('admin').command({ hello: 1 });
  if (!hello.setName || typeof hello.setName !== 'string') stop('Cannot safely distinguish these deployments. Replica-set identity is required.');
  return hello.setName;
}

async function createSession(sourceClient, targetClient, log = console.log, root = ROOT) {
  const source = sourceClient.db(), target = targetClient.db();
  const sourceSet = await identity(sourceClient), targetSet = await identity(targetClient);
  if (sourceSet === targetSet) stop('Source and clone appear to be the same deployment; no database writes issued.');
  // Do not touch target if excluded Collection data is already present.
  for (const item of await target.listCollections({}, { nameOnly: false }).toArray()) {
    if (EXCLUDED.has(item.name.toLowerCase())) {
      if ((item.type && item.type !== 'collection') || await target.collection(item.name).countDocuments() !== 0) stop(`Clone already has Collection data in ${item.name}; nothing was deleted.`);
    }
  }
  log(`URI database selection: old server=${source.databaseName}; clone=${target.databaseName}. A URI without a database uses MongoDB's default 'test'.`);
  await fsp.mkdir(root, { recursive: true, mode: 0o700 });
  const dir = await fsp.mkdtemp(path.join(root, 'easy-transfer-'));
  await fsp.chmod(dir, 0o700);
  log(`Backup folder: ${dir}`);
  await snapshot(source, path.join(dir, 'source'), 'source', log);
  await snapshot(target, path.join(dir, 'target'), 'clone', log);
  const sourceManifest = await fsp.readFile(path.join(dir, 'source', 'manifest.json'));
  const targetManifest = await fsp.readFile(path.join(dir, 'target', 'manifest.json'));
  const session = { format: 'milkey-easy-session-v1', sourceSet, targetSet, sourceDatabase: source.databaseName, targetDatabase: target.databaseName, sourceManifestHash: digest(sourceManifest), targetManifestHash: digest(targetManifest) };
  await fsp.writeFile(path.join(dir, 'session.json'), JSON.stringify(session, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
  return dir;
}

async function transferSession(directory, targetClient, options = OPTIONS, log = console.log) {
  const session = JSON.parse(await fsp.readFile(path.join(directory, 'session.json'), 'utf8'));
  if (session.format !== 'milkey-easy-session-v1') stop('Incomplete backup session; cannot resume.');
  const targetSet = await identity(targetClient);
  if (targetSet !== session.targetSet || targetSet === session.sourceSet || targetClient.db().databaseName !== session.targetDatabase) stop('Clone URI does not match the backed-up target.');
  for (const [name, expected] of [['source', session.sourceManifestHash], ['target', session.targetManifestHash]]) {
    if (digest(await fsp.readFile(path.join(directory, name, 'manifest.json'))) !== expected) stop(`${name} manifest changed; cannot continue.`);
  }
  const source = await openSnapshot(path.join(directory, 'source'));
  const originalTarget = await openSnapshot(path.join(directory, 'target'));
  await verifyFiles(source); await verifyFiles(originalTarget);
  // Provision only after the verified snapshot and target identity checks.
  // Audit/verify modes remain strictly read-only.
  if (options.mode === 'apply') {
    const { provisionClone } = require('./provision-clone');
    await provisionClone(source, targetClient.db(), session, directory, options, log);
  }
  // Only inserts, with preflight conflict detection, then exact record verification.
  return runMigration(source, targetClient.db(), options, log);
}

// Driver and filesystem error messages may contain URIs, document values or
// paths. Only print fixed explanations and allowlisted codes, never err.message.
function formatFailure(err, phase) {
  if (err instanceof SafeStop) return `STOP: ${err.message}`;
  const fileCodes = {
    ENOENT: 'A required local file or folder was not found. Check the backup folder and its session/manifest files.',
    EACCES: 'Access to a local file or folder was denied. Check permissions.',
    EPERM: 'A local filesystem operation was not permitted. Check permissions or file locks.',
    ENOSPC: 'The local disk is full. Free space without deleting the backups.',
    EEXIST: 'A local file or folder already exists; the script will not overwrite it.',
    EMFILE: 'The process has too many open files.',
    EIO: 'A local input/output error occurred. Check the disk.',
    MODULE_NOT_FOUND: 'A required Node.js module was not found. Check the server-clone dependency installation.',
  };
  const mongoCodes = {
    13: 'MongoDB denied the operation. Check the database user permissions.',
    18: 'MongoDB authentication failed. Check the URI and database user.',
    26: 'A MongoDB namespace was not found; check whether the collection changed.',
    48: 'A MongoDB collection already exists; concurrent creation or an earlier attempt may be involved.',
    50: 'A MongoDB operation exceeded its time limit.',
    85: 'MongoDB reported an index options conflict; existing indexes were not changed.',
    86: 'MongoDB reported an index key/name conflict; existing indexes were not changed.',
    91: 'MongoDB reported a shutdown or interruption.',
    121: 'MongoDB rejected a document due to collection validation.',
    11000: 'MongoDB reported a duplicate key; an existing unique index may conflict with a record.',
  };
  let detail;
  if (typeof err?.code === 'string' && Object.hasOwn(fileCodes, err.code)) detail = `${err.code}: ${fileCodes[err.code]}`;
  else if (Number.isSafeInteger(err?.code)) detail = `Error code ${err.code}: ${mongoCodes[err.code] || 'No safe explanation is available for this code.'}`;
  else if (['MongoServerSelectionError', 'MongoNetworkError', 'MongoNetworkTimeoutError'].includes(err?.name)) detail = `${err.name}: Database connection or network selection failed. Check connectivity and deployment status; the exact cause is unknown.`;
  else detail = 'The exact cause is unknown; the raw error is hidden because it may contain credentials or customer data.';
  return `STOP: Operation failed during ${phase}. ${detail} ` +
    'Do not delete or alter backup files. If clone preparation or transfer had started, partial collections, indexes or inserts may exist; inspect before retrying.';
}

function ask(rl, question, secret = false) {
  return new Promise(resolve => {
    process.stdout.write(question);
    const original = rl._writeToOutput;
    if (secret) rl._writeToOutput = () => {};
    rl.question('', answer => {
      rl._writeToOutput = original;
      if (secret) process.stdout.write('\n');
      resolve(answer.trim());
    });
  });
}
async function yes(rl, question) { if ((await ask(rl, `${question} (yes/no): `)).toLowerCase() !== 'yes') stop('Stopped by operator; no further database writes.'); }

async function main() {
  if (process.argv.length !== 2) stop('Run without options: node scripts/easy-transfer.js');
  if (!process.stdin.isTTY || !process.stdout.isTTY) stop('Run this command in an interactive terminal.');
  process.umask(0o077);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true, historySize: 0 });
  const clients = [];
  let phase = 'prompting';
  try {
    console.log('1 = Naya backup aur transfer    2 = Purane backup se resume');
    const mode = await ask(rl, '1 ya 2 likhein: ');
    if (mode !== '1' && mode !== '2') stop('1 ya 2 chunen.');
    const settings = { serverSelectionTimeoutMS: 15000, readPreference: 'primary', readConcern: { level: 'majority' } };
    let dir, source;
    if (mode === '1') {
      await yes(rl, 'Old server aur clone par sabhi writes, jobs aur triggers backup ke dauran band rahenge?');
      const sourceUri = await ask(rl, 'OLD server ka URI paste karke Enter dabayein (chhupa rahega): ', true);
      source = new MongoClient(sourceUri, settings); clients.push(source);
    } else dir = path.resolve(await ask(rl, 'Pehle dikhaya backup folder ka path paste karein: '));
    const targetUri = await ask(rl, 'CLONE ka URI paste karke Enter dabayein (chhupa rahega): ', true);
    const target = new MongoClient(targetUri, settings); clients.push(target);
    phase = 'old server connection';
    if (source) await source.connect();
    phase = 'clone connection';
    await target.connect();
    if (mode === '1') {
      phase = 'old server inventory';
      console.log(`Old server: ${endpoint(source)} / database ${source.db().databaseName}`);
      console.log(`Clone: ${endpoint(target)} / database ${target.db().databaseName}`);
      console.log("URI mein database na ho to default 'test' hota hai. Dhyan se jaanch lein ki ye app ke sahi databases hain.");
      const sourceInfo = await inventory(source.db());
      if (!sourceInfo.length) stop('Source database has no application collections. Check the URI.');
      for (const c of sourceInfo) console.log(`Old server: ${c.name} — ${c.count} records`);
      await yes(rl, 'Old server, clone aur dikhaya database data sahi hai?');
      phase = 'backup creation or comparison';
      dir = await createSession(source, target);
    } else console.log(`Clone: ${endpoint(target)} / database ${target.db().databaseName}`);
    console.log(`Backup folder: ${dir}`);
    console.log('Backup ke records compare hue hain, par alag database par restore test NAHI hua.');
    await yes(rl, 'Clone ki writes band hain aur DONO databases ke alag restore-tested backups maujood hain?');
    phase = 'backup verification, clone preparation or transfer';
    const result = await transferSession(dir, target);
    if (!result.complete) { console.log('Incomplete. Choose option 2 later and use the same backup folder.'); process.exitCode = 2; }
    else console.log('Transfer and exact-record verification completed. Check the app before allowing clone writes.');
  } catch (err) {
    console.error(formatFailure(err, phase));
    process.exitCode = 1;
  } finally { rl.close(); await Promise.allSettled(clients.map(client => client.close())); }
}
if (require.main === module) main().catch(err => {
  console.error(formatFailure(err, 'startup or cleanup'));
  process.exitCode = 1;
});
module.exports = { inventory, snapshot, readDocuments, openSnapshot, verifyFiles, identity, endpoint, ask, createSession, transferSession, formatFailure };
