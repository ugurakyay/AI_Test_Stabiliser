import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import * as path from "node:path";
import type { HealingEntry } from "../reporter/healing-log";

function isHealingEntry(value: unknown): value is HealingEntry {
  if (value === null || typeof value !== "object") {
    return false;
  }

  const record = value as Record<string, unknown>;
  return (
    typeof record["timestamp"] === "string" &&
    typeof record["testFile"] === "string" &&
    typeof record["original"] === "string" &&
    (record["healed"] === null || typeof record["healed"] === "string") &&
    typeof record["confidence"] === "number" &&
    typeof record["strategy"] === "string" &&
    typeof record["autoApplied"] === "boolean"
  );
}

export default async function globalTeardown(): Promise<void> {
  const outputPath = path.join(process.cwd(), "healing-report.json");
  if (!existsSync(outputPath)) {
    console.log("No healing-report.json found; nothing to report.");
    return;
  }

  const raw = await readFile(outputPath, { encoding: "utf8" });
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    console.warn("healing-report.json exists but could not be parsed.");
    return;
  }

  if (!Array.isArray(parsed)) {
    console.warn("healing-report.json has unexpected format (expected array).");
    return;
  }

  const entries: HealingEntry[] = [];
  for (const item of parsed) {
    if (isHealingEntry(item)) {
      entries.push(item);
    }
  }

  const total = entries.length;
  const autoAppliedCount = entries.filter((e) => e.autoApplied).length;
  const needsReviewCount = entries.filter((e) => !e.autoApplied).length;

  console.log("Healing report summary:");
  console.table([
    { total, autoApplied: autoAppliedCount, needsReview: needsReviewCount }
  ]);

  // Playwright sets its own exit code, so only an error makes the run fail.
  if (needsReviewCount > 0) {
    throw new Error(
      `${needsReviewCount} locator(s) need review, see healing-report.json`
    );
  }
}

