import { defineConfig } from '@playwright/test';
import shared from './playwright.config';

// The complete crossing with the factory drafts, which only the development server can use. Not part of CI, which has no drafts.
const url = 'http://127.0.0.1:5199';

export default defineConfig(shared, {
  testMatch: 'playthrough.spec.ts',
  // Temporary shapes are the same everywhere and are tested in the build.
  grepInvert: /temporary shapes/,
  use: { baseURL: url },
  webServer: { command: 'npm run dev -- --host 127.0.0.1 --port 5199 --strictPort', url, reuseExistingServer: false },
});
