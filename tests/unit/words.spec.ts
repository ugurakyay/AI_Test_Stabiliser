import { test, expect } from "@jest/globals";
import { sameWords } from "../../src/healing/words";

test.each([
  ["Continue to checkout", "Continue to check-out"],
  ["Save", "  SAVE  "],
  ["Loading", "Loading…"],
  ["Don't save", "Don’t save"]
])("%s and %s are the same words", (a, b) => {
  expect(sameWords(a, b)).toBe(true);
});

test.each([
  ["Enable email alerts", "Disable email alerts"],
  [
    "Enable email alerts for every project in this workspace",
    "Disable email alerts for every project in this workspace"
  ],
  ["Mark as complete", "Mark as incomplete"],
  ["Item 1", "Item 2"],
  ["Pay 1.5", "Pay 15"],
  ["Balance -5", "Balance 5"],
  ["…", "!"]
])("%s and %s are different", (a, b) => {
  expect(sameWords(a, b)).toBe(false);
});
