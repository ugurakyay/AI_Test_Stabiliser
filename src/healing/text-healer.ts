import { TextLocatorCandidate } from "../ast/ast-types";
import { sameWords } from "./words";

export type HealResult =
  | {
      healed: string;
      confidence: number;
      sameWords: boolean;
      strategy: "fuzzy-text";
    }
  | null;

function levenshteinDistance(a: string, b: string): number {
  // Classic dynamic-programming implementation using two rows.
  if (a === b) {
    return 0;
  }

  const aLen = a.length;
  const bLen = b.length;

  if (aLen === 0) {
    return bLen;
  }

  if (bLen === 0) {
    return aLen;
  }

  const prev: number[] = new Array(bLen + 1);
  const curr: number[] = new Array(bLen + 1);

  for (let j = 0; j <= bLen; j++) {
    prev[j] = j;
  }

  for (let i = 1; i <= aLen; i++) {
    curr[0] = i;
    for (let j = 1; j <= bLen; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const deletion = prev[j] + 1;
      const insertion = curr[j - 1] + 1;
      const substitution = prev[j - 1] + cost;
      curr[j] = Math.min(deletion, insertion, substitution);
    }

    // Swap buffers.
    for (let j = 0; j <= bLen; j++) {
      prev[j] = curr[j];
    }
  }

  return prev[bLen];
}

export function healTextLocator(
  broken: TextLocatorCandidate,
  newDomTexts: string[]
): HealResult {
  const brokenText = broken.selectorText.trim();
  if (brokenText.length === 0) {
    return null;
  }

  if (newDomTexts.length === 0) {
    return null;
  }

  const reformatted = newDomTexts.find((text) => sameWords(text, brokenText));
  if (reformatted !== undefined) {
    return {
      healed: reformatted.trim(),
      confidence: 1,
      sameWords: true,
      strategy: "fuzzy-text"
    };
  }

  let bestHealed: string | null = null;
  let bestConfidence = -1;

  for (const candidateTextRaw of newDomTexts) {
    const candidateText = candidateTextRaw.trim();
    if (candidateText.length === 0) {
      continue;
    }

    const distance = levenshteinDistance(brokenText, candidateText);
    const denom = Math.max(brokenText.length, candidateText.length);
    const similarity = denom === 0 ? 0 : 1 - distance / denom;

    if (similarity > bestConfidence) {
      bestConfidence = similarity;
      bestHealed = candidateText;
    }
  }

  if (bestHealed === null) {
    return null;
  }

  if (bestConfidence < 0.8) {
    return null;
  }

  return {
    healed: bestHealed,
    confidence: bestConfidence,
    sameWords: false,
    strategy: "fuzzy-text"
  };
}

