'use strict';
const assert = require('node:assert/strict');

// Build a fresh, empty 010 database through the guarded local migrations.
module.exports = async function preparePurchases() {
  await require('./inventory-fixture.cjs')();
  const { localClient } = require('../../../backend/dist/database/migrations/incremental/target');
  const { apply } = require('../../../backend/test/047/helpers.cjs');
  const client = localClient(process.env.POINTPAL_BROWSER_DB);
  try {
    const result = await apply(client);
    assert(result.completed && !result.pending.length);
  } finally { await client.close(); }
};
