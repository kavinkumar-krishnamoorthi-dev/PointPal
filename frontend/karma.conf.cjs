const { existsSync } = require('node:fs');

module.exports = config => {
  if (!process.env.CHROME_BIN) {
    const installed = [
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
      'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
      '/usr/bin/google-chrome',
    ].find(path => existsSync(path));
    process.env.CHROME_BIN = installed || require('playwright').chromium.executablePath();
  }
  config.set({
    singleRun: true,
    hostname: '127.0.0.1',
    listenAddress: '127.0.0.1',
    frameworks: ['jasmine'],
    plugins: [require('karma-jasmine'), require('karma-chrome-launcher')],
    browsers: ['PointPalHeadless'],
    customLaunchers: { PointPalHeadless: { base: 'ChromeHeadless', flags: [
      '--disable-gpu', '--disable-software-rasterizer', '--disable-background-networking', '--remote-debugging-port=0',
    ] } },
    reporters: ['dots'],
    logLevel: config.LOG_WARN,
  });
};
