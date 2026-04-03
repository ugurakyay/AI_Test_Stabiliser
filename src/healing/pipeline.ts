import type { TextLocatorCandidate } from "../ast/ast-types";
import { healTextLocator, type HealResult } from "./text-healer";
import { captureSnapshot } from "../dom/snapshot";
import { rankCandidates } from "../dom/scorer";
import { suggestFix } from "../llm/client";
import { validateSelector } from "../runtime/validator";

export async function healLocator(
  candidate: TextLocatorCandidate,
  page: import("@playwright/test").Page,
  logger: import("../reporter/healing-log").HealingLogger
): Promise<string | null> {
  // 1. Fuzzy text healer (no accessibility snapshot required).
  const bodyText = await page.locator("body").innerText().catch(() => "");
  const newDomTexts = bodyText
    .split(/\r?\n/g)
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
    .slice(0, 500);

  const fuzzy: HealResult = healTextLocator(candidate, newDomTexts);
  if (fuzzy !== null && fuzzy.confidence >= 0.8) {
    logger.log({
      timestamp: new Date().toISOString(),
      testFile: candidate.filePath,
      original: candidate.selectorText,
      healed: fuzzy.healed,
      confidence: fuzzy.confidence,
      strategy: fuzzy.strategy,
      autoApplied: fuzzy.confidence >= 0.85
    });

    return fuzzy.healed;
  }

  // 2. DOM accessibility tree diffing with similarity scoring.
  const snapshot = await captureSnapshot(page);
  const ranked = rankCandidates(snapshot, candidate);
  const top = ranked[0];

  if (top !== undefined) {
    if (top.confidence >= 0.85) {
      logger.log({
        timestamp: new Date().toISOString(),
        testFile: candidate.filePath,
        original: candidate.selectorText,
        healed: top.selector,
        confidence: top.confidence,
        strategy: "dom-diff",
        autoApplied: true
      });

      return top.selector;
    }

    if (top.confidence >= 0.65) {
      logger.log({
        timestamp: new Date().toISOString(),
        testFile: candidate.filePath,
        original: candidate.selectorText,
        healed: top.selector,
        confidence: top.confidence,
        strategy: "dom-diff",
        autoApplied: false
      });

      return top.selector;
    }
  }

  // 3. LLM fallback using Anthropic API.
  const snapshotStr = JSON.stringify(snapshot).slice(0, 6000);
  const llmResult = await suggestFix(
    candidate.selectorText,
    snapshotStr,
    candidate.context
  );
  if (llmResult) {
    const isValid = await validateSelector(llmResult.healed, page);
    if (!isValid) {
      logger.log({
        timestamp: new Date().toISOString(),
        testFile: candidate.filePath,
        original: candidate.selectorText,
        healed: null,
        confidence: 0,
        strategy: "llm",
        autoApplied: false
      });
      return null;
    }

    logger.log({
      timestamp: new Date().toISOString(),
      testFile: candidate.filePath,
      original: candidate.selectorText,
      healed: llmResult.healed,
      confidence: llmResult.confidence,
      strategy: "llm",
      autoApplied: false
    });

    return llmResult.healed;
  }

  // 4. Nothing worked.
  logger.log({
    timestamp: new Date().toISOString(),
    testFile: candidate.filePath,
    original: candidate.selectorText,
    healed: null,
    confidence: 0,
    strategy: "manual",
    autoApplied: false
  });

  return null;
}

