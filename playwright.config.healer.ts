import { defineConfig } from "@playwright/test";
import { chromium } from "playwright";

export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./src/runtime/global-setup.ts",
  globalTeardown: "./src/runtime/global-teardown.ts",
  projects: [
    {
      name: "chromium",
      use: {
        browserName: "chromium",
        launchOptions: {
          executablePath: chromium.executablePath()
        }
      }
    }
  ]
});

