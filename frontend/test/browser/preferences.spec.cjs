const { test, expect } = require('@playwright/test');
const { resolve } = require('node:path');
const { randomBytes } = require('node:crypto');
const { registerViaApi } = require('./owner.cjs');
const { withDatabase, settings } = require('./database.cjs');

test.skip(!settings, 'Requires the isolated migration 006 harness');
const button = (p, name) => p.getByRole('button', { name, exact: true });
const save = p => button(p, 'Save changes');
const dialog = p => p.getByRole('dialog');
const confirm = async p => expect(p.getByText('Changes saved.', { exact: true })).toBeVisible();
const verify = async (p, user, read = false) => {
  await expect(p.locator('#verify-current')).toBeFocused();
  await p.locator('#verify-current').fill(user.password);
  await button(dialog(p), read ? 'Verify and view' : 'Verify and save').click();
};
async function inspect(p, name) {
  await expect.poll(() => p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth &&
    Array.from(document.querySelectorAll('pp-settings button, pp-settings input, pp-settings select, pp-settings textarea'))
      .filter(el => el.clientWidth).every(el => el.getBoundingClientRect().right <= innerWidth + 1))).toBe(true);
  if (process.env.POINTPAL_SETTINGS_SHOTS !== '1') return;
  const safe = await p.evaluate(() => !document.querySelector('pp-asset img[alt*="signature"]') &&
    !Array.from(document.querySelectorAll('#verify-current, #accountNumber, #confirm, #ifsc, #upiId, #instructions, #holder, #bankName'))
      .some(input => input.value));
  if (!safe) throw new Error('Private screen excluded from test evidence');
  await p.screenshot({ path: resolve(__dirname, '../../dist/023a', name + '.png'), animations: 'disabled', fullPage: true,
    mask: [p.locator('.activity-id')], maskColor: '#dbe4ef' });
}
async function widths(p, name) {
  for (const width of [320, 360, 768, 1024, 1440]) {
    await p.setViewportSize({ width, height: 920 });
    await inspect(p, name + '-' + width);
  }
  await p.setViewportSize({ width: 720, height: 720 });
  await p.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  await inspect(p, name + '-large');
  await p.evaluate(() => { document.documentElement.style.fontSize = ''; });
  await p.setViewportSize({ width: 1280, height: 860 });
}
function scoped(user, work) {
  return withDatabase(async db => {
    if (!/^pointpal_test_016_[a-f0-9]{12}$/.test(db.databaseName)) throw new Error('Unexpected fixture');
    const owner = await db.collection('users').findOne({ emailNormalized: user.email });
    const tenant = await db.collection('tenants').findOne({ ownerId: owner._id });
    const scope = { tenantId: tenant._id };
    return work(db, scope, await db.collection('settings').findOne(scope));
  });
}

async function selectImage(page, replace) {
  const { png, jpeg } = require('../../../backend/test/020a/fixtures.cjs');
  const buffer = await (replace ? jpeg() : png());
  await page.locator('input[type=file]').setInputFiles({
    buffer, name: replace ? 'example.jpg' : 'example.png', mimeType: replace ? 'image/jpeg' : 'image/png',
  });
  await expect(page.getByText('Local preview · not saved')).toBeVisible();
}

test('Logo selection rejects invalid files, saves canonical images and retains history after removal', async ({ page }) => {
  test.skip(process.env.POINTPAL_020A_ISOLATED !== '1', 'Private synthetic media directory required');
  const user = await registerViaApi(page, true);
  await page.goto('/settings/business');
  await page.locator('input[type=file]').setInputFiles({ name: 'bad.png', mimeType: 'image/png', buffer: Buffer.alloc(78) });
  await expect(page.getByText('Choose a valid PNG or JPEG file.')).toBeVisible();
  for (const replace of [false, true]) {
    await selectImage(page, replace);
    // Check decoder/storage completion independently of the canonical read and UI acknowledgement.
    let processed;
    const observe = r => {
      if (r.url().endsWith('/assets/logo') && r.request().method() === 'GET') processed = r;
    };
    page.on('response', observe);
    const [put] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith('/assets/logo') && r.request().method() === 'PUT'),
      button(page, replace ? 'Replace logo' : 'Upload logo').click(),
    ]);
    expect(put.status()).toBe(200);
    await confirm(page);
    await expect(page.getByAltText('Saved logo')).toBeVisible();
    page.off('response', observe);
    expect(processed?.ok() && !(await processed.body()).includes('synthetic marker')).toBe(true);
  }
  await inspect(page, 'logo');
  await page.goto('/settings/templates');
  await page.getByLabel('Show logo').check();
  await save(page).click();
  await confirm(page);
  await page.goto('/settings/business');
  await button(page, 'Remove logo').click();
  await button(page, 'Review removal of logo').click();
  await button(dialog(page), 'Confirm removal').click();
  await confirm(page);
  await expect(page.locator('pp-asset img')).toHaveCount(0);
  expect(await scoped(user, async (db, scope, s) => !s.logoId && s.template.showLogo === false &&
    await db.collection('attachments').countDocuments({ ...scope, purpose: 'logo', status: 'superseded' }) === 2)).toBe(true);
});

test('Signature upload, explicit protected read, replacement and removal never expose the private image to the preview', async ({ page }) => {
  test.skip(process.env.POINTPAL_020A_ISOLATED !== '1', 'Private synthetic media directory required');
  const user = await registerViaApi(page, true);
  let reads = 0;
  let protectedCalls = true;
  page.on('request', r => {
    if (!r.url().includes('/settings/assets/signature')) return;
    if (r.method() === 'GET') reads++;
    protectedCalls &&= !!r.headers()['settings-grant'] && !r.url().includes('?');
  });
  await page.goto('/settings/templates');
  await selectImage(page, false);
  await button(page, 'Upload signature').click();
  // Like logo uploads, verify server processing and the subsequent UI acknowledgement separately.
  const saveSignature = async () => {
    const start = performance.now();
    const [upload] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith('/settings/assets/signature') && r.request().method() === 'PUT'),
      verify(page, user),
    ]);
    const processed = Math.round(performance.now() - start);
    expect(upload.status()).toBe(200);
    await confirm(page);
    console.log('Signature processing and total ms', processed, Math.round(performance.now() - start));
  };
  await saveSignature();
  await page.reload();
  await expect(button(page, 'View signature')).toBeVisible();
  await inspect(page, 'signature');
  const denied = await page.request.get('/api/v1/settings/assets/signature');
  expect(denied.status()).toBe(401);
  await page.getByLabel('Show signature').check();
  await save(page).click();
  await verify(page, user);
  await confirm(page);
  await button(page, 'Preview invoice').click();
  await expect(page.getByText('Sample signature', { exact: true })).toBeVisible();
  expect(reads).toBe(0);
  const imageRequest = page.waitForRequest(r => r.method() === 'GET' && r.url().endsWith('/assets/signature'));
  await button(page, 'View signature').click();
  await verify(page, user, true);
  await expect(page.getByAltText('Saved signature')).toBeVisible();
  const authorized = await imageRequest;
  const noProof = await page.request.get('/api/v1/settings/assets/signature', {
    headers: { authorization: await authorized.headerValue('authorization') },
  });
  expect(noProof.status()).toBe(403);
  expect(reads).toBe(1);
  await button(page, 'Hide signature').click();
  await expect(page.locator('pp-asset img')).toHaveCount(0);
  await selectImage(page, true);
  await button(page, 'Replace signature').click();
  await saveSignature();
  await button(page, 'Remove signature').click();
  await button(page, 'Review removal of signature').click();
  await button(dialog(page), 'Confirm removal').click();
  await verify(page, user);
  await confirm(page);
  await expect(page.getByLabel('Show signature')).toBeDisabled();
  expect(protectedCalls).toBe(true);
  expect(await scoped(user, async (db, scope, s) => !s.signatureId && s.template.showSignature === false &&
    await db.collection('attachments').countDocuments({ ...scope, purpose: 'signature', status: 'superseded' }) === 2)).toBe(true);
});

async function privateChecks(page, secrets) {
  const exposed = [];
  const projections = [];
  page.on('response', response => {
    if (response.ok() && response.request().method() === 'GET' && response.url().endsWith('/api/v1/settings')) {
      projections.push(response.json().then(({ payment }) => {
        const allowed = ['bankPresent', 'bankHint', 'upiPresent', 'upiHint', 'instructionsPresent', 'showBank', 'showUpi'];
        return Object.keys(payment).every(field => allowed.includes(field)) &&
          (!payment.bankPresent || /^\*{4}\d{4}$/.test(payment.bankHint)) &&
          (!payment.upiPresent || payment.upiHint === '****@****') &&
          secrets.every(value => !JSON.stringify(payment).includes(value));
      }).catch(() => false));
    }
  });
  const track = value => { if (secrets.some(s => value.includes(s)) || /[?&](grant|currentPassword)=/.test(value)) exposed.push(true); };
  page.on('request', r => track(r.url()));
  page.on('console', m => track(m.text()));
  page.on('pageerror', e => track(e.message));
  await page.addInitScript(() => {
    window.testMessages = [];
    const send = BroadcastChannel.prototype.postMessage;
    BroadcastChannel.prototype.postMessage = function (message) {
      window.testMessages.push(JSON.stringify(message));
      return send.call(this, message);
    };
  });
  return async () => {
    expect(projections.length > 0 && (await Promise.all(projections)).every(Boolean)).toBe(true);
    const summary = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, window.testMessages, location.href,
      document.querySelector('pp-settings')?.textContent]));
    track(summary);
    expect(exposed.length === 0 && !/ciphertext|currentPassword|settings-grant|PAYMENT_KEYRING/i.test(summary)).toBe(true);
  };
}

const number = () => '00' + String(randomBytes(4).readUInt32BE()).padStart(10, '0');
async function bank(page, value) {
  // The editor moves focus on the next frame. Complete that interaction before typing.
  await expect(page.locator('#payment-edit')).toBeFocused();
  await page.locator('#holder').fill('Example Owner');
  await page.locator('#bankName').fill('Example Bank');
  await page.locator('#accountNumber').fill(value);
  await page.locator('#confirm').fill(value);
  await page.locator('#ifsc').fill('TEST' + '0' + 'X'.repeat(6));
  expect(await page.locator('#accountNumber').inputValue() === value).toBe(true);
  expect(await page.locator('#confirm').inputValue() === value).toBe(true);
  await expect(save(page)).toBeEnabled();
}
function sealed(group) {
  return !!group && group.schema === 1 && group.nonce.length() === 12 &&
    group.tag.length() === 16 && group.ciphertext.length() > 0;
}

test('Bank confirmation, wrong password, cancellation, encrypted save, lost response, visibility, replacement and removal', async ({ page }) => {
  const user = await registerViaApi(page, true);
  const first = number(), second = number();
  const secrets = [user.password, first, second];
  const check = await privateChecks(page, secrets);
  let writes = 0, receipt = false, key;
  page.on('request', r => {
    if (r.method() === 'PATCH') writes++;
    if (key && r.headers()['settings-receipt-key'] === key) receipt = true;
  });
  await page.goto('/settings/payment');
  await button(page, 'Add Bank account').click();
  await widths(page, 'bank-empty');
  await bank(page, first);
  await save(page).click();
  await expect(page.locator('#verify-current')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(save(page)).toBeFocused();
  expect(writes).toBe(0);
  await save(page).click();
  await page.locator('#verify-current').fill('incorrect');
  await button(dialog(page), 'Verify and save').click();
  await expect(dialog(page).getByRole('alert')).toContainText('Incorrect current password');
  expect(writes).toBe(0);
  await page.route('**/api/v1/settings', async route => {
    expect(route.request().method()).toBe('PATCH');
    key = route.request().headers()['idempotency-key'];
    secrets.push(route.request().headers()['settings-grant']);
    const response = await route.fetch();
    expect(response.status()).toBe(200);
    await route.abort();
  }, { times: 1 });
  await page.locator('#verify-current').fill(user.password);
  await button(dialog(page), 'Verify and save').click();
  await confirm(page);
  expect(writes === 1 && receipt).toBe(true);
  expect((await page.locator('pp-settings').innerText()).includes('****' + first.slice(-4))).toBe(true);
  expect(await scoped(user, async (db, scope, s) => sealed(s.payment.bank) && !JSON.stringify(s).includes(first) &&
    !s.payment.showBank && !(JSON.stringify(await db.collection('auditLogs').find(scope).toArray())).includes(first))).toBe(true);
  await check();
  await widths(page, 'bank-masked');
  await button(page, 'Edit visibility').click();
  await page.getByLabel('Show bank account').check();
  await save(page).click();
  await expect(page.locator('#verify-current')).toBeFocused();
  await inspect(page, 'verify');
  await verify(page, user);
  await confirm(page);
  await button(page, 'Replace Bank account').click();
  expect(await page.locator('#accountNumber').inputValue() === '').toBe(true);
  await inspect(page, 'replace-bank');
  await bank(page, second);
  await save(page).click();
  await verify(page, user);
  await confirm(page);
  expect(await scoped(user, async (db, scope, s) => sealed(s.payment.bank) && !s.payment.showBank)).toBe(true);
  await button(page, 'Remove Bank account').click();
  await button(page, 'Confirm removal').click();
  await verify(page, user);
  await confirm(page);
  expect(await scoped(user, async (db, scope, s) => !s.payment)).toBe(true);
  await check();
  await page.goto('/settings/history');
  await expect(page.locator('ol').getByText('Bank account removed', { exact: true })).toBeVisible();
  await check();
});

test('UPI and instructions remain encrypted and independently removable', async ({ page }) => {
  const user = await registerViaApi(page, true);
  const id = 'synthetic-' + randomBytes(6).toString('hex') + '@test';
  const text = 'Private sample ' + randomBytes(6).toString('hex');
  const check = await privateChecks(page, [id, text, user.password]);
  await page.goto('/settings/payment');
  for (const [name, field, value] of [['UPI', '#upiId', id], ['Payment instructions', '#instructions', text]]) {
    await button(page, 'Add ' + name).click();
    await page.locator(field).fill(value);
    await save(page).click();
    await verify(page, user);
    await confirm(page);
  }
  await expect(page.getByText('****@****', { exact: true })).toBeVisible();
  await check();
  expect(await scoped(user, async (db, scope, s) => sealed(s.payment.upi) && sealed(s.payment.instructions) &&
    [id, text].every(x => !JSON.stringify(s).includes(x)))).toBe(true);
  for (const name of ['UPI', 'Payment instructions']) {
    await button(page, 'Remove ' + name).click();
    await button(page, 'Confirm removal').click();
    await verify(page, user);
    await confirm(page);
    expect(await scoped(user, async (db, scope, s) => name === 'UPI'
      ? !s.payment.upi && sealed(s.payment.instructions) : !s.payment)).toBe(true);
  }
  await check();
});

test('A4 and thermal samples keep required rows and exact figures without posting', async ({ page }) => {
  const user = await registerViaApi(page, true);
  await page.goto('/settings/templates');
  await expect(page.locator('#template')).toHaveValue('standard-a4');
  await expect(page.locator('#template option').last()).toBeDisabled();
  await expect(page.getByLabel('Show logo')).toBeDisabled();
  await expect(page.getByLabel('Show signature')).toBeDisabled();
  await page.locator('#terms').fill('<sample>');
  await expect(page.locator('#terms-help')).toContainText('plain text');
  await inspect(page, 'public-error');
  await page.locator('#terms').fill('Please keep this invoice for your records.');
  await page.locator('#footer').fill('Thank you for shopping with us.');
  await page.getByLabel('Amount in words').check();
  await page.getByLabel('Show contact details').check();
  await widths(page, 'preferences');
  let requests = 0;
  page.on('request', r => { if (r.url().includes('/api/v1/settings')) requests++; });
  await button(page, 'Preview invoice').press('Enter');
  const paper = page.locator('article');
  await expect(paper).toContainText('CGST');
  await expect(paper).toContainText('SGST');
  await expect(paper).toContainText('Rupees two hundred ninety five only');
  await widths(page, 'a4');
  await page.getByLabel('Sample scenario').selectOption('inter');
  await expect(paper).toContainText('IGST');
  await page.getByLabel('Sample scenario').selectOption('none');
  await expect(paper).not.toContainText('GST');
  await expect(paper).not.toContainText('Tax invoice');
  await page.getByLabel('Sample scenario').selectOption('intra');
  await page.locator('#template').selectOption('thermal-80');
  await widths(page, 'thermal');
  await page.getByLabel('200 items').check();
  await button(page, 'Actual size').click();
  for (const layout of ['thermal-80', 'standard-a4']) {
    await page.locator('#template').selectOption(layout);
    await expect(page.locator('tbody tr')).toHaveCount(200);
    await expect(paper.last()).toContainText('Thank you for shopping');
    await expect(paper.last()).toContainText('2360000000000000.00');
    expect(await paper.evaluateAll(nodes => nodes.every(n => n.scrollWidth <= n.clientWidth + 1))).toBe(true);
  }
  expect(requests).toBe(0);
  expect(await scoped(user, async (db, scope) => (await Promise.all(['invoices','stockMovements','counters','payments']
    .map(name => db.collection(name).countDocuments(scope)))).every(count => count === 0))).toBe(true);
  await page.getByLabel('200 items').uncheck();
  await page.locator('#template').selectOption('thermal-80');
  await save(page).click();
  await confirm(page);
  expect(await scoped(user, async (db, scope, s) => s.template.templateId === 'thermal-80' &&
    s.template.amountInWords && s.template.showContact && s.terms.startsWith('Please keep'))).toBe(true);
});

test('Business history retries, filters and paginates real paired events independently from personal history', async ({ page }) => {
  await registerViaApi(page, true);
  await page.goto('/settings/history');
  await expect(page.getByText('No business changes to show.')).toBeVisible();
  await page.goto('/settings/templates');
  for (let i = 0; i < 13; i++) {
    await page.locator('#template').selectOption(i % 2 ? 'standard-a4' : 'thermal-80');
    await save(page).click();
    await confirm(page);
  }
  await page.route('**/settings/audit?*', r => r.fulfill({ status: 503, json: { message: 'raw database error' } }), { times: 1 });
  await page.goto('/settings/history');
  await expect(page.getByRole('alert')).toContainText('Activity unavailable');
  await button(page, 'Retry').click();
  const rows = page.locator('pp-settings ol li');
  await expect(rows).toHaveCount(25);
  await button(page, 'Load more').click();
  await expect(rows).toHaveCount(26);
  const times = await rows.locator('time').evaluateAll(nodes => nodes.map(n => n.dateTime));
  expect(times.every((t, i) => !i || t <= times[i-1])).toBe(true);
  await page.getByLabel('Filter by action').selectOption('settings.template.change');
  await expect(rows).toHaveCount(13);
  await expect(button(page, 'Load more')).toHaveCount(0);
  await expect(rows.first()).toContainText('Invoice template changed');
  await widths(page, 'activity');
  const other = await page.context().newPage();
  await other.goto('/settings/templates');
  await other.locator('#template').selectOption('standard-a4');
  await save(other).click();
  await confirm(other);
  await expect(rows).toHaveCount(14);
  await expect(page.getByLabel('Filter by action')).toHaveValue('settings.template.change');
  await other.close();
  await page.goto('/settings/account/activity');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText('Invoice template changed')).toHaveCount(0);
});

test('Two tabs preserve a stale invoice draft and require deliberate recovery', async ({ page, context }) => {
  await registerViaApi(page, true);
  await page.goto('/settings/templates');
  await page.locator('#footer').fill('Review before saving');
  const other = await context.newPage();
  await other.goto('/settings/templates');
  await other.getByLabel('Amount in words').check();
  await save(other).click();
  await confirm(other);
  await expect(page.getByRole('alert')).toContainText('changed elsewhere');
  await expect(page.locator('#footer')).toHaveValue('Review before saving');
  await expect(save(page)).toBeDisabled();
  await inspect(page, 'conflict');
  await button(page, 'Reload settings').click();
  await button(dialog(page), 'Discard changes').click();
  await expect(page.getByLabel('Amount in words')).toBeChecked();
  await expect(page.locator('#footer')).toHaveValue('');
});
