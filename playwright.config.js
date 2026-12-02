import { defineConfig } from '@playwright/test';
const PORT = Number(process.env.E2E_PORT) || 8080;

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
  ],
});
