// Recorded demonstrations (not part of the test suite or CI): same local
// servers as playwright.config.js, one browser at a time, video always on,
// a little slow motion so the recordings are easy to follow.
const base = require("./playwright.config.js");
module.exports = {
  ...base,
  testDir: "./e2e/demos",
  testMatch: /.*\.demo\.js$/,
  globalSetup: require.resolve("./e2e/global-setup.js"),
  timeout: 40 * 60 * 1000,
  retries: 0,
  reporter: [["line"]],
  use: {
    ...base.use,
    viewport: { width: 1440, height: 900 },
    video: "off",
    trace: "off",
    actionTimeout: 25_000,
    navigationTimeout: 30_000,
    screenshot: "off",
    launchOptions: { slowMo: 70, ...(process.env.FIS_DEMO_CHROMIUM ? { executablePath: process.env.FIS_DEMO_CHROMIUM } : {}) },
  },
};
