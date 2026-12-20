import { defineConfig, devices } from '@playwright/test';

/**
 * Every end-to-end test runs against the built single-file HTML of both editions, served over
 * http:// (as on GitHub Pages) and opened directly from disk via file:// (the offline file).
 * Run `pnpm build` first.
 */
const editions = ['full', 'lite'] as const;
const ports = { full: 4173, lite: 4174 } as const;

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { ...devices['Desktop Chrome'], trace: 'retain-on-failure' },
  projects: editions.flatMap((edition) => [
    {
      name: `${edition}-http`,
      use: { baseURL: `http://127.0.0.1:${ports[edition]}/` },
      metadata: { edition, transport: 'http' },
    },
    {
      name: `${edition}-file`,
      metadata: { edition, transport: 'file' },
    },
  ]),
  webServer: editions.map((edition) => ({
    command: `node scripts/serve.mjs dist/${edition} ${ports[edition]}`,
    url: `http://127.0.0.1:${ports[edition]}/`,
    reuseExistingServer: !process.env.CI,
  })),
});
