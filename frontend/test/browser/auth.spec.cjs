const { syntheticGstin } = require('../../../test-support/gstin.cjs');
﻿const { test, expect } = require('@playwright/test');
const { randomUUID } = require('node:crypto');
const { mkdirSync } = require('node:fs');
const { resolve } = require('node:path');
const { withDatabase } = require('./database.cjs');
const ORIGIN = 'http://127.0.0.1:4319';
const API = '/api/v1/auth/';
const ACTIVE_HEADERS = { Origin: ORIGIN, 'X-PointPal-CSRF': '1' };
const payload = () => ({
  businessName: 'Synthetic business', ownerName: 'Synthetic owner',
  email: `browser-${randomUUID()}@example.test`, password: '  Synthetic registration password  ', termsAccepted: true,
});
const gate = () => {
  let release;
  const promise = new Promise(resolve => { release = resolve; });
  return { promise, release };
};

async function mailToken(email, subject, expectedPath, previousId) {
  let message;
  await expect.poll(async () => {
    const response = await fetch('http://127.0.0.1:8025/api/v1/messages', { signal: AbortSignal.timeout(3000) });
    if (!response.ok) return false;
    const body = await response.json();
    message = body.messages.find(item => item.ID !== previousId && item.Subject === subject &&
      item.To.some(recipient => recipient.Address.toLowerCase() === email.toLowerCase()));
    return !!message;
  }, { message: 'Synthetic email arrived in Mailpit', timeout: 12000 }).toBe(true);
  const detail = await (await fetch('http://127.0.0.1:8025/api/v1/message/' + encodeURIComponent(message.ID))).json();
  const match = detail.Text.match(/https?:\/\/[^\s]+#[^\s]+/);
  if (!match) throw new Error('Mailpit message had no authentication link');
  const url = new URL(match[0]);
  expect(url.origin === ORIGIN && url.pathname === expectedPath && !url.search).toBe(true);
  const token = new URLSearchParams(url.hash.slice(1)).get('token');
  expect(typeof token === 'string' && token.length === 43).toBe(true);
  return { token, id: message.ID };
}

async function openToken(page, path, token, heading, initialPage = '/auth/check-email') {
  if (page.url() === 'about:blank') await page.goto(initialPage);
  await page.evaluate(({ path, token }) => { location.assign(path + '#token=' + encodeURIComponent(token)); }, { path, token });
  await expect(page.getByRole('heading', { name: heading })).toBeVisible();
  await expect.poll(() => new URL(page.url()).hash === '', { message: 'Secret fragment removed from browser location' }).toBe(true);
}

async function registerViaApi(page, complete = false, establishCookie = true) {
  const user = payload();
  const queued = await page.request.post(API + 'signup', { data: user });
  expect(queued.ok()).toBe(true);
  const { token } = await mailToken(user.email, 'Verify your PointPal email address', '/verify-email');
  expect((await page.request.post(API + 'verify-email', { data: { token } })).ok()).toBe(true);
  if (establishCookie || complete) {
    const signedIn = await page.request.post(API + 'login', {
      headers: ACTIVE_HEADERS, data: { email: user.email, password: user.password },
    });
    expect(signedIn.ok()).toBe(true);
    if (complete) {
      const tokenResponse = await signedIn.json();
      const headers = { Authorization: 'Bearer ' + tokenResponse.accessToken };
      const current = await page.request.get(API + 'onboarding', { headers });
      expect(current.ok()).toBe(true);
      const { version } = await current.json();
      const address = { line1: 'Synthetic address', city: 'Synthetic city', stateCode: '33', country: 'IN', postalCode: '600001' };
      const onboarding = await page.request.post(API + 'onboarding/complete', { headers, data: {
        version, address, outletAddress: address, legalName: 'Synthetic business', stateCode: '33',
        registrationType: 'unregistered', invoiceSeries: 'INV', creditSeries: 'CN', defaultPriceTier: 'retail',
        template: { templateId: 'standard-a4', version: '1', paper: 'A4' },
      } });
      expect(onboarding.ok()).toBe(true);
    }
  }
  return user;
}

async function fillLogin(page, user) {
  const email = page.getByLabel('Email address');
  await email.fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await expect(email).toHaveValue(user.email);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

test('UI signup validates, sends only documented fields and verifies via the Mailpit alias', async ({ page, context }) => {
  await page.goto('/inventory');
  await expect(page).toHaveURL(/\/auth\/login/);
  await expect(page.getByRole('navigation', { name: 'Modules' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Create an account' }).click();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Enter a business name of up to 200 characters.')).toBeVisible();

  const user = payload();
  await page.getByLabel('Business name').fill(user.businessName);
  await page.getByLabel('Owner name').fill(user.ownerName);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByLabel('Confirm password', { exact: true }).fill(user.password + 'mismatch');
  await page.getByRole('checkbox', { name: 'I accept the provisional terms' }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Passwords must match.')).toBeVisible();
  await page.getByLabel('Confirm password', { exact: true }).fill(user.password);
  const signupRequest = page.waitForRequest(req => req.method() === 'POST' && new URL(req.url()).pathname === API + 'signup');
  await page.getByRole('button', { name: 'Create account' }).click();
  const submitted = (await signupRequest).postDataJSON();
  expect(Object.keys(submitted).sort()).toEqual(Object.keys(user).sort());
  expect(submitted.password === user.password && submitted.termsAccepted === true).toBe(true);
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  await expect(page.getByText('If registration can proceed', { exact: false })).toBeVisible();
  expect(!page.url().includes(user.email)).toBe(true);

  const link = await mailToken(user.email, 'Verify your PointPal email address', '/verify-email');
  let consumes = 0;
  page.on('request', req => { if (req.method() === 'POST' && new URL(req.url()).pathname === API + 'verify-email') consumes++; });
  await openToken(page, '/verify-email', link.token, 'Verify your email');
  expect(consumes).toBe(0);
  await page.getByRole('button', { name: 'Verify email', exact: true }).click();
  await expect(page.getByRole('status').getByText('Your email is verified.', { exact: false })).toBeVisible();
  await page.getByRole('link', { name: 'Continue to sign in' }).click();
  await fillLogin(page, { ...user, password: 'synthetic wrong password' });
  await expect(page.getByRole('alert')).toContainText('couldn’t sign you in');
  await fillLogin(page, user);
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByRole('heading', { name: /Business details/ })).toBeVisible();
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByRole('navigation', { name: 'Modules' })).toHaveCount(0);
  const secureCookie = (await context.cookies()).find(value => value.name === 'pointpal_refresh');
  expect(secureCookie?.httpOnly === true && secureCookie.path === '/api/v1/auth').toBe(true);
  expect(await page.evaluate(() => !document.cookie.includes('pointpal_refresh') &&
    ![...Object.values(localStorage), ...Object.values(sessionStorage)].some(s => /eyJ[A-Za-z0-9_-]+\./.test(s)))).toBe(true);
});

test('parallel tabs restore under one origin lock and synchronize logout', async ({ page, context }) => {
  await registerViaApi(page, true);
  const second = await context.newPage();
  const reached = gate(), release = gate();
  let rotations = 0;
  await context.route('**/api/v1/auth/refresh', async route => {
    if (++rotations === 1) { reached.release(); await release.promise; }
    await route.continue();
  });
  await page.goto('/dashboard');
  await reached.promise;
  await second.goto('/dashboard');
  try {
    await expect.poll(() => second.evaluate(async () => (await navigator.locks.query()).pending.some(lock => lock.name === 'pointpal.refresh-cookie'))).toBe(true);
    expect(rotations).toBe(1);
  } finally { release.release(); }
  await expect(page.getByRole('navigation', { name: 'Modules' })).toBeVisible();
  await expect(second.getByRole('navigation', { name: 'Modules' })).toBeVisible();
  expect(rotations).toBe(2);
  await second.reload();
  await expect(second.getByRole('navigation', { name: 'Modules' })).toBeVisible();
  expect(rotations).toBe(3);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/auth\/login/);
  await expect(second).toHaveURL(/\/auth\/login/);
  await second.reload();
  await expect(second.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  expect(rotations).toBe(3);
});

test('a late refresh cannot restore a session after another tab requests logout', async ({ page, context }) => {
  await registerViaApi(page, true);
  await page.goto('/dashboard');
  await expect(page.getByRole('navigation', { name: 'Modules' })).toBeVisible();
  const other = await context.newPage();
  const reached = gate(), release = gate();
  await other.route('**/api/v1/auth/refresh', async route => {
    const response = await route.fetch();
    reached.release();
    await release.promise;
    await route.fulfill({ response });
  });
  await other.goto('/dashboard');
  await reached.promise;
  try {
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/auth\/login/);
  } finally { release.release(); }
  await expect(other).toHaveURL(/\/auth\/login/);
  await expect(other.getByRole('navigation', { name: 'Modules' })).toHaveCount(0);
  await other.reload();
  await expect(other.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
});

test('a new login waits behind a different tab’s rotation and becomes the shared session', async ({ page, context }) => {
  const previous = await registerViaApi(page, false, false);
  const next = await registerViaApi(page, true);
  // Establish empty guest screen in a separate browser context, then use same-origin tabs for the race.
  const guest = await context.newPage();
  await guest.goto('/auth/reset-password');
  await expect(guest.getByRole('heading', { name: 'Set a new password' })).toBeVisible();
  await page.goto('/dashboard');
  await expect(page.getByRole('navigation', { name: 'Modules' })).toBeVisible();

  // Guest opens login after clearing browser credentials with the normal UI.
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/auth\/login/);
  await guest.goto('/auth/login');
  await fillLogin(page, previous);
  await expect(page).toHaveURL(/\/onboarding$/);
  const restoring = await context.newPage();
  const ready = gate(), release = gate();
  await restoring.route('**/api/v1/auth/refresh', async route => {
    const response = await route.fetch();
    ready.release();
    await release.promise;
    await route.fulfill({ response });
  });
  await restoring.goto('/onboarding');
  await ready.promise;
  try {
    await fillLogin(guest, next);
    await expect.poll(() => guest.evaluate(async () => (await navigator.locks.query()).pending.some(lock => lock.name === 'pointpal.refresh-cookie'))).toBe(true);
  } finally { release.release(); }
  await expect(guest).toHaveURL(/\/dashboard$/);
  await expect(guest.getByRole('navigation', { name: 'Modules' })).toBeVisible();
  await guest.reload();
  await expect(guest.getByRole('navigation', { name: 'Modules' })).toBeVisible();
});

test('missing cookie signs out quietly', async ({ page }) => {
  const initial = page.waitForResponse(response => new URL(response.url()).pathname === API + 'refresh');
  await page.goto('/dashboard');
  expect((await initial).status()).toBe(401);
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  const warning = 'couldn’t be restored safely';
  await expect(page.getByText(warning, { exact: false })).toHaveCount(0);

});

test('refresh 500 blocks automatic retries until explicit login', async ({ page: tab }) => {
  const user = await registerViaApi(tab, true);
  const warning = 'couldn’t be restored safely';
  let attempts = 0;
  const path = '**/api/v1/auth/refresh';
  await tab.route(path, route => {
    attempts++;
    return route.fulfill({ status: 500, json: { code: 'INTERNAL_ERROR', message: 'Internal server error', correlationId: randomUUID() } });
  });
  await tab.goto('/dashboard');
  await expect(tab.getByRole('status')).toContainText(warning);
  await tab.reload();
  await expect(tab.getByRole('status')).toContainText(warning);
  expect(attempts).toBe(1);
  await tab.unroute(path);
  await fillLogin(tab, user);
  await expect(tab).toHaveURL(/\/dashboard$/);
});

test('lost rotation response is not replayed on reload and explicit login recovers safely', async ({ page }) => {
  const user = await registerViaApi(page, true);
  let attempts = 0;
  const path = '**/api/v1/auth/refresh';
  await page.route(path, async route => {
    attempts++;
    await route.fetch();
    await route.abort('failed');
  });
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/auth\/login/);
  await expect(page.getByRole('status')).toContainText('couldn’t be restored safely');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  expect(attempts).toBe(1);
  await page.unroute(path);
  await fillLogin(page, user);
  await expect(page.getByRole('navigation', { name: 'Modules' })).toBeVisible();
});

test('forgot and reset work through Mailpit and invalidate the previous family', async ({ page, context, browserName }) => {
  const user = await registerViaApi(page);
  await page.goto('/onboarding');
  await expect(page.getByRole('heading', { name: /Business details/ })).toBeVisible();
  const recovery = await context.newPage();
  await recovery.goto('/auth/forgot-password');
  await recovery.getByLabel('Email address').fill(user.email);
  await recovery.getByRole('button', { name: 'Request reset link' }).click();
  await expect(recovery.getByRole('status')).toContainText('If an eligible account exists');
  const link = await mailToken(user.email, 'Reset your PointPal password', '/reset-password');
  await openToken(recovery, '/reset-password', link.token, 'Set a new password');
  const replacement = '  Synthetic replacement password  ';
  await recovery.getByLabel('New password', { exact: true }).fill(replacement);
  await recovery.getByLabel('Confirm password', { exact: true }).fill(replacement);
  const submitted = recovery.waitForResponse(res => res.request().method() === 'POST' && new URL(res.url()).pathname === API + 'reset-password');
  await recovery.getByRole('button', { name: 'Reset password', exact: true }).click();
  const response = await submitted;
  const request = response.request();
  const cookieReceived = await response.headerValue('x-pointpal-test-cookie-received');
  if (browserName === 'webkit' && cookieReceived === '1') {
    expect((await response.headersArray()).some(header => header.name.toLowerCase() === 'set-cookie')).toBe(true);
  } else {
    expect(cookieReceived).toBe('0');
  }
  expect(Object.keys(request.postDataJSON()).sort()).toEqual(['newPassword', 'token']);
  await expect(recovery.getByRole('status')).toContainText('Your password was reset');
  await expect(page).toHaveURL(/\/auth\/login/);
  await recovery.getByRole('link', { name: 'Continue to sign in' }).click();
  await fillLogin(recovery, { ...user, password: replacement });
  await expect(recovery).toHaveURL(/\/onboarding$/);
});

test('verification resend is generic and a superseded link fails safely', async ({ page }) => {
  const user = payload();
  expect((await page.request.post(API + 'signup', { data: user })).ok()).toBe(true);
  const old = await mailToken(user.email, 'Verify your PointPal email address', '/verify-email');
  await page.goto('/auth/resend-verification');
  await page.getByLabel('Email address').fill(user.email);
  await page.getByRole('button', { name: 'Request verification link' }).click();
  await expect(page.getByRole('status')).toContainText('If verification is available');
  await mailToken(user.email, 'Verify your PointPal email address', '/verify-email', old.id);
  await openToken(page, '/verify-email', old.token, 'Verify your email');
  await page.getByRole('button', { name: 'Verify email', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('This link is unavailable');
});

test('untrusted return URL stays in PointPal and missing coordinator fails closed', async ({ page, context }) => {
  const user = await registerViaApi(page, true);
  await page.goto('/auth/login?return=%2F%2Funtrusted.example%2Fleave');
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(new URL(page.url()).origin).toBe(ORIGIN);
  const limited = await context.newPage();
  await limited.addInitScript(() => Object.defineProperty(navigator, 'locks', { value: undefined }));
  await limited.goto('/dashboard');
  await expect(limited.getByRole('status')).toContainText('Web Locks');
  await fillLogin(limited, user);
  await expect(limited).toHaveURL(/\/auth\/login/);
  await expect(limited.getByRole('navigation', { name: 'Modules' })).toHaveCount(0);
});

test('empty login and signup layouts are keyboard-operable without overflow at four widths', async ({ page }) => {
  for (const width of [360, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/auth/login');
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByLabel('Email address').press('Tab');
    await expect(page.getByLabel('Password', { exact: true })).toBeFocused();
    await page.getByLabel('Password', { exact: true }).press('Tab');
    await expect(page.getByRole('button', { name: 'Show password', exact: true })).toBeFocused();
    if (process.env.POINTPAL_CAPTURE_UI === '1' && [360, 1440].includes(width)) {
      const directory = resolve(__dirname, '../../test-results/sanitized');
      mkdirSync(directory, { recursive: true });
      await page.reload();
      await expect(page.getByLabel('Email address')).toBeVisible();
      await page.screenshot({ path: resolve(directory, `login-${width}.png`), animations: 'disabled' });
    }
    await page.goto('/auth/signup');
    await expect(page.getByLabel('Business name')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (process.env.POINTPAL_CAPTURE_UI === '1' && width === 1440) {
      await page.screenshot({ path: resolve(__dirname, '../../test-results/sanitized/signup-1440.png'), animations: 'disabled' });
    }
  }
});

test('two same-tab protected requests share one real rotation and retry only once', async ({ page }) => {
  await registerViaApi(page, true);
  await page.goto('/dashboard');
  await expect(page.getByRole('navigation', { name: 'Modules' })).toBeVisible();
  let initial = 0, retried = 0, rotations = 0;
  await page.route('**/api/v1/auth/onboarding', async route => {
    if (initial < 2) {
      initial++;
      await route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ code: 'UNAUTHORIZED' }) });
    } else {
      retried++;
      await route.continue();
    }
  });
  await page.route('**/api/v1/auth/refresh', async route => { rotations++; await route.continue(); });
  await expect.poll(() => page.evaluate(() => typeof window.pointpalTestConcurrentReads === 'function')).toBe(true);
  expect(await page.evaluate(() => window.pointpalTestConcurrentReads())).toBe(true);
  expect({ initial, retried, rotations }).toEqual({ initial: 2, retried: 2, rotations: 1 });
});

test('failed logout remains signed out after reload and offers a server retry', async ({ page }) => {
  await registerViaApi(page, true);
  await page.goto('/dashboard');
  await expect(page.getByRole('navigation', { name: 'Modules' })).toBeVisible();
  const failed = '**/api/v1/auth/logout';
  await page.route(failed, route => route.abort('failed'));
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByText('Server sign-out couldn’t be confirmed.', { exact: false })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Retry sign-out' })).toBeVisible();
  await page.unroute(failed);
  await page.getByRole('button', { name: 'Retry sign-out' }).click();
  await expect(page.getByRole('button', { name: 'Retry sign-out' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
});

test('resetting a different account does not clear the signed-in browser session', async ({ page, context }) => {
  const other = await registerViaApi(page, false, false);
  await registerViaApi(page, true);
  await page.goto('/dashboard');
  await expect(page.getByRole('navigation', { name: 'Modules' })).toBeVisible();
  const recovery = await context.newPage();
  await recovery.goto('/auth/forgot-password');
  await recovery.getByLabel('Email address').fill(other.email);
  await recovery.getByRole('button', { name: 'Request reset link' }).click();
  const link = await mailToken(other.email, 'Reset your PointPal password', '/reset-password');
  await openToken(recovery, '/reset-password', link.token, 'Set a new password');
  const previousAccountCheck = page.waitForResponse(response => new URL(response.url()).pathname === API + 'onboarding');
  await recovery.getByLabel('New password', { exact: true }).fill('Synthetic unrelated replacement');
  await recovery.getByLabel('Confirm password', { exact: true }).fill('Synthetic unrelated replacement');
  await recovery.getByRole('button', { name: 'Reset password', exact: true }).click();
  await expect(recovery.getByText('Your password was reset', { exact: false })).toBeVisible();
  expect((await previousAccountCheck).ok()).toBe(true);
  await page.reload();
  await expect(page.getByRole('navigation', { name: 'Modules' })).toBeVisible();
});

test('an expired reset link is scrubbed and presents a safe recovery path', async ({ page }) => {
  const user = await registerViaApi(page, false, false);
  await page.goto('/auth/forgot-password');
  await page.getByLabel('Email address').fill(user.email);
  await page.getByRole('button', { name: 'Request reset link' }).click();
  const link = await mailToken(user.email, 'Reset your PointPal password', '/reset-password');
  const { createHash } = require('node:crypto');
  await withDatabase(async db => {
    const hash = createHash('sha256').update(link.token).digest('hex');
    const result = await db.collection('authTokens').updateOne({ purpose:'reset', tokenHash:hash }, { $set:{ expiresAt:new Date(0) } });
    expect(result.matchedCount).toBe(1);
  });
  await openToken(page, '/reset-password', link.token, 'Set a new password');
  await page.getByLabel('New password', { exact: true }).fill('Synthetic expired replacement');
  await page.getByLabel('Confirm password', { exact: true }).fill('Synthetic expired replacement');
  await page.getByRole('button', { name: 'Reset password', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('This link is unavailable');
  await expect(page.getByRole('link', { name:'Request a new link' })).toBeVisible();
});

async function captureSetup(page, screen) {
  if (process.env.POINTPAL_CAPTURE_UI !== '1') return;
  const directory = resolve(__dirname, '../../test-results/sanitized');
  mkdirSync(directory, { recursive: true });
  await page.screenshot({ path: resolve(directory, 'setup-' + screen + '.png'), fullPage: true, animations: 'disabled' });
}

async function checkSetupWidths(page) {
  for (const width of [360, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
}

async function fillBusiness(page) {
  await page.getByLabel('Business address line 1').fill('Synthetic business address');
  await page.getByLabel('City or locality').fill('Synthetic locality');
  await page.getByLabel('State or Union Territory').selectOption('33');
  await page.getByLabel('PIN code').fill('600001');
  await page.getByRole('button', { name: 'Continue' }).click();
}

async function fillOutlet(page) {
  await page.getByRole('checkbox', { name: 'Use business address for the outlet' }).check();
  await page.getByLabel('Sales invoice prefix').fill('SALE');
  await page.getByLabel('Default price tier').selectOption('wholesale');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: /Step 4 of 4/ })).toBeVisible();
}

async function prepareSetup(page) {
  await fillBusiness(page);
  await page.getByLabel('GST registration').selectOption('unregistered');
  await page.getByRole('button', { name: 'Continue' }).click();
  await fillOutlet(page);
}

test('verified owner completes non-GST setup, edits review and restores business access', async ({ page }) => {
  const user = await registerViaApi(page, false, false);
  await page.goto('/auth/login');
  await fillLogin(page, user);
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByLabel('Business name')).toHaveValue(user.businessName);
  await page.goto('/customers');
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByRole('navigation', { name: 'Modules' })).toHaveCount(0);
  await checkSetupWidths(page);
  await captureSetup(page, 'business');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByLabel('Business address line 1')).toHaveAttribute('aria-invalid', 'true');
  await page.getByLabel('PIN code').fill('060001');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByLabel('PIN code')).toHaveAttribute('aria-invalid', 'true');
  await fillBusiness(page);
  await expect(page.getByRole('heading', { name: /Step 2 of 4/ })).toBeFocused();
  await checkSetupWidths(page);
  await captureSetup(page, 'gst');
  await page.getByLabel('GST registration').selectOption('unregistered');
  await page.getByRole('button', { name: 'Continue' }).click();
  await checkSetupWidths(page);
  await captureSetup(page, 'outlet');
  await fillOutlet(page);
  await checkSetupWidths(page);
  await captureSetup(page, 'review');
  await page.getByRole('button', { name: 'Edit business details' }).click();
  await expect(page.getByLabel('PIN code')).toHaveValue('600001');
  await page.getByLabel('Business name').fill('Updated synthetic business');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByLabel('GST registration')).toHaveValue('unregistered');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByLabel('Sales invoice prefix')).toHaveValue('SALE');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Updated synthetic business', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Complete setup' }).click();
  await expect(page.getByText('Business setup complete.', { exact: true })).toBeVisible();
  await withDatabase(async db => {
    const owner = await db.collection('users').findOne({ emailNormalized: user.email.toLowerCase() }, { projection: { _id: 1 } });
    const tenant = await db.collection('tenants').findOne({ ownerId: owner._id }, { projection: { onboardingStatus: 1 } });
    expect(tenant.onboardingStatus).toBe('complete');
    const scope = { tenantId: tenant._id };
    const settings = await db.collection('settings').findOne(scope);
    const outlet = await db.collection('outlets').findOne(scope);
    expect(settings).toMatchObject({ legalName: 'Updated synthetic business', registrationType: 'unregistered',
      invoiceSeries: 'SALE', creditSeries: 'CN', defaultPriceTier: 'wholesale', address: { postalCode: '600001' } });
    expect(settings).not.toHaveProperty('gstin');
    expect(outlet).toMatchObject({ name: 'Main Outlet', address: settings.address });
  });
  await captureSetup(page, 'success');
  await page.reload();
  await expect(page.getByRole('navigation', { name: 'Modules' })).toBeVisible();
  await page.goto('/onboarding');
  await expect(page).toHaveURL(/\/dashboard$/);
});

async function fillSyntheticGstin(page, state) {
  try {
    await page.getByLabel('GSTIN', { exact: false }).fill(syntheticGstin(state).toLowerCase());
  } catch {
    // Playwright's fill error can contain the value in its call log.
    throw new Error('Failed to fill synthetic registration field');
  }
}

test('regular GST onboarding rejects state mismatch and syncs another real tab', async ({ page, context }) => {
  await registerViaApi(page);
  await page.goto('/onboarding');
  const other = await context.newPage();
  await other.goto('/onboarding');
  await expect(other.getByLabel('Business name')).toHaveValue('Synthetic business');
  await fillBusiness(page);
  await page.getByLabel('GST registration').selectOption('regular');
  await fillSyntheticGstin(page, '07');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('GSTIN must match the business state or Union Territory.')).toBeVisible();
  await fillSyntheticGstin(page, '33');
  await page.getByRole('button', { name: 'Continue' }).click();
  await fillOutlet(page);
  await page.getByRole('button', { name: 'Complete setup' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(other).toHaveURL(/\/dashboard$/);
});

test('competing tabs submit the same version and only one completion commits', async ({ page, context }) => {
  await registerViaApi(page);
  await page.goto('/onboarding');
  const other = await context.newPage();
  await other.goto('/onboarding');
  await prepareSetup(page);
  await prepareSetup(other);
  const both = gate();
  const statuses = [];
  let arrivals = 0;
  const hit = async route => {
    if (++arrivals === 2) both.release();
    await both.promise;
    const response = await route.fetch();
    statuses.push(response.status());
    await route.fulfill({ response });
  };
  for (const tab of [page, other]) await tab.route('**/auth/onboarding/complete', hit);
  await Promise.all([page, other].map(tab => tab.getByRole('button', { name: 'Complete setup' }).click()));
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(other).toHaveURL(/\/dashboard$/);
  expect(statuses.sort()).toEqual([200, 409]);
});

test('lost completion response rechecks status without replaying the mutation', async ({ page }) => {
  await registerViaApi(page);
  await page.goto('/onboarding');
  await prepareSetup(page);
  let writes = 0;
  await page.route('**/auth/onboarding/complete', async route => {
    writes++;
    expect((await route.fetch()).status()).toBe(200);
    await route.abort('failed');
  });
  await page.getByRole('button', { name: 'Complete setup' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(writes).toBe(1);
});

test('logout during setup discards unsaved values and leaves a different tenant untouched', async ({ page, browser }) => {
  await registerViaApi(page);
  await page.goto('/onboarding');
  const other = await browser.newPage();
  try {
    await registerViaApi(other);
    await other.goto('/onboarding');
    await page.getByLabel('Business name').fill('Unsaved synthetic edit');
    expect(await page.evaluate(() => Object.values(localStorage).concat(Object.values(sessionStorage))
      .some(value => value.includes('Unsaved synthetic edit')))).toBe(false);
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/auth\/login$/);
    await expect(other.getByLabel('Business name')).toHaveValue('Synthetic business');
    await expect(other.getByRole('navigation', { name: 'Modules' })).toHaveCount(0);
  } finally { await other.close(); }
});

async function passwordFields(page, current, next, confirmation = next) {
  await page.getByLabel('Current password').fill(current);
  await page.getByLabel('New password', { exact: true }).fill(next);
  await page.getByLabel('Confirm new password').fill(confirmation);
}

async function accountScreenshot(page, name) {
  if (process.env.POINTPAL_CAPTURE_UI !== '1') return;
  const directory = resolve(__dirname, '../../test-results/sanitized');
  mkdirSync(directory, { recursive: true });
  await page.screenshot({ path: resolve(directory, 'account-' + name + '.png'), fullPage: true, animations: 'disabled' });
}

test('account profile conflicts, password change, all-device sign-out and private activity', async ({ page, context, browser }) => {
  const owner = await registerViaApi(page, true);
  await page.goto('/dashboard');
  await page.getByRole('link', { name: /Account settings/i }).click();
  await expect(page.getByRole('heading', { name: 'My profile' })).toBeVisible();
  await expect(page.getByLabel('Full name')).toHaveValue(owner.ownerName);
  await expect(page.getByText(owner.email, { exact: false })).toBeVisible();
  await expect(page.getByText('owner', { exact: true })).toBeVisible();
  await checkSetupWidths(page);
  await page.getByLabel('Full name').press('Tab');
  await expect(page.getByRole('button', { name: 'Cancel edits' })).toBeFocused();
  await accountScreenshot(page, 'profile');
  const tab = await context.newPage();
  await tab.goto('/settings/account');
  await expect(tab.getByLabel('Full name')).toHaveValue(owner.ownerName);
  await page.getByLabel('Full name').fill('Synthetic revised owner');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Profile saved.', { exact: true })).toBeVisible();
  await expect(tab.getByRole('link', { name: /Synthetic revised owner/ })).toBeVisible();
  await tab.getByLabel('Full name').fill('Stale synthetic edit');
  await tab.getByRole('button', { name: 'Save changes' }).click();
  await expect(tab.getByRole('alert')).toContainText('Review the latest values');
  await expect(tab.getByLabel('Full name')).toHaveValue('Synthetic revised owner');

  const separate = await browser.newPage();
  try {
    await separate.goto('/auth/login');
    await fillLogin(separate, owner);
    await expect(separate).toHaveURL(/\/dashboard$/);
    await page.getByRole('link', { name: 'Security', exact: true }).click();
    await checkSetupWidths(page);
    await accountScreenshot(page, 'security');
    const next = ' synthetic changed password ';
    await passwordFields(page, owner.password, next, ' synthetic mismatch ');
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByRole('alert')).toContainText('must match');
    await passwordFields(page, ' incorrect synthetic password ', next);
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByRole('alert')).toContainText('Current password is incorrect');
    await passwordFields(page, owner.password, next);
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByRole('status')).toContainText('Password changed');
    await expect(tab).toHaveURL(/\/auth\/login$/);
    await accountScreenshot(page, 'success');
    await separate.reload();
    await expect(separate).toHaveURL(/\/auth\/login/);
    await expect.poll(async () => {
      const response = await fetch('http://127.0.0.1:8025/api/v1/messages');
      const { messages } = await response.json();
      const message = messages.find(item => item.Subject === 'Your PointPal password has been changed'
        && item.To.some(recipient => recipient.Address === owner.email));
      if (!message) return false;
      const notice = await (await fetch('http://127.0.0.1:8025/api/v1/message/' + encodeURIComponent(message.ID))).json();
      return !/https?:\/\//.test(notice.Text) && !notice.Text.includes(next);
    }).toBe(true);
    await fillLogin(page, owner);
    await expect(page.getByRole('alert')).toContainText('sign you in');
    await fillLogin(page, { ...owner, password: next });
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto('/settings/account/activity');
    await expect(page.getByRole('heading', { name: 'Activity history' })).toBeVisible();
    await expect(page.getByText('Password changed', { exact: true })).toBeVisible();
    await expect(page.getByText('Profile updated', { exact: true })).toBeVisible();
    await accountScreenshot(page, 'activity');
    await checkSetupWidths(page);
  } finally { await separate.close(); }
});

test('an onboarded owner can recover through Mailpit immediately after password change', async ({ page }) => {
  const owner = await registerViaApi(page, true);
  await page.goto('/settings/account/security');
  await passwordFields(page, owner.password, 'Synthetic interim passphrase');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByRole('status')).toContainText('Password changed');
  await page.goto('/auth/forgot-password');
  await page.getByLabel('Email address').fill(owner.email);
  await page.getByRole('button', { name: 'Request reset link' }).click();
  await expect(page.getByRole('status')).toContainText('If an eligible account exists');
  const link = await mailToken(owner.email, 'Reset your PointPal password', '/reset-password');
  await openToken(page, '/reset-password', link.token, 'Set a new password');
  const replacement = 'Synthetic recovery passphrase';
  await page.getByLabel('New password', { exact: true }).fill(replacement);
  await page.getByLabel('Confirm password', { exact: true }).fill(replacement);
  await page.getByRole('button', { name: 'Reset password', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Your password was reset');
  await page.getByRole('link', { name: 'Continue to sign in' }).click();
  await fillLogin(page, { ...owner, password: replacement });
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.reload();
  await expect(page.getByRole('navigation', { name: 'Modules' })).toBeVisible();
});

test('lost password-change response clears the session and is never replayed', async ({ page, context }) => {
  const owner = await registerViaApi(page, true);
  await page.goto('/settings/account/security');
  const other = await context.newPage();
  await other.goto('/dashboard');
  const staleRead = gate();
  const responseReady = gate();
  await other.route('**/auth/profile', async route => {
    const response = await route.fetch();
    responseReady.release();
    await staleRead.promise;
    await route.fulfill({ response }).catch(() => {});
  });
  await other.getByRole('link', { name: /Account settings/i }).click();
  await responseReady.promise;
  let writes = 0;
  await page.route('**/auth/change-password', async route => {
    writes++;
    expect((await route.fetch()).status()).toBe(200);
    await route.abort('failed');
  });
  try {
    await passwordFields(page, owner.password, ' synthetic changed password ');
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByRole('status')).toContainText('may have completed');
    await expect(other).toHaveURL(/\/auth\/login$/);
  } finally { staleRead.release(); }
  await expect(other.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await expect(other.getByRole('link', { name: /Account settings/i })).toHaveCount(0);
  expect(writes).toBe(1);
});

test('activity cursor loads the next page without revealing foreign or raw audit data', async ({ page }) => {
  const owner = await registerViaApi(page, true);
  const foreign = await registerViaApi(page, false, false);
  await withDatabase(async db => {
    const users = db.collection('users');
    const tenants = db.collection('tenants');
    const current = await users.findOne({ emailNormalized: owner.email }, { projection: { _id: 1 } });
    const other = await users.findOne({ emailNormalized: foreign.email }, { projection: { _id: 1 } });
    const tenant = await tenants.findOne({ ownerId: current._id }, { projection: { _id: 1 } });
    const foreignTenant = await tenants.findOne({ ownerId: other._id }, { projection: { _id: 1 } });
    const { ObjectId } = require('../../../backend/node_modules/mongoose').Types;
    const now = new Date();
    const event = (account, business) => ({
      tenantId: business._id, actorId: account._id, targetType: 'refreshSessionFamily', targetId: new ObjectId(),
      action: 'auth.login', occurredAt: now, createdAt: now, correlationId: randomUUID(), before: { internal: 'excluded metadata' },
    });
    await db.collection('auditLogs').insertMany(Array.from({ length: 28 }, () => event(current, tenant)));
    await db.collection('auditLogs').insertOne({ ...event(other, foreignTenant), action: 'auth.refresh.replay' });
  });
  await page.goto('/settings/account/activity');
  const entries = page.locator('.activity li');
  await expect(entries).toHaveCount(25);
  await page.getByRole('button', { name: 'Load more' }).click();
  await expect.poll(() => entries.count()).toBeGreaterThan(25);
  await expect(page.getByText('excluded metadata')).toHaveCount(0);
  await expect(page.getByText('Session revoked after refresh credential reuse')).toHaveCount(0);
});

test('all public auth views fit the supported viewport widths', async ({ page }) => {
  for (const path of ['login', 'signup', 'check-email', 'verify-email', 'resend-verification', 'forgot-password', 'reset-password']) {
    await page.goto('/auth/' + path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await checkSetupWidths(page);
  }
});

if (process.env.POINTPAL_BENCHMARK === '1') {
  test('bounded local authentication benchmark', async ({ page, playwright }) => {
    test.setTimeout(150000);
    const os = require('node:os');
    const address = { line1: 'Synthetic road', city: 'Synthetic city', stateCode: '33', country: 'IN', postalCode: '600001' };
    const users = [];
    const samples = {};
    const started = performance.now();
    const timed = async (name, action) => {
      const start = performance.now();
      let ok = false;
      try {
        const response = await action();
        ok = response.ok();
        if (!ok) throw new Error(name + ' HTTP ' + response.status());
        return response;
      } finally { (samples[name] ??= []).push({ ms: performance.now() - start, ok }); }
    };
    const boundedReads = async (name, action) => {
      for (let batch = 0; batch < 5; batch++) await Promise.all(Array.from({ length: 20 }, (_, i) => timed(name, () => action(i))));
    };
    try {
      for (let i = 0; i < 4; i++) {
        const data = await registerViaApi(page, false, false);
        const client = await playwright.request.newContext({ baseURL: ORIGIN, timeout: 10000 });
        users.push({ data, client });
        const loginBody = { email: data.email, password: data.password };
        const loggedIn = await timed('login', () => client.post(API + 'login', { headers: ACTIVE_HEADERS, data: loginBody }));
        const session = await loggedIn.json();
        const bearer = user => ({ Authorization: 'Bearer ' + user.token });
        const user = users.at(-1);
        user.token = session.accessToken;
        const prefill = await (await client.get(API + 'onboarding', { headers: bearer(user) })).json();
        await timed('onboarding completion', () => client.post(API + 'onboarding/complete', { headers: bearer(user), data: {
          version: prefill.version, address, outletAddress: address, legalName: 'Synthetic business', stateCode: '33',
          registrationType: 'unregistered', invoiceSeries: 'INV', creditSeries: 'CN', defaultPriceTier: 'retail',
          template: { templateId: 'standard-a4', version: '1', paper: 'A4' },
        } }));
        const rotated = await timed('refresh', () => client.post(API + 'refresh', { headers: ACTIVE_HEADERS }));
        user.token = (await rotated.json()).accessToken;
        const profile = await (await client.get(API + 'profile', { headers: bearer(user) })).json();
        await timed('profile update', () => client.patch(API + 'profile', { headers: bearer(user),
          data: { name: 'Synthetic benchmark owner', version: profile.version } }));
      }
      for (const path of ['health', 'health/ready']) await page.request.get('/api/v1/' + path);
      for (const user of users) {
        for (const path of ['auth/profile', 'audit']) await user.client.get('/api/v1/' + path, { headers: { Authorization: 'Bearer ' + user.token } });
      }
      await boundedReads('liveness', () => page.request.get('/api/v1/health'));
      await boundedReads('readiness', () => page.request.get('/api/v1/health/ready'));
      for (const [name, path] of [['profile', 'auth/profile'], ['activity', 'audit']]) {
        await boundedReads(name, i => {
          const user = users[i % users.length];
          return user.client.get('/api/v1/' + path, { headers: { Authorization: 'Bearer ' + user.token } });
        });
      }
      for (const user of users) {
        await timed('password change', () => user.client.post(API + 'change-password', {
          headers: { ...ACTIVE_HEADERS, Authorization: 'Bearer ' + user.token },
          data: { currentPassword: user.data.password, newPassword: ' Synthetic benchmark replacement ' },
        }));
      }
      for (let i = 0; i < 8; i++) {
        await timed('signup', () => page.request.post(API + 'signup', { data: payload() }));
      }
    } finally {
      const percentile = (list, p) => Math.round(list[Math.ceil(list.length * p) - 1] * 10) / 10;
      const results = Object.fromEntries(Object.entries(samples).map(([name, rows]) => {
        const sorted = rows.map(row => row.ms).sort((a, b) => a - b);
        return [name, { count: rows.length, errors: rows.filter(row => !row.ok).length,
          p50: percentile(sorted, .5), p95: percentile(sorted, .95), p99: percentile(sorted, .99) }];
      }));
      console.log('PERFORMANCE ' + JSON.stringify({
        os: os.platform() + ' ' + os.release(), cpu: os.cpus()[0].model, logicalCpus: os.cpus().length,
        memoryGiB: Math.round(os.totalmem() / 2 ** 30), node: process.version, elapsedMs: Math.round(performance.now() - started), results,
      }));
      await Promise.all(users.map(user => user.client.dispose()));
    }
  });
}
