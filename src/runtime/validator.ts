export async function validateSelector(
  selector: string,
  page: import("@playwright/test").Page
): Promise<boolean> {
  const timeoutMs = 1500;

  const parsed = parseSelectorToLocator(selector, page);
  const loc = parsed.locator;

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

function parseSelectorToLocator(
  selector: string,
  page: import("@playwright/test").Page
): { locator: ReturnType<typeof page.locator> } {
  const trimmed = selector.trim();

  const tryGetByRole = (): ReturnType<typeof page.getByRole> | null => {
    const m = trimmed.match(
      /^page\.getByRole\(\s*(['"`])([\s\S]*?)\1\s*,\s*\{\s*[\s\S]*?\bname\s*:\s*(['"`])([\s\S]*?)\3[\s\S]*?\}\s*\)\s*$/
    );
    if (!m) {
      return null;
    }

    const role = m[2];
    const name = m[4];
    return page.getByRole(role as Parameters<typeof page.getByRole>[0], {
      name
    });
  };

  const tryGetByTestId = (): ReturnType<typeof page.getByTestId> | null => {
    const m = trimmed.match(
      /^page\.getByTestId\(\s*(['"`])([\s\S]*?)\1\s*\)\s*$/
    );
    if (!m) {
      return null;
    }
    return page.getByTestId(m[2]);
  };

  const tryGetByText = (): ReturnType<typeof page.getByText> | null => {
    const m = trimmed.match(
      /^page\.getByText\(\s*(['"`])([\s\S]*?)\1\s*\)\s*$/
    );
    if (!m) {
      return null;
    }
    return page.getByText(m[2]);
  };

  const tryGetByLabel = (): ReturnType<typeof page.getByLabel> | null => {
    const m = trimmed.match(
      /^page\.getByLabel\(\s*(['"`])([\s\S]*?)\1\s*\)\s*$/
    );
    if (!m) {
      return null;
    }
    return page.getByLabel(m[2]);
  };

  const byRole = tryGetByRole();
  if (byRole !== null) {
    return { locator: byRole };
  }

  const byTestId = tryGetByTestId();
  if (byTestId !== null) {
    return { locator: byTestId };
  }

  const byLabel = tryGetByLabel();
  if (byLabel !== null) {
    return { locator: byLabel };
  }

  const byText = tryGetByText();
  if (byText !== null) {
    return { locator: byText };
  }

  return { locator: page.locator(selector) };
}

