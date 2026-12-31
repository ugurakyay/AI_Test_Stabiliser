import { TextLocatorCandidate } from "../ast/ast-types";
import { sameWords, similarity } from "./words";

export type HealResult =
  | {
      healed: string;
      confidence: number;
      sameWords: boolean;
      strategy: "fuzzy-text";
    }
  | null;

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

    const score = similarity(brokenText, candidateText);
    if (score > bestConfidence) {
      bestConfidence = score;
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

