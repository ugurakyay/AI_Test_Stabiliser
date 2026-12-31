import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./src/runtime/global-setup.ts",
  globalTeardown: "./src/runtime/global-teardown.ts",
  projects: [
    {
      name: "chromium",
      use: {
        browserName: "chromium",
        // Set CHROME to use an installed browser instead of Playwright's own.
        launchOptions: { executablePath: process.env.CHROME }
      }
    }
  ]
});

