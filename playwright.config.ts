import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// このサンドボックスには、Playwright 同梱の版とは別の Chromium が置いてある。あればそれを使う。
const LOCAL_CHROMIUM = "/opt/pw-browsers/chromium";
const executablePath = existsSync(LOCAL_CHROMIUM) ? LOCAL_CHROMIUM : undefined;
const PORT = 4173;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1280, height: 800 },
    launchOptions: executablePath ? { executablePath } : {},
  },
  webServer: {
    command: `bunx vp build && bunx vp preview --port ${PORT} --strictPort`,
    port: PORT,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
