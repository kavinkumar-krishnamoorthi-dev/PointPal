const { expect, test } = require('@playwright/test');
const { resolve } = require('node:path');
const { settings, withDatabase } = require('./database.cjs');
const { registerViaApi, fillLogin } = require('./owner.cjs');

test.skip(!settings, 'Business Settings requires POINTPAL_016_ISOLATED=1 and an isolated loopback primary');
const button = (p, name) => p.getByRole('button', { name, exact: true });
const nav = (p, name) => p.getByRole('navigation', { name: 'Settings', exact: true }).getByRole('link', { name });
const legal = p => p.locator('#legalName');
const line = p => p.locator('#line1');
const save = async p => {
  await expect(button(p, 'Save changes')).toBeEnabled();
  await button(p, 'Save changes').click();
  await expect(p.getByText('Changes saved.', { exact: true })).toBeVisible();
  await expect(button(p, 'Save changes')).toBeDisabled();
};

async function unloadBlocked(page) {
  return page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
}

async function records(user) {
  return withDatabase(async db => {
    const owner = await db.collection('users').findOne({ emailNormalized: user.email }, { projection: { _id: 1 } });
    const tenant = await db.collection('tenants').findOne({ ownerId: owner._id });
    const scope = { tenantId: tenant._id };
    const profile = await db.collection('settings').findOne(scope);
    const outlet = await db.collection('outlets').findOne(scope);
    return { id: String(outlet._id), name: outlet.name, line: outlet.address.line1, email: outlet.email,
      version: profile.version, outletVersion: outlet.version, legalName: profile.legalName, tradeName: profile.tradeName };
  });
}

async function inspect(page, name) {
  await expect.poll(() => page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    return document.documentElement.scrollWidth <= width && [...document.querySelectorAll('pp-settings input, pp-settings button')]
      .filter(el => el.clientWidth).every(el => {
        const rect = el.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= width + 1 && rect.height >= 40;
      });
  })).toBe(true);
  if (process.env.POINTPAL_SETTINGS_SHOTS === '1') {
    await page.screenshot({ path: resolve(__dirname, '../../dist/021', name + '.png'), fullPage: name !== 'dialog', animations: 'disabled' });
  }
}

test('Settings default, validation, canonical profile, nullable clearing and personal routes', async ({ page }) => {
  const user = await registerViaApi(page, true);
  await page.context().clearCookies();
  await page.goto('/auth/login');
  await fillLogin(page, user);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.getByRole('navigation', { name: 'Modules' }).getByText('settings', { exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/business$/);
  await expect(nav(page, 'Business Profile')).toHaveAttribute('aria-current', 'page');
  await expect(legal(page)).toHaveValue('Synthetic business');
  expect(await unloadBlocked(page)).toBe(false);
  expect(await page.evaluate(() => Array.from(document.querySelectorAll('pp-settings input'))
    .every(el => el.labels?.length === 1 && document.querySelectorAll('#' + el.id).length === 1))).toBe(true);
  await expect(page.getByText('Tamil Nadu (33)')).toBeVisible();
  await expect(page.locator('[formControlName=stateCode], #stateCode')).toHaveCount(0);
  await legal(page).fill(' ');
  await legal(page).press('Tab');
  await expect(legal(page)).toHaveAccessibleDescription('Enter legal business name.');
  await expect(button(page, 'Save changes')).toBeDisabled();
  await button(page, 'Cancel').click();
  await button(page, 'Discard changes').click();
  await expect(legal(page)).toHaveValue('Synthetic business');
  await legal(page).fill('  Revised synthetic business  ');
  expect(await unloadBlocked(page)).toBe(true);
  await page.locator('#tradeName').fill('Synthetic store');
  await page.locator('#email').fill('Store@EXAMPLE.TEST');
  await save(page);
  await expect(legal(page)).toHaveValue('Revised synthetic business');
  expect(await unloadBlocked(page)).toBe(false);
  await expect(page.locator('#email')).toHaveValue('Store@example.test');
  expect(await records(user)).toMatchObject({ legalName: 'Revised synthetic business', tradeName: 'Synthetic store' });
  await page.locator('#tradeName').fill('');
  await save(page);
  expect((await records(user)).tradeName).toBeUndefined();
  await page.reload();
  await expect(page.locator('#tradeName')).toHaveValue('');
  await nav(page, 'Personal Account').click();
  await expect(page.getByRole('heading', { name: 'My profile' })).toBeVisible();
  await expect(page.getByText('Revised synthetic business')).toBeVisible();
  await page.goBack();
  await expect(legal(page)).toHaveValue('Revised synthetic business');
  await page.goForward();
  await expect(page).toHaveURL(/\/settings\/account$/);
});

test('Settings outlet copy persists once, preserves identity and diverges after subsequent profile edits', async ({ page }) => {
  const user = await registerViaApi(page, true);
  const initial = await records(user);
  await page.goto('/settings/outlet');
  await expect(page.locator('#name')).toHaveValue(initial.name);
  await page.locator('#name').fill('Synthetic branch');
  await page.locator('#email').fill('Outlet@example.test');
  await line(page).fill('Outlet address A');
  await save(page);
  expect(await records(user)).toMatchObject({ id: initial.id, name: 'Synthetic branch', line: 'Outlet address A',
    version: initial.version + 1, outletVersion: initial.outletVersion + 1 });
  await button(page, 'Copy registered address').click();
  await expect(button(page, 'Go back')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(button(page, 'Copy registered address')).toBeFocused();
  await expect(line(page)).toHaveValue('Outlet address A');
  await button(page, 'Copy registered address').press('Enter');
  await button(page, 'Replace address').press('Enter');
  await expect(line(page)).toHaveValue('Synthetic address');
  await expect(line(page)).toBeEditable();
  await save(page);
  await nav(page, 'Business Profile').click();
  await expect(legal(page)).toHaveValue('Synthetic business');
  await line(page).fill('Registered address B');
  await expect(line(page)).toHaveValue('Registered address B');
  await save(page);
  await nav(page, 'Outlet').click();
  await expect(page.locator('#name')).toHaveValue('Synthetic branch');
  await expect(line(page)).toHaveValue('Synthetic address');
  expect(await records(user)).toMatchObject({ id: initial.id, line: 'Synthetic address', email: 'Outlet@example.test',
    version: initial.version + 3, outletVersion: initial.outletVersion + 2 });
});

test('Settings dirty back navigation, discard to another module and forced session loss', async ({ page }) => {
  await registerViaApi(page, true);
  await page.goto('/settings/profile');
  await nav(page, 'Outlet').click();
  await expect(page.locator('#name')).toHaveValue('Main Outlet');
  await line(page).fill('Local edit');
  await page.goBack();
  await button(page, 'Go back').click();
  await expect(line(page)).toHaveValue('Local edit');
  await page.getByRole('navigation', { name: 'Modules' }).getByText('dashboard').click();
  await button(page, 'Discard changes').click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/settings/business');
  await legal(page).fill('Unsaved edit');
  let attempts = 0;
  await page.route('**/api/v1/settings', route => {
    attempts++;
    return route.fulfill({ status: 401, json: { code: 'UNAUTHORIZED' } });
  });
  await button(page, 'Save changes').click();
  await expect(page).toHaveURL(/\/auth\/login/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(attempts).toBe(1);
});

test('Settings dirty tab invalidation and real stale outlet rejection preserve copied draft', async ({ page, context }) => {
  await registerViaApi(page, true);
  await page.goto('/settings/business');
  const other = await context.newPage();
  await other.goto('/settings/outlet');
  await line(other).fill('Dirty tab');
  await line(page).fill('Second address');
  await save(page);
  await expect(other.getByRole('alert')).toContainText('changed elsewhere');
  await expect(line(other)).toHaveValue('Dirty tab');
  await button(other, 'Reload settings').click();
  await button(other, 'Discard changes').click();
  await button(other, 'Copy registered address').click();
  await button(other, 'Replace address').click();
  await expect(line(other)).toHaveValue('Second address');
  const sent = Promise.withResolvers();
  const release = Promise.withResolvers();
  await other.route('**/api/v1/settings', async route => {
    sent.resolve();
    await release.promise;
    await route.continue();
  }, { times: 1 });
  await button(other, 'Save changes').click();
  await sent.promise;
  await line(page).fill('Third address');
  await save(page);
  const stale = other.waitForResponse(r => r.url().endsWith('/settings') && r.status() === 409);
  release.resolve();
  await stale;
  await expect(other.getByRole('alert')).toContainText('changed elsewhere');
  await expect(line(other)).toHaveValue('Second address');
  await button(other, 'Reload settings').click();
  await button(other, 'Discard changes').click();
  await expect(line(other)).toHaveValue('Synthetic address');
});

test('Settings read retry, receipt after a lost save and storage boundaries', async ({ page }) => {
  await registerViaApi(page, true);
  await page.route('**/api/v1/settings', route => route.fulfill({ status: 503, json: { message: 'private exception' } }), { times: 1 });
  await page.goto('/settings/business');
  await expect(page.getByRole('alert')).toContainText('unavailable');
  await inspect(page, 'unavailable');
  await expect(page.getByText('private exception')).toHaveCount(0);
  await expect(legal(page)).toHaveCount(0);
  await button(page, 'Try again').click();
  await legal(page).fill('Recovered synthetic save');
  let writes = 0, checked = false, key;
  await page.route('**/api/v1/settings', async route => {
    const req = route.request();
    if (req.method() === 'PATCH') {
      writes++;
      key = req.headers()['idempotency-key'];
      expect((await route.fetch()).status()).toBe(200);
      return route.abort();
    }
    checked = !!key && req.headers()['settings-receipt-key'] === key;
    return route.continue();
  });
  await save(page);
  expect(writes).toBe(1);
  expect(checked).toBe(true);
  expect(await page.evaluate(() => /Recovered synthetic|eyJ[A-Za-z0-9_-]+\./.test(JSON.stringify([localStorage, sessionStorage])))).toBe(false);
});

test('Settings responsive navigation, loading, keyboard actions and readable errors', async ({ page }) => {
  await registerViaApi(page, true);
  await page.setViewportSize({ width: 360, height: 800 });
  const ready = Promise.withResolvers();
  await page.route('**/api/v1/settings', async route => {
    await ready.promise;
    return route.continue();
  }, { times: 1 });
  await page.goto('/settings/business');
  await expect(page.getByText('Loading settings…')).toBeVisible();
  await inspect(page, 'loading');
  ready.resolve();
  await expect(legal(page)).toBeVisible();
  await page.route('**/api/v1/settings', route => route.fulfill({
    status: 422, json: { code: 'BUSINESS_VALIDATION', fieldErrors: [{ field: 'changes.address.line1', message: 'private' }] },
  }), { times: 1 });
  await line(page).fill('Synthetic edit');
  await button(page, 'Save changes').click();
  await expect(line(page)).toHaveAccessibleDescription('Check this value and try again.');
  await expect(line(page)).toHaveValue('Synthetic edit');
  await expect(line(page)).toBeFocused();
  await button(page, 'Cancel').click();
  await button(page, 'Discard changes').click();
  await expect(line(page)).toHaveValue('Synthetic address');
  for (const width of [360, 768, 1024, 1440, 320]) {
    await page.setViewportSize({ width, height: 880 });
    await inspect(page, 'profile-' + width);
  }
  await page.setViewportSize({ width: 360, height: 800 });
  await button(page, 'All modules').press('Enter');
  await expect(page.getByRole('navigation', { name: 'Modules' })).toBeVisible();
  await button(page, 'Close modules').press('Enter');
  await page.locator('#website').fill('http://unsafe.example.test');
  await page.locator('#website').press('Tab');
  await expect(page.locator('#website')).toHaveAccessibleDescription(/https:/);
  await inspect(page, 'validation');
  await button(page, 'Settings Sections').press('Enter');
  await inspect(page, 'sections');
  await nav(page, 'Outlet').press('Enter');
  await expect(button(page, 'Go back')).toBeFocused();
  await inspect(page, 'dialog');
  await page.keyboard.press('Tab');
  await expect(button(page, 'Discard changes')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#name')).toBeVisible();
  for (const width of [360, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 880 });
    await inspect(page, 'outlet-' + width);
  }
  await page.setViewportSize({ width: 720, height: 440 });
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  await inspect(page, 'text-200');
});
