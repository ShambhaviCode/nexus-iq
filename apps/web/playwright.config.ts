import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests run against a running stack (see infrastructure/scripts/dev-stack.sh).
 * PLAYWRIGHT_CHROMIUM_EXECUTABLE lets sandboxes without Playwright's browser download use a system Chrome;
 * CI installs Playwright's Chromium instead.
 */
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;

export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    viewport: { width: 1440, height: 900 },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, launchOptions: executablePath ? { executablePath } : {} } }],
});
