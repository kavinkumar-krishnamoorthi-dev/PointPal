'use strict';
// Explicit, opt-in loopback measurement. All setup goes through the guarded 006 test helpers.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { harness, invoice, key } = require('../020b/helpers.cjs');
const media = require('../020a/fixtures.cjs');
const { base } = require('../017/helpers.cjs');
const { indiaDay } = require('../../dist/modules/settings/tax-rate.service');

function report(label, times) {
  const values = times.slice(10).sort((a, b) => a - b);
  assert.equal(values.length, 100);
  const ms = rank => +values[rank - 1].toFixed(1);
  console.log(JSON.stringify({ label, n: values.length, p50: ms(50), p95: ms(95), max: ms(100) }));
}

async function measure(label, run) {
  const times = [];
  for (let i = 0; i < 110; i++) {
    const start = performance.now();
    await run(i);
    times.push(performance.now() - start);
  }
  report(label, times);
}

for (const long of [false, true]) {
  test('Settings loopback ' + (long ? 'long' : 'normal'), async t => {
    const h = await harness(t);
    const owner = await h.account(true);
    const label = long ? 'long ' : 'normal ';
    const rates = base + '/tax-rates';
    let { version } = await h.view(owner);
    for (let i = 0; i < 25; i++) {
      const data = { version, treatment: 'taxable', rate: '5.100000', effectiveFrom: indiaDay(new Date()),
        categoryName: ('Fixture ' + i).padEnd(long ? 100 : 12, 'A'), sourceRef: 'Fixture'.padEnd(long ? 120 : 10, 'B') };
      version = (await h.send(owner, 'post', rates).set('Idempotency-Key', key()).send(data).expect(201)).body.version;
    }
    const change = async i => {
      const terms = (i % 2 ? 'Keep' : 'Read').padEnd(long ? 1500 : 30, 'W');
      const res = await h.change(owner, invoice(version, { terms, footer: 'Sample'.padEnd(long ? 240 : 12, 'F') })).expect(200);
      assert.equal(res.body.version, ++version);
    };
    await change(1);
    const logs = h.db.collection('auditLogs');
    const filter = { tenantId: owner.tenant._id, domain: 'settings' };
    const example = await logs.findOne(filter);
    const existing = await logs.countDocuments(filter);
    const seed = Array.from({ length: 1000 - existing }, (_, i) => {
      const { _id, ...row } = example;
      const at = new Date(Date.now() - (i + 60) * 1000);
      return { ...row, correlationId: randomUUID(), occurredAt: at, createdAt: at };
    });
    await logs.insertMany(seed);
    assert.equal(await logs.countDocuments(filter), 1000);
    await measure(label + 'read', () => h.get(owner).expect(200));
    await measure(label + 'tax', async () => assert.equal((await h.send(owner, 'get', rates).expect(200)).body.items.length, 25));
    await measure(label + 'activity', async () => assert.equal((await h.events(owner)).length, 25));
    await measure(label + 'profile', () => h.send(owner, 'get', '/api/v1/auth/profile').expect(200));
    await measure(label + 'save', change);
    assert.equal(await logs.countDocuments(filter), 1110);
    for (const name of ['counters', 'invoices', 'payments', 'stockMovements']) {
      assert.equal(await h.db.collection(name).countDocuments({ tenantId: owner.tenant._id }), 0);
    }
  });
}

test('Synthetic media through multipart HTTP', async t => {
  const times = [], checks = [];
  // A cohort fits the unmodified limits of five uploads per owner and ten per application IP.
  for (let batch = 0; batch < 11; batch++) {
    await t.test('isolated cohort ' + batch, async ctx => {
      const h = await media.harness(ctx);
      for (const kind of ['logo', 'signature']) {
        const owner = await h.account();
        let { version } = await h.view(owner);
        for (let i = 0; i < 5; i++) {
          const signature = kind === 'signature';
          const png = await media.image(signature ? 1600 : 2048, signature ? 800 : 2048,
            { r: 40 * i, g: 70, b: 90, alpha: 1 }).png().toBuffer();
          const before = performance.now();
          const g = signature ? await h.grant(owner, version, 'signatureWrite') : undefined;
          const start = performance.now();
          const response = await h.put(owner, version, png, { kind, g }).expect(200);
          times.push(performance.now() - start);
          if (signature) checks.push(start - before);
          assert.equal(response.body.version, ++version);
        }
      }
    });
  }
  report('mixed upload', times);
  for (const [type, offset] of [['logo', 0], ['signature', 5]]) {
    const values = times.slice(10).filter((_, i) => Math.floor((i % 10) / 5) * 5 === offset).sort((a,b) => a-b);
    console.log(JSON.stringify({ type, n: values.length, p95: +values[47].toFixed(1) }));
  }
  console.log(JSON.stringify({ type: 'verification', n: 50, p95: +checks.slice(5).sort((a,b) => a-b)[47].toFixed(1) }));
});
