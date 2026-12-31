import type { Locator, Page } from "@playwright/test";
import { HealingLogger, type HealingEntry } from "../reporter/healing-log";
import { healLocator } from "../healing/pipeline";
import { extractLocatorsFromString } from "../ast/selector-string";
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
    private outputPath = "healing-report.json",
    private testFile = "<runtime>"
  ) {
    this.logger = new CloudHealingLogger();
  }

  async smartLocator(selector: string): Promise<Locator> {
    const original = resolveSelector(selector, this.page);
    try {
      await original.waitFor({ timeout: 2000 });
      return original;
    } catch {
      const extracted = extractLocatorsFromString(selector);
      if (extracted === null) {
        return original;
      }
      const candidate = { ...extracted, filePath: this.testFile };

      // A locator that finds something isn't broken, so there is nothing to
      // heal: one hidden element may still appear, and several are ambiguous.
      const matches = await original.count().catch(() => 0);
      if (matches > 1) {
        this.logger.log({
          timestamp: new Date().toISOString(),
          testFile: candidate.filePath,
          original: candidate.selectorText,
          healed: null,
          confidence: 0,
          strategy: "manual",
          autoApplied: false,
          reason: `the locator matches ${matches} elements`
        });
      }
      if (matches > 0) {
        return original;
      }

      const healed = await healLocator(candidate, this.page, this.logger);
      return healed === null ? original : resolveSelector(healed, this.page);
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

