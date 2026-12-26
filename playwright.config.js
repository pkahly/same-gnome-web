import { defineConfig, devices } from '@playwright/test';

const baseURL = 'http://127.0.0.1:8765';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 4,
  timeout: 15_000,
  use: { baseURL },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'firefox', use: devices['Desktop Firefox'] },
  ],
  webServer: {
    command: 'python3 -m http.server 8765 --bind 127.0.0.1',
    url: baseURL,
    stderr: 'ignore',
  },
});
