import type { TextLocatorCandidate } from "../ast/ast-types";
import { healTextLocator, type HealResult } from "./text-healer";
import { captureSnapshot } from "../dom/snapshot";
import { isSameElement, rankCandidates, type ScoredNode } from "../dom/scorer";
import { suggestFix } from "../llm/client";
import { matchesOneElement, validateSelector } from "../runtime/validator";
import { sameWords } from "./words";

const AUTO_APPLY_THRESHOLD = 0.85;
const REVIEW_THRESHOLD = 0.65;
const MIN_MARGIN = 0.05;

const CHANGED_WORD = "a word in the name changed";
const NOT_UNIQUE = "the healed selector does not match exactly one element";

/** Why the top DOM candidate must not be applied, or null when it may be. */
function reviewReason(
  ranked: readonly ScoredNode[],
  candidate: TextLocatorCandidate
): string | null {
  const [top, runnerUp] = ranked;
  if (!isSameElement(top.node, candidate)) {
    return "role or accessible name differs too much from the stored locator";
  }
  if (!sameWords(top.node.name ?? "", candidate.nameArg ?? candidate.selectorText)) {
    return CHANGED_WORD;
  }
  if (top.confidence < AUTO_APPLY_THRESHOLD) {
    return `confidence is below ${AUTO_APPLY_THRESHOLD}`;
  }
  if (
    runnerUp !== undefined &&
    top.confidence - runnerUp.confidence < MIN_MARGIN
  ) {
    return `runner-up is within ${MIN_MARGIN}`;
  }
  return null;
}

/**
 * Returns a selector only when the heal may be applied. Suggestions that need
 * review are logged and null is returned, so they never let a test pass.
 */
export async function healLocator(
  candidate: TextLocatorCandidate,
  page: import("@playwright/test").Page,
  logger: import("../reporter/healing-log").HealingLogger
): Promise<string | null> {
  // 1. Text on the page. Only for locators that target text: a role locator
  // needs its role checked (layer 2), and a CSS selector or test id is not text.
  if (candidate.kind === "getByText" || candidate.kind === "getByLabel") {
    const bodyText = await page.locator("body").innerText().catch(() => "");
    const newDomTexts = bodyText
      .split(/\r?\n/g)
      .map((t) => t.trim())
      .filter((t) => t.length > 0)
      .slice(0, 500);

    const fuzzy: HealResult = healTextLocator(candidate, newDomTexts);
    if (fuzzy !== null) {
      const healed = `page.${candidate.kind}(${JSON.stringify(fuzzy.healed)})`;
      let reason: string | null = null;
      if (!fuzzy.sameWords) {
        reason = CHANGED_WORD;
      } else if (!(await matchesOneElement(healed, page))) {
        reason = NOT_UNIQUE;
      }
      logger.log({
        timestamp: new Date().toISOString(),
        testFile: candidate.filePath,
        original: candidate.selectorText,
        healed,
        confidence: fuzzy.confidence,
        strategy: fuzzy.strategy,
        autoApplied: reason === null,
        ...(reason === null ? {} : { reason })
      });

      return reason === null ? healed : null;
    }
  }

  // 2. DOM accessibility tree diffing with similarity scoring.
  // The page may be navigating or closed; then the original failure is what counts.
  const snapshot = await captureSnapshot(page).catch(() => null);
  if (snapshot === null) {
    logger.log({
      timestamp: new Date().toISOString(),
      testFile: candidate.filePath,
      original: candidate.selectorText,
      healed: null,
      confidence: 0,
      strategy: "manual",
      autoApplied: false,
      reason: "the accessibility tree could not be read"
    });
    return null;
  }
  const ranked = rankCandidates(snapshot, candidate);
  const top = ranked[0];

  if (top !== undefined && top.confidence >= REVIEW_THRESHOLD) {
    let reason = reviewReason(ranked, candidate);
    if (reason === null && !(await matchesOneElement(top.selector, page))) {
      reason = NOT_UNIQUE;
    }
    logger.log({
      timestamp: new Date().toISOString(),
      testFile: candidate.filePath,
      original: candidate.selectorText,
      healed: top.selector,
      confidence: top.confidence,
      strategy: "dom-diff",
      autoApplied: reason === null,
      ...(reason === null ? {} : { reason })
    });

    return reason === null ? top.selector : null;
  }

  // 3. LLM fallback through the healer service.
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
      autoApplied: false,
      reason: "LLM suggestions always need review"
    });

    return null;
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

