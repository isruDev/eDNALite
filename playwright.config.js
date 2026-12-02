import { defineConfig, devices } from '@playwright/test';
const PORT = Number(process.env.E2E_PORT) || 8080;

// Device profiles come from Playwright's registry. 'iPhone 15' is the newest
// iPhone that @playwright/test 1.58 ships; move to a newer one when it exists.
export default defineConfig({
  testDir: './e2e',
  timeout: 30000,
  use: {
    baseURL: `http://localhost:${PORT}`,
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: `node e2e/app-server.js ${PORT}`,
    port: PORT,
    reuseExistingServer: true,
  },
  projects: [
    {
      name: 'chromium',
      use: { browserName: 'chromium' },
    },
    {
      name: 'webkit-iphone',
      use: { ...devices['iPhone 15'] },
    },
    {
      name: 'webkit-ipad',
      use: { ...devices['iPad (gen 11)'] },
    },
    {
      name: 'chromium-pixel',
      use: { ...devices['Pixel 7'] },
    },
    {
      name: 'chromium-android-tablet',
      use: { ...devices['Galaxy Tab S9'] },
    },
  ],
});
