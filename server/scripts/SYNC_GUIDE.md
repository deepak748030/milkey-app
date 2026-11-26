# Legacy sync disabled

`server/scripts/sync-to-clone.js` is disabled: its historical overwrite/drop and partial-exclusion behavior is not safe for the agreed migration. Do not use historical commands or other backup/restore scripts as substitutes.

For the reviewed insert-only, point-in-time snapshot migration, requirements, exclusions, backup/downtime checklist, and audit/apply/verification commands, see [`server-clone/scripts/SYNC_GUIDE.md`](../../server-clone/scripts/SYNC_GUIDE.md). No production migration has been run.
