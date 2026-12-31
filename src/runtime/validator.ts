import type { Locator, Page } from "@playwright/test";
import { parseSelector } from "../ast/selector-string";

/** True when the selector can be read and finds at least one element. */
export async function validateSelector(
  selector: string,
  page: Page
): Promise<boolean> {
  try {
    await resolveSelector(selector, page)
      .first()
      .waitFor({ state: "attached", timeout: 1500 });
    return true;
  } catch {
    return false;
  }
}

/** True when the selector, used exactly as the wrapper uses it, finds one element. */
export async function matchesOneElement(
  selector: string,
  page: Page
): Promise<boolean> {
  return (await resolveSelector(selector, page).count()) === 1;
}

/**
 * Turns a selector string such as `page.getByText("Save")` or plain CSS into a
 * locator. Throws for a getBy call that can't be read.
 */
export function resolveSelector(selector: string, page: Page): Locator {
  const parsed = parseSelector(selector);
  if (parsed === null) {
    return page.locator(selector);
  }

  const { method, text, options } = parsed;
  switch (method) {
    case "getByRole":
      return page.getByRole(
        text as Parameters<Page["getByRole"]>[0],
        options as Parameters<Page["getByRole"]>[1]
      );
    case "getByText":
      return page.getByText(text, options);
    case "getByLabel":
      return page.getByLabel(text, options);
    case "getByPlaceholder":
      return page.getByPlaceholder(text, options);
    case "getByAltText":
      return page.getByAltText(text, options);
    case "getByTitle":
      return page.getByTitle(text, options);
    case "getByTestId":
      return page.getByTestId(text);
    default:
      return page.locator(text);
  }
}
