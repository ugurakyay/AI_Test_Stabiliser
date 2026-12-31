import { AXNode } from "./snapshot";
import type { TextLocatorCandidate } from "../ast/ast-types";
import { toPlaywrightSelector } from "./serializer";
import { normalizeWords, sameWords, similarity } from "../healing/words";

export interface ScoredNode {
  node: AXNode;
  selector: string;
  confidence: number; // 0..1
}

const ROLE_WEIGHT = 0.4;
const NAME_WEIGHT = 0.3;
const EXACT_NAME_WEIGHT = 0.1;
const TEST_ID_WEIGHT = 0.2;

/** Minimum name similarity for a node to count as the stored element. */
export const NAME_SIMILARITY_FLOOR = 0.6;

function normalizeRole(value: string | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

// Formatting doesn't count against a name: "Loading..." and "Loading" are equal.
function nameSimilarity(a: string | undefined, b: string | undefined): number {
  return similarity(normalizeWords(a ?? ""), normalizeWords(b ?? ""));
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
  const role = normalizeRole(candidate.roleArg);
  if (role.length === 0 || normalizeRole(node.role) !== role) {
    return false;
  }

  return (
    nameSimilarity(node.name, candidate.nameArg ?? candidate.selectorText) >=
    NAME_SIMILARITY_FLOOR
  );
}

function computeScore(treeNode: AXNode, candidate: TextLocatorCandidate): number {
  let score = 0;

  const role = normalizeRole(candidate.roleArg);
  if (role.length > 0 && normalizeRole(treeNode.role) === role) {
    score += ROLE_WEIGHT;
  }

  score += NAME_WEIGHT * nameSimilarity(treeNode.name, candidate.selectorText);

  const nameArg = candidate.nameArg ?? "";
  if (sameWords(treeNode.name ?? "", nameArg)) {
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
      partial.selector = toPlaywrightSelector(partial, candidate.roleOptions);
      scored.push(partial);
    }
  });

  scored.sort((a, b) => b.confidence - a.confidence);
  return scored;
}

