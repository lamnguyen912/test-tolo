// Configuration is GENERATED. DO NOT MODIFY.

const { defineConfig, devices } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

/* Node 24.16-24.17 have a stream bug that hangs Playwright's trace merge
   forever - the run then reports `timedOut` even though every step passed.
   Fixed in 24.18.1.

   Only `--ui` hits it: it traces every run and so always merges. Terminal runs
   throw the trace away when a test passes (see `trace` below) and never get
   there, which is why we warn instead of throwing. */
const [nodeMajor, nodeMinor] = process.versions.node.split('.').map(Number);
if (nodeMajor === 24 && nodeMinor >= 16 && nodeMinor < 18) {
  console.warn(
    `\n ⚠️⚠️⚠️ Node ${process.versions.node} deadlocks Playwright's trace merge. ⚠️⚠️⚠️\n` +
      `   Playwright UI mode (--ui) will hang in "After Hooks" and report\n` +
      `   "timedOut" even when every step passes, leaving a truncated trace.zip.\n\n` +
      `   Upgrade:  nvm install 24.18.1 && nvm alias default 24.18.1\n` +
      `   (then fully quit and reopen VS Code so its tasks pick up the change)\n`
  );
}

const isWrapperMode = process.env.E2E_SPEC_FILE !== undefined;

// shipped next to this file by the extension: prints the report links after a
// run and writes .everest/playwright/last-run.json
const everestReporter = path.join(__dirname, 'everestReporter.js');

const testMatch = isWrapperMode
  ? ['.everest/gaugeWrapper.spec.e2e.ts']
  : ['fuse/src/rep/everest.*/**/*.spec.e2e.ts'];

const config = {
  /* Run tests in files in parallel */
  fullyParallel: false,
  testMatch,
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: 0,
  /* Opt out of parallel tests on CI. */
  workers: 1,
  /* The project timeout also governs the trace-finalization and teardown
     slots, which `test.setTimeout()` cannot raise at runtime. 30s is too tight
     for those once a trace has to be written. The test body is unaffected -
     e2e-foundation's session fixtures give it 240s. */
  timeout: 120_000,
  /* Reporter to use. See https://playwright.dev/docs/test-reporters */
  reporter: [
    [
      'html',
      {
        open: 'never',
        outputFolder: '.everest/playwright/html-report',
        title: isWrapperMode ? process.env.E2E_SPEC_FILE : undefined,
      },
    ],
    ['@everestsystems/e2e-foundation/stepsReporter'],
    ...(fs.existsSync(everestReporter) ? [[everestReporter]] : []),
  ],
  outputDir: '.everest/playwright/test-results',
  tsConfig: '.everest/tsconfig.e2e.json',

  /* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
  use: {
    baseURL: process.env.TEST_URL,
    headless: true,
    /* Not 'on': that records a full trace for every test and merges it on
       every run, even when nothing failed. 'retain-on-failure' drops the trace
       on a pass, so the merge is skipped on the common path.
       (`--ui` ignores this and always traces - see the Node note at the top.) */
    trace: 'retain-on-failure',
  },
  globalSetup: require.resolve('@everestsystems/e2e-foundation/globalSetup'),
  globalTeardown:
    require.resolve('@everestsystems/e2e-foundation/globalTeardown'),

  projects: [
    {
      name: 'default',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  // otherwise gaugeWrapper.spec.e2e.ts will be ignored
  respectGitIgnore: !isWrapperMode,
};

module.exports = defineConfig(config);
