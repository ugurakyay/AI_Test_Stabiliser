import type { HealingEntry } from "../reporter/healing-log";

// There is no default address: page content and the token must only go to a
// service that the user has chosen.
function serviceUrl(path: string): string {
  const base = process.env.HEALER_API_BASE;
  if (!base) {
    throw new Error("Missing required env var: HEALER_API_BASE");
  }
  return `${base.replace(/\/+$/, "")}/${path}`;
}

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
    const payload = toCloudPayload(entry);
    await fetch(serviceUrl("healing-events"), {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(3000)
    });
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
    const res = await fetch(serviceUrl("suggest"), {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify({ broken, snapshot, context }),
      signal: AbortSignal.timeout(10000)
    });
    if (!res.ok) return null;

    const data = (await res.json()) as unknown;
    const record = data as { healed?: unknown; confidence?: unknown };
    if (typeof record.healed !== "string") return null;
    const { confidence } = record;
    if (typeof confidence !== "number" || !(confidence >= 0 && confidence <= 1)) {
      return null;
    }
    return { healed: record.healed, confidence };
  } catch {
    return null;
  }
}

