# Atlas single-database backup using `backup.js`

## आसान तरीका: सिर्फ पुराने server का backup

```powershell
cd server
npm ci
node scripts/backup.js
```

कोई option न देने पर command सिर्फ पुराने server का URI hidden prompt में माँगती है; clone का URI नहीं माँगती और clone से connect नहीं करती। `.env` या अलग database नाम नहीं चाहिए। URI में नाम न होने पर MongoDB का default `test` database चुना जाता है। Script host, database और collection counts दिखाती है; **सही server और data जाँचकर ही yes कहें**। Backup के दौरान server की सभी writes/jobs/triggers बंद हों; script lock नहीं लगा सकती।

पूरे server database का local raw-BSON backup (Collection सहित) `backups/server-backup-.../source/` में बनेगा और records original से exactly compare होंगे। पूरा path command दिखाएगी। `session.json` न हो तो backup incomplete है। Script data को update/delete नहीं करती। URI terminal में छिपा रहता है; backup folder private रखें। Atlas users/settings और external files इसमें नहीं हैं। TTL, view, capped/time-series या unsupported deployment पर script रुकेगी। बिना URI के नाम का database अनुमान सही है, इसकी पुष्टि केवल आप कर सकते हैं।

यह **custom raw-BSON backup** है, नीचे वाला mongodump archive नहीं। Restore परीक्षण के लिए server-clone dependencies उपलब्ध हों, फिर `node ../server-clone/scripts/restore-easy-backup.js` चलाएँ और backup folder path, `source` तथा एक अलग empty test deployment का URI दें। वह original server से अलग replica set होना चाहिए; clone को भी target न चुनें (server-only backup clone की identity नहीं जानता)। Restore tool test DB में inserts और indexes बनाता है; पुराने server पर कभी restore न करें। Restored data, indexes, options और app behavior अलग से जाँचें। एक अलग restore-tested backup भी रखें। नए backup/restore scripts अभी केवल simulated tests पर जाँचे गए हैं, live Atlas पर नहीं।

## पुराना explicit-options तरीका: mongodump

जब `--dry-run` या अन्य options दिए जाते हैं, `backup.js` नीचे दिया गया mongodump workflow चलाती है; इसमें पहले जैसे environment variables और MongoDB Database Tools आवश्यक हैं।

This is a **logical MongoDB database backup**, not an Atlas cluster snapshot. It includes the entire named application database, including all Collection data, as a compressed `mongodump` archive; this is separate from the later migration, which excludes Collection data. It does not include Atlas users, network/project settings, deployment configuration, files stored outside MongoDB, or other databases. Back up those separately. Do not use the old shell scripts or the legacy `restore.js`: the latter can overwrite or drop data and cannot read this new archive.

## Important safety requirements

- This backup is consistent only if **all** writers are stopped for its entire duration: old server/app/API, scheduled jobs, imports, admin tools, triggers, TTL expiry, and any other database writer. Wait for in-flight writes to finish. The confirmation flag is a human assertion, **not an enforced lock**. Resume writers only after backup finishes, and preferably after an isolated restore and comparison. Source changes after backup finishes are not included.
- The script connects read-only to the primary, checks for TTL indexes, unsupported views, capped or time-series collections, empty/wrong databases, and metadata/count changes before/after the dump. It aborts rather than claiming success on these conditions. Counts cannot detect same-count modifications, and no check proves that all writes were stopped throughout the dump. Do not drop or change indexes to bypass a check without separate approval and backup.
- You need local disk space and a read-only database user with permissions to list all app collections, list their indexes and read all documents. Use an account with no write privileges. MongoDB Database Tools **100.3.0 or newer** (`mongodump` and `mongorestore`) must be installed and in PATH. They are separate from Node/npm. Download from [MongoDB Database Tools](https://www.mongodb.com/try/download/database-tools). `mongodump --version` checks installation. Tool/server version compatibility matters; check MongoDB's docs.
- The script requires Node 18+, plus server dependencies from `npm ci`. It refuses old `--uri`, `--all`, and destructive flags. It creates only local files and reads the source database; it never writes MongoDB data.
- URI is read from an environment variable, not printed or supplied to a child process as an argument. `mongodump` receives it through a temporary restricted config file, normally removed even after an error. A machine crash or forced kill can leave `milkey-mongodump-*` under the OS temp directory: securely remove any such leftover after verifying no backup process is running. POSIX permissions are restricted; **on Windows, use a private account and ensure the temp and backup directories have restrictive ACLs**. Environment secrets are still accessible to your local account/processes. Do not run on a shared or untrusted computer. Never commit backups, secrets or temp configs. Protect backups as sensitive customer data.

## PowerShell 7 example (repository root)

After stopping all source writers and installing the Database Tools:

```powershell
cd server
npm ci
mongodump --version

# Never paste or share the URI in chat; enter it at this hidden prompt.
$env:SOURCE_MONGODB_URI = Read-Host -MaskInput "Old server MongoDB URI"
$env:SOURCE_DATABASE = Read-Host "Old server application database name"

# Check only: no database or backup writes.
node scripts/backup.js --dry-run --confirm-writes-stopped

# Actual backup. --out is optional; default is the repository's backups folder.
node scripts/backup.js --confirm-writes-stopped
```

The `--confirm-writes-stopped` flag must only be used if you actually stopped **every writer**, for both commands. If the URI contains a database name, it must agree with `SOURCE_DATABASE` or mongodump may reject it. Source hostname, database and credentials should be independently checked before starting. The dry run does not run mongodump or prove that a backup will work. Backup includes one database only; repeat separately for other required application databases, keeping all writers stopped throughout.

Default output: `backups/backup-<random>/backup.archive.gz` plus `MANIFEST.json`. The archive uses BSON and includes collection metadata/indexes as supported by mongodump. SHA-256 in the manifest allows later file-corruption checking, but is not proof of completeness or restoreability:

```powershell
# Replace with the actual paths printed by the script.
Get-FileHash "path/to/backup.archive.gz" -Algorithm SHA256
Get-Content "path/to/MANIFEST.json"
```

Compare the checksum manually to `sha256` in the manifest. A successful process means the archive was produced, **not** that a restore has been verified. If interrupted, a nonzero exit occurs or a `MANIFEST.json` is absent, do not rely on the files. `INCOMPLETE.archive.gz` is partial. The dump is not resumable: restart it as a new backup with writes stopped. Failed backup files are left for inspection and are not automatically deleted. Keep encrypted, access-controlled copies in separate locations and check the hashes after copying.

## Restore test and migration

1. Provision a **separate, isolated empty database/cluster** for restore testing; never select the old server or `server-clone` as a restore target. Atlas cluster-level restore can erase a target cluster. This archive is a mongodump archive, not an Atlas UI snapshot. Do not use the legacy `restore.js`/`restore.sh` or `--drop`.
2. Use compatible `mongorestore` with `--gzip`, `--archive`, `--stopOnError`, and namespace mapping to the isolated database. Verify the destination is truly empty and that it is the correct separate deployment before running. For the migration tool, the isolated source database name must differ from the target's DB name. Restore requires insert/index-create rights on the **isolated database only**, never on the source or clone. Consult the MongoDB tool documentation for your topology, URI credentials and index/namespace compatibility. Do not put passwords in shell arguments or history.
3. Compare restored collection inventory, indexes and **all records**, not just counts, with the still-quiescent source using an independently reviewed exact comparison; test application behavior. Verify the SHA-256 first. Until this has succeeded, no backup is known to be restorable or complete. Do not claim that a manifest or a dry run is a restore test.
4. Keep the successfully restored snapshot immutable, with no app, trigger or TTL writing to it. For the actual insert-only migration to `server-clone`, follow `server-clone/scripts/SYNC_GUIDE.md`, including a separate clone backup, target downtime and verification.

The process was tested with simulated databases and dump execution only, not a live Atlas database or real mongodump/mongorestore. Run and review a full test on disposable infrastructure before using for production.
