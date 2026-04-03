import { test as base } from "@playwright/test";
import { SelfHealingPage } from "./SelfHealingPage";

type HealerFixtures = {
  healingPage: SelfHealingPage;
};

export const test = base.extend<HealerFixtures>({
  healingPage: async ({ page }, use) => {
    const healingPage = new SelfHealingPage(page);
    await use(healingPage);
    await healingPage.flush();
  }
});

export { expect } from "@playwright/test";

