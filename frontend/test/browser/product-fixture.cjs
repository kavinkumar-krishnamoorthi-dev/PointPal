'use strict';
const assert = require('node:assert/strict');

// Build a fresh, empty 008 database through the guarded local migrations.
module.exports = async function prepareProducts() {
  assert.equal(process.env.NODE_ENV, 'test');
  assert.equal(process.env.POINTPAL_016_ISOLATED, '1');
  const { fresh, invoke } = require('../../../backend/test/016/helpers.cjs');
  const { apply, customers } = require('../../../backend/test/034/helpers.cjs');
  const cleanups = [];
  try {
    const { db, client } = await fresh({ after: cleanup => cleanups.push(cleanup) });
    assert((await invoke(client)).completed);
    await customers.apply(client);
    const result = await apply(client);
    assert(result.completed && !result.pending.length);
    process.env.POINTPAL_BROWSER_DB = db.databaseName;
  } finally {
    for (const cleanup of cleanups) await cleanup();
  }
};
