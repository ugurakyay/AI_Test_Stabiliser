import type { ScoredNode } from "./scorer";
import type { TextLocatorCandidate } from "../ast/ast-types";

/**
 * Role options of the stored locator, such as `checked: true`, are kept. Without
 * them a locator that failed because a box is unchecked would heal to that box.
 */
export function toPlaywrightSelector(
  node: ScoredNode,
  roleOptions: TextLocatorCandidate["roleOptions"] = {}
): string {
  const testId = node.node.testId;
  if (testId !== undefined) {
    return `page.getByTestId(${JSON.stringify(testId)})`;
  }

  if (node.node.role !== undefined && node.node.name !== undefined) {
    const options = Object.entries({
      name: node.node.name,
      exact: true,
      ...roleOptions
    }).map(([key, value]) => `${key}: ${JSON.stringify(value)}`);
    return `page.getByRole("${node.node.role}", { ${options.join(", ")} })`;
  }

  if (node.node.name !== undefined) {
    return `page.getByText(${JSON.stringify(node.node.name)})`;
  }

  return `page.locator("[role='${node.node.role}']")`;
}

