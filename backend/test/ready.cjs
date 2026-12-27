'use strict';
const { getConnectionToken } = require('@nestjs/mongoose');
const { setTimeout: delay } = require('node:timers/promises');

// The API answers 503 until its schema check finishes, which is after the connection opens.
async function databaseReady(app) {
  await app.get(getConnectionToken()).asPromise();
  const { DatabaseLifecycle } = require('../dist/database/connection-lifecycle');
  const database = app.get(DatabaseLifecycle);
  for (const end = Date.now() + 10_000; !database.available;) {
    if (Date.now() > end) throw new Error('Test database did not become available');
    await delay(5);
  }
}
module.exports = { databaseReady };
