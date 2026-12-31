import { rm } from "node:fs/promises";
import * as path from "node:path";

/** Starts each run with a new report, so old entries can't fail a fixed test. */
export default async function globalSetup(): Promise<void> {
  const report = path.join(process.cwd(), "healing-report.json");
  await rm(report, { force: true });
  await rm(`${report}.lock`, { force: true });
}
