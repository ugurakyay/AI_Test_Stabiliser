import { fetchSuggestion } from "../cloud/client";

interface LLMHealResult {
  healed: string;
  confidence: number; // always 0.70 — LLM suggestions get fixed confidence
  strategy: "llm";
}

export async function suggestFix(
  broken: string,
  domSnapshot: string, // JSON.stringify of AXNode tree, truncated to 6000 chars
  testContext: string // the surrounding 3 lines from the test file
): Promise<LLMHealResult | null> {
  const result = await fetchSuggestion(broken, domSnapshot, testContext);
  if (result === null) {
    return null;
  }

  return { ...result, strategy: "llm" };
}

