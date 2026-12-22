const { test, expect } = require('@playwright/test');
const { resolve } = require('node:path');
const { registerViaApi } = require('./owner.cjs');
const { settings } = require('./database.cjs');

test.skip(!settings, 'Requires the isolated migration 006 harness');

const terms = 'Sample terms\n'.repeat(19).padEnd(1500, 'W');
const footer = 'Thank you\nSample footer\n'.padEnd(240, 'W');
const mm = n => n * 96 / 25.4;

async function openSample(page, width) {
  await registerViaApi(page, true);
  // Return flags only. No uploaded marks, private payment values or writes to settings.
  await page.route('**/api/v1/settings', async route => {
    if (route.request().method() !== 'GET') return route.abort();
    const response = await route.fetch();
    const data = await response.json();
    Object.assign(data, { hasLogo: true, hasSignature: true });
    Object.assign(data.invoice, { showLogo: true, showSignature: true, showContact: true, amountInWords: true });
    Object.assign(data.payment, { bankPresent: true, upiPresent: true, instructionsPresent: true, showBank: true, showUpi: true });
    await route.fulfill({ response, json: data });
  });
  await page.goto('/settings/templates');
  await expect(page.locator('#template option').last()).toBeDisabled();
  if (width !== 186) await page.locator('#template').selectOption('thermal-80');
  if (width === 48) {
    // Study a narrower roll entirely in the test page. Never send a 58 mm template identifier.
    await page.addStyleTag({ content: `
      pp-invoice-preview article.thermal { width: 48mm !important; font-size: 9pt !important; }
      pp-invoice-preview article.thermal tbody tr td {
        display: grid !important; grid-column: 1 / -1; justify-items: end;
      }
      @page pointpal-roll { margin: 0 5mm; }
    ` });
  }
  const requests = [];
  page.on('request', r => { if (r.url().includes('/api/') || r.resourceType() === 'font') requests.push(r.resourceType()); });
  await page.getByRole('button', { name: 'Preview invoice', exact: true }).click();
  await expect(page.locator('.sign .mark')).toBeVisible();
  return requests;
}

// Measure the actual layout after the browser has resolved the local script fonts.
async function geometry(page, width, count) {
  const sheets = page.locator('pp-invoice-preview article');
  await expect(page.locator('tbody tr')).toHaveCount(count);
  const errors = await sheets.evaluateAll(async (nodes, { w, h, markHeight, count }) => {
    await document.fonts.ready;
    const errors = [];
    const box = el => el.getBoundingClientRect();
    const close = (a, b) => Math.abs(a - b) <= 1;
    let line = 0;
    for (const [index, sheet] of nodes.entries()) {
      const paper = box(sheet);
      const check = (ok, field) => {
        if (!ok && errors.length < 6) errors.push([index + 1, field]);
      };
      check(close(paper.width, w), 'width ' + paper.width);
      if (h) check(paper.height <= h + 1, 'page height ' + paper.height);
      check(sheet.scrollWidth <= sheet.clientWidth + 1, 'overflow');
      for (const text of ['Sample — no fiscal value', 'Lotus & Meadow', 'Market Road', 'DEMO-2627-000001',
        '15/04/2026', 'Illustration Street', 'Place of supply', 'Page ' + (index + 1) + ' of ' + nodes.length]) {
        check(sheet.innerText.includes(text), text);
      }
      for (const el of sheet.querySelectorAll('.mark')) {
        check(box(el).width <= w / 2 + 1 && box(el).height <= markHeight + 1, 'mark dimensions');
      }
      for (const el of sheet.querySelectorAll('header, .mark, p, tbody th, td, td span, td bdi, .totals div, .sign, .number')) {
        const r = box(el);
        if (el.matches('td span') && h) continue;
        const style = getComputedStyle(el);
        const size = parseFloat(style.fontSize);
        check(size >= (h ? 10 : 9) * 96 / 72 - 0.01 && parseFloat(style.lineHeight) >= size * 1.25, 'type ' + el.tagName);
        check(r.width && r.height && r.left >= paper.left - 1 && r.right <= paper.right + 1 &&
          r.top >= paper.top - 1 && r.bottom <= paper.bottom + 1, 'bounds ' + el.tagName);
        check(el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1,
          ['clip', el.tagName, el.scrollWidth, el.clientWidth, el.scrollHeight, el.clientHeight]);
      }
      for (const el of sheet.querySelectorAll('td bdi, .totals div > :last-child, .number')) {
        const range = document.createRange();
        range.selectNodeContents(el);
        const text = range.getBoundingClientRect();
        check(range.getClientRects().length === 1, 'split number');
        check(text.left >= paper.left - 1 && text.right <= paper.right + 1, 'number bounds');
      }
      for (const el of sheet.querySelectorAll('.totals div, td')) {
        if (h && el.matches('td')) continue;
        const label = box(el.firstElementChild);
        const value = box(el.lastElementChild);
        check(label.bottom <= value.top + 1 || label.right <= value.left + 1, 'overlapping label and amount');
        check(close(value.right, box(el).right), 'amount alignment');
      }
      let last = paper.top;
      for (const row of sheet.querySelectorAll('tbody tr')) {
        const cells = [...row.querySelectorAll('bdi')];
        const [qty, rate, amount] = cells.map(box);
        const numbers = count === 1 ? '2.000 125.000000 250.00' : '1.000 10000000000000.000000 10000000000000.00';
        check(cells.map(el => el.innerText).join(' ') === numbers, 'figures');
        check(row.innerText.includes('HSN 4202') && row.innerText.startsWith(++line + '.'), 'item order');
        check(box(row).top >= last - 1, 'overlapping rows');
        last = box(row).bottom;
        if (h || (count === 1 && w > 200)) {
          check(close(qty.top, rate.top) && close(rate.top, amount.top), 'numeric alignment');
          check(qty.right <= rate.left + 1 && rate.right <= amount.left + 1, 'columns');
        } else {
          check(close(qty.right, rate.right) && close(rate.right, amount.right), 'right alignment');
          check(qty.bottom <= rate.top + 1 && rate.bottom <= amount.top + 1, 'stack');
        }
      }
    }
    return errors;
  }, { w: mm(width), h: width === 186 ? mm(273) : 0, markHeight: mm(18), count });
  expect(errors).toEqual([]);
}

async function capture(page, width, name) {
  if (process.env.POINTPAL_SETTINGS_SHOTS !== '1') return;
  const sheet = page.locator('pp-invoice-preview article').first();
  await expect(sheet.locator('img, svg, canvas, input')).toHaveCount(0);
  const engine = process.env.POINTPAL_BROWSER_CHANNEL || process.env.POINTPAL_BROWSER_ENGINE || 'chromium';
  await sheet.screenshot({ path: resolve(__dirname, '../../dist/023b', engine + '-' + width + '-' + name + '.png'),
    animations: 'disabled' });
}

for (const width of [186, 72, 48]) {
  test('Thermal validation at ' + width + ' mm usable width', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 1250 });
    const requests = await openSample(page, width);
    const preview = page.locator('pp-invoice-preview');
    const paper = preview.locator('article');
    const frame = preview.locator('.frame');
    const scenario = page.getByLabel('Sample scenario');
    await preview.getByRole('button', { name: 'Actual size' }).click();
    await expect(paper).toHaveCount(1);
    for (const text of ['GSTIN · SELLER SAMPLE', 'GSTIN BUYER SAMPLE', 'CGST 9%', 'SGST 9%', '22.50',
      'Rupees two hundred ninety five only', 'Sample logo', 'Sample signature', 'Sample payment instructions',
      'UPI · Sample destination', 'Bank · Sample destination', 'sales@example.test']) await expect(paper).toContainText(text);
    await expect(preview.getByRole('table')).toHaveAccessibleName('Sample invoice items');
    await expect(preview.getByRole('columnheader')).toHaveCount(4);
    await geometry(page, width, 1);
    // The nominal page and its rightmost digit must fit the actual desktop viewport too.
    expect(await frame.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await capture(page, width, 'single');
    await page.locator('#terms').fill('W'.repeat(180));
    await page.locator('#footer').fill(footer);
    await expect(paper).toHaveCount(1);
    await geometry(page, width, 1);
    await scenario.selectOption('none');
    await expect(paper).not.toContainText(/GST|Tax invoice|Taxable value|Reverse charge/i);
    await expect(paper).toContainText('Subtotal');
    await expect(paper.locator('.totals strong').last()).toHaveText('250.00');
    await geometry(page, width, 1);
    await page.locator('#terms').fill(terms);
    await page.getByLabel('200 items').check();
    await expect(preview.locator('.closing')).toContainText('2000000000000000.00');
    await expect(preview.locator('.frame')).not.toContainText(/GST|Tax invoice|Taxable value|Reverse charge/i);
    await geometry(page, width, 200);
    await scenario.selectOption('intra');
    await expect(preview.locator('.totals div')).toHaveCount(4);
    await expect(preview.locator('.totals')).toContainText('180000000000000.00');
    await geometry(page, width, 200);
    await scenario.selectOption('inter');
    await expect(preview.locator('.closing')).toHaveCount(1);
    await expect(preview.locator('.closing .sign')).toContainText('Authorized signatory');
    await expect(preview.locator('.closing')).toContainText('IGST 18%');
    await expect(preview.locator('.closing')).not.toContainText(/CGST|SGST/);
    await expect(preview.locator('.closing')).toContainText('360000000000000.00');
    await expect(preview.locator('.closing')).toContainText('2360000000000000.00');
    await expect(paper.first()).toContainText('Sample ' + 'x'.repeat(193));
    await expect(paper.first()).toContainText('பருத்தி பை · सूती थैली');
    await expect(paper.last().locator('.footer')).toHaveText(footer);
    await geometry(page, width, 200);
    expect(await frame.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await frame.evaluate(el => { el.scrollTop = el.scrollHeight; });
    expect(await frame.evaluate(el => el.querySelector('.footer').getBoundingClientRect().bottom <=
      el.getBoundingClientRect().bottom + 1)).toBe(true);
    if (width !== 186) {
      await expect(paper).toHaveCount(1);
      await page.emulateMedia({ media: 'print' });
      await geometry(page, width, 200);
      await page.emulateMedia({ media: 'screen' });
      await page.getByLabel('Simulate page breaks').check();
    }
    await expect(preview.getByRole('table')).toHaveCount(width === 186 ? 25 : 50);
    await expect(paper.last().locator('.footer')).toHaveText(footer);
    expect((await preview.locator('.copy span').allTextContents()).join('')).toBe(terms);
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('#template')).toBeHidden();
    await expect(preview.locator('.controls')).toBeHidden();
    await expect(frame).toHaveCSS('overflow', 'visible');
    await geometry(page, width, 200);
    await capture(page, width, 'split');
    await page.emulateMedia({ media: 'screen' });
    await page.getByLabel('Show logo').uncheck();
    await page.getByLabel('Show signature').uncheck();
    await page.getByLabel('Show contact details').uncheck();
    await page.getByLabel('Amount in words').uncheck();
    await expect(preview.locator('.mark')).toHaveCount(0);
    await expect(frame).not.toContainText(/sales@example|Rupees/);
    await scenario.selectOption('none');
    await geometry(page, width, 200);
    await expect(page.locator('#template')).toHaveValue(width === 186 ? 'standard-a4' : 'thermal-80');
    await page.setViewportSize({ width: 320, height: 900 });
    await frame.focus();
    await expect(frame).toBeFocused();
    await frame.evaluate(el => { el.scrollLeft = el.scrollWidth; });
    expect(await frame.evaluate(el => el.querySelector('article').getBoundingClientRect().right <=
      el.getBoundingClientRect().left + el.clientWidth + 1)).toBe(true);
    await preview.getByRole('button', { name: 'Fit width' }).click();
    for (const size of [320, 360, 768, 1024, 1440, 720]) {
      await page.setViewportSize({ width: size, height: 900 });
      if (size === 720) await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
      await expect.poll(() => frame.evaluate(el => el.scrollWidth <= el.clientWidth + 1 &&
        document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
      await page.emulateMedia({ media: 'print' });
      await expect.poll(() => paper.first().evaluate(el => el.getBoundingClientRect().width))
        .toBeCloseTo(mm(width), 0);
      await page.emulateMedia({ media: 'screen' });
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '';
      document.body.style.zoom = '2';
    });
    await expect.poll(() => frame.evaluate(el => el.scrollWidth <= el.clientWidth + 1 &&
      document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
    expect(requests).toEqual([]);
  });
}
