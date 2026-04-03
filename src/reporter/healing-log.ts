import * as path from "node:path";
import { existsSync } from "node:fs";
import { promises as fsp } from "node:fs";

export type HealingStrategy = "fuzzy-text" | "dom-diff" | "llm" | "manual";

export interface HealingEntry {
  timestamp: string; // ISO
  testFile: string;
  original: string;
  healed: string | null;
  confidence: number;
  strategy: HealingStrategy;
  autoApplied: boolean; // true only if confidence >= 0.85
}

export class HealingLogger {
  private readonly entries: HealingEntry[] = [];

  public log(entry: HealingEntry): void {
    const autoApplied = entry.confidence >= 0.85;
    const normalized: HealingEntry = { ...entry, autoApplied };
    this.entries.push(normalized);
  }

  public async flush(outputPath: string): Promise<void> {
    const dir = path.dirname(outputPath);
    if (dir !== "." && dir.length > 0) {
      await fsp.mkdir(dir, { recursive: true });
    }

    const existingEntries = await this.loadExistingEntries(outputPath);
    const merged: unknown[] = [...existingEntries, ...this.entries];
    const output = JSON.stringify(merged, null, 2);
    await fsp.writeFile(outputPath, output, { encoding: "utf8" });
  }

  private async loadExistingEntries(outputPath: string): Promise<unknown[]> {
    if (!existsSync(outputPath)) {
      return [];
    }

    const raw = await fsp.readFile(outputPath, { encoding: "utf8" });
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw) as unknown;
    } catch {
      return [];
    }

    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed;
  }
}

