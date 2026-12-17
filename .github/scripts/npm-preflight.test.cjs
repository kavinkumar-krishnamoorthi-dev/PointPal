'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { assess, gate, verifyLock } = require('./npm-preflight.cjs');

const reviewed = { node: '22.23.5', npm: '10.9.9', tar: '7.5.22', cli: 'verified-cli' };
const lock = project => readFileSync(join(__dirname, '../..', project, 'package-lock.json'), 'utf8');

test('reviewed distribution is explicitly marked vulnerable under the development exception', () => {
  assert.deepEqual(assess(reviewed), { allowed: true, status: 'accepted-vulnerable' });
});
test('patched tar is distinguished from a previously accepted bundle', () => {
  assert.equal(assess({ ...reviewed, tar: '8.0.1' }).status, 'unapproved-vulnerable');
  assert.deepEqual(assess({ ...reviewed, tar: '8.0.2' }), { allowed: false, status: 'patched' });
});
test('wrong Node or npm fails closed', () => {
  assert.equal(assess({ ...reviewed, node: '22.23.4' }).allowed, false);
  assert.equal(assess({ ...reviewed, npm: '11.14.1' }).allowed, false);
});
test('missing or ambiguous versions cannot use the exception', () => {
  for (const key of ['node', 'npm', 'tar']) {
    for (const value of [undefined, '', 'unknown', '8.0.2-beta']) {
      assert.throws(() => assess({ ...reviewed, [key]: value }));
    }
  }
});
test('other affected tar releases remain blocked', () => {
  assert.equal(assess({ ...reviewed, tar: '7.5.13' }).allowed, false);
});
test('unreviewed tooling and lockfile changes cannot reach the install callback', () => {
  let installs = 0;
  const run = (tool, text) => gate(tool, 'backend', text, () => installs++, () => {});
  assert.throws(() => run({ ...reviewed, npm: '11.14.1' }, lock('backend')));
  assert.throws(() => run({ ...reviewed, tar: undefined }, lock('backend')));
  assert.throws(() => run(reviewed, lock('frontend')));
  assert.throws(() => run(reviewed, lock('backend') + ' '));
  assert.equal(installs, 0);
});
test('both matrix projects pass the checked CLI to installation only after approval', () => {
  for (const project of ['frontend', 'backend']) {
    const calls = [];
    gate(reviewed, project, lock(project), cli => calls.push(cli), () => {});
    assert.deepEqual(calls, [reviewed.cli]);
    assert.throws(() => verifyLock('unknown', lock(project)));
  }
});
