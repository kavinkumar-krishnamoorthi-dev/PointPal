const { test, expect } = require('@playwright/test');

test('Synthetic preview timing for 20 and 200 rows', async ({ page }) => {
  await page.goto('/auth/login');
  await page.waitForFunction(() => typeof window.pointpalPreviewTiming === 'function');
  for (const count of [20, 200]) {
    const values = await page.evaluate(n => window.pointpalPreviewTiming(n), count);
    expect(values).toHaveLength(30);
    values.sort((a,b) => a - b);
    console.log('Preview ms', count, 'p50', values[14].toFixed(1), 'p95', values[28].toFixed(1));
    expect(values[28]).toBeLessThanOrEqual(count === 20 ? 250 : 1000);
  }
});
