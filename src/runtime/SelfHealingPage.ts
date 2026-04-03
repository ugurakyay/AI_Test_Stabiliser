import type { Locator, Page } from "@playwright/test";
import { HealingLogger, type HealingEntry } from "../reporter/healing-log";
import { healLocator } from "../healing/pipeline";
import { extractLocatorsFromString } from "../ast/ast-extractor";
import { reportHealing } from "../cloud/client";

class CloudHealingLogger extends HealingLogger {
  // Ensure we forward healing decisions to the healer-cloud SaaS.
  // Fire-and-forget: never crash the test run.
  public override log(entry: HealingEntry): void {
    super.log(entry);
    const autoApplied = entry.confidence >= 0.85;
    void reportHealing({ ...entry, autoApplied }).catch(() => {});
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

      const healedCandidate = extractLocatorsFromString(healed);
      if (healedCandidate === null) {
        return this.page.locator(healed);
      }

      switch (healedCandidate.kind) {
        case "getByText":
          return this.page.getByText(healedCandidate.selectorText);
        case "getByTestId":
          return this.page.getByTestId(healedCandidate.selectorText);
        case "getByLabel":
          return this.page.getByLabel(healedCandidate.selectorText);
        case "getByRole": {
          const role = healedCandidate.roleArg;
          const name = healedCandidate.nameArg;
          if (role === undefined || name === undefined) {
            return this.page.locator(healedCandidate.selectorText);
          }
          const roleArg = role as Parameters<Page["getByRole"]>[0];
          return this.page.getByRole(roleArg, { name });
        }
        case "css":
        case "locator":
          return this.page.locator(healedCandidate.selectorText);
        default:
          return this.page.locator(healedCandidate.selectorText);
      }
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

