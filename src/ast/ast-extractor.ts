import {
  Project,
  Node,
  CallExpression,
  Expression,
  ObjectLiteralExpression,
  StringLiteral,
  NoSubstitutionTemplateLiteral
} from "ts-morph";
import * as path from "node:path";
import { AstExtractionResult, TextLocatorCandidate } from "./ast-types";

export interface AstExtractorOptions {
  readonly projectRoot: string;
  readonly includeGlobs?: readonly string[];
  readonly excludeGlobs?: readonly string[];
}

export class AstExtractor {
  private readonly project: Project;

  constructor(private readonly options: AstExtractorOptions) {
    this.project = new Project({
      tsConfigFilePath: path.join(options.projectRoot, "tsconfig.json"),
      skipAddingFilesFromTsConfig: false
    });

    if (options.includeGlobs && options.includeGlobs.length > 0) {
      this.project.addSourceFilesAtPaths(options.includeGlobs);
    }

    if (options.excludeGlobs && options.excludeGlobs.length > 0) {
      for (const sourceFile of this.project.getSourceFiles()) {
        const filePath = sourceFile.getFilePath();
        if (this.isExcluded(filePath)) {
          this.project.removeSourceFile(sourceFile);
        }
      }
    }
  }

  public extract(): readonly AstExtractionResult[] {
    const results: AstExtractionResult[] = [];

    for (const sourceFile of this.project.getSourceFiles()) {
      const filePath = sourceFile.getFilePath();
      const textLocators: TextLocatorCandidate[] = [];

      sourceFile.forEachDescendant((node: Node) => {
          if (Node.isCallExpression(node)) {
            const candidate = this.tryExtractLocatorFromCallExpression(node, filePath);
            if (candidate !== undefined) {
              textLocators.push(candidate);
            }
          }
      });

      if (textLocators.length > 0) {
        results.push({
          filePath,
          textLocators
        });
      }
    }

    return results;
  }

  private tryExtractLocatorFromCallExpression(
    callExpression: CallExpression,
    filePath: string
  ): TextLocatorCandidate | undefined {
    // We only extract from the exact call patterns requested.
    const expression = callExpression.getExpression();
    if (!Node.isPropertyAccessExpression(expression)) {
      return undefined;
    }

    const methodName = expression.getName();
    const target = expression.getExpression();
    const targetIsPage = this.isIdentifierNamed(target, "page");

    // page.locator("...").getByText("...")
    const pageLocatorCall = this.tryGetPageLocatorCall(target);

    switch (methodName) {
      case "locator": {
        // page.locator("...")
        if (!targetIsPage) {
          return undefined;
        }

        if (!this.isSingleStringArg(callExpression)) {
          return undefined;
        }

        const arg0 = callExpression.getArguments()[0];
        const stringArg = this.getStringLiteralValue(arg0);
        if (stringArg === undefined) {
          return undefined;
        }

        return this.createCandidateFromStringLiteral({
          filePath,
          kind: "css",
          selectorText: stringArg.value,
          literalNode: stringArg.literalNode
        });
      }

      case "getByText": {
        // page.getByText("...") OR page.locator("...").getByText("...")
        if (!(targetIsPage || pageLocatorCall !== undefined)) {
          return undefined;
        }

        if (!this.isSingleStringArg(callExpression)) {
          return undefined;
        }

        const arg0 = callExpression.getArguments()[0];
        const stringArg = this.getStringLiteralValue(arg0);
        if (stringArg === undefined) {
          return undefined;
        }

        return this.createCandidateFromStringLiteral({
          filePath,
          kind: "getByText",
          selectorText: stringArg.value,
          literalNode: stringArg.literalNode
        });
      }

      case "getByRole": {
        // page.getByRole("...", { name: "..." })
        if (!targetIsPage) {
          return undefined;
        }

        const args = callExpression.getArguments();
        if (args.length !== 2) {
          return undefined;
        }

        const roleArg = this.getStringLiteralValue(args[0]);
        if (roleArg === undefined) {
          return undefined;
        }

        const optionsArg = args[1];
        if (!Node.isObjectLiteralExpression(optionsArg)) {
          return undefined;
        }

        const nameOption = this.tryGetObjectLiteralStringProperty(optionsArg, "name");
        if (nameOption === undefined) {
          return undefined;
        }

        return this.createCandidateFromStringLiteral({
          filePath,
          kind: "getByRole",
          selectorText: nameOption.value,
          roleArg: roleArg.value,
          nameArg: nameOption.value,
          literalNode: nameOption.literalNode
        });
      }

      case "getByTestId": {
        // page.getByTestId("...")
        if (!targetIsPage) {
          return undefined;
        }

        if (!this.isSingleStringArg(callExpression)) {
          return undefined;
        }

        const arg0 = callExpression.getArguments()[0];
        const stringArg = this.getStringLiteralValue(arg0);
        if (stringArg === undefined) {
          return undefined;
        }

        return this.createCandidateFromStringLiteral({
          filePath,
          kind: "getByTestId",
          selectorText: stringArg.value,
          literalNode: stringArg.literalNode
        });
      }

      case "getByLabel": {
        // page.getByLabel("...")
        if (!targetIsPage) {
          return undefined;
        }

        if (!this.isSingleStringArg(callExpression)) {
          return undefined;
        }

        const arg0 = callExpression.getArguments()[0];
        const stringArg = this.getStringLiteralValue(arg0);
        if (stringArg === undefined) {
          return undefined;
        }

        return this.createCandidateFromStringLiteral({
          filePath,
          kind: "getByLabel",
          selectorText: stringArg.value,
          literalNode: stringArg.literalNode
        });
      }

      default:
        return undefined;
    }
  }

  private createCandidateFromStringLiteral(params: {
    filePath: string;
    kind: TextLocatorCandidate["kind"];
    selectorText: string;
    literalNode: StringLiteral | NoSubstitutionTemplateLiteral;
    roleArg?: string;
    nameArg?: string;
  }): TextLocatorCandidate | undefined {
    const value = params.selectorText.trim();
    if (value.length === 0) {
      return undefined;
    }

    const sourceFile = params.literalNode.getSourceFile();
    const pos = sourceFile.getLineAndColumnAtPos(params.literalNode.getStart());
    const lineText = sourceFile.getFullText().split(/\r?\n/)[pos.line - 1] ?? "";
    const contextSnippet = lineText.trim().slice(0, 200);

    return {
      kind: params.kind,
      filePath: params.filePath,
      selectorText: value,
      line: pos.line,
      column: pos.column,
      context: contextSnippet,
      roleArg: params.roleArg,
      nameArg: params.nameArg
    };
  }

  private isIdentifierNamed(node: Expression, expectedName: string): boolean {
    return Node.isIdentifier(node) && node.getText() === expectedName;
  }

  private isSingleStringArg(callExpression: CallExpression): boolean {
    const args = callExpression.getArguments();
    if (args.length !== 1) {
      return false;
    }

    const arg0 = args[0];
    return Node.isStringLiteral(arg0) || Node.isNoSubstitutionTemplateLiteral(arg0);
  }

  private getStringLiteralValue(
    node: Node
  ): { value: string; literalNode: StringLiteral | NoSubstitutionTemplateLiteral } | undefined {
    if (Node.isStringLiteral(node) || Node.isNoSubstitutionTemplateLiteral(node)) {
      const value = node.getLiteralText().trim();
      if (value.length === 0) {
        return undefined;
      }

      return { value, literalNode: node };
    }

    return undefined;
  }

  private tryGetPageLocatorCall(target: Expression): CallExpression | undefined {
    // Matches only: page.locator("...")
    if (!Node.isCallExpression(target)) {
      return undefined;
    }

    const targetExpression = target.getExpression();
    if (!Node.isPropertyAccessExpression(targetExpression)) {
      return undefined;
    }

    if (targetExpression.getName() !== "locator") {
      return undefined;
    }

    const innerTarget = targetExpression.getExpression();
    if (!this.isIdentifierNamed(innerTarget, "page")) {
      return undefined;
    }

    if (!this.isSingleStringArg(target)) {
      return undefined;
    }

    return target;
  }

  private tryGetObjectLiteralStringProperty(
    objectLiteralExpression: ObjectLiteralExpression,
    propertyName: string
  ): { value: string; literalNode: StringLiteral | NoSubstitutionTemplateLiteral } | undefined {
    const property = objectLiteralExpression.getProperty(propertyName);
    if (property === undefined) {
      return undefined;
    }

    // Property assignment: { name: "..." }
    if (Node.isPropertyAssignment(property)) {
      const initializer = property.getInitializer();
      if (initializer === undefined) {
        return undefined;
      }

      const stringValue = this.getStringLiteralValue(initializer);
      if (stringValue === undefined) {
        return undefined;
      }

      return stringValue;
    }

    // Shorthand property: { name }  (not an exact match requested)
    return undefined;
  }

  private isExcluded(filePath: string): boolean {
    if (!this.options.excludeGlobs || this.options.excludeGlobs.length === 0) {
      return false;
    }

    // Simple substring-based exclusion for now; can be replaced with proper glob matching.
    return this.options.excludeGlobs.some((pattern) => filePath.includes(pattern));
  }
}

export function extractLocatorsFromString(
  selector: string
): TextLocatorCandidate | null {
  const trimmed = selector.trim();
  if (trimmed.length === 0) {
    return null;
  }

  const filePath = "<runtime>";
  const context = trimmed;
  const normalized = trimmed.startsWith("page.")
    ? trimmed.slice("page.".length)
    : trimmed;

  const tryGetByText = (): TextLocatorCandidate | null => {
    if (!normalized.startsWith("getByText")) {
      return null;
    }
    const m = normalized.match(/^getByText\(\s*(['"`])([\s\S]*?)\1\s*\)$/);
    if (!m) {
      return null;
    }
    return {
      kind: "getByText",
      filePath,
      selectorText: m[2],
      line: 0,
      column: 0,
      context
    };
  };

  const tryGetByTestId = (): TextLocatorCandidate | null => {
    if (!normalized.startsWith("getByTestId")) {
      return null;
    }
    const m = normalized.match(
      /^getByTestId\(\s*(['"`])([\s\S]*?)\1\s*\)$/
    );
    if (!m) {
      return null;
    }
    return {
      kind: "getByTestId",
      filePath,
      selectorText: m[2],
      line: 0,
      column: 0,
      context
    };
  };

  const tryGetByLabel = (): TextLocatorCandidate | null => {
    if (!normalized.startsWith("getByLabel")) {
      return null;
    }
    const m = normalized.match(
      /^getByLabel\(\s*(['"`])([\s\S]*?)\1\s*\)$/
    );
    if (!m) {
      return null;
    }
    return {
      kind: "getByLabel",
      filePath,
      selectorText: m[2],
      line: 0,
      column: 0,
      context
    };
  };

  const tryGetByRole = (): TextLocatorCandidate | null => {
    if (!normalized.startsWith("getByRole")) {
      return null;
    }

    const m = normalized.match(
      /^getByRole\(\s*(['"`])([\s\S]*?)\1\s*,\s*\{\s*[\s\S]*?\bname\s*:\s*(['"`])([\s\S]*?)\3[\s\S]*?\}\s*\)$/
    );
    if (!m) {
      return null;
    }

    const roleArg = m[2];
    const nameArg = m[4];

    return {
      kind: "getByRole",
      filePath,
      selectorText: nameArg,
      line: 0,
      column: 0,
      context,
      roleArg,
      nameArg
    };
  };

  const tryLocator = (): TextLocatorCandidate | null => {
    if (!normalized.startsWith("locator")) {
      return null;
    }
    const m = normalized.match(/^locator\(\s*(['"`])([\s\S]*?)\1\s*\)$/);
    if (!m) {
      return null;
    }
    return {
      kind: "css",
      filePath,
      selectorText: m[2],
      line: 0,
      column: 0,
      context
    };
  };

  // Detect by prefix (per requirement), only accept strict parsing.
  const byText = tryGetByText();
  if (byText !== null) {
    return byText;
  }

  const byTestId = tryGetByTestId();
  if (byTestId !== null) {
    return byTestId;
  }

  const byLabel = tryGetByLabel();
  if (byLabel !== null) {
    return byLabel;
  }

  const byRole = tryGetByRole();
  if (byRole !== null) {
    return byRole;
  }

  const loc = tryLocator();
  if (loc !== null) {
    return loc;
  }

  if (
    normalized.startsWith("getByText") ||
    normalized.startsWith("getByRole") ||
    normalized.startsWith("getByTestId") ||
    normalized.startsWith("getByLabel") ||
    normalized.startsWith("locator")
  ) {
    return null;
  }

  // Plain CSS fallback.
  return {
    kind: "css",
    filePath,
    selectorText: trimmed,
    line: 0,
    column: 0,
    context
  };
}

