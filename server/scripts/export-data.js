'use strict';

// Read-only, one-database export. The operator must keep every writer stopped.
// JSON is canonical Extended JSON; CSV is a convenience representation, not a backup.
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const readline = require('node:readline');
const { MongoClient, BSON } = require('mongoose').mongo;

const ROOT = path.resolve(__dirname, '../backups');
const READ = { raw: true, batchSize: 100, readConcern: { level: 'majority' } };
const MAX_BSON = 16 * 1024 * 1024;
class Stop extends Error {}
function stop(message) { throw new Stop(message); }
const hash = data => crypto.createHash('sha256').update(data).digest('hex');

function fileStem(name) {
  // A readable prefix plus a hash makes case-only and unsafe names distinct on Windows too.
  const safe = name.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60) || 'collection';
  return `${safe}-${hash(Buffer.from(name, 'utf8')).slice(0, 20)}`;
}
function decode(raw) {
  if (!Buffer.isBuffer(raw) || raw.length < 5 || raw.length > MAX_BSON || raw.readInt32LE(0) !== raw.length) stop('Invalid BSON record.');
  const doc = BSON.deserialize(raw, { promoteValues: false, promoteLongs: false, bsonRegExp: true });
  const json = BSON.EJSON.stringify(doc, { relaxed: false });
  // Do not silently export BSON values that Extended JSON cannot round-trip.
  const recovered = BSON.EJSON.parse(json, { relaxed: false });
  if (!BSON.serialize(recovered, { ignoreUndefined: false }).equals(raw)) stop('A record cannot round-trip exactly through Extended JSON. Export stopped; use the raw BSON backup.');
  return { doc, json, plain: JSON.parse(json) };
}
function csvCell(value) {
  const text = value === undefined ? '' : typeof value === 'string' ? value : JSON.stringify(value);
  return '"' + text.replace(/"/g, '""') + '"';
}
async function writeAll(file, data) {
  const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8');
  let pos = 0;
  while (pos < buffer.length) {
    const result = await file.write(buffer, pos, buffer.length - pos, null);
    if (!result.bytesWritten) stop('Could not write export file.');
    pos += result.bytesWritten;
  }
}
async function fileHash(file) {
  const h = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) h.update(chunk);
  return h.digest('hex');
}
async function inventory(db) {
  const infos = await db.listCollections({}, { nameOnly: false }).toArray();
  if (!infos.length) stop('No collections found. Check the old server URI and database.');
  const result = [];
  for (const info of infos.sort((a, b) => a.name.localeCompare(b.name))) {
    if (info.name.startsWith('system.') || (info.type && info.type !== 'collection') || info.options?.capped || info.options?.timeseries) {
      stop(`Unsupported system namespace, view, capped or time-series collection: ${info.name}. No complete export can be claimed.`);
    }
    const col = db.collection(info.name);
    const indexes = await col.listIndexes().toArray();
    if (indexes.some(index => index.expireAfterSeconds !== undefined)) stop(`TTL index found in ${info.name}; automatic expiry can change data during export.`);
    result.push({ name: info.name, count: await col.countDocuments({}, { readConcern: { level: 'majority' } }), metadata: BSON.EJSON.stringify({ options: info.options || {}, indexes }, { relaxed: false }) });
  }
  return result;
}
async function* readRaw(file) {
  const handle = await fsp.open(file, 'r');
  let position = 0;
  async function readFully(buffer, allowEOF) {
    let done = 0;
    while (done < buffer.length) {
      const { bytesRead } = await handle.read(buffer, done, buffer.length - done, position + done);
      if (!bytesRead) {
        if (allowEOF && done === 0) return false;
        stop('Temporary BSON file is truncated.');
      }
      done += bytesRead;
    }
    position += buffer.length;
    return true;
  }
  try {
    for (;;) {
      const header = Buffer.alloc(4);
      if (!(await readFully(header, true))) break;
      const size = header.readInt32LE(0);
      if (size < 5 || size > MAX_BSON) stop('Invalid temporary BSON record size.');
      const raw = Buffer.allocUnsafe(size); header.copy(raw);
      await readFully(raw.subarray(4), false);
      yield raw;
    }
  } finally { await handle.close(); }
}
function idKey(id) { return BSON.serialize({ _id: id }, { ignoreUndefined: false }).toString('base64'); }
async function verifyBatch(collection, records) {
  if (!records.length) return;
  const expected = new Map(records.map(record => [idKey(record.id), record.raw]));
  if (expected.size !== records.length) stop('Duplicate IDs encountered in the export.');
  const cursor = collection.find({ _id: { $in: records.map(record => record.id) } }, READ);
  try {
    for await (const raw of cursor) {
      const doc = BSON.deserialize(raw, { promoteValues: false, promoteLongs: false, bsonRegExp: true });
      const key = idKey(doc._id), old = expected.get(key);
      if (!old || !old.equals(raw)) stop('Source records changed during export comparison.');
      expected.delete(key);
    }
  } finally { await cursor.close(); }
  if (expected.size) stop('Source records are missing or changed during export comparison.');
}
async function exportCollection(db, directory, item, log) {
  const stem = fileStem(item.name);
  const jsonName = stem + '.json', csvName = stem + '.csv', rawName = stem + '.tmp-bson';
  const jsonPath = path.join(directory, jsonName), csvPath = path.join(directory, csvName), rawPath = path.join(directory, rawName);
  const fields = new Set(); let count = 0;
  const collection = db.collection(item.name);
  const jf = await fsp.open(jsonPath, 'wx', 0o600);
  let rf; let cursor;
  try {
    rf = await fsp.open(rawPath, 'wx', 0o600);
    cursor = collection.find({}, READ);
    await writeAll(jf, '[\n');
    for await (const raw of cursor) {
      const { json, plain, doc } = decode(raw);
      if (!Object.prototype.hasOwnProperty.call(doc, '_id')) stop(`Record without _id in ${item.name}.`);
      for (const key of Object.keys(plain)) fields.add(key);
      await writeAll(jf, (count ? ',\n' : '') + json);
      await writeAll(rf, raw);
      count++;
      if (count % 5000 === 0) log(`${item.name}: ${count} records saved`);
    }
    await writeAll(jf, '\n]\n'); await jf.sync(); await rf.sync();
  } finally {
    if (cursor) await cursor.close();
    if (rf) await rf.close();
    await jf.close();
  }
  if (count !== item.count) stop(`Collection ${item.name} count changed while exporting.`);
  const columns = [...fields].sort();
  if (columns.includes('_id')) { columns.splice(columns.indexOf('_id'), 1); columns.unshift('_id'); }
  const csv = await fsp.open(csvPath, 'wx', 0o600);
  let batch = [], batchBytes = 0, csvCount = 0;
  try {
    await writeAll(csv, columns.map(csvCell).join(',') + '\r\n');
    for await (const raw of readRaw(rawPath)) {
      const { doc, plain } = decode(raw);
      await writeAll(csv, columns.map(column => csvCell(Object.prototype.hasOwnProperty.call(plain, column) ? plain[column] : undefined)).join(',') + '\r\n');
      csvCount++;
      batch.push({ id: doc._id, raw }); batchBytes += raw.length;
      if (batch.length >= 100 || batchBytes >= 4 * 1024 * 1024) { await verifyBatch(collection, batch); batch = []; batchBytes = 0; }
    }
    await verifyBatch(collection, batch);
    await csv.sync();
  } finally { await csv.close(); }
  if (csvCount !== count) stop(`Temporary data count mismatch for ${item.name}.`);
  log(`${item.name}: ${count} records exported and compared`);
  return { name: item.name, count, columns, json: jsonName, jsonSha256: await fileHash(jsonPath), csv: csvName, csvSha256: await fileHash(csvPath), rawPath };
}
async function exportDatabase(db, root = ROOT, log = console.log) {
  const before = await inventory(db);
  await fsp.mkdir(root, { recursive: true, mode: 0o700 });
  const directory = await fsp.mkdtemp(path.join(root, 'server-export-'));
  await fsp.chmod(directory, 0o700);
  log(`Export folder: ${directory}`);
  const entries = [], names = new Set();
  for (const item of before) {
    const stem = fileStem(item.name).toLowerCase();
    if (names.has(stem)) stop('Collection filename collision; export stopped.');
    names.add(stem);
    entries.push(await exportCollection(db, directory, item, log));
  }
  const after = await inventory(db);
  if (JSON.stringify(before) !== JSON.stringify(after)) stop('Collection inventory, counts or indexes changed during export.');
  // Temporary BSON files are private but not part of the finished export.
  for (const entry of entries) { await fsp.unlink(entry.rawPath); delete entry.rawPath; }
  const manifest = {
    format: 'milkey-collection-export-v1', database: db.databaseName, createdAt: new Date().toISOString(),
    status: 'exported-not-restore-verified', collections: entries,
    note: 'Canonical Extended JSON is authoritative for this export; CSV is for viewing. This is not a full database backup. All writes must remain stopped until completion.',
  };
  // A partially written manifest must never look like a completed export.
  const manifestTemp = path.join(directory, 'MANIFEST.incomplete');
  const manifestFile = await fsp.open(manifestTemp, 'wx', 0o600);
  try { await writeAll(manifestFile, JSON.stringify(manifest, null, 2) + '\n'); await manifestFile.sync(); }
  finally { await manifestFile.close(); }
  await fsp.rename(manifestTemp, path.join(directory, 'MANIFEST.json'));
  log(`Complete: ${directory}`);
  return { directory, manifest };
}
function ask(rl, question, secret = false) {
  return new Promise(resolve => {
    process.stdout.write(question);
    const original = rl._writeToOutput;
    if (secret) rl._writeToOutput = () => {};
    rl.question('', answer => { rl._writeToOutput = original; if (secret) process.stdout.write('\n'); resolve(answer.trim()); });
  });
}
async function main() {
  if (process.argv.length !== 2 || !process.stdin.isTTY || !process.stdout.isTTY) stop('Run in an interactive terminal without arguments: node scripts/export-data.js');
  process.umask(0o077);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true, historySize: 0 });
  let client;
  try {
    const uri = await ask(rl, 'Purane SERVER ka MongoDB URI paste karke Enter dabayein (chhupa rahega): ', true);
    if (!/^mongodb(?:\+srv)?:\/\//i.test(uri)) stop('Invalid MongoDB URI.');
    client = new MongoClient(uri, { serverSelectionTimeoutMS: 15000, readPreference: 'primary', readConcern: { level: 'majority' } });
    await client.connect();
    const db = client.db();
    const host = client.options.srvHost || client.options.hosts?.map(h => h.toString()).join(', ') || '(unavailable)';
    console.log(`Server: ${host} / database: ${db.databaseName}`);
    console.log("URI mein database ka naam nahi hai to MongoDB default 'test' chunega. Server aur database check karein.");
    const items = await inventory(db);
    for (const item of items) console.log(`${item.name}: ${item.count} records`);
    if ((await ask(rl, 'Kya yahi purana server aur data hai? (yes/no): ')).toLowerCase() !== 'yes') stop('Export cancelled.');
    if ((await ask(rl, 'Poore export ke dauran sabhi writes, jobs aur triggers band rahenge? (yes/no): ')).toLowerCase() !== 'yes') stop('Export cancelled.');
    await exportDatabase(db);
  } finally { rl.close(); if (client) await client.close(); }
}
if (require.main === module) main().catch(error => {
  console.error(error instanceof Stop ? `STOP: ${error.message}` : `STOP: Export failed${typeof error?.code === 'number' ? ` (code ${error.code})` : ''}. Incomplete files par bharosa na karein.`);
  process.exitCode = 1;
});
module.exports = { Stop, fileStem, decode, csvCell, inventory, readRaw, verifyBatch, exportDatabase };
