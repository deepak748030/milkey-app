# Server → server-clone: snapshot migration (Collection section excluded)

For the newer interactive two-URI workflow and its different local BSON backup format, see [EASY_TRANSFER_GUIDE.md](EASY_TRANSFER_GUIDE.md). Both workflows still require verified backups, stopped writers, and testing on disposable databases before production.

**Do not use the old backup/migrate scripts or old examples for this migration.** They may have different behavior, including overwrite/drop options and incomplete exclusions. The old `server/scripts/sync-to-clone.js` has been disabled to prevent accidental use. This guide is only for the new `server-clone/scripts/sync-from-server.js`. Nothing here runs automatically.

## What is and is not copied

The app's Collection section must stay empty on the target. The script excludes **all** these MongoDB collections: `farmers`, `purchasefarmers`, `milkcollections`, `payments`, `advances`, `ratecharts`, `ratechartsettings`, `milkratesettings`, and Collection reservation helpers `collectionmobilereservations` and `collectioncodereservations`. It checks that none of them already contains target documents and stops before any insert if they do. It never deletes the existing target data or the source data. If the target app creates Collection settings automatically, stop it before the check.

The source `admins` collection and derived `sellingmobilereservations` helper are also excluded from migration. Existing clone documents in these two namespaces are allowed and left unchanged; unlike the Collection section, they do not cause a stop. Full backups still include them; selling customer records themselves remain included.

The other model-backed source collections are included (including users, selling, subscription, product and shared print settings). MongoDB `system.*` namespaces, DB users/roles, indexes, deployment configuration and external files are **not** copied by this script. An unknown source namespace, included source view, capped/time-series collection, missing target collection or TTL index in either database stops the script instead of silently skipping data. Review unknown namespaces and any data outside MongoDB separately before proceeding.

The current clone has a **separate** `purchasefarmers` model: the old guide's claim that it is an alias of `farmers` is wrong. Neither is copied here. No financial values, IDs, dates, types, or existing documents are transformed or recalculated. Native BSON is copied, not Mongoose saves; this avoids hooks, defaults and rounding. Clone-only optional fields remain absent on legacy documents. Schema defaults or application behavior may still affect how absent fields are interpreted when read; this requires staging and app-level verification. If BSON cannot round-trip byte-for-byte, copying stops. No broad automatic schema conversion can guarantee correctness for unknown production data.

## Prerequisites — mandatory

1. Obtain and independently verify a **consistent, immutable point-in-time backup/snapshot** of the complete source. Restore it to a separate temporary source database/cluster and disable all writes and TTL expiry on that restored copy. Use that snapshot as the script's SOURCE, **not the live production database**. The snapshot must remain the same for audit, all resumed runs and verification. MongoDB's backup requirements depend on its topology; use the provider's consistent backup/restore procedure. The logical `server/scripts/backup.js` alternative requires a complete source write freeze and isolated restore test; see `server/scripts/BACKUP_GUIDE.md`. The `--confirm-source-snapshot` flag is an operator assertion; the script cannot prove that the snapshot is consistent or immutable.
2. Independently back up and test restore of the clone target. Stop clone application writes, background jobs and TTL expiry for the entire audit/copy/verify operation. Keep the target offline through final verification. The confirmation flags are assertions, not automated backup or downtime checks.
3. Use separate credentials: snapshot account with **read-only** access, and target account with only read and insert permissions on the intended DB. Do not grant update, delete, drop or source write privileges. Never put credentials in chat, tracked files, shell history or command-line arguments. Inject `SOURCE_MONGODB_URI` and `TARGET_MONGODB_URI` as environment secrets locally. These are not printed by the script.
4. Provide explicit `SOURCE_DATABASE` and `TARGET_DATABASE` environment variables. Their names must be different even when the servers differ; same-name databases are intentionally rejected to prevent URI-alias mistakes. Check the names and destinations independently.
5. Target collections for **all included source namespaces must already exist** with reviewed clone-compatible indexes, collations and validators. The script does not create or modify indexes or schema. Review clone schema compatibility, permissions, data residency, external file links, and indexes in staging first. In particular, unique-index/validator conflicts cannot all be detected by this audit and will halt an insert; some earlier inserts may already have succeeded. TTL/capped targets are rejected because data could disappear automatically.
6. Run and review the read-only audit before applying. The script never changes an existing document: a different document with the same `_id` is a conflict, not an overwrite. Existing unrelated target documents are retained. Resolve conflicts through a separately approved process; do not force or delete anything. Audit can be slow: it scans included data in both databases, not just counts.

## Commands (PowerShell, from `server-clone`)

Install the existing server-clone dependencies using the project's lockfile. Set the four environment variables via your local secure secret mechanism, then:

```powershell
# Read-only audit; no source or target document writes
node scripts/sync-from-server.js --dry-run --confirm-source-snapshot --batch 100 --delay-ms 250

# Only after the prerequisites and audit are reviewed:
node scripts/sync-from-server.js --apply --confirm-source-snapshot --confirm-target-offline --confirm-target-backup --batch 100 --delay-ms 250

# Independent read-only comparison against the SAME snapshot
node scripts/sync-from-server.js --verify --confirm-source-snapshot --batch 100 --delay-ms 250
```

`--batch` accepts 1–500; `--delay-ms` accepts 0–60000. Data is streamed, buffered batches are bounded, and target inserts use majority acknowledgement one document at a time. There are no updates, deletes, drop or same-database overrides. The process performs an entire preflight audit, then copies and rechecks every included document and source fingerprint. A complete successful run exits 0. Any conflict, unexpected namespace, data change, missing document or database error exits nonzero.

For intentional breaks, add e.g. `--max-writes 1000` to `--apply`. The script exits **2 (incomplete)** after that many inserts. Rerun the same apply command against the **same immutable snapshot**; it scans again, skips documents that are byte-for-byte identical, and never overwrites them. It may also be rerun after interruption or an ambiguous write acknowledgment. An error can occur after some inserts: do not assume rollback or success. Re-audit and investigate before resuming. There is no persistent checkpoint; rescanning takes time but avoids an unsafe cursor checkpoint tied to a changed snapshot. A final full apply without a limit and independent `--verify` must both succeed.

## Meaning and limits of verification

Verification compares every included snapshot document to its target document by `_id` and exact raw BSON bytes, checks that the Collection-section target collections are empty, and reports exact/missing/conflicting counts. It does not compare or require an empty `admins` collection. The apply run also compares source counts and hashes across its passes. Target-only documents remain untouched, so target counts may be higher. Byte-level comparison is conservative and may flag equivalent documents with different BSON order as conflicts; never overwrite to silence it. The check does **not** prove external assets, indexes, authorization, later production writes, app behavior, or safety against concurrent writers. It cannot prove source/target identity or backups from a flag; use distinct DB names, independently verified connection details and restricted roles.

Only after staging tests, a successful exact verification, and application-level checks of users, Selling, history, balances and settings should you separately approve opening the target. Snapshot-only migration does not include changes made on the old server after that snapshot. There has been no live database, MongoDB server, printer or production migration test as part of creating this script.
