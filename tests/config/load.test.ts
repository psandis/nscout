import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { applyEnv, CONFIG, deepMerge, loadConfig } from "../../src/config/load.js";
import { ADAPTER_TYPES } from "../../src/registries/adapters.js";

describe("deepMerge", () => {
  it("merges objects key by key", () => {
    expect(deepMerge({ a: { b: 1, c: 2 } }, { a: { c: 3 } })).toEqual({ a: { b: 1, c: 3 } });
  });

  it("replaces arrays instead of concatenating", () => {
    expect(deepMerge({ a: [1, 2] }, { a: [3] })).toEqual({ a: [3] });
  });

  it("adds new keys", () => {
    expect(deepMerge({ a: 1 }, { b: 2 })).toEqual({ a: 1, b: 2 });
  });
});

describe("applyEnv", () => {
  it("applies list, number and string overrides", () => {
    const out = applyEnv(CONFIG, {
      NSCOUT_REGISTRIES: "npm, pypi",
      NSCOUT_TIMEOUT: "1234",
      NSCOUT_STYLE: "short",
    });
    expect(out.defaults.registries).toEqual(["npm", "pypi"]);
    expect(out.defaults.timeout).toBe(1234);
    expect(out.defaults.style).toBe("short");
  });

  it("sets nested paths", () => {
    const out = applyEnv(CONFIG, { OPENAI_MODEL: "my-model" });
    expect(out.ai.providers.openai.model).toBe("my-model");
  });

  it("ignores empty values", () => {
    const out = applyEnv(CONFIG, { NSCOUT_TIMEOUT: "" });
    expect(out.defaults.timeout).toBe(CONFIG.defaults.timeout);
  });

  it("rejects invalid numbers", () => {
    expect(() => applyEnv(CONFIG, { NSCOUT_TIMEOUT: "fast" })).toThrow("NSCOUT_TIMEOUT");
  });

  it("does not modify the input config", () => {
    applyEnv(CONFIG, { NSCOUT_TIMEOUT: "1" });
    expect(CONFIG.defaults.timeout).not.toBe(1);
  });
});

describe("loadConfig", () => {
  it("merges a user config file from NSCOUT_CONFIG", () => {
    const dir = mkdtempSync(join(tmpdir(), "nscout-"));
    const file = join(dir, "config.json");
    writeFileSync(
      file,
      JSON.stringify({
        registries: {
          myregistry: {
            type: "http",
            urls: ["https://example.test/{name}"],
            taken: [200],
            available: [404],
          },
        },
        defaults: { concurrency: 9 },
      }),
    );
    const config = loadConfig({ NSCOUT_CONFIG: file });
    expect(config.registries.myregistry.type).toBe("http");
    expect(config.registries.npm.type).toBe("http");
    expect(config.defaults.concurrency).toBe(9);
    expect(config.defaults.timeout).toBe(CONFIG.defaults.timeout);
  });

  it("throws when NSCOUT_CONFIG points to a missing file", () => {
    expect(() => loadConfig({ NSCOUT_CONFIG: "/nonexistent/nscout.json" })).toThrow("not found");
  });
});

describe("built-in config", () => {
  const config = loadConfig({});

  it("uses only known registry types", () => {
    for (const [key, def] of Object.entries(config.registries)) {
      expect(ADAPTER_TYPES.has(def.type), `${key}: ${def.type}`).toBe(true);
    }
  });

  it("default registries all exist", () => {
    for (const r of config.defaults.registries) expect(config.registries[r], r).toBeDefined();
  });

  it("every AI provider has a model and an effort", () => {
    for (const [name, p] of Object.entries(config.ai.providers)) {
      expect(p.model, name).toBeTruthy();
      expect(p.effort, name).toBeTruthy();
    }
  });

  it("default style exists", () => {
    expect(config.ai.styles[config.defaults.style]).toBeDefined();
  });

  it("has a symbol and color for every status", () => {
    for (const s of ["available", "taken", "reserved", "expiring", "unknown", "error"]) {
      expect(config.render.symbols[s], s).toBeDefined();
      expect(config.render.colors[s], s).toBeDefined();
    }
  });

  it("http registries have urls with a {name} placeholder", () => {
    for (const [key, def] of Object.entries(config.registries)) {
      if (def.type !== "http") continue;
      const urls = (def as { urls: string[] }).urls;
      expect(urls.length, key).toBeGreaterThan(0);
      for (const url of urls) expect(url, key).toContain("{name}");
    }
  });

  it("all patterns are valid regular expressions", () => {
    const { whois } = config.domains;
    const patterns = [
      config.domains.namePattern,
      whois.ianaServerPattern,
      ...whois.availablePatterns,
      ...whois.unknownPatterns,
      ...Object.values(whois.servers).flatMap((s) => s.availablePatterns ?? []),
      config.ai.stub.wordPattern,
      config.ai.listMarkerPattern,
    ];
    for (const p of patterns) expect(() => new RegExp(p), p).not.toThrow();
  });
});
