import { defineConfig } from '@playwright/test';

// The tests run against the built site (vite preview), as served in production.
export default defineConfig({
  forbidOnly: !!process.env.CI,
  testDir: './e2e',
  use: {
    baseURL: 'http://localhost:4173',
    browserName: 'chromium',
  },
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
