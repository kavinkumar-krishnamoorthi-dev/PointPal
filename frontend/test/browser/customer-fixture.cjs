'use strict';
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const incremental = '../../../backend/dist/database/migrations/incremental/';
const { checkedDatabase, localClient } = require(incremental + 'target');
const { inspectCustomer } = require(incremental + 'customer-manifest');
const { ledger } = require('../../../backend/dist/database/atlas/plan');

// Only copy verified schema metadata and the seven terminal migration records.
// Never read application rows, apply migrations or reuse a writable database.
module.exports = async function prepareCustomers() {
  assert.equal(process.env.NODE_ENV, 'test');
  assert.equal(process.env.POINTPAL_016_ISOLATED, '1');
  const source = process.env.POINTPAL_029_SOURCE;
  assert.match(source ?? '', /^pointpal_test_016_[a-f0-9]{12}$/);
  const target = 'pointpal_test_016_' + randomBytes(6).toString('hex');
  assert.notEqual(source, target);
  const from = localClient(source), to = localClient(target);
  try {
    const check = client => checkedDatabase(client, { target: 'local', mode: 'status' });
    const db = await check(from);
    assert((await inspectCustomer(db)).done);
    const copy = await check(to);
    assert.equal((await copy.listCollections().toArray()).length, 0);
    for (const {name, options} of await db.listCollections().toArray()) {
      await copy.createCollection(name, options);
      const indexes = (await db.collection(name).indexes()).filter(i => i.name !== '_id_')
        .map(({ v, ns, ...index }) => index);
      if (indexes.length) await copy.collection(name).createIndexes(indexes);
    }
    const history = await db.collection(ledger).find({}).sort({_id:1}).toArray();
    assert.equal(history.length,7);
    assert(history.every(row => row.appliedAt instanceof Date && Object.keys(row).length===2));
    await copy.collection(ledger).insertMany(history);
    assert((await inspectCustomer(copy)).done);
    process.env.POINTPAL_BROWSER_DB = target;
  } finally { await from.close(); await to.close(); }
};
