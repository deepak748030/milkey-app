'use strict';

// Source-server backup only. Never connects to or writes to server-clone.
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const readline = require('node:readline');
const { MongoClient } = require('../../server-clone/scripts/mongoose-loader').mongo;
const { SafeStop } = require('../../server-clone/scripts/sync-from-server');
const { inventory, snapshot, identity, endpoint, ask } = require('../../server-clone/scripts/easy-transfer');
const ROOT = path.resolve(__dirname, '../../backups');
const stop = message => { throw new SafeStop(message); };

async function backupServer(client, log = console.log, root = ROOT) {
  const db = client.db();
  const sourceSet = await identity(client);
  await fs.mkdir(root, { recursive: true, mode: 0o700 });
  const directory = await fs.mkdtemp(path.join(root, 'server-backup-'));
  await fs.chmod(directory, 0o700);
  log(`Backup folder: ${directory}`);
  await snapshot(db, path.join(directory, 'source'), 'server', log);
  const manifest = await fs.readFile(path.join(directory, 'source', 'manifest.json'));
  const session = {
    format: 'milkey-easy-backup-v1', sourceSet, sourceDatabase: db.databaseName,
    sourceManifestHash: crypto.createHash('sha256').update(manifest).digest('hex'),
  };
  await fs.writeFile(path.join(directory, 'session.json'), JSON.stringify(session, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
  log('Server backup ban gaya. Restore test alag se karna zaroori hai.');
  return directory;
}

async function main() {
  if (process.argv.length !== 2) stop('Bina extra options ke chalayein: node scripts/backup.js');
  if (!process.stdin.isTTY || !process.stdout.isTTY) stop('Is command ko interactive terminal mein chalayein.');
  process.umask(0o077);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true, historySize: 0 });
  let client;
  try {
    console.log('Sirf purane server ka backup. Clone se connect nahi hoga.');
    const uri = await ask(rl, 'Purane SERVER ka MongoDB URI paste karke Enter dabayein (chhupa rahega): ', true);
    client = new MongoClient(uri, { serverSelectionTimeoutMS: 15000, readPreference: 'primary', readConcern: { level: 'majority' } });
    await client.connect();
    const db = client.db();
    console.log(`Server: ${endpoint(client)} / database: ${db.databaseName}`);
    console.log("URI mein database naam na ho to MongoDB ka default 'test' hota hai. Jaanch lein ki ye sahi data hai.");
    const details = await inventory(db);
    if (!details.length) stop('Is database mein koi application collection nahi mili. URI jaanchein.');
    for (const item of details) console.log(`${item.name}: ${item.count} records`);
    if ((await ask(rl, 'Dikhaya server aur data sahi hai? (yes/no): ')).toLowerCase() !== 'yes') stop('Backup shuru nahi kiya gaya.');
    if ((await ask(rl, 'Backup ke dauran sabhi writes, jobs aur triggers band rahenge? (yes/no): ')).toLowerCase() !== 'yes') stop('Backup shuru nahi kiya gaya.');
    await backupServer(client);
  } finally { rl.close(); if (client) await client.close(); }
}
function runMain() {
  return main().catch(err => {
    console.error(err instanceof SafeStop ? `STOP: ${err.message}` : `STOP: Backup nahi bana${typeof err?.code === 'number' ? ` (code ${err.code})` : ''}. Incomplete folder par bharosa na karein.`);
    process.exitCode = 1;
  });
}
if (require.main === module) runMain();
module.exports = { backupServer, main, runMain };
