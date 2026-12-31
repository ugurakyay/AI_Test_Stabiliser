import { test as base } from "@playwright/test";
import * as path from "node:path";
import { SelfHealingPage } from "./SelfHealingPage";

type HealerFixtures = {
  healingPage: SelfHealingPage;
};

export const test = base.extend<HealerFixtures>({
  healingPage: async ({ page }, use, testInfo) => {
    const healingPage = new SelfHealingPage(
      page,
      undefined,
      path.relative(process.cwd(), testInfo.file)
    );
    await use(healingPage);
    await healingPage.flush();
  }
});

export { expect } from "@playwright/test";

