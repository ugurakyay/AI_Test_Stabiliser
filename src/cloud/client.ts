import type { HealingEntry } from "../reporter/healing-log";

const BASE: string =
  process.env.HEALER_API_BASE ?? "https://api.healerapp.io/v1";

function getHeaders(): Record<string, string> {
  const token = process.env.HEALER_SERVICE_TOKEN;
  const tenantId = process.env.HEALER_TENANT_ID;
  const projectId = process.env.HEALER_PROJECT_ID;

  if (!token || !tenantId || !projectId) {
    throw new Error(
      "Missing required env vars: HEALER_SERVICE_TOKEN, HEALER_TENANT_ID, HEALER_PROJECT_ID"
    );
  }

  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
    "X-Tenant-ID": tenantId,
    "X-Project-ID": projectId
  };
}

type CloudHealingEventsPayload = {
  timestamp: string;
  test_file?: string;
  original: string;
  healed: string | null;
  confidence: number;
  strategy: string;
  auto_applied: boolean;
  ci_run_id?: string | null;
};

function toCloudPayload(entry: HealingEntry): CloudHealingEventsPayload {
  return {
    timestamp: entry.timestamp,
    test_file: entry.testFile,
    original: entry.original,
    healed: entry.healed,
    confidence: entry.confidence,
    strategy: entry.strategy,
    auto_applied: entry.autoApplied,
    ci_run_id: undefined
  };
}

export async function reportHealing(entry: HealingEntry): Promise<void> {
  // fire and forget — never crash the test run
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);

    const payload = toCloudPayload(entry);

    await fetch(`${BASE}/healing-events`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify(payload),
      signal: controller.signal
    });

    clearTimeout(timeout);
  } catch {
    // swallow silently
  }
}

export async function fetchSuggestion(
  broken: string,
  snapshot: string,
  context: string
): Promise<{ healed: string; confidence: number } | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    const res = await fetch(`${BASE}/suggest`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify({ broken, snapshot, context }),
      signal: controller.signal
    });

    clearTimeout(timeout);
    if (!res.ok) return null;

    const data = (await res.json()) as unknown;
    const record = data as { healed?: unknown; confidence?: unknown };
    if (typeof record.healed !== "string") return null;
    if (typeof record.confidence !== "number") return null;
    return { healed: record.healed, confidence: record.confidence };
  } catch {
    return null;
  }
}

