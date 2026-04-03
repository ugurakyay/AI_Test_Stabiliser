import { test, expect } from "@jest/globals";
import { rankCandidates } from "../../src/dom/scorer";
import type { AXNode } from "../../src/dom/snapshot";
import type { TextLocatorCandidate } from "../../src/ast/ast-types";

const tree: AXNode = {
  role: "root",
  children: [
    {
      role: "button",
      name: "Submit form",
      testId: "submit-btn"
    },
    { role: "button", name: "Cancel" },
    { role: "link", name: "Go back" }
  ]
};

test("scorer ranks testId node highest for button candidate", () => {
  const candidate: TextLocatorCandidate = {
    kind: "getByRole",
    filePath: "<test>",
    selectorText: "Submit",
    line: 0,
    column: 0,
    context: "",
    roleArg: "button",
    nameArg: "Submit form"
  };

  const ranked = rankCandidates(tree, candidate);
  expect(ranked.length).toBeGreaterThan(0);
  expect(ranked[0].confidence).toBeGreaterThan(0.65);
  expect(ranked[0].selector).toContain("submit-btn");
});

test("scorer returns empty for completely unrelated candidate", () => {
  const candidate: TextLocatorCandidate = {
    kind: "getByRole",
    filePath: "<test>",
    selectorText: "xyzzy-nonexistent",
    line: 0,
    column: 0,
    context: "",
    roleArg: "dialog"
  };

  const ranked = rankCandidates(tree, candidate);
  expect(ranked.every((r) => r.confidence <= 0.3)).toBe(true);
});

