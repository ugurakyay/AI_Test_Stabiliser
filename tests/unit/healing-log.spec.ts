import { test, expect, afterEach } from "@jest/globals";
import { HealingLogger, type HealingEntry } from "../../src/reporter/healing-log";
import { writeFileSync, unlinkSync, existsSync, readFileSync } from "node:fs";
import * as path from "node:path";

const TMP = path.join(process.cwd(), "tmp-test-healing-report.json");

function entry(original: string): HealingEntry {
  return {
    timestamp: "",
    testFile: "",
    original,
    healed: null,
    confidence: 0,
    strategy: "manual",
    autoApplied: false
  };
}

afterEach(() => {
  if (existsSync(TMP)) {
    unlinkSync(TMP);
  }
});

test("logger accumulates entries and flushes to JSON", async () => {
  const logger = new HealingLogger();
  logger.log({
    timestamp: "2026-04-03T10:00:00Z",
    testFile: "tests/login.spec.ts",
    original: 'button[data-action="submit"]',
    healed: 'page.getByTestId("submit-btn")',
    confidence: 0.91,
    strategy: "dom-diff",
    autoApplied: true
  });

  await logger.flush(TMP);
  const written = JSON.parse(readFileSync(TMP, { encoding: "utf8" }));
  expect(Array.isArray(written)).toBe(true);

  const arr = written as unknown[];
  expect(arr).toHaveLength(1);
  const entry = arr[0] as Record<string, unknown>;
  expect(entry["autoApplied"]).toBe(true);
  expect(entry["confidence"]).toBe(0.91);
});

test("flush merges with existing file", async () => {
  writeFileSync(TMP, JSON.stringify([{ existing: true }]));
  const logger = new HealingLogger();
  logger.log({
    timestamp: "",
    testFile: "",
    original: "x",
    healed: "y",
    confidence: 0.5,
    strategy: "fuzzy-text",
    autoApplied: false
  });

  await logger.flush(TMP);
  const written = JSON.parse(readFileSync(TMP, { encoding: "utf8" }));
  const arr = written as unknown[];
  expect(arr).toHaveLength(2);
});


test("logger keeps the caller's autoApplied decision", async () => {
  const logger = new HealingLogger();
  logger.log({
    timestamp: "",
    testFile: "",
    original: "x",
    healed: "y",
    confidence: 0.95,
    strategy: "llm",
    autoApplied: false,
    reason: "needs review"
  });

  await logger.flush(TMP);
  const [entry] = JSON.parse(readFileSync(TMP, { encoding: "utf8" }));
  expect(entry.autoApplied).toBe(false);
  expect(entry.reason).toBe("needs review");
});

test("a second flush does not repeat entries, and an empty one writes nothing", async () => {
  const logger = new HealingLogger();
  await logger.flush(TMP);
  expect(existsSync(TMP)).toBe(false);

  logger.log(entry("a"));
  await logger.flush(TMP);
  await logger.flush(TMP);
  expect(JSON.parse(readFileSync(TMP, "utf8"))).toHaveLength(1);
});

test("flushes at the same time keep every entry", async () => {
  await Promise.all(
    Array.from({ length: 20 }, (_, i) => {
      const logger = new HealingLogger();
      logger.log(entry(String(i)));
      return logger.flush(TMP);
    })
  );
  expect(JSON.parse(readFileSync(TMP, "utf8"))).toHaveLength(20);
  expect(existsSync(`${TMP}.lock`)).toBe(false);
});
