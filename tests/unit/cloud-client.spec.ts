import { test, expect, jest, beforeEach, afterEach } from "@jest/globals";
import { fetchSuggestion, reportHealing } from "../../src/cloud/client";
import type { HealingEntry } from "../../src/reporter/healing-log";

const env = process.env;
const fetchMock = jest.spyOn(globalThis, "fetch");
const entry = { original: "Save", healed: null } as HealingEntry;

beforeEach(() => {
  process.env = {
    ...env,
    HEALER_SERVICE_TOKEN: "token",
    HEALER_TENANT_ID: "tenant",
    HEALER_PROJECT_ID: "project"
  };
  delete process.env.HEALER_API_BASE;
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () =>
    Response.json({ healed: "#save", confidence: 0.7 })
  );
});

afterEach(() => {
  process.env = env;
});

test("nothing is sent without a service address, even with a token", async () => {
  await reportHealing(entry);
  expect(await fetchSuggestion("Save", "{}", "")).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
});

test("nothing is sent without a token", async () => {
  process.env.HEALER_API_BASE = "https://healer.example/v1";
  delete process.env.HEALER_SERVICE_TOKEN;
  await reportHealing(entry);
  expect(await fetchSuggestion("Save", "{}", "")).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
});

test("requests go to the configured address", async () => {
  process.env.HEALER_API_BASE = "https://healer.example/v1/";
  await reportHealing(entry);
  expect(await fetchSuggestion("Save", "{}", "")).toEqual({
    healed: "#save",
    confidence: 0.7
  });
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
    "https://healer.example/v1/healing-events",
    "https://healer.example/v1/suggest"
  ]);
});
