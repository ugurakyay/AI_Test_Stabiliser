export async function validateSelector(
  selector: string,
  page: import("@playwright/test").Page
): Promise<boolean> {
  const timeoutMs = 1500;

  const loc = resolveSelector(selector, page);

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const count = await loc.count();
    if (count >= 1) {
      return true;
    }

    await page.waitForTimeout(100);
  }

  return false;
}

/** True when the selector, used exactly as the wrapper uses it, finds one element. */
export async function matchesOneElement(
  selector: string,
  page: import("@playwright/test").Page
): Promise<boolean> {
  return (await resolveSelector(selector, page).count()) === 1;
}

// Healed selectors quote text with JSON.stringify; undo its escapes.
function unescape(text: string): string {
  return text.replace(/\\(["'`\\])/g, "$1");
}

/** Turns a selector string such as `page.getByText("Save")` into a locator. */
export function resolveSelector(
  selector: string,
  page: import("@playwright/test").Page
): import("@playwright/test").Locator {
  const trimmed = selector.trim();

  const tryGetByRole = (): ReturnType<typeof page.getByRole> | null => {
    const m = trimmed.match(
      /^(?:page\.)?getByRole\(\s*(['"`])([\s\S]*?)\1\s*,\s*\{\s*[\s\S]*?\bname\s*:\s*(['"`])((?:\\[\s\S]|(?!\3)[^\\])*)\3[\s\S]*?\}\s*\)\s*$/
    );
    if (!m) {
      return null;
    }

    const role = m[2];
    const name = unescape(m[4]);
    const exact = /\bexact\s*:\s*true\s*,?\s*\}\s*\)$/.test(trimmed);
    return page.getByRole(role as Parameters<typeof page.getByRole>[0], {
      name,
      exact
    });
  };

  const tryGetByTestId = (): ReturnType<typeof page.getByTestId> | null => {
    const m = trimmed.match(
      /^(?:page\.)?getByTestId\(\s*(['"`])([\s\S]*?)\1\s*\)\s*$/
    );
    if (!m) {
      return null;
    }
    return page.getByTestId(unescape(m[2]));
  };

  const tryGetByText = (): ReturnType<typeof page.getByText> | null => {
    const m = trimmed.match(
      /^(?:page\.)?getByText\(\s*(['"`])([\s\S]*?)\1\s*\)\s*$/
    );
    if (!m) {
      return null;
    }
    return page.getByText(unescape(m[2]));
  };

  const tryGetByLabel = (): ReturnType<typeof page.getByLabel> | null => {
    const m = trimmed.match(
      /^(?:page\.)?getByLabel\(\s*(['"`])([\s\S]*?)\1\s*\)\s*$/
    );
    if (!m) {
      return null;
    }
    return page.getByLabel(unescape(m[2]));
  };

  const byRole = tryGetByRole();
  if (byRole !== null) {
    return byRole;
  }

  const byTestId = tryGetByTestId();
  if (byTestId !== null) {
    return byTestId;
  }

  const byLabel = tryGetByLabel();
  if (byLabel !== null) {
    return byLabel;
  }

  const byText = tryGetByText();
  if (byText !== null) {
    return byText;
  }

  return page.locator(selector);
}

