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

function computeScore(treeNode: AXNode, candidate: TextLocatorCandidate): number {
  let score = 0;

  const roleArg = candidate.roleArg?.trim();
  const candidateRole = roleArg !== undefined ? roleArg.toLowerCase() : undefined;

  const nodeRole = treeNode.role.trim().toLowerCase();
  if (candidateRole !== undefined && candidateRole.length > 0) {
    if (nodeRole === candidateRole) {
      score += 0.4;
    }
  }

  const nodeName = treeNode.name?.trim() ?? "";
  const selectorText = candidate.selectorText.trim();
  const textSim = levenshteinSimilarity(nodeName, selectorText);
  score += 0.3 * textSim;

  const testId = treeNode.testId?.trim();
  if (testId !== undefined && testId.length > 0) {
    score += 0.2;
  }

  const nameArg = candidate.nameArg?.trim();
  if (nameArg !== undefined && nameArg.length > 0) {
    if (treeNode.name !== undefined && treeNode.name === nameArg) {
      score += 0.1;
    }
  }

  return score;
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

