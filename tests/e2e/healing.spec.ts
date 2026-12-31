import { readFile } from "node:fs/promises";
import { test, expect, type Page, type TestInfo } from "@playwright/test";
import { SelfHealingPage } from "../../src";
import { captureSnapshot } from "../../src/dom/snapshot";

// Runs against a real browser: the unit tests mock the page, which hid that
// page.accessibility no longer exists.

async function heal(page: Page, info: TestInfo, html: string, selector: string) {
  await page.setContent(html);
  const report = info.outputPath("healing-report.json");
  const healing = new SelfHealingPage(page, report);
  const locator = await healing.smartLocator(selector);
  await healing.flush();
  const [entry] = JSON.parse(await readFile(report, "utf8"));
  return { locator, entry };
}

// When nothing is healed the wrapper returns the original locator, which finds nothing.
const clicks = (locator: { click(o: object): Promise<void> }) =>
  locator.click({ timeout: 500 }).then(() => true, () => false);

const page1 = (...buttons: string[]) =>
  buttons
    .map((b) => `<p><button onclick="document.title = this.textContent">${b}</button></p>`)
    .join("");

test("snapshot has the roles and names of the page", async ({ page }) => {
  await page.setContent(`
    <h1>Total: "all"</h1><ul><li>One <button>Save: it's \\ "ok"</button></li></ul>
    <a href="/x">Go</a><input type="checkbox" aria-label="On" checked><button></button>`);
  expect(await captureSnapshot(page)).toEqual({
    role: "root",
    children: [
      { role: "heading", name: 'Total: "all"' },
      {
        role: "list",
        children: [
          { role: "listitem", children: [{ role: "button", name: `Save: it's \\ "ok"` }] }
        ]
      },
      { role: "link", name: "Go" },
      { role: "checkbox", name: "On" },
      { role: "button" }
    ]
  });
});

test("removed Confirm does not become Cancel", async ({ page }, info) => {
  const { locator } = await heal(
    page, info, page1("Cancel", "Delete account"),
    'page.getByRole("button", { name: "Confirm" })'
  );
  expect(await clicks(locator)).toBe(false);
  expect(await page.title()).toBe("");
});

for (const selector of [
  'page.getByText("Enable email alerts")',
  'page.getByRole("button", { name: "Enable email alerts" })',
  "Enable email alerts"
]) {
  test(`Enable does not become Disable: ${selector}`, async ({ page }, info) => {
    const { locator, entry } = await heal(page, info, page1("Disable email alerts"), selector);
    expect(entry.autoApplied).toBe(false);
    expect(await locator.count()).toBe(0);
    expect(await clicks(locator)).toBe(false);
    expect(await page.title()).toBe("");
  });
}

for (const selector of [
  'page.getByText("Continue to checkout")',
  'page.getByRole("button", { name: "Continue to checkout" })'
]) {
  test(`a reformatted label is healed and clicked: ${selector}`, async ({ page }, info) => {
    const { locator, entry } = await heal(page, info, page1("Cancel", "Continue to check-out"), selector);
    expect(entry.autoApplied).toBe(true);
    expect(await clicks(locator)).toBe(true);
    expect(await page.title()).toBe("Continue to check-out");
  });
}

test("quotes in a label survive healing", async ({ page }, info) => {
  const { locator, entry } = await heal(
    page, info, page1('Say "hi" to every-one', "Say"), `page.getByRole("button", { name: 'Say "hi" to everyone' })`
  );
  expect(entry.autoApplied).toBe(true);
  expect(await clicks(locator)).toBe(true);
});

test("text found more than once goes to review", async ({ page }, info) => {
  const { entry } = await heal(
    page, info, page1("Check-out", "Check-out"), 'page.getByText("Checkout")'
  );
  expect(entry).toMatchObject({ autoApplied: false, reason: expect.stringContaining("exactly one") });
});

test("a getBy selector that still works is used as it is", async ({ page }) => {
  await page.setContent(page1("Cancel", "Save"));
  const healing = new SelfHealingPage(page);
  for (const prefix of ["", "page."]) {
    const locator = await healing.smartLocator(`${prefix}getByRole("button", { name: "Save" })`);
    expect(await locator.textContent()).toBe("Save");
  }
});
