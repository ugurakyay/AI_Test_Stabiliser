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
  autoApplied: boolean; // true only if the healed selector was used
  reason?: string; // why a suggestion was held for review
}

const LOCK_STALE_MS = 10_000;

/** Every worker process appends to the same file, so they have to take turns. */
async function lock(lockPath: string): Promise<() => Promise<void>> {
  for (;;) {
    try {
      await (await fsp.open(lockPath, "wx")).close();
      return () => fsp.rm(lockPath, { force: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
        throw error;
      }
    }

    // A worker that was killed leaves its lock behind.
    const stat = await fsp.stat(lockPath).catch(() => null);
    if (stat !== null && Date.now() - stat.mtimeMs > LOCK_STALE_MS) {
      await fsp.rm(lockPath, { force: true });
    }
    await new Promise((resolve) => setTimeout(resolve, 10 + Math.random() * 20));
  }
}

export class HealingLogger {
  private readonly entries: HealingEntry[] = [];

  public log(entry: HealingEntry): void {
    this.entries.push({ ...entry });
  }

  /** Adds the logged entries to the report. Safe with parallel test workers. */
  public async flush(outputPath: string): Promise<void> {
    if (this.entries.length === 0) {
      return;
    }
    await fsp.mkdir(path.dirname(outputPath), { recursive: true });

    const unlock = await lock(`${outputPath}.lock`);
    try {
      const existingEntries = await this.loadExistingEntries(outputPath);
      const count = this.entries.length;
      const merged: unknown[] = [...existingEntries, ...this.entries];
      await fsp.writeFile(outputPath, JSON.stringify(merged, null, 2), {
        encoding: "utf8"
      });
      this.entries.splice(0, count); // a second flush must not repeat them
    } finally {
      await unlock();
    }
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

