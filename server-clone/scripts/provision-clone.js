'use strict';

// Create only missing INCLUDED collections, with the clone models' indexes.
// Existing collections, their indexes, and all source data are never altered.
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { BSON } = require('./mongoose-loader').mongo;
const { INCLUDED, SafeStop, inspectCollections, scanCollection } = require('./sync-from-server');
const stop = message => { throw new SafeStop(message); };
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
const ejson = value => BSON.EJSON.stringify(value, { relaxed: false });
const FILES = {
  appversions:'AppVersion', banners:'Banner', customforms:'CustomForm', feedbacks:'Feedback',
  members:'Member', memberpayments:'MemberPayment', notifications:'Notification', orders:'Order',
  paymentsettings:'PaymentSettings', printsettings:'PrintSettings', products:'Product',
  referrals:'Referral', referralconfigs:'ReferralConfig', sellingentries:'SellingEntry',
  sociallinks:'SocialLink', subscriptions:'Subscription', users:'User', usersubscriptions:'UserSubscription',
  whatsappmessagelogs:'WhatsappMessageLog', whatsappsettings:'WhatsappSettings', withdrawals:'Withdrawal',
};
const SUPPORTED_INDEX_OPTIONS = new Set(['background', 'unique', 'sparse', 'name']);

function cloneSchemas() {
  if (JSON.stringify(Object.keys(FILES).sort()) !== JSON.stringify([...INCLUDED].sort())) stop('Clone model mapping is incomplete; review before migration.');
  const result = {};
  for (const [name, file] of Object.entries(FILES)) {
    // Models are loaded only for schema metadata. We use the native driver and
    // never connect Mongoose, invoke save hooks, or auto-build model indexes.
    const model = require(`../models/${file}`);
    if (model.collection.name !== name) stop(`Clone model collection mismatch: ${name}.`);
    const schemaOptions = model.schema.options;
    if (schemaOptions.capped || schemaOptions.timeseries || schemaOptions.collation || schemaOptions.collectionOptions) stop(`Unsupported clone collection options: ${name}.`);
    result[name] = model.schema.indexes().map(([key, options]) => {
      for (const option of Object.keys(options)) if (!SUPPORTED_INDEX_OPTIONS.has(option)) stop(`Review clone index option ${option} on ${name}.`);
      return { key, options };
    });
  }
  return result;
}

function sameKey(a, b) {
  if (!a || !b) return false;
  const ae = Object.entries(a), be = Object.entries(b);
  return ae.length === be.length && ae.every(([key, value], i) => key === be[i][0] && value === be[i][1]);
}
function indexMatches(expected, actual) {
  const textKeys = Object.entries(expected.key).filter(([, type]) => type === 'text').map(([key]) => key);
  let matchesKey;
  if (textKeys.length) {
    // MongoDB reports text keys as _fts/_ftsx plus a weights map.
    matchesKey = Object.keys(expected.key).length === textKeys.length &&
      actual.key?._fts === 'text' && actual.key?._ftsx === 1 &&
      Object.keys(actual.key).length === 2 && !!actual.weights &&
      JSON.stringify(Object.keys(actual.weights).sort()) === JSON.stringify(textKeys.sort()) &&
      textKeys.every(key => actual.weights[key] === 1) &&
      (!actual.default_language || actual.default_language === 'english') &&
      (!actual.language_override || actual.language_override === 'language');
  } else matchesKey = sameKey(expected.key, actual.key);
  const options = expected.options;
  return matchesKey && Boolean(options.unique) === Boolean(actual.unique) &&
    Boolean(options.sparse) === Boolean(actual.sparse) &&
    (!options.name || options.name === actual.name) &&
    !actual.partialFilterExpression && !actual.collation && !actual.hidden &&
    actual.expireAfterSeconds === undefined;
}

function checkIndexes(name, expected, actual, { allowMissing = false, strictExtras = false } = {}) {
  if (!actual.some(index => index.name === '_id_' && sameKey(index.key, { _id: 1 }))) stop(`Clone _id index missing or incompatible: ${name}.`);
  const missing = expected.filter(wanted => !actual.some(index => indexMatches(wanted, index)));
  if (strictExtras && actual.some(index => index.name !== '_id_' && !expected.some(wanted => indexMatches(wanted, index)))) stop(`Unexpected or incompatible index in newly created ${name}; review before resuming.`);
  if (missing.length && !allowMissing) stop(`Clone indexes missing or incompatible: ${name}. Existing indexes were not changed.`);
  return missing;
}

async function collectionInfo(db, name) {
  const found = await db.listCollections({ name }, { nameOnly: false }).toArray();
  if (found.length > 1) stop(`Ambiguous clone collection: ${name}.`);
  return found[0];
}
function uuidOf(info, name) {
  if (!info?.info?.uuid) stop(`Cannot safely verify the identity of new collection ${name}.`);
  return ejson(info.info.uuid);
}
async function safeIndexes(db, name) { return db.collection(name).listIndexes().toArray(); }
async function assertOwnedEmpty(db, name, expectedUuid) {
  const info = await collectionInfo(db, name);
  if (!info || uuidOf(info, name) !== expectedUuid) stop(`Created collection ${name} changed or was removed; manual review required.`);
  if ((info.type && info.type !== 'collection') || info.options?.capped || info.options?.timeseries || info.options?.collation) stop(`Unsupported clone collection options: ${name}.`);
  if (await db.collection(name).countDocuments({}, { readConcern: { level: 'majority' } }) !== 0) stop(`Cannot add indexes: created collection ${name} is no longer empty.`);
}

async function writeJournal(file, journal) {
  const temp = `${file}.${crypto.randomBytes(8).toString('hex')}.tmp`;
  let handle;
  try {
    handle = await fs.open(temp, 'wx', 0o600);
    await handle.writeFile(JSON.stringify(journal, null, 2) + '\n');
    await handle.sync(); await handle.close(); handle = null;
    await fs.rename(temp, file);
  } finally {
    if (handle) await handle.close();
    await fs.rm(temp, { force: true });
  }
}

async function loadJournal(file, session, schemaHash) {
  try {
    const journal = JSON.parse(await fs.readFile(file, 'utf8'));
    if (journal.format !== 'milkey-clone-provision-v1' || journal.targetSet !== session.targetSet ||
        journal.targetDatabase !== session.targetDatabase || journal.sourceManifestHash !== session.sourceManifestHash ||
        journal.targetManifestHash !== session.targetManifestHash || journal.schemaHash !== schemaHash ||
        !journal.entries || Array.isArray(journal.entries) || typeof journal.entries !== 'object') {
      stop('Provisioning journal does not match this snapshot, clone or schema.');
    }
    for (const [name, state] of Object.entries(journal.entries)) {
      if (!INCLUDED.has(name) || !state || !['intent','created','ready'].includes(state.phase) ||
          (state.phase !== 'intent' && typeof state.uuid !== 'string')) stop('Invalid provisioning journal.');
    }
    return journal;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return { format:'milkey-clone-provision-v1', targetSet:session.targetSet, targetDatabase:session.targetDatabase,
      sourceManifestHash:session.sourceManifestHash, targetManifestHash:session.targetManifestHash, schemaHash, entries:{} };
  }
}

async function provisionClone(source, target, session, directory, options, log = console.log) {
  // Read-only preflight, including excluded data, unsupported namespaces and
  // source/target conflicts, before creating even an empty target collection.
  const names = await inspectCollections(source, target, { allowMissing:true });
  const schemas = cloneSchemas();
  const schemaHash = sha(ejson(schemas));
  const journalFile = path.join(directory, 'provisioning.json');
  const journal = await loadJournal(journalFile, session, schemaHash);
  const targetInfo = await target.listCollections({}, { nameOnly:false }).toArray();
  const byName = new Map(targetInfo.map(info => [info.name, info]));
  for (const name of Object.keys(journal.entries)) if (!names.includes(name)) stop('Provisioning journal contains a collection absent from the snapshot.');
  const pending = [];
  for (const name of names) {
    const info = byName.get(name), state = journal.entries[name], expected = schemas[name];
    if (!expected) stop(`Clone schema not found: ${name}.`);
    if (!info) {
      if (state && state.phase !== 'intent') stop(`Previously created collection ${name} is missing; manual review required.`);
      pending.push(name); continue;
    }
    if (info.options?.collation) stop(`Existing clone collection has a custom collation: ${name}.`);
    if (state?.phase === 'intent') stop(`Cannot prove who created ${name} after an interrupted attempt; manual review required.`);
    if (state && uuidOf(info, name) !== state.uuid) stop(`Clone collection ${name} changed identity; manual review required.`);
    const indexes = await safeIndexes(target, name);
    if (state?.phase === 'created') {
      await assertOwnedEmpty(target, name, state.uuid);
      checkIndexes(name, expected, indexes, { allowMissing:true, strictExtras:true });
      pending.push(name);
    } else checkIndexes(name, expected, indexes, { strictExtras:!!state });
    log(`Clone: ${name} ke existing records ki jaanch.`);
    const audit = await scanCollection(source.collection(name), target.collection(name), options, null, log);
    if (audit.conflicts) stop(`Conflicting existing _id values in ${name}; no document was changed.`);
  }
  if (!pending.length) return;
  log(`Clone mein ${pending.length} missing ya incomplete collections/indexes prepare honge; existing collections nahi badlenge.`);
  for (const name of pending) {
    log(`Clone: ${name} collection/index preparation shuru.`);
    let state = journal.entries[name];
    if (!state || state.phase === 'intent') {
      if (await collectionInfo(target, name)) stop(`Clone collection ${name} appeared during preflight; no changes made to it.`);
      journal.entries[name] = { phase:'intent' };
      await writeJournal(journalFile, journal);
      await target.createCollection(name, { writeConcern:{ w:'majority', wtimeoutMS:30000 } });
      const created = await collectionInfo(target, name);
      state = { phase:'created', uuid:uuidOf(created, name) };
      journal.entries[name] = state;
      await writeJournal(journalFile, journal);
    }
    await assertOwnedEmpty(target, name, state.uuid);
    let missing = checkIndexes(name, schemas[name], await safeIndexes(target, name), { allowMissing:true, strictExtras:true });
    for (const wanted of missing) {
      await assertOwnedEmpty(target, name, state.uuid);
      // Model options and keys come from server-clone, never the old server.
      await target.collection(name).createIndex(wanted.key, { ...wanted.options, writeConcern:{ w:'majority', wtimeoutMS:30000 } });
    }
    await assertOwnedEmpty(target, name, state.uuid);
    missing = checkIndexes(name, schemas[name], await safeIndexes(target, name), { strictExtras:true });
    if (missing.length) stop(`Clone indexes not ready: ${name}.`);
    journal.entries[name] = { phase:'ready', uuid:state.uuid };
    await writeJournal(journalFile, journal);
    log(`Clone: ${name} collection and model indexes ready.`);
  }
}

module.exports = { cloneSchemas, indexMatches, checkIndexes, provisionClone };
