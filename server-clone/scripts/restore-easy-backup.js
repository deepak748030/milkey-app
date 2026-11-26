'use strict';

// Restore test only: writes exclusively into an empty, distinct replica set.
// Never restore onto the old or clone deployment, and never drop/update data.
const fs = require('node:fs/promises');
const path = require('node:path');
const readline = require('node:readline');
const { MongoClient, BSON } = require('./mongoose-loader').mongo;
const { SafeStop, scanCollection } = require('./sync-from-server');
const { openSnapshot, verifyFiles, identity } = require('./easy-transfer');
const stop = message => { throw new SafeStop(message); };
const decodeOptions = { promoteValues: false, promoteBuffers: false, bsonRegExp: true };

async function restoreTest(directory, part, client, log = console.log) {
  if (!['source', 'target'].includes(part)) stop('Choose source or target backup.');
  const session = JSON.parse(await fs.readFile(path.join(directory, 'session.json'), 'utf8'));
  const isTransfer = session.format === 'milkey-easy-session-v1';
  const isServerOnly = session.format === 'milkey-easy-backup-v1';
  if ((!isTransfer && !isServerOnly) || typeof session.sourceSet !== 'string' || (isTransfer && typeof session.targetSet !== 'string')) stop('Backup session is incomplete.');
  if (isServerOnly && part !== 'source') stop('This server-only backup has no target backup.');
  const set = await identity(client);
  if (set === session.sourceSet || (isTransfer && set === session.targetSet)) stop('Restore must use a separate replica-set deployment, not an original server or clone.');
  const snapshot = await openSnapshot(path.join(directory, part));
  // Confirm the exact manifest is the one recorded by the session.
  const crypto = require('node:crypto');
  const hash = crypto.createHash('sha256').update(await fs.readFile(path.join(directory, part, 'manifest.json'))).digest('hex');
  if (hash !== session[`${part}ManifestHash`]) stop('Backup manifest changed.');
  await verifyFiles(snapshot);
  const db = client.db();
  const present = (await db.listCollections({}, { nameOnly: false }).toArray()).filter(c => !c.name.startsWith('system.'));
  if (present.length) stop('Restore-test database is not completely empty. Nothing will be overwritten or deleted.');
  for (const entry of snapshot.manifest.entries) {
    const options = BSON.EJSON.parse(entry.options);
    const indexes = BSON.EJSON.parse(entry.indexes);
    if (!Array.isArray(indexes) || indexes.some(i => i.expireAfterSeconds !== undefined)) stop('Unsupported backup index.');
    const col = await db.createCollection(entry.name, options);
    const specs = indexes.filter(i => i.name !== '_id_').map(i => {
      const { v, ns, background, ...rest } = i;
      return rest;
    });
    if (specs.length) await col.createIndexes(specs);
    const cursor = snapshot.collection(entry.name).find();
    let count = 0;
    for await (const raw of cursor) {
      const document = BSON.deserialize(raw, decodeOptions);
      if (!BSON.serialize(document).equals(raw)) stop('A backup document cannot round-trip exactly.');
      await col.insertOne(document, { writeConcern: { w: 'majority', wtimeoutMS: 30000 } });
      count++;
      if (count % 5000 === 0) log(`${entry.name}: ${count} restored`);
    }
    const result = await scanCollection(snapshot.collection(entry.name), col, { batchSize: 100, delayMs: 0 }, null);
    if (result.missing || result.conflicts || result.count !== entry.count || await col.countDocuments() !== entry.count) stop('Restored documents did not verify.');
    log(`${entry.name}: ${count} restored and compared`);
  }
  log('Restore-test documents verified. Independently review restored collection options, indexes and application behavior.');
}

function ask(rl, question, secret = false) {
  return new Promise(resolve => {
    process.stdout.write(question);
    const output = rl._writeToOutput;
    if (secret) rl._writeToOutput = () => {};
    rl.question('', value => { rl._writeToOutput = output; if (secret) process.stdout.write('\n'); resolve(value.trim()); });
  });
}
async function main() {
  if (process.argv.length !== 2 || !process.stdin.isTTY || !process.stdout.isTTY) stop('Run node scripts/restore-easy-backup.js in an interactive terminal.');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true, historySize: 0 });
  let client;
  try {
    const directory = path.resolve(await ask(rl, 'Backup session folder path: '));
    const part = await ask(rl, 'Test which backup? Type source or target: ');
    const uri = await ask(rl, 'URI of a THIRD separate empty test deployment (hidden): ', true);
    client = new MongoClient(uri, { serverSelectionTimeoutMS: 15000, readPreference: 'primary', readConcern: { level: 'majority' } });
    await client.connect();
    const host = client.options.srvHost || client.options.hosts?.map(x => x.toString()).join(', ');
    console.log(`Restore-test target: ${host || '(unknown host)'} / database ${client.db().databaseName}`);
    if ((await ask(rl, 'This is a separate EMPTY test database, not old server or clone? Type yes: ')).toLowerCase() !== 'yes') stop('Stopped by operator.');
    await restoreTest(directory, part, client);
  } finally { rl.close(); if (client) await client.close(); }
}
if (require.main === module) main().catch(err => {
  console.error(err instanceof SafeStop ? `STOP: ${err.message}` : `STOP: Restore test failed${typeof err?.code === 'number' ? ` (code ${err.code})` : ''}. Some records may already have been inserted in the test database; none were deleted or overwritten.`);
  process.exitCode = 1;
});
module.exports = { restoreTest };
