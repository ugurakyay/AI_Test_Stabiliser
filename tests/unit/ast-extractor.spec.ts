import { test, expect } from "@jest/globals";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { AstExtractor } from "../../src/ast/ast-extractor";

test("finds locators in test files and skips excluded folders only inside the project", () => {
  // "dist" in the path above the project must not exclude everything.
  const root = mkdtempSync(path.join(tmpdir(), "dist-"));
  const projectRoot = path.join(root, "dist", "app");
  try {
    mkdirSync(path.join(projectRoot, "tests", "dist"), { recursive: true });
    writeFileSync(path.join(projectRoot, "tsconfig.json"), '{ "include": [] }');
    const code = 'page.getByRole("button", { name: "Save" });\npage.getByText("Hi");\n';
    writeFileSync(path.join(projectRoot, "tests", "a.spec.ts"), code);
    writeFileSync(path.join(projectRoot, "tests", "dist", "b.spec.ts"), code);

    const results = new AstExtractor({
      projectRoot,
      includeGlobs: [path.join(projectRoot, "tests/**/*.ts")],
      excludeGlobs: ["dist"]
    }).extract();

    expect(results).toHaveLength(1);
    expect(results[0].textLocators).toMatchObject([
      { kind: "getByRole", roleArg: "button", nameArg: "Save", line: 1 },
      { kind: "getByText", selectorText: "Hi", line: 2 }
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
