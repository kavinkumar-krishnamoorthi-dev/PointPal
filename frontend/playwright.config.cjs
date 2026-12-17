const { defineConfig } = require('@playwright/test');

const browserName = process.env.POINTPAL_BROWSER_ENGINE || 'chromium';
if (!['chromium', 'firefox', 'webkit'].includes(browserName)) throw new Error('Unsupported Playwright engine');

module.exports = defineConfig({
  testDir: './test/browser',
  testMatch: '*.spec.cjs',
  timeout: 45000,
  workers: 1,
  reporter: 'dot',
  preserveOutput: 'never',
  use: { baseURL: 'http://127.0.0.1:4319', browserName,
    channel: browserName === 'chromium' ? process.env.POINTPAL_BROWSER_CHANNEL || undefined : undefined,
    trace: 'off', screenshot: 'off', video: 'off',
    launchOptions: browserName === 'chromium' ? { args: ['--disable-save-password-bubble'] } : undefined,
  },
});
