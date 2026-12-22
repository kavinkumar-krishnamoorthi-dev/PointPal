const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { parseDocument } = require('yaml');
const { harness, key, payment, replaceUpi, invoice, safe } = require('../020b/helpers.cjs');

test('All Settings operations use authenticated, non-cacheable, origin-checked requests', async t => {
  const h = await harness(t);
  const owner = await h.account(true);
  const spec = parseDocument(readFileSync(join(__dirname, '../../../docs/openapi.yaml'), 'utf8'));
  assert.equal(spec.errors.length, 0);
  const operations = new Set();
  for (const { key: { value: path }, value: methods } of spec.get('paths').items) {
    if (!path.startsWith('/settings')) continue;
    const route = '/api/v1' + path.replace('{purpose}', 'logo').replace('{id}', 'a'.repeat(24));
    for (const { key: { value: method }, value: op } of methods.items) {
      if (!op.get('operationId')) continue;
      operations.add(op.get('operationId'));
      assert.deepEqual(op.get('security').toJSON(), [{ bearerAuth: [] }]);
      assert.equal(op.get('x-implementation-status'), 'implemented');
      for (const [actor, status] of [[null, 401], [owner, 403]]) {
        const request = h.send(actor, method, route);
        if (actor) request.set('Origin', 'https://untrusted.example.test');
        await request.expect(status).expect('Cache-Control', 'private, no-store')
          .expect('X-Content-Type-Options', 'nosniff').expect('Referrer-Policy', 'no-referrer');
      }
    }
  }
  assert.equal(operations.size, 11);
  assert.equal((await h.events(owner)).length, 0);
});

test('A lost payment reply reconciles across a later template save without exposing another owner or posting', async t => {
  const h = await harness(t);
  const first = await h.account(true);
  const other = await h.account(false);
  const before = await h.view(other);
  const { version } = await h.view(first);
  const proof = await h.grant(first, version);
  const handle = 'synthetic' + key().replace(/[^a-z0-9]/gi, '') + '@example';
  const request = payment(version, replaceUpi(handle));
  const id = key();
  const receipt = (await h.sendEdit(first, request, proof, id).expect(200)).body;
  await h.change(first, invoice(receipt.version, { template: 'thermal-80' })).expect(200);
  const current = (await h.get(first, id).expect(200)).body;
  assert.deepEqual(current.receipt, receipt);
  assert.equal(current.version, version + 2);
  assert.equal(current.invoice.template, 'thermal-80');
  assert.equal(current.payment.upiHint, '****@****');
  assert.deepEqual((await h.sendEdit(first, request, undefined, id).expect(200)).body, receipt);
  assert.deepEqual((await h.get(other, id).expect(200)).body, before);
  const events = await h.events(first);
  assert.equal(events.filter(row => row.action.includes('payment')).length, 1);
  assert.equal((await h.events(other)).length, 0);
  safe([h.logs, events, current, await h.receipts(first)], [proof, handle, first.input.password, first.login.body.accessToken]);
  for (const name of ['stockMovements', 'invoices', 'payments', 'counters']) {
    assert.equal(await h.db.collection(name).countDocuments({}), 0);
  }
});
