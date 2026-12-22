const { test, expect } = require('@playwright/test');
const { resolve } = require('node:path');
const { settings, withDatabase } = require('./database.cjs');
const { registerViaApi } = require('./owner.cjs');
const { syntheticGstin } = require('../../../test-support/gstin.cjs');
const { sampleNumber } = require('../../../backend/dist/modules/settings/numbering');

test.skip(!settings, 'Enable POINTPAL_016_ISOLATED on an isolated 006 replica set');
const button = (p, name) => p.getByRole('button', { name, exact: true });
const dialog = p => p.getByRole('dialog');
const save = p => button(p, 'Save changes');
const saved = p => expect(p.getByText('Changes saved.', { exact: true })).toBeVisible();
const password = p => p.locator('#verify-current');
const day = offset => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric',
  month: '2-digit', day: '2-digit' }).format(new Date(Date.now() + offset * 86400000));

async function inspect(page, name, modal = false) {
  await expect.poll(() => page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    return document.documentElement.scrollWidth <= width && [...document.querySelectorAll(
      'pp-settings input, pp-settings button, pp-settings select, mat-dialog-container button, mat-dialog-container input',
    )].filter(el => el.clientWidth).every(el => {
      const r = el.getBoundingClientRect();
      return r.left >= -1 && r.right <= width + 1 && r.height >= 40;
    });
  })).toBe(true);
  if (process.env.POINTPAL_SETTINGS_SHOTS === '1') {
    await page.screenshot({ path: resolve(__dirname, '../../dist/022', name + '.png'),
      fullPage: !modal, animations: 'disabled', maskColor: '#dbe4ef',
      mask: [page.locator('#gstin:not([aria-invalid="false"])'), ...(name.includes('conflict') || modal ? [page.locator('#gstin')] : [])] });
  }
}

async function widths(page, name) {
  for (const width of [320, 360, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await inspect(page, name + '-' + width);
  }
  await page.setViewportSize({ width: 720, height: 500 });
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  await inspect(page, name + '-large');
  await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
  await page.setViewportSize({ width: 1280, height: 840 });
}

async function scoped(user, work) {
  return withDatabase(async db => {
    if (!settings || !/^pointpal_test_016_[a-f0-9]{12}$/.test(db.databaseName)) throw new Error('006 fixture only');
    const owner = await db.collection('users').findOne({ emailNormalized: user.email }, { projection: { _id: 1 } });
    const tenant = await db.collection('tenants').findOne({ ownerId: owner._id });
    return work(db, { tenantId: tenant._id });
  });
}

async function snapshot(user) {
  return scoped(user, async (db, scope) => {
    const s = await db.collection('settings').findOne(scope);
    const o = await db.collection('outlets').findOne(scope);
    return { version: s.version, registration: s.registrationType, gstin: !!s.gstin, state: s.address.stateCode,
      outletState: o.address.stateCode, tier: s.defaultPriceTier, grouping: s.indianGrouping,
      date: s.dateFormat, mode: s.priceMode, currency: s.currency, timezone: s.timezone,
      prefix: s.invoiceSeries, invoice: s.invoiceFormat, credit: s.creditFormat,
      counters: await db.collection('counters').countDocuments(scope) };
  });
}

async function verify(page, user) {
  await expect(password(page)).toBeFocused();
  await password(page).fill(user.password);
  await button(dialog(page), 'Verify and save').click();
}

async function editGST(page) {
  await button(page, 'Edit registration').click();
  await page.locator('#registration').selectOption('regular');
  await page.locator('#gstin').fill(syntheticGstin('33').toLowerCase());
  await expect(save(page)).toBeEnabled();
}

async function configure(page) {
  await expect(page.locator('#invoice-prefix')).toHaveValue('INV');
  await expect(page.locator('#credit-prefix')).toHaveValue('CN');
  for (const kind of ['invoice', 'credit']) {
    await page.locator('#' + kind + '-separator').selectOption(kind === 'invoice' ? '-' : '');
    await page.locator('#' + kind + '-year').selectOption(kind === 'invoice' ? 'YYZZ' : 'none');
    await page.locator('#' + kind + '-padding').selectOption(kind === 'invoice' ? '6' : '4');
  }
}

test('Registration checks both addresses, cancels, rejects wrong password and commits once', async ({ page }) => {
  const user = await registerViaApi(page, true);
  const before = await snapshot(user);
  let writes = 0, verifies = 0, safe = true;
  page.on('request', r => {
    if (r.url().endsWith('/verify-password')) {
      verifies++;
      safe &&= r.postDataJSON().purpose === 'registration' && !r.headers()['settings-grant'];
    }
    if (r.method() === 'PATCH' && r.url().endsWith('/settings')) {
      writes++;
      safe &&= !!r.headers()['settings-grant'] && !!r.headers()['idempotency-key'] &&
        Object.keys(r.postDataJSON()).sort().join(',') === 'changes,outletVersion,section,version';
    }
  });
  await page.goto('/settings/tax');
  await expect(page.getByText('Non-GST', { exact: true })).toBeVisible();
  await editGST(page);
  await page.locator('#state').selectOption('07');
  await expect(save(page)).toBeDisabled();
  await expect(page.getByText(/must start with the selected/)).toBeVisible();
  await page.locator('#gstin').fill(syntheticGstin('07'));
  await page.locator('#outlet-postalCode').fill('110001');
  await page.locator('#registered-postalCode').fill('110001');
  await save(page).click();
  await expect(password(page)).toBeFocused();
  await inspect(page, 'verification', true);
  await page.setViewportSize({ width: 360, height: 800 });
  await inspect(page, 'verification-mobile', true);
  await page.setViewportSize({ width: 1280, height: 840 });
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(save(page)).toBeFocused();
  await expect(page.locator('#state')).toHaveValue('07');
  expect(writes).toBe(0);
  await save(page).click();
  await password(page).fill('invalid');
  await button(dialog(page), 'Verify and save').click();
  await expect(dialog(page).getByRole('alert')).toContainText('Incorrect');
  await expect(password(page)).toHaveValue('');
  expect(writes).toBe(0);
  await password(page).fill(user.password);
  await button(dialog(page), 'Verify and save').evaluate(el => { el.click(); el.click(); });
  await saved(page);
  expect({ writes, verifies, safe }).toEqual({ writes: 1, verifies: 2, safe: true });
  expect(await snapshot(user)).toMatchObject({ registration: 'regular', state: '07', outletState: '07',
    version: before.version + 1, gstin: true });
  await page.reload();
  await expect(page.getByText('On file · hidden')).toBeVisible();
  expect(await page.evaluate(() => /eyJ[\w-]+\.[\w-]+\.|grant|currentPassword|GSTIN|Synthetic address/i.test(
    JSON.stringify([localStorage, sessionStorage]) + location.href))).toBe(false);
});

test('Fiscal history arriving after the form opened blocks registration without dropping input', async ({ page }) => {
  const user = await registerViaApi(page, true);
  await page.goto('/settings/tax');
  await editGST(page);
  await scoped(user, (db, scope) => db.collection('invoices').insertOne({ ...scope, status: 'draft' }));
  await save(page).click();
  await verify(page, user);
  await expect(page.getByRole('alert')).toContainText('fiscal history');
  await expect(page.locator('#registration')).toHaveValue('regular');
  await inspect(page, 'registration-conflict');
  expect((await snapshot(user)).registration).toBe('unregistered');
  await button(page, 'Reload settings').click();
  await button(dialog(page), 'Discard changes').click();
  await expect(page.getByText(/Registration is locked/)).toBeVisible();
  await expect(button(page, 'Edit registration')).toHaveCount(0);
});

test('Financial defaults persist independently and non-GST clears only the GST preference', async ({ page }) => {
  const user = await registerViaApi(page, true, true, true);
  const before = await snapshot(user);
  await page.goto('/settings/financial');
  await expect(page.locator('#tier')).toHaveValue('retail');
  await expect(page.locator('#price-mode')).toHaveValue('');
  await widths(page, 'financial');
  await page.locator('#tier').selectOption('wholesale');
  await button(page, 'Cancel').click();
  await button(dialog(page), 'Discard changes').click();
  await expect(page.locator('#tier')).toHaveValue('retail');
  await page.locator('#tier').selectOption('wholesale');
  await page.locator('#date-format').selectOption('YYYY-MM-DD');
  await page.locator('#grouping').selectOption('western');
  await page.locator('#price-mode').selectOption('inclusive');
  await save(page).click();
  await saved(page);
  expect(await snapshot(user)).toMatchObject({ tier: 'wholesale', date: 'YYYY-MM-DD', grouping: false,
    mode: 'inclusive', currency: before.currency, timezone: before.timezone, version: before.version + 1 });
  await page.goto('/settings/tax');
  await button(page, 'Edit registration').click();
  await page.locator('#registration').selectOption('unregistered');
  await expect(page.locator('#gstin')).toHaveCount(0);
  await save(page).click();
  await verify(page, user);
  await saved(page);
  expect(await snapshot(user)).toMatchObject({ tier: 'wholesale', mode: undefined, gstin: false, registration: 'unregistered' });
  await page.goto('/settings/financial');
  await expect(page.locator('#tier')).toHaveValue('wholesale');
  await expect(page.locator('#price-mode')).toHaveCount(0);
});

test('Numbering matches the backend sample and reconciles a lost response without allocating', async ({ page }) => {
  const user = await registerViaApi(page, true);
  await page.goto('/settings/numbering');
  await configure(page);
  await page.locator('#invoice-prefix').fill('abcdef');
  await expect(page.getByRole('alert')).toContainText('exceeds 16');
  await expect(save(page)).toBeDisabled();
  await inspect(page, 'numbering-error');
  await page.locator('#invoice-prefix').fill('abc');
  const example = sampleNumber({ prefix: 'ABC', separator: '-', year: 'YYZZ', padding: 6 }, new Date(), 1);
  await expect(page.getByText(example.sample)).toBeVisible();
  await expect(page.getByText('CN0001')).toBeVisible();
  await widths(page, 'numbering');
  expect((await snapshot(user)).counters).toBe(0);
  let verifies = 0, mutations = 0, receipt = false, key, correct = true;
  page.on('request', r => {
    if (r.url().endsWith('/verify-password')) {
      verifies++;
      correct &&= r.postDataJSON().purpose === 'numbering';
    }
    if (r.headers()['settings-receipt-key']) receipt = !!key && key === r.headers()['settings-receipt-key'];
  });
  await page.route('**/api/v1/settings/numbering', async route => {
    key = route.request().headers()['idempotency-key'];
    mutations++;
    const response = await route.fetch();
    expect(response.status()).toBe(200);
    await route.abort();
  });
  await save(page).press('Enter');
  await verify(page, user);
  await saved(page);
  expect({ mutations, verifies, receipt, correct }).toEqual({ mutations: 1, verifies: 1, receipt: true, correct: true });
  expect(await snapshot(user)).toMatchObject({ counters: 0, prefix: 'ABC', invoice: { padding: 6, year: 'YYZZ', separator: '-' },
    credit: { year: 'none', separator: '', padding: 4 } });
  await page.reload();
  await expect(page.locator('#invoice-prefix')).toHaveValue('ABC');
  await expect(save(page)).toBeDisabled();
});

test('A consumed counter locks legacy numbering even when it appears during editing', async ({ page }) => {
  const user = await registerViaApi(page, true);
  await page.goto('/settings/numbering');
  await configure(page);
  await scoped(user, (db, scope) => db.collection('counters').insertOne({ ...scope,
    documentType: 'invoice', series: 'OLD', registrationKey: 'old', fiscalYear: '2020', lastNumber: 1, version: 1 }));
  await save(page).click();
  await verify(page, user);
  await expect(page.getByRole('alert')).toContainText('consumed counter');
  expect((await snapshot(user)).invoice).toBeUndefined();
  await button(page, 'Reload settings').click();
  await button(dialog(page), 'Discard changes').click();
  await expect(page.locator('#invoice-prefix')).toBeDisabled();
  await expect(page.getByText(/locked without a compatible/)).toBeVisible();
});

test('Tax lifecycle preserves exact percentages, historical identity and filters', async ({ page }) => {
  const user = await registerViaApi(page, true, true, true);
  await page.goto('/settings/tax');
  await expect(page.getByText('No tax rates yet.')).toBeVisible();
  await widths(page, 'registration');
  await button(page, 'Edit registration').click();
  await expect(page.locator('#gstin')).toHaveValue('');
  await widths(page, 'registration-edit');
  await button(page, 'Cancel').click();
  await button(page, 'Add rate').click();
  await page.locator('#categoryName').fill('Synthetic category');
  await page.locator('#treatment').selectOption('taxable');
  await page.locator('#sourceRef').fill('Synthetic review');
  await page.locator('#effectiveFrom').fill(day(0));
  await page.locator('#rate').fill('18.1234567');
  await expect(button(page, 'Add tax rate')).toBeDisabled();
  await inspect(page, 'invalid-rate');
  await page.locator('#rate').fill('18.123456');
  await inspect(page, 'new-rate');
  await button(page, 'Add tax rate').click();
  await saved(page);
  await expect(page.getByText('Taxable · 18.123456%')).toBeVisible();
  const records = () => scoped(user, async (db, scope) => (await db.collection('taxRates').find(scope)
    .sort({ effectiveFrom: 1 }).toArray()).map(x => ({ id: String(x._id), rate: x.rate.toString(),
    category: String(x.categoryId), from: x.effectiveFrom, to: x.effectiveTo })));
  const [first] = await records();
  expect(first.rate).toBe('18.123456');
  await button(page, 'Add successor').click();
  await page.locator('#treatment').selectOption('nil');
  await page.locator('#rate').fill('0');
  await page.locator('#effectiveFrom').fill(day(2));
  await page.locator('#sourceRef').fill('Second review');
  await button(page, 'Add successor').click();
  await button(dialog(page), 'Confirm successor').click();
  await expect(page.getByText('Nil-rated · 0%')).toBeVisible();
  await widths(page, 'rates');
  await page.locator('#rate-status').selectOption('scheduled');
  await button(page, 'Apply filters').click();
  await expect(page.getByRole('listitem')).toHaveCount(1);
  await button(page, 'Retire rate').click();
  await page.locator('#effectiveTo').fill(day(2));
  await expect(button(page, 'Retire rate')).toBeDisabled();
  await page.locator('#effectiveTo').fill(day(4));
  await button(page, 'Retire rate').click();
  await expect(button(dialog(page), 'Confirm retirement')).toBeVisible();
  await inspect(page, 'retire', true);
  await button(dialog(page), 'Confirm retirement').click();
  await saved(page);
  await expect(page.locator('#as-of')).toBeVisible();
  await page.locator('#as-of').fill(day(4));
  await page.locator('#rate-status').selectOption('inactive');
  await button(page, 'Apply filters').click();
  await expect(page.getByRole('listitem').getByText('Retired', { exact: true })).toHaveCount(2);
  await expect(button(page, 'Retire rate')).toHaveCount(0);
  const final = await records();
  expect(final).toHaveLength(2);
  expect(final[0]).toEqual({ ...first, to: day(2) });
  expect(final[1]).toMatchObject({ category: first.category, from: day(2), to: day(4), rate: '0' });
});

test('Stale verification and forced session expiry cannot submit a protected draft', async ({ page, context }) => {
  await registerViaApi(page, true);
  await page.goto('/settings/numbering');
  await configure(page);
  const financial = page.getByRole('link', { name: 'Financial Settings' });
  await financial.click();
  await button(dialog(page), 'Go back').click();
  await expect(page.locator('#invoice-padding')).toHaveValue('6');
  let writes = 0;
  page.on('request', r => { if (r.method() === 'PATCH') writes++; });
  await save(page).click();
  await expect(password(page)).toBeFocused();
  const tab = await context.newPage();
  await tab.goto('/settings/financial');
  await tab.locator('#tier').selectOption('wholesale');
  await save(tab).click();
  await saved(tab);
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole('alert')).toContainText('changed elsewhere');
  await expect(page.locator('#invoice-padding')).toHaveValue('6');
  await button(page, 'Reload settings').click();
  await button(dialog(page), 'Discard changes').click();
  await expect(page.locator('#invoice-padding')).toHaveValue('');
  await configure(page);
  await save(page).click();
  await expect(password(page)).toBeFocused();
  await page.route('**/api/v1/settings/verify-password', r => r.fulfill({ status: 401, json: { code: 'UNAUTHORIZED' } }));
  await password(page).fill('revoked');
  await button(dialog(page), 'Verify and save').click();
  await expect(page).toHaveURL(/\/auth\/login/);
  await expect(dialog(page)).toHaveCount(0);
  expect(writes).toBe(0);
});
