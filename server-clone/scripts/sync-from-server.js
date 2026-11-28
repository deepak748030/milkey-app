'use strict';

// Snapshot-only, insert-only Server -> Server-Clone migration.
// See SYNC_GUIDE.md. Never reads credentials from arguments or .env.example.
const crypto = require('node:crypto');
const { MongoClient, BSON } = require('./mongoose-loader').mongo;

// These are the app's Collection section, not MongoDB collections in general.
// Print settings are shared with Selling and are intentionally not excluded.
const EXCLUDED = new Set([
  'farmers', 'purchasefarmers', 'milkcollections', 'payments', 'advances',
  'ratecharts', 'ratechartsettings', 'milkratesettings', 'collectionmobilereservations', 'collectioncodereservations',
]);
// Admin accounts and the source's derived selling-phone reservations are not
// copied. Existing target records in these namespaces are left alone.
const SOURCE_ONLY_EXCLUDED = new Set(['admins', 'sellingmobilereservations']);
// Source model-backed namespaces. Unknown data is never silently skipped or
// copied: stop so its meaning and target schema can be reviewed first.
const INCLUDED = new Set([
  'appversions', 'banners', 'customforms', 'feedbacks', 'members',
  'memberpayments', 'notifications', 'orders', 'paymentsettings', 'printsettings',
  'products', 'referrals', 'referralconfigs', 'sellingentries', 'sociallinks',
  'subscriptions', 'users', 'usersubscriptions', 'whatsappmessagelogs',
  'whatsappsettings', 'withdrawals',
]);
const MAX_BUFFER_BYTES = 8 * 1024 * 1024;
const READ_OPTIONS = { raw: true, readConcern: { level: 'majority' } };
const DECODE_OPTIONS = { promoteValues: false, promoteBuffers: false, bsonRegExp: true };

class SafeStop extends Error {}
const stop = message => { throw new SafeStop(message); };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function parseArgs(args) {
  const flags = new Set();
  const numbers = {};
  const switches = new Set(['--dry-run', '--verify', '--apply', '--confirm-source-snapshot', '--confirm-target-offline', '--confirm-target-backup']);
  const numeric = new Set(['--batch', '--delay-ms', '--max-writes']);
  for (let i = 0; i < args.length; i++) {
    const name = args[i];
    if (switches.has(name)) {
      if (flags.has(name)) stop('Duplicate option.');
      flags.add(name);
    } else if (numeric.has(name)) {
      if (numbers[name] !== undefined || !/^\d+$/.test(args[i + 1] || '')) stop('Invalid numeric option.');
      numbers[name] = Number(args[++i]);
    } else stop('Unknown option. Destructive or legacy options are not supported.');
  }
  const modes = ['--dry-run', '--verify', '--apply'].filter(x => flags.has(x));
  if (modes.length > 1) stop('Choose only one mode.');
  const batchSize = numbers['--batch'] ?? 100;
  const delayMs = numbers['--delay-ms'] ?? 250;
  const maxWrites = numbers['--max-writes'] ?? null;
  if (!Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > 500 ||
      !Number.isSafeInteger(delayMs) || delayMs < 0 || delayMs > 60000 ||
      (maxWrites !== null && (!Number.isSafeInteger(maxWrites) || maxWrites < 1))) stop('Option outside permitted range.');
  if (maxWrites !== null && !flags.has('--apply')) stop('--max-writes only works with --apply.');
  if (!flags.has('--confirm-source-snapshot')) stop('An immutable, consistent source snapshot must be confirmed.');
  if (flags.has('--apply') && (!flags.has('--confirm-target-offline') || !flags.has('--confirm-target-backup'))) {
    stop('Apply requires a verified target backup and stopped target writes.');
  }
  return { mode: flags.has('--apply') ? 'apply' : flags.has('--verify') ? 'verify' : 'audit', batchSize, delayMs, maxWrites };
}

function databaseNames(env) {
  const source = env.SOURCE_DATABASE;
  const target = env.TARGET_DATABASE;
  // Distinct names block accidental writes to the same database even if the
  // same deployment has different URI aliases or credentials.
  if (!source || !target || !/^[A-Za-z0-9_-]+$/.test(source) || !/^[A-Za-z0-9_-]+$/.test(target)) stop('Set explicit, simple SOURCE_DATABASE and TARGET_DATABASE names.');
  if (source.toLowerCase() === target.toLowerCase()) stop('Source and target database names must differ, even on different hosts.');
  if (!env.SOURCE_MONGODB_URI || !env.TARGET_MONGODB_URI) stop('Set SOURCE_MONGODB_URI and TARGET_MONGODB_URI in the environment.');
  return { source, target };
}

function decode(raw) {
  if (!Buffer.isBuffer(raw)) stop('Expected raw BSON. Aborting to avoid type conversion.');
  let doc;
  try { doc = BSON.deserialize(raw, DECODE_OPTIONS); } catch { stop('A source or target BSON document could not be decoded.'); }
  if (!Object.prototype.hasOwnProperty.call(doc, '_id')) stop('A document has no _id.');
  return doc;
}
function idKey(id) { return BSON.serialize({ value: id }).toString('base64'); }
function addHash(hash, raw) {
  const size = Buffer.alloc(4); size.writeUInt32BE(raw.length);
  hash.update(size); hash.update(raw);
}

async function inspectCollections(sourceDb, targetDb, { allowMissing = false } = {}) {
  const source = await sourceDb.listCollections({}, { nameOnly: false }).toArray();
  const target = await targetDb.listCollections({}, { nameOnly: false }).toArray();
  const targetByName = new Map(target.map(c => [c.name, c]));
  for (const db of [sourceDb, targetDb]) {
    const collections = db === sourceDb ? source : target;
    for (const c of collections) {
      if (c.name.startsWith('system.')) continue;
      if (c.options?.capped || c.options?.timeseries) stop('A capped or time-series collection can change automatically; review before proceeding.');
      if (!c.type || c.type === 'collection') {
        const indexes = await db.collection(c.name).listIndexes().toArray();
        if (indexes.some(index => index.expireAfterSeconds !== undefined)) stop('TTL indexes can delete data during migration; resolve them before proceeding.');
      }
    }
  }
  for (const c of target) {
    if (EXCLUDED.has(c.name.toLowerCase())) {
      if (c.type && c.type !== 'collection') stop('An excluded target namespace is not a normal collection.');
      if (await targetDb.collection(c.name).countDocuments({}, { readConcern: { level: 'majority' } }) !== 0) {
        stop(`Target contains Collection section data in ${c.name}; nothing will be deleted.`);
      }
    }
  }
  const names = [];
  for (const c of source) {
    if (c.name.startsWith('system.')) continue;
    if (EXCLUDED.has(c.name.toLowerCase()) || SOURCE_ONLY_EXCLUDED.has(c.name)) continue;
    if (!INCLUDED.has(c.name)) stop('Source contains an unknown namespace; review it before migrating.');
    if ((c.type && c.type !== 'collection') || c.options?.capped || c.options?.timeseries) stop('Source has an unsupported view, capped or time-series collection.');
    const destination = targetByName.get(c.name);
    if (!destination && !allowMissing) stop(`Target collection missing: ${c.name}. Provision and review its indexes before migration.`);
    if (destination && ((destination.type && destination.type !== 'collection') || destination.options?.capped || destination.options?.timeseries)) stop('Target has an unsupported view, capped or time-series collection.');
    names.push(c.name);
  }
  return names.sort();
}

async function sourceBatches(collection, size, callback) {
  const cursor = collection.find({}, { ...READ_OPTIONS, batchSize: size }).sort({ _id: 1 });
  let docs = [], bytes = 0, stopped = false;
  try {
    for await (const raw of cursor) {
      if (docs.length && (docs.length >= size || bytes + raw.length > MAX_BUFFER_BYTES)) {
        if (await callback(docs)) { stopped = true; break; }
        docs = []; bytes = 0;
      }
      docs.push(raw); bytes += raw.length;
    }
    if (!stopped && docs.length) stopped = !!(await callback(docs));
  } finally { await cursor.close(); }
  return stopped;
}

async function targetByIds(collection, ids, byteLimit) {
  const result = new Map();
  let bytes = 0;
  const cursor = collection.find({ _id: { $in: ids } }, { ...READ_OPTIONS, batchSize: 10 });
  try {
    for await (const raw of cursor) {
      bytes += raw.length;
      if (bytes > byteLimit) stop('Matching target documents exceed the bounded buffer; review conflicts.');
      const key = idKey(decode(raw)._id);
      if (result.has(key)) stop('Ambiguous target identifiers detected.');
      result.set(key, raw);
    }
  } finally { await cursor.close(); }
  return result;
}

async function scanCollection(source, target, options, writer, log) {
  const hash = crypto.createHash('sha256');
  let count = 0, matched = 0, missing = 0, conflicts = 0, inserted = 0;
  const stopped = await sourceBatches(source, options.batchSize, async batch => {
    const docs = batch.map(raw => {
      const doc = decode(raw);
      // No transformations or lossy JSON serialization are permitted.
      if (!BSON.serialize(doc).equals(raw)) stop('A source document cannot round-trip exactly as BSON.');
      return doc;
    });
    const limit = Math.max(MAX_BUFFER_BYTES, ...batch.map(raw => raw.length));
    const existing = await targetByIds(target, docs.map(doc => doc._id), limit);
    if (writer && docs.some((doc, i) => {
      const found = existing.get(idKey(doc._id));
      return found && !found.equals(batch[i]);
    })) stop('Target changed or a conflict occurred during copy. Stop and inspect.');
    for (let i = 0; i < batch.length; i++) {
      const raw = batch[i], doc = docs[i];
      count++; addHash(hash, raw);
      const found = existing.get(idKey(doc._id));
      if (found) {
        if (found.equals(raw)) matched++; else conflicts++;
      } else {
        missing++;
        if (writer) {
          await target.insertOne(doc, { writeConcern: { w: 'majority', wtimeoutMS: 30000 } });
          inserted++; writer.inserted++;
          if (writer.maxWrites !== null && writer.inserted >= writer.maxWrites) return true;
        }
      }
    }
    if (log && count % (options.batchSize * 10) === 0) log(`  scanned ${count} documents`);
    if (options.delayMs) await wait(options.delayMs);
    return false;
  });
  return { count, matched, missing, conflicts, inserted, hash: hash.digest('hex'), stopped };
}

async function runMigration(sourceDb, targetDb, options, log = console.log) {
  const names = await inspectCollections(sourceDb, targetDb);
  log(`Collection section excluded: ${[...EXCLUDED].join(', ')}`);
  log(`Additional source-only exclusions: ${[...SOURCE_ONLY_EXCLUDED].join(', ')}; existing target records are retained.`);
  log(`Source namespaces to inspect: ${names.length}; target Collection section is empty.`);
  const baselines = new Map();
  let missing = 0, conflicts = 0;
  for (const name of names) {
    const stats = await scanCollection(sourceDb.collection(name), targetDb.collection(name), options, null, log);
    baselines.set(name, stats);
    missing += stats.missing; conflicts += stats.conflicts;
    log(`${name}: source=${stats.count}, exact=${stats.matched}, missing=${stats.missing}, conflicts=${stats.conflicts}`);
  }
  if (conflicts) stop('Conflicting existing _id values found. No existing document was changed. Review conflicts manually.');
  if (options.mode === 'verify') {
    if (missing) stop('Verification failed: source documents are missing on target.');
    log('Verification passed for all included snapshot documents. Target may contain unrelated extra documents.');
    return { complete: true, written: 0 };
  }
  if (options.mode === 'audit') {
    log('Read-only audit complete. Unique-index and validator conflicts may still stop a later insert.');
    return { complete: true, written: 0 };
  }
  const writer = { inserted: 0, maxWrites: options.maxWrites };
  for (const name of names) {
    log(`${name}: insert phase starting.`);
    const result = await scanCollection(sourceDb.collection(name), targetDb.collection(name), options, writer, log);
    if (result.conflicts) stop('Target changed or a conflict occurred during copy. Stop and inspect.');
    if (result.stopped) {
      log(`Paused after ${writer.inserted} inserts. Incomplete; rerun against the same immutable snapshot.`);
      return { complete: false, written: writer.inserted };
    }
    const baseline = baselines.get(name);
    if (result.count !== baseline.count || result.hash !== baseline.hash) stop('Source snapshot changed during copy. Stop and investigate.');
    log(`${name}: inserted=${result.inserted}, unchanged=${result.matched}`);
  }
  // Recheck that Collection data did not appear and no namespaces changed.
  const after = await inspectCollections(sourceDb, targetDb);
  if (JSON.stringify(after) !== JSON.stringify(names)) stop('Source namespaces changed during copy.');
  for (const name of names) {
    const result = await scanCollection(sourceDb.collection(name), targetDb.collection(name), options, null, log);
    const baseline = baselines.get(name);
    if (result.count !== baseline.count || result.hash !== baseline.hash || result.missing || result.conflicts) stop('Final exact-BSON verification failed.');
    log(`${name}: verified=${result.matched}`);
  }
  log(`Copy and exact-BSON verification completed; inserted=${writer.inserted}.`);
  return { complete: true, written: writer.inserted };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const names = databaseNames(process.env);
  const settings = { serverSelectionTimeoutMS: 15000, readPreference: 'primary', readConcern: { level: 'majority' } };
  const source = new MongoClient(process.env.SOURCE_MONGODB_URI, settings);
  const target = new MongoClient(process.env.TARGET_MONGODB_URI, settings);
  try {
    await source.connect(); await target.connect();
    const result = await runMigration(source.db(names.source), target.db(names.target), options);
    if (!result.complete) process.exitCode = 2;
  } finally { await Promise.allSettled([source.close(), target.close()]); }
}

if (require.main === module) {
  main().catch(error => {
    // Driver error messages can contain credentials or customer data: do not print them.
    console.error(error instanceof SafeStop ? `STOP: ${error.message}` : `STOP: Database operation failed${typeof error?.code === 'number' ? ` (code ${error.code})` : ''}. No delete or update was issued; see guide before retrying.`);
    process.exitCode = 1;
  });
}

module.exports = { EXCLUDED, SOURCE_ONLY_EXCLUDED, INCLUDED, SafeStop, parseArgs, databaseNames, inspectCollections, scanCollection, runMigration };
