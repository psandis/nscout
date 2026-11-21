import { describe, expect, it } from "vitest";
import { run } from "../../src/registries/index.js";
import type { RegistryAdapter } from "../../src/types.js";

function fake(name: string, results = 1): RegistryAdapter {
  return {
    name,
    check: async () =>
      Array.from({ length: results }, () => ({ registry: name, status: "available" as const })),
  };
}

const adapters = new Map([
  ["npm", fake("npm")],
  ["multi", fake("multi", 3)],
]);

const base = { domains: [], concurrency: 2, timeout: 5000 };

describe("registry orchestrator", () => {
  it("preserves input order with concurrency", async () => {
    const names = ["alpha", "beta", "gamma"];
    const results = await run(names, { ...base, registries: ["npm"] }, adapters);
    expect(results.map((r) => r.name)).toEqual(names);
  });

  it("only checks specified registries", async () => {
    const results = await run(["foo"], { ...base, registries: ["npm"] }, adapters);
    expect(results[0].checks).toHaveLength(1);
    expect(results[0].checks[0].registry).toBe("npm");
  });

  it("flattens adapters that return several checks", async () => {
    const results = await run(["foo"], { ...base, registries: ["multi"] }, adapters);
    expect(results[0].checks).toHaveLength(3);
  });

  it("runs at least one worker when concurrency is below 1", async () => {
    const results = await run(
      ["a", "b"],
      { ...base, concurrency: 0, registries: ["npm"] },
      adapters,
    );
    expect(results.map((r) => r.name)).toEqual(["a", "b"]);
  });
});
