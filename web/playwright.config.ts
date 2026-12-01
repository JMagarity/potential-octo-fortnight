import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  use: {
    baseURL: "http://localhost:3100",
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    launchOptions: { executablePath: "/usr/bin/google-chrome" },
  },
  webServer: {
    command: "npx next dev -p 3100",
    url: "http://localhost:3100",
    env: { SNAP_FIXTURES: "1" },
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
