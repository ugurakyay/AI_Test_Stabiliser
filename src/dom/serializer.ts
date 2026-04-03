import type { ScoredNode } from "./scorer";

export function toPlaywrightSelector(node: ScoredNode): string {
  const testId = node.node.testId;
  if (testId !== undefined) {
    return `page.getByTestId("${testId}")`;
  }

  if (node.node.role !== undefined && node.node.name !== undefined) {
    return `page.getByRole("${node.node.role}", { name: "${node.node.name}" })`;
  }

  if (node.node.name !== undefined) {
    return `page.getByText("${node.node.name}")`;
  }

  return `page.locator("[role='${node.node.role}']")`;
}

