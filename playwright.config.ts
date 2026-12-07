import { defineConfig, devices } from '@playwright/test';

// Screenshot checks run against the Vite dev server (web build of the UI).
// Every key screen is captured at 1920×1080 in both themes.
export default defineConfig({
  testDir: './e2e',
  snapshotPathTemplate: '{testDir}/__screenshots__/{testFilePath}/{arg}{ext}',
  fullyParallel: true,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:1420',
    viewport: { width: 1920, height: 1080 },
  },
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: 'disabled' } },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1920, height: 1080 },
        // Headless GPU compositing drops WebGL repaints under opaque overlays
        // (stale band on the map canvas); software compositing is exact.
        launchOptions: { args: ['--disable-gpu-compositing'] },
      },
    },
  ],
  webServer: { command: 'npm run dev', url: 'http://localhost:1420', reuseExistingServer: true },
});
