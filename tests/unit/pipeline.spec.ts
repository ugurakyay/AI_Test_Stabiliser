import { test, expect, jest, beforeEach } from "@jest/globals";
import type { Page } from "@playwright/test";
import type { TextLocatorCandidate } from "../../src/ast/ast-types";
import { captureSnapshot, type AXNode } from "../../src/dom/snapshot";
import { isSameElement } from "../../src/dom/scorer";
import { healLocator } from "../../src/healing/pipeline";
import { suggestFix } from "../../src/llm/client";
import { HealingLogger, type HealingEntry } from "../../src/reporter/healing-log";

jest.mock("../../src/llm/client", () => ({ suggestFix: jest.fn() }));
jest.mock("../../src/runtime/validator", () => ({
  validateSelector: async () => true,
  matchesOneElement: async () => true
}));

jest.mock("../../src/dom/snapshot", () => ({ captureSnapshot: jest.fn() }));

const captureSnapshotMock = captureSnapshot as jest.MockedFunction<
  typeof captureSnapshot
>;
const suggestFixMock = suggestFix as jest.MockedFunction<typeof suggestFix>;

beforeEach(() => {
  suggestFixMock.mockReset();
  suggestFixMock.mockResolvedValue(null);
});

class MemoryLogger extends HealingLogger {
  readonly seen: HealingEntry[] = [];
  public override log(entry: HealingEntry): void {
    this.seen.push(entry);
  }
}

function button(name: string): TextLocatorCandidate {
  return {
    kind: "getByRole",
    filePath: "<test>",
    selectorText: name,
    line: 0,
    column: 0,
    context: "",
    roleArg: "button",
    nameArg: name
  };
}

async function heal(name: string, children: AXNode[]) {
  captureSnapshotMock.mockResolvedValue({ role: "root", children });
  const page = {} as Page;
  const logger = new MemoryLogger();
  const healed = await healLocator(button(name), page, logger);
  return { healed, entry: logger.seen[0] };
}

const cancel: AXNode = { role: "button", name: "Cancel", testId: "cancel-btn" };
const others: AXNode[] = [
  cancel,
  { role: "button", name: "Delete account", testId: "delete-btn" },
  { role: "button", name: "Save changes" }
];

test("removed Confirm does not heal to Cancel", async () => {
  expect((await heal("Confirm", others)).healed).toBeNull();
});

test("removed Confirm does not heal to Cancel through the LLM", async () => {
  suggestFixMock.mockResolvedValue({
    healed: 'page.getByTestId("cancel-btn")',
    confidence: 0.95,
    strategy: "llm"
  });
  const { healed, entry } = await heal("Confirm", others);
  expect(healed).toBeNull();
  expect(entry).toMatchObject({ strategy: "llm", autoApplied: false });
});

test("Save renamed to Save changes does not heal to Cancel", async () => {
  expect((await heal("Save", others)).healed).toBeNull();
});

test("review-band candidate is logged with a reason but not applied", async () => {
  const { healed, entry } = await heal("Submit order", [
    { role: "button", name: "Submit orders now" }
  ]);
  expect(healed).toBeNull();
  expect(entry.healed).toContain("Submit orders now");
  expect(entry.confidence).toBeGreaterThanOrEqual(0.65);
  expect(entry.autoApplied).toBe(false);
  expect(entry.reason).toBeDefined();
});

test("exact role and name without a test id is applied", async () => {
  const { healed, entry } = await heal("Save", [
    cancel,
    { role: "button", name: "Save" }
  ]);
  expect(healed).toBe('page.getByRole("button", { name: "Save", exact: true })');
  expect(entry.autoApplied).toBe(true);
});

test("changed punctuation is still applied, also on a short name", async () => {
  const { healed } = await heal("Save…", [cancel, { role: "button", name: "Save" }]);
  expect(healed).toContain('"Save"');
});

test("a page that can't be read is logged and does not throw", async () => {
  captureSnapshotMock.mockRejectedValueOnce(new Error("page closed"));
  const logger = new MemoryLogger();
  expect(await healLocator(button("Save"), {} as Page, logger)).toBeNull();
  expect(logger.seen[0]).toMatchObject({ strategy: "manual", autoApplied: false });
});

test("two equal candidates go to review", async () => {
  const { healed, entry } = await heal("Save", [
    { role: "button", name: "Save", testId: "save-1" },
    { role: "button", name: "Save", testId: "save-2" }
  ]);
  expect(healed).toBeNull();
  expect(entry.reason).toContain("runner-up");
});

test("identity check needs the same role and a similar name", () => {
  const save = button("Save");
  expect(isSameElement({ role: "button", name: " SAVE " }, save)).toBe(true);
  expect(isSameElement({ role: "link", name: "Save" }, save)).toBe(false);
  expect(isSameElement({ role: "button", name: "Don't save" }, save)).toBe(false);
  expect(isSameElement(cancel, button("Confirm"))).toBe(false);
});
