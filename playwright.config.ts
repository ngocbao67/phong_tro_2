import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/browser', fullyParallel: false, workers: 1, timeout: 30000,
  use: { baseURL: 'http://127.0.0.1:3199', channel: 'msedge', headless: true },
  projects: [{ name: 'desktop', use: { viewport: { width: 1440, height: 960 } } }, { name: 'mobile', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } }],
  webServer: { command: 'npx tsx tests/browser/browserServer.ts', url: 'http://127.0.0.1:3199/api/health', reuseExistingServer: false },
});
