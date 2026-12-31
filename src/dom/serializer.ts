import type { ScoredNode } from "./scorer";

export function toPlaywrightSelector(node: ScoredNode): string {
  const testId = node.node.testId;
  if (testId !== undefined) {
    return `page.getByTestId(${JSON.stringify(testId)})`;
  }

  if (node.node.role !== undefined && node.node.name !== undefined) {
    return `page.getByRole("${node.node.role}", { name: ${JSON.stringify(node.node.name)}, exact: true })`;
  }

  if (node.node.name !== undefined) {
    return `page.getByText(${JSON.stringify(node.node.name)})`;
  }

  return `page.locator("[role='${node.node.role}']")`;
}

