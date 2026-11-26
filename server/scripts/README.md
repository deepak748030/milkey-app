# Database backup and migration scripts

For the current `backup.js` and its required write freeze, installation, limitations and restore-test procedure, see [BACKUP_GUIDE.md](BACKUP_GUIDE.md). With no flags it interactively backs up only the old server in a custom raw-BSON format; the explicit-options workflow creates a mongodump archive. Neither new backup format is compatible with the old `restore.js`. The old restore/migrate and shell scripts may overwrite or drop data; do not use them for the current task.

For the reviewed snapshot-to-clone migration, see [server-clone/scripts/SYNC_GUIDE.md](../../server-clone/scripts/SYNC_GUIDE.md). The historical `sync-to-clone.js` is disabled.

No backup or production migration has been executed by this change. No script can guarantee zero loss without a consistent source, verified backups and a successful isolated restore test.
