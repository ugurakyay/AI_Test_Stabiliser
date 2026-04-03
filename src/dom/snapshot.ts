import { promises as fsp } from "node:fs";
import * as path from "node:path";

export interface AXNode {
  role: string;
  name?: string;
  description?: string;
  testId?: string; // data-testid attribute value (when present in Playwright AX snapshot)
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

export async function captureSnapshot(
  page: import("@playwright/test").Page
): Promise<AXNode> {
  const accessibility = (page as unknown as {
    accessibility: {
      snapshot: (options: { interestingOnly: boolean }) => Promise<unknown>;
    };
  }).accessibility;

  const snapshotRaw = await accessibility.snapshot({
    interestingOnly: false
  });

  const mapped = mapRawToAXNode(snapshotRaw as RawMaybeNode);
  if (mapped !== undefined) {
    return mapped;
  }

  if (snapshotRaw !== null && typeof snapshotRaw === "object") {
    const record = snapshotRaw as Record<string, unknown>;
    const nodesRaw = record["nodes"];
    if (Array.isArray(nodesRaw)) {
      const children: AXNode[] = [];
      for (const nodeRaw of nodesRaw) {
        const mappedChild = mapRawToAXNode(nodeRaw as RawMaybeNode);
        if (mappedChild !== undefined) {
          children.push(mappedChild);
        }
      }

      if (children.length > 0) {
        return { role: "root", children };
      }
    }
  }

  throw new Error(
    "Failed to map Playwright accessibility snapshot to AXNode (unexpected shape)"
  );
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

