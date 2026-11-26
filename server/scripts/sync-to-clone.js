'use strict';

// Disabled: the old script could overwrite/drop target data and did not
// exclude the complete Collection section. Use the reviewed snapshot-only
// insert-only migration under server-clone instead.
console.error('STOP: This legacy migration is disabled. Read server-clone/scripts/SYNC_GUIDE.md and use the snapshot migration there.');
process.exitCode = 1;
