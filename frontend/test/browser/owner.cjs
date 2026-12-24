const { expect } = require('@playwright/test');
const { randomUUID } = require('node:crypto');
const ORIGIN = require('./ports.cjs').origin;
const API = '/api/v1/auth/';
const ACTIVE_HEADERS = { Origin: ORIGIN, 'X-PointPal-CSRF': '1' };
const payload = () => ({
  businessName: 'Synthetic business', ownerName: 'Synthetic owner',
  email: `browser-${randomUUID()}@example.test`, password: '  Synthetic registration password  ', termsAccepted: true,
});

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

async function registerViaApi(page, complete = false, establishCookie = true, regular = false, user = payload()) {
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
        version, address, outletAddress: address, legalName: user.businessName, stateCode: '33',
        ...(regular ? { registrationType: 'regular', gstin: require('../../../test-support/gstin.cjs').syntheticGstin('33') }
          : { registrationType: 'unregistered' }),
        invoiceSeries: 'INV', creditSeries: 'CN', defaultPriceTier: 'retail',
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

module.exports = { ORIGIN, API, ACTIVE_HEADERS, payload, mailToken, registerViaApi, fillLogin };
