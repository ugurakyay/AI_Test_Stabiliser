import { promises as fsp } from "node:fs";
import * as path from "node:path";

export interface AXNode {
  role: string;
  name?: string;
  description?: string;
  testId?: string; // data-testid attribute value, when the source of the tree has it
  children?: AXNode[];
  boundingBox?: { x: number; y: number; width: number; height: number };
}

type RawMaybeNode = unknown;

function getOptionalString(raw: RawMaybeNode, key: string): string | undefined {
  if (raw === null || typeof raw !== "object") {
    return undefined;
  }

  const record = raw as Record<string, unknown>;
  const value = record[key];
  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return undefined;
  }

  return trimmed;
}

function getOptionalBoundingBox(
  raw: RawMaybeNode
): AXNode["boundingBox"] | undefined {
  if (raw === null || typeof raw !== "object") {
    return undefined;
  }

  const record = raw as Record<string, unknown>;
  const box = record["boundingBox"];
  if (box === null || typeof box !== "object") {
    return undefined;
  }

  const boxRecord = box as Record<string, unknown>;
  const x = boxRecord["x"];
  const y = boxRecord["y"];
  const width = boxRecord["width"];
  const height = boxRecord["height"];

  if (
    typeof x !== "number" ||
    typeof y !== "number" ||
    typeof width !== "number" ||
    typeof height !== "number"
  ) {
    return undefined;
  }

  return { x, y, width, height };
}

function mapRawToAXNode(raw: RawMaybeNode): AXNode | undefined {
  if (raw === null || typeof raw !== "object") {
    return undefined;
  }

  const record = raw as Record<string, unknown>;
  const role = record["role"];
  if (typeof role !== "string" || role.trim().length === 0) {
    return undefined;
  }

  const node: AXNode = { role: role.trim() };

  const name = getOptionalString(raw, "name");
  if (name !== undefined) {
    node.name = name;
  }

  const description = getOptionalString(raw, "description");
  if (description !== undefined) {
    node.description = description;
  }

  const testId = getOptionalString(raw, "testId");
  if (testId !== undefined) {
    node.testId = testId;
  }

  const boundingBox = getOptionalBoundingBox(raw);
  if (boundingBox !== undefined) {
    node.boundingBox = boundingBox;
  }

  const childrenRaw = record["children"];
  if (Array.isArray(childrenRaw)) {
    const mappedChildren: AXNode[] = [];
    for (const childRaw of childrenRaw) {
      const mapped = mapRawToAXNode(childRaw);
      if (mapped !== undefined) {
        mappedChildren.push(mapped);
      }
    }

    if (mappedChildren.length > 0) {
      node.children = mappedChildren;
    }
  }

  return node;
}

const ARIA_LINE = /^(\s*)- (.*)$/;
const ARIA_NODE = /^([a-z]+)(?: ("(?:[^"\\]|\\.)*"))?(?: \[[^\]]*\])*(?::.*)?$/;

/** Parses the YAML that Playwright's ariaSnapshot() returns into AXNodes. */
export function parseAriaSnapshot(yaml: string): AXNode {
  const root: AXNode = { role: "root" };
  const stack: { indent: number; node: AXNode }[] = [{ indent: -1, node: root }];

  for (const line of yaml.split("\n")) {
    const parts = ARIA_LINE.exec(line);
    if (parts === null) {
      continue;
    }

    const indent = parts[1].length;
    // Keys with YAML special characters are wrapped in single quotes.
    const quoted = /^'((?:[^']|'')*)'(:.*)?$/.exec(parts[2]);
    const content =
      quoted === null
        ? parts[2]
        : quoted[1].replace(/''/g, "'") + (quoted[2] ?? "");

    const match = ARIA_NODE.exec(content);
    // "text" lines are loose text and "/url" lines are properties, not elements.
    if (match === null || match[1] === "text") {
      continue;
    }

    const node: AXNode = { role: match[1] };
    if (match[2] !== undefined) {
      node.name = JSON.parse(match[2]) as string;
    }

    while (stack[stack.length - 1].indent >= indent) {
      stack.pop();
    }
    const parent = stack[stack.length - 1].node;
    (parent.children ??= []).push(node);
    stack.push({ indent, node });
  }

  return root;
}

/** Captures the accessibility tree. It has roles and names, but no test ids. */
export async function captureSnapshot(
  page: import("@playwright/test").Page
): Promise<AXNode> {
  return parseAriaSnapshot(await page.locator("body").ariaSnapshot({ timeout: 5000 }));
}

export async function saveSnapshot(
  snapshot: AXNode,
  snapshotPath: string
): Promise<void> {
  const absPath = path.isAbsolute(snapshotPath)
    ? snapshotPath
    : path.join(process.cwd(), snapshotPath);
  const json = JSON.stringify(snapshot, null, 2);
  await fsp.writeFile(absPath, json, { encoding: "utf8" });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

export async function loadSnapshot(snapshotPath: string): Promise<AXNode> {
  const absPath = path.isAbsolute(snapshotPath)
    ? snapshotPath
    : path.join(process.cwd(), snapshotPath);
  const raw = await fsp.readFile(absPath, { encoding: "utf8" });
  const parsed: unknown = JSON.parse(raw);
  if (!isRecord(parsed)) {
    throw new Error("Invalid snapshot JSON (expected object)");
  }

  const mapped = mapRawToAXNode(parsed);
  if (mapped === undefined) {
    throw new Error("Invalid snapshot JSON (could not map to AXNode)");
  }

  return mapped;
}

