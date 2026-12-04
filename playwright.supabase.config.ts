import { defineConfig, devices } from "@playwright/test";

// End-to-end tests against a real local Supabase stack (`supabase start`).
// Run with `npm run test:e2e:supabase` after `npm run build`.
const port = Number(process.env.PORT ?? 3100);

export default defineConfig({
  testDir: "tests/e2e-supabase",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${port}`,
    trace: "retain-on-failure",
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : undefined,
  },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npx next start -p ${port}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
    timeout: 120_000,
    // 0 = no switch cache, so simulated failures show at once (it can only shorten the cache).
    env: { SWITCH_CACHE_TTL_MS: "0" },
  },
});
