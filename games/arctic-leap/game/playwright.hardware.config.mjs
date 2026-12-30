/** The qualification runs on the graphics card of this computer, in the installed browser: see qualification/README.md. */
export default { testDir: './qualification', outputDir: process.env.HW_OUT ?? './test-results/hardware', globalSetup: './qualification/hardware-setup.mjs',
  timeout: 120_000, expect: { timeout: 30_000 }, workers: 1, retries: 0, reporter: 'list',
  use: { browserName: 'chromium', channel: process.env.HW_CHANNEL ?? 'chrome', baseURL: 'http://localhost:4173',
    viewport: { width: 640, height: 360 }, launchOptions: { args: [] }, trace: 'off' },
  webServer: { command: 'npm run preview', url: 'http://localhost:4173', reuseExistingServer: true } };
