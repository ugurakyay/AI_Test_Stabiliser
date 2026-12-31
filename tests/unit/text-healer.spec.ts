import { test, expect } from "@jest/globals";
import { healTextLocator } from "../../src/healing/text-healer";
import type { TextLocatorCandidate } from "../../src/ast/ast-types";

const candidate: TextLocatorCandidate = {
  kind: "getByText",
  filePath: "<test>",
  selectorText: "Submitt",
  line: 0,
  column: 0,
  context: 'page.getByText("Submitt")'
};

test("fuzzy healer finds close match", () => {
  const result = healTextLocator(candidate, ["Submit", "Cancel", "Reset"]);
  expect(result).not.toBeNull();
  if (result === null) {
    throw new Error("expected non-null result");
  }
  expect(result.healed).toBe("Submit");
  expect(result.sameWords).toBe(false);
  expect(result.confidence).toBeGreaterThan(0.8);
});

test("fuzzy healer returns null when no close match", () => {
  const result = healTextLocator(candidate, [
    "Login",
    "Register",
    "Forgot password"
  ]);
  expect(result).toBeNull();
});

