import type { Locator, Page } from "@playwright/test";
import { HealingLogger, type HealingEntry } from "../reporter/healing-log";
import { healLocator } from "../healing/pipeline";
import { extractLocatorsFromString } from "../ast/ast-extractor";
import { reportHealing } from "../cloud/client";
import { resolveSelector } from "./validator";

class CloudHealingLogger extends HealingLogger {
  // Ensure we forward healing decisions to the healer-cloud SaaS.
  // Fire-and-forget: never crash the test run.
  public override log(entry: HealingEntry): void {
    super.log(entry);
    void reportHealing(entry).catch(() => {});
  }
}

export class SelfHealingPage {
  private logger: HealingLogger;

  constructor(
    private page: Page,
    private outputPath = "healing-report.json"
  ) {
    this.logger = new CloudHealingLogger();
  }

  async smartLocator(selector: string): Promise<Locator> {
    try {
      const loc = this.page.locator(selector);
      await loc.waitFor({ timeout: 2000 });
      return loc;
    } catch {
      const candidate = extractLocatorsFromString(selector);
      if (candidate === null) {
        return this.page.locator(selector);
      }

      const healed = await healLocator(candidate, this.page, this.logger);
      if (healed === null) {
        return this.page.locator(selector);
      }

      return resolveSelector(healed, this.page);
    }
  }

  async flush(): Promise<void> {
    await this.logger.flush(this.outputPath);
  }

  // passthrough helpers so callers don't need raw page
  getByRole(...args: Parameters<Page["getByRole"]>) {
    return this.page.getByRole(...args);
  }

  getByText(...args: Parameters<Page["getByText"]>) {
    return this.page.getByText(...args);
  }

  getByTestId(...args: Parameters<Page["getByTestId"]>) {
    return this.page.getByTestId(...args);
  }

  getByLabel(...args: Parameters<Page["getByLabel"]>) {
    return this.page.getByLabel(...args);
  }

  goto(...args: Parameters<Page["goto"]>) {
    return this.page.goto(...args);
  }
}

