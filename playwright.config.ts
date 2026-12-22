import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60000,
  use: {
    baseURL: 'http://localhost:5173',
    headless: true,
    viewport: { width: 1280, height: 800 },
  },
  webServer: [
    {
      command: 'npm run dev --workspace=@twiggy/backend',
      url: 'http://localhost:4000/health',
      reuseExistingServer: true,
      timeout: 30000,
    },
    {
      command: 'npm run dev --workspace=@twiggy/frontend',
      url: 'http://localhost:5173',
      reuseExistingServer: true,
      timeout: 30000,
    },
  ],
});
