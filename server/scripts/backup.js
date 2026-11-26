'use strict';

// Single-database Atlas backup using mongodump. See BACKUP_GUIDE.md.
// Consistency depends on an operator-enforced write freeze, including TTL.
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { MongoClient, BSON } = require('mongoose').mongo;

class SafeStop extends Error {}
function stop(message) { throw new SafeStop(message); }

function parseArgs(args, env) {
  let output = path.resolve(__dirname, '../../backups');
  let dryRun = false, confirmed = false, outputSet = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--confirm-writes-stopped' && !confirmed) confirmed = true;
    else if (args[i] === '--dry-run' && !dryRun) dryRun = true;
    else if (args[i] === '--out' && !outputSet && args[i + 1] && !args[i + 1].startsWith('--')) { output = path.resolve(args[++i]); outputSet = true; }
    else stop('Unknown or duplicate option. Legacy --all, --uri and restore flags are not supported.');
  }
  if (!confirmed) stop('Stop all source writes, background jobs and TTL before confirming --confirm-writes-stopped.');
  if (!env.SOURCE_MONGODB_URI) stop('Set SOURCE_MONGODB_URI in your environment.');
  if (!env.SOURCE_DATABASE || !/^[A-Za-z0-9_-]+$/.test(env.SOURCE_DATABASE) || ['admin', 'local', 'config'].includes(env.SOURCE_DATABASE.toLowerCase())) stop('Set SOURCE_DATABASE to the exact application database name.');
  if (!/^mongodb(?:\+srv)?:\/\//.test(env.SOURCE_MONGODB_URI)) stop('SOURCE_MONGODB_URI must be a MongoDB URI.');
  return { database: env.SOURCE_DATABASE, uri: env.SOURCE_MONGODB_URI, output, dryRun };
}

async function inspectDatabase(db) {
  const all = await db.listCollections({}, { nameOnly: false }).toArray();
  const items = [];
  for (const info of all) {
    if (info.name.startsWith('system.')) continue;
    if (info.type && info.type !== 'collection') stop('Source has a view or unsupported namespace. Review it before backup.');
    if (info.options?.capped || info.options?.timeseries) stop('Source has a capped or time-series collection; use an appropriate verified backup method.');
    const coll = db.collection(info.name);
    const indexes = await coll.listIndexes().toArray();
    if (indexes.some(index => index.expireAfterSeconds !== undefined)) stop('Source has a TTL index. Expiry can change data; resolve it before backup.');
    const count = await coll.countDocuments({}, { readConcern: { level: 'majority' } });
    items.push({ name: info.name, count, metadata: BSON.EJSON.stringify({ options: info.options || {}, indexes }, { relaxed: false }) });
  }
  if (!items.length) stop('No application collections found; check the source database name and permissions.');
  items.sort((a, b) => a.name.localeCompare(b.name));
  return items;
}

async function fileHash(file) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

function runDump(args) {
  return new Promise((resolve, reject) => {
    const child = spawn('mongodump', args, { shell: false, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    // Do not forward driver output: it may contain connection or customer data.
    child.stderr.resume();
    const interrupt = () => child.kill('SIGINT');
    process.once('SIGINT', interrupt);
    process.once('SIGTERM', interrupt);
    child.once('error', () => { process.removeListener('SIGINT', interrupt); process.removeListener('SIGTERM', interrupt); reject(new SafeStop('Could not start mongodump. Install MongoDB Database Tools and check PATH.')); });
    child.once('close', (code, signal) => {
      process.removeListener('SIGINT', interrupt); process.removeListener('SIGTERM', interrupt);
      if (code === 0 && !signal) resolve();
      else reject(new SafeStop(`mongodump failed or was interrupted${Number.isInteger(code) ? ` (exit ${code})` : ''}; backup is incomplete.`));
    });
  });
}

async function runBackup(db, options, dump = runDump, log = console.log) {
  const before = await inspectDatabase(db);
  log(`Preflight: ${before.length} collections; ${before.reduce((n, c) => n + c.count, 0)} documents. No source writes issued.`);
  if (options.dryRun) { log('Dry run only: no backup file was created.'); return { dryRun: true }; }
  await fsp.mkdir(options.output, { recursive: true, mode: 0o700 });
  const dir = await fsp.mkdtemp(path.join(options.output, 'backup-'));
  await fsp.chmod(dir, 0o700);
  const incomplete = path.join(dir, 'INCOMPLETE.archive.gz');
  const archive = path.join(dir, 'backup.archive.gz');
  const secretDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'milkey-mongodump-'));
  try {
    await fsp.chmod(secretDir, 0o700);
    const config = path.join(secretDir, 'config.yml');
    // JSON quoted strings are valid YAML scalars. No credential in command args.
    await fsp.writeFile(config, `uri: ${JSON.stringify(options.uri)}\n`, { mode: 0o600, flag: 'wx' });
    log('Creating compressed archive; keep ALL source writes stopped until the command finishes.');
    await dump([`--config=${config}`, `--db=${options.database}`, `--archive=${incomplete}`, '--gzip', '--readPreference=primary', '--numParallelCollections=1']);
    const stat = await fsp.stat(incomplete);
    if (!stat.isFile() || stat.size === 0) stop('mongodump did not produce a nonempty archive.');
    const after = await inspectDatabase(db);
    if (JSON.stringify(before) !== JSON.stringify(after)) stop('Collection counts or metadata changed during backup; archive is incomplete.');
    const sha256 = await fileHash(incomplete);
    await fsp.rename(incomplete, archive);
    const manifest = {
      format: 'mongodump-archive-gzip', status: 'created-not-restore-verified',
      database: options.database, createdAt: new Date().toISOString(), sha256,
      bytes: stat.size, collections: before.map(({name, count}) => ({name, count})),
      consistency: 'Operator-confirmed source write freeze; cannot be proven by this tool.',
      limitations: 'Restore to a separate isolated database and compare data before relying on this backup.',
    };
    await fsp.writeFile(path.join(dir, 'MANIFEST.json'), JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
    log(`Archive created: ${archive}`);
    log('Not restore-verified. Follow BACKUP_GUIDE.md before relying on it.');
    return { dir, archive, manifest };
  } finally {
    await fsp.rm(secretDir, { recursive: true, force: true });
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2), process.env);
  // Protect newly-created backup files on POSIX. Windows ACLs must also be restricted by the operator.
  process.umask(0o077);
  const client = new MongoClient(options.uri, { readPreference: 'primary', readConcern: { level: 'majority' }, serverSelectionTimeoutMS: 15000 });
  try { await client.connect(); await runBackup(client.db(options.database), options); }
  finally { await client.close(); }
}
if (require.main === module) {
  // With no flags, use the simpler interactive server-only backup. The
  // existing explicit-flag mongodump workflow remains available unchanged.
  if (process.argv.length === 2) require('./easy-backup').runMain();
  else main().catch(err => {
    console.error(err instanceof SafeStop ? `STOP: ${err.message}` : `STOP: Backup failed${typeof err?.code === 'number' ? ` (code ${err.code})` : ''}. Do not rely on incomplete files.`);
    process.exitCode = 1;
  });
}
module.exports = { SafeStop, parseArgs, inspectDatabase, fileHash, runBackup };
