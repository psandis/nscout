import { afterEach, describe, expect, it, vi } from "vitest";
import { CONFIG } from "../../src/config/load.js";
import type { HttpRegistryConfig } from "../../src/config/schema.js";
import { createHttpAdapter } from "../../src/registries/http.js";

const opts = { registries: [], domains: [], concurrency: 1, timeout: 5000 };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** Config with the retry delay removed so retry tests run instantly. */
const NO_DELAY = { ...CONFIG, http: { retry: { ...CONFIG.http.retry, delayMs: 0 } } };

function adapterFor(key: string) {
  return createHttpAdapter(key, CONFIG.registries[key] as HttpRegistryConfig, NO_DELAY);
}

/** Mocks fetch with a status per URL substring. "error" throws a network error. */
function mockFetch(routes: Record<string, number | "error">) {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  vi.stubGlobal("fetch", async (url: unknown, init?: { headers?: Record<string, string> }) => {
    calls.push({ url: String(url), headers: init?.headers ?? {} });
    const match = Object.entries(routes).find(([part]) => String(url).includes(part));
    const status = match ? match[1] : 404;
    if (status === "error") throw new Error("network error");
    return { status };
  });
  return calls;
}

describe("http adapter: single URL (npm)", () => {
  it("returns taken on 200", async () => {
    mockFetch({ "registry.npmjs.org": 200 });
    expect((await adapterFor("npm").check("foo", opts))[0].status).toBe("taken");
  });

  it("returns available on 404", async () => {
    mockFetch({ "registry.npmjs.org": 404 });
    expect((await adapterFor("npm").check("foo", opts))[0].status).toBe("available");
  });

  it("returns unknown with HTTP status on unexpected status", async () => {
    mockFetch({ "registry.npmjs.org": 503 });
    const result = (await adapterFor("npm").check("foo", opts))[0];
    expect(result.status).toBe("unknown");
    expect(result.detail).toBe("HTTP 503");
  });

  it("returns error on network failure", async () => {
    mockFetch({ "registry.npmjs.org": "error" });
    const result = (await adapterFor("npm").check("foo", opts))[0];
    expect(result.status).toBe("error");
    expect(result.detail).toContain("network error");
  });

  it("sends the configured User-Agent", async () => {
    const calls = mockFetch({});
    await adapterFor("npm").check("foo", opts);
    expect(calls[0].headers["User-Agent"]).toBe(CONFIG.userAgent);
  });

  it("URL-encodes the name", async () => {
    const calls = mockFetch({});
    await adapterFor("npm").check("@scope/pkg", opts);
    expect(calls[0].url).toBe("https://registry.npmjs.org/%40scope%2Fpkg");
  });
});

describe("http adapter: multiple URLs (github)", () => {
  it("returns available when user and org both return 404", async () => {
    mockFetch({ "/users/": 404, "/orgs/": 404 });
    expect((await adapterFor("github").check("foo", opts))[0].status).toBe("available");
  });

  it("returns taken when the user exists", async () => {
    mockFetch({ "/users/": 200, "/orgs/": 404 });
    expect((await adapterFor("github").check("foo", opts))[0].status).toBe("taken");
  });

  it("returns taken when the org exists", async () => {
    mockFetch({ "/users/": 404, "/orgs/": 200 });
    expect((await adapterFor("github").check("foo", opts))[0].status).toBe("taken");
  });

  it("returns taken when one URL is 200 and the other fails", async () => {
    mockFetch({ "/users/": "error", "/orgs/": 200 });
    expect((await adapterFor("github").check("foo", opts))[0].status).toBe("taken");
  });

  it("returns error when every request fails", async () => {
    mockFetch({ "/users/": "error", "/orgs/": "error" });
    const result = (await adapterFor("github").check("foo", opts))[0];
    expect(result.status).toBe("error");
    expect(result.detail).toContain("network error");
  });

  it("returns unknown when one is 404 and the other fails", async () => {
    mockFetch({ "/users/": 404, "/orgs/": "error" });
    const result = (await adapterFor("github").check("foo", opts))[0];
    expect(result.status).toBe("unknown");
    expect(result.detail).toBe("org: network error");
  });

  it("labels unexpected statuses with the configured label", async () => {
    mockFetch({ "/users/": 403, "/orgs/": 404 });
    expect((await adapterFor("github").check("foo", opts))[0].detail).toBe("user: HTTP 403");
  });

  it("sends the auth header from the configured env variable", async () => {
    vi.stubEnv("GITHUB_TOKEN", "secret");
    const calls = mockFetch({});
    await adapterFor("github").check("foo", opts);
    expect(calls[0].headers.Authorization).toBe("Bearer secret");
  });

  it("omits the auth header when the env variable is not set", async () => {
    vi.stubEnv("GITHUB_TOKEN", "");
    const calls = mockFetch({});
    await adapterFor("github").check("foo", opts);
    expect(calls[0].headers.Authorization).toBeUndefined();
  });
});

describe("http adapter: dockerhub", () => {
  it("returns taken when only a user namespace exists", async () => {
    mockFetch({ "/library/": 404, "/users/": 200, "/orgs/": 404 });
    expect((await adapterFor("dockerhub").check("foo", opts))[0].status).toBe("taken");
  });

  it("returns available when library, user and org are all 404", async () => {
    mockFetch({});
    expect((await adapterFor("dockerhub").check("foo", opts))[0].status).toBe("available");
  });
});

describe("http adapter: retry", () => {
  it("retries a transient status and uses the next response", async () => {
    const statuses = [503, 404];
    const calls = mockFetch({});
    vi.stubGlobal("fetch", async (url: unknown) => {
      calls.push({ url: String(url), headers: {} });
      return { status: statuses.shift() };
    });
    expect((await adapterFor("npm").check("foo", opts))[0].status).toBe("available");
    expect(calls).toHaveLength(2);
  });

  it("stops after the configured retry count", async () => {
    const calls = mockFetch({ "registry.npmjs.org": 503 });
    expect((await adapterFor("npm").check("foo", opts))[0].status).toBe("unknown");
    expect(calls).toHaveLength(1 + CONFIG.http.retry.count);
  });

  it("does not retry statuses outside the retry list", async () => {
    const calls = mockFetch({ "registry.npmjs.org": 403 });
    await adapterFor("npm").check("foo", opts);
    expect(calls).toHaveLength(1);
  });
});

describe("http adapter: registry defined only in config", () => {
  it("works for a custom registry", async () => {
    const adapter = createHttpAdapter(
      "custom",
      {
        type: "http",
        urls: ["https://example.test/pkg/{name}"],
        taken: [200, 301],
        available: [404, 410],
      },
      CONFIG,
    );
    mockFetch({ "example.test": 410 });
    expect((await adapter.check("foo", opts))[0]).toEqual({
      registry: "custom",
      status: "available",
    });
    mockFetch({ "example.test": 301 });
    expect((await adapter.check("foo", opts))[0]).toEqual({ registry: "custom", status: "taken" });
  });
});

describe("http adapter: messages", () => {
  it("formats details with the messages from config", async () => {
    const config = {
      ...NO_DELAY,
      messages: {
        ...CONFIG.messages,
        checks: {
          ...CONFIG.messages.checks,
          httpStatus: "status {status}",
          labeled: "[{label}] {detail}",
        },
      },
    };
    const adapter = createHttpAdapter(
      "github",
      CONFIG.registries.github as HttpRegistryConfig,
      config,
    );
    mockFetch({ "/users/": 403, "/orgs/": 404 });
    expect((await adapter.check("foo", opts))[0].detail).toBe("[user] status 403");
  });
});
