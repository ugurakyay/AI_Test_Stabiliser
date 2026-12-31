import { test, expect } from "@jest/globals";
import { extractLocatorsFromString, parseSelector } from "../../src/ast/selector-string";

test.each([
  ['page.getByText("Save", { exact: true })', "getByText", "Save", { exact: true }],
  ["getByRole('button')", "getByRole", "button", {}],
  [
    `getByRole("checkbox", { name: 'It\\'s "on"', checked: true, })`,
    "getByRole",
    "checkbox",
    { name: `It's "on"`, checked: true }
  ],
  ['getByRole("heading", { level: 2 })', "getByRole", "heading", { level: 2 }],
  ['getByText("a) }, {")', "getByText", "a) }, {", {}],
  ['getByText("\\u0130ptal")', "getByText", "İptal", {}],
  ["page.locator('#a > b')", "locator", "#a > b", {}]
])("reads %s", (selector, method, text, options) => {
  expect(parseSelector(selector)).toEqual({ method, text, options });
});

test.each(["#save", "button[name='x']", "text=Save", "Enable email alerts", "a:has(b)"])(
  "%s is CSS or another Playwright engine",
  (selector) => {
    expect(parseSelector(selector)).toBeNull();
  }
);

test.each([
  "getByText(/save/i)",
  'getByRole("button", { name: /save/i })',
  'getByRole("list").first()',
  "getByText(label)",
  "getByText(`Hi ${name}`)",
  'getByText("Save"',
  'getByTestId("a", { exact: true })'
])("%s is refused with a clear error", (selector) => {
  expect(() => parseSelector(selector)).toThrow("Unsupported selector");
  expect(extractLocatorsFromString(selector)).toBeNull();
});
