import { defineConfig } from '@playwright/test';

// Runs against the production build (`npm run build`) served as static files.
// The API is mocked per test (see e2e/fixtures.ts), so no backend is needed.
export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  workers: 1,
  retries: 0,
  use: {
    browserName: 'chromium',
    baseURL: 'http://127.0.0.1:4174',
    trace: 'retain-on-failure',
    acceptDownloads: true,
  },
  webServer: {
    command: 'python3 -m http.server 4174 --bind 127.0.0.1 --directory .output/public',
    url: 'http://127.0.0.1:4174',
    reuseExistingServer: false,
  },
});
