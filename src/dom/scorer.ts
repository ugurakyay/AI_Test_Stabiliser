import { AXNode } from "./snapshot";
import type { TextLocatorCandidate } from "../ast/ast-types";
import { toPlaywrightSelector } from "./serializer";

export interface ScoredNode {
  node: AXNode;
  selector: string;
  confidence: number; // 0..1
}

function levenshteinDistance(a: string, b: string): number {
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

    for (let j = 0; j <= bLen; j++) {
      prev[j] = curr[j];
    }
  }

  return prev[bLen];
}

function levenshteinSimilarity(a: string, b: string): number {
  const left = a.trim();
  const right = b.trim();
  if (left.length === 0 && right.length === 0) {
    return 1;
  }
  if (left.length === 0 || right.length === 0) {
    return 0;
  }

  const distance = levenshteinDistance(left, right);
  const denom = Math.max(left.length, right.length);
  return denom === 0 ? 0 : 1 - distance / denom;
}

const ROLE_WEIGHT = 0.4;
const NAME_WEIGHT = 0.3;
const EXACT_NAME_WEIGHT = 0.1;
const TEST_ID_WEIGHT = 0.2;

/** Minimum name similarity for a node to count as the stored element. */
export const NAME_SIMILARITY_FLOOR = 0.6;

function normalizeText(value: string | undefined): string {
  return (value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

function storedTestId(candidate: TextLocatorCandidate): string | undefined {
  return candidate.kind === "getByTestId"
    ? candidate.selectorText.trim()
    : undefined;
}

/**
 * True when the node has the stored role and an equal or similar name.
 * Containment alone is not enough: "Save" is contained in "Don't save".
 */
export function isSameElement(
  node: AXNode,
  candidate: TextLocatorCandidate
): boolean {
  const role = normalizeText(candidate.roleArg);
  if (role.length === 0 || normalizeText(node.role) !== role) {
    return false;
  }

  const storedName = normalizeText(candidate.nameArg ?? candidate.selectorText);
  return (
    levenshteinSimilarity(normalizeText(node.name), storedName) >=
    NAME_SIMILARITY_FLOOR
  );
}

function computeScore(treeNode: AXNode, candidate: TextLocatorCandidate): number {
  let score = 0;

  const role = normalizeText(candidate.roleArg);
  if (role.length > 0 && normalizeText(treeNode.role) === role) {
    score += ROLE_WEIGHT;
  }

  const nodeName = normalizeText(treeNode.name);
  score +=
    NAME_WEIGHT *
    levenshteinSimilarity(nodeName, normalizeText(candidate.selectorText));

  const nameArg = normalizeText(candidate.nameArg);
  if (nameArg.length > 0 && nodeName === nameArg) {
    score += EXACT_NAME_WEIGHT;
  }

  // Having a test id says nothing about identity; only a matching one does.
  const testId = storedTestId(candidate);
  if (testId !== undefined && treeNode.testId?.trim() === testId) {
    score += TEST_ID_WEIGHT;
  }

  // Role locators carry no test id, so scale by what they can actually score.
  // An exact role + name match is then 1.0 instead of 0.8.
  if (role.length > 0 && nameArg.length > 0) {
    score /= ROLE_WEIGHT + NAME_WEIGHT + EXACT_NAME_WEIGHT;
  }

  return Math.min(1, score);
}

function walkTree(
  root: AXNode,
  visitor: (node: AXNode) => void
): void {
  const stack: AXNode[] = [root];
  while (stack.length > 0) {
    const node = stack.pop();
    if (node === undefined) {
      continue;
    }

    visitor(node);

    if (node.children !== undefined) {
      for (const child of node.children) {
        stack.push(child);
      }
    }
  }
}

export function rankCandidates(
  tree: AXNode,
  candidate: TextLocatorCandidate
): ScoredNode[] {
  const scored: ScoredNode[] = [];

  walkTree(tree, (node) => {
    const confidence = computeScore(node, candidate);
    if (confidence > 0.3) {
      const partial: ScoredNode = { node, selector: "", confidence };
      partial.selector = toPlaywrightSelector(partial);
      scored.push(partial);
    }
  });

  scored.sort((a, b) => b.confidence - a.confidence);
  return scored;
}

