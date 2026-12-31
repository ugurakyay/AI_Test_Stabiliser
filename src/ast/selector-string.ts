import type { LocatorKind, TextLocatorCandidate } from "./ast-types";

export type OptionValue = string | number | boolean;

export interface ParsedSelector {
  readonly method: string;
  readonly text: string;
  readonly options: Readonly<Record<string, OptionValue>>;
}

const METHODS = [
  "locator",
  "getByRole",
  "getByText",
  "getByLabel",
  "getByTestId",
  "getByPlaceholder",
  "getByAltText",
  "getByTitle"
];
const TAKES_NO_OPTIONS = ["locator", "getByTestId"];

const CALL = /^(?:page\.)?([a-zA-Z]+)\(/;
const STRING = /^(["'`])((?:\\[\s\S]|(?!\1)[^\\])*)\1/;
const ESCAPES: Record<string, string> = { n: "\n", r: "\r", t: "\t" };

function unescape(text: string): string {
  return text.replace(
    /\\(?:u([0-9a-fA-F]{4})|([\s\S]))/g,
    (_, code: string | undefined, char: string) =>
      code === undefined
        ? (ESCAPES[char] ?? char)
        : String.fromCharCode(parseInt(code, 16))
  );
}

/**
 * Parses `getByRole("button", { name: "Save" })`, with or without `page.`.
 * Returns null for anything that is not such a call, which is then CSS.
 * Throws for a call it can't read (a regular expression, a chain, a variable),
 * because treating that as CSS only gives a confusing error later.
 */
export function parseSelector(selector: string): ParsedSelector | null {
  let rest = selector.trim();
  const call = CALL.exec(rest);
  if (call === null || !METHODS.includes(call[1])) {
    return null;
  }
  const method = call[1];

  const fail = (): never => {
    throw new Error(
      `Unsupported selector: ${selector}. Use CSS, or one call with plain ` +
        `values such as getByRole("button", { name: "Save" }).`
    );
  };
  const take = (pattern: RegExp): RegExpExecArray | null => {
    rest = rest.trimStart();
    const match = pattern.exec(rest);
    if (match !== null) {
      rest = rest.slice(match[0].length);
    }
    return match;
  };
  const takeString = (): string | null => {
    const match = take(STRING);
    if (match === null) {
      return null;
    }
    return match[1] === "`" && match[2].includes("${")
      ? fail()
      : unescape(match[2]);
  };

  rest = rest.slice(call[0].length);
  const text = takeString() ?? fail();
  const options: Record<string, OptionValue> = {};

  if (take(/^,/) !== null && take(/^\{/) !== null) {
    while (take(/^\}/) === null) {
      const key = take(/^([a-zA-Z]+)\s*:/) ?? fail();
      const literal = takeString();
      if (literal !== null) {
        options[key[1]] = literal;
      } else {
        const value = take(/^(?:true|false|\d+)\b/) ?? fail();
        options[key[1]] = JSON.parse(value[0]) as number | boolean;
      }
      if (take(/^,/) === null && !/^\s*\}/.test(rest)) {
        fail();
      }
    }
    take(/^,/);
  }

  if (take(/^\)\s*;?\s*$/) === null) {
    fail();
  }
  if (TAKES_NO_OPTIONS.includes(method) && Object.keys(options).length > 0) {
    fail();
  }
  return { method, text, options };
}

const KINDS: Record<string, LocatorKind> = {
  locator: "css",
  getByRole: "getByRole",
  getByText: "getByText",
  getByLabel: "getByLabel",
  getByTestId: "getByTestId"
};

/** Describes a selector string for healing, or null when it can't be read. */
export function extractLocatorsFromString(
  selector: string
): TextLocatorCandidate | null {
  const context = selector.trim();
  if (context.length === 0) {
    return null;
  }

  let parsed: ParsedSelector | null;
  try {
    parsed = parseSelector(context);
  } catch {
    return null;
  }

  const base = { filePath: "<runtime>", line: 0, column: 0, context };
  if (parsed === null) {
    return { ...base, kind: "css", selectorText: context };
  }

  const { method, text, options } = parsed;
  if (method !== "getByRole") {
    return { ...base, kind: KINDS[method] ?? "locator", selectorText: text };
  }

  const name = typeof options.name === "string" ? options.name : undefined;
  const { name: _name, exact: _exact, ...roleOptions } = options;
  return {
    ...base,
    kind: "getByRole",
    selectorText: name ?? context,
    roleArg: text,
    nameArg: name,
    ...(Object.keys(roleOptions).length > 0 ? { roleOptions } : {})
  };
}
