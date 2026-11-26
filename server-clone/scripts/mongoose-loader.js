'use strict';

// Scripts can be run from either server after installing that server's own
// dependencies. Prefer the clone's dependency, then the source server's.
let modulePath;
try {
  modulePath = require.resolve('mongoose');
} catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') throw error;
  modulePath = require.resolve('../../server/node_modules/mongoose');
}
module.exports = require(modulePath);
