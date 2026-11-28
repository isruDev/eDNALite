// End-to-end suite: `npx playwright test`.
// Runs at phone size, because the app is used on phones in the field.
// E2E_PORT picks the local server port (default 8080), e.g. when 8080 is taken.
import { defineConfig } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 8080);

export default defineConfig({
  testDir: './e2e',
  timeout: 30000,
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 390, height: 844 },
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: `python -m http.server ${PORT}`,
    port: PORT,
    reuseExistingServer: true,
  },
  projects: [
    {
      name: 'chromium',
      use: { browserName: 'chromium' },
    },
  ],
});
