import * as path from "node:path";
import * as fs from "node:fs";
import { AstExtractor } from "./ast-extractor";

function main(): void {
  const projectRoot = process.cwd();
  const args = process.argv.slice(2);

  const includePattern = args[0] ?? "tests/**/*.ts";

  const extractor = new AstExtractor({
    projectRoot,
    includeGlobs: [includePattern],
    excludeGlobs: ["dist", "node_modules"]
  });

  const results = extractor.extract();

  const outputPath = path.join(projectRoot, "ast-report.json");
  fs.writeFileSync(outputPath, JSON.stringify(results, null, 2), { encoding: "utf8" });

  console.log(`AST extraction completed. Report written to ${outputPath}`);
}

main();

