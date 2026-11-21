import { beforeEach, describe, expect, it, vi } from "vitest";
import { CONFIG } from "../../src/config/load.js";
import {
  checkDomain,
  classifyWhois,
  createDomainsAdapter,
  type DomainDeps,
  resetDomainCaches,
} from "../../src/registries/domains.js";

const BOOTSTRAP = {
  services: [
    [["com", "net"], ["https://rdap.verisign.com/com/v1/"]],
    [["dev"], ["https://pubapi.registry.google/rdap"]],
  ],
};

function json(status: number, body: unknown = {}) {
  return { status, ok: status >= 200 && status < 300, json: async () => body } as Response;
}

/** Fake fetch: the bootstrap URL returns BOOTSTRAP, RDAP lookups return `rdap`. */
function deps(rdap: Response | (() => Response), whois: DomainDeps["whois"] = vi.fn()): DomainDeps {
  return {
    fetch: vi.fn(async (url: string | URL | Request) =>
      String(url) === CONFIG.domains.rdap.bootstrapUrl
        ? json(200, BOOTSTRAP)
        : typeof rdap === "function"
          ? rdap()
          : rdap,
    ) as unknown as typeof fetch,
    whois,
  };
}

/** Config with retry delays removed so retry tests run instantly. */
const NO_DELAY = {
  ...CONFIG,
  domains: {
    ...CONFIG.domains,
    whois: { ...CONFIG.domains.whois, retryDelayMs: 0 },
  },
};

beforeEach(() => resetDomainCaches());

describe("checkDomain via RDAP", () => {
  it("queries the RDAP server from the IANA bootstrap", async () => {
    const d = deps(json(404));
    await checkDomain("foo", ".com", CONFIG, 5000, d);
    expect(d.fetch).toHaveBeenCalledWith(
      "https://rdap.verisign.com/com/v1/domain/foo.com",
      expect.objectContaining({
        headers: expect.objectContaining({ "User-Agent": CONFIG.userAgent }),
      }),
    );
  });

  it("adds a trailing slash to bootstrap URLs that lack one", async () => {
    const d = deps(json(404));
    await checkDomain("foo", ".dev", CONFIG, 5000, d);
    expect(d.fetch).toHaveBeenCalledWith(
      "https://pubapi.registry.google/rdap/domain/foo.dev",
      expect.anything(),
    );
  });

  it("returns available on 404", async () => {
    expect((await checkDomain("foo", ".com", CONFIG, 5000, deps(json(404)))).status).toBe(
      "available",
    );
  });

  it("returns taken for an active domain", async () => {
    const r = await checkDomain(
      "foo",
      ".com",
      CONFIG,
      5000,
      deps(json(200, { status: ["active"] })),
    );
    expect(r.status).toBe("taken");
  });

  it("returns reserved for a reserved domain", async () => {
    const r = await checkDomain(
      "foo",
      ".com",
      CONFIG,
      5000,
      deps(json(200, { status: ["reserved"] })),
    );
    expect(r.status).toBe("reserved");
  });

  it("returns expiring for redemption period", async () => {
    const r = await checkDomain(
      "foo",
      ".com",
      CONFIG,
      5000,
      deps(json(200, { status: ["redemption period"] })),
    );
    expect(r.status).toBe("expiring");
  });

  it("returns expiring when expiry is within the threshold", async () => {
    const soon = new Date(Date.now() + 5 * 86_400_000).toISOString();
    const body = { status: ["active"], events: [{ eventAction: "expiration", eventDate: soon }] };
    expect((await checkDomain("foo", ".com", CONFIG, 5000, deps(json(200, body)))).status).toBe(
      "expiring",
    );
  });

  it("returns taken when expiry is beyond the threshold", async () => {
    const far = new Date(Date.now() + 365 * 86_400_000).toISOString();
    const body = { status: ["active"], events: [{ eventAction: "expiration", eventDate: far }] };
    expect((await checkDomain("foo", ".com", CONFIG, 5000, deps(json(200, body)))).status).toBe(
      "taken",
    );
  });

  it("retries once and then returns unknown on repeated errors", async () => {
    const config = {
      ...CONFIG,
      domains: { ...CONFIG.domains, rdap: { ...CONFIG.domains.rdap, retryDelayMs: 0 } },
    };
    const rdap = vi.fn(() => json(429));
    const r = await checkDomain("foo", ".com", config, 5000, deps(rdap));
    expect(r.status).toBe("unknown");
    expect(r.detail).toBe("RDAP HTTP 429");
    expect(rdap).toHaveBeenCalledTimes(1 + CONFIG.domains.rdap.retryCount);
  });

  it("returns error on network failure", async () => {
    const r = await checkDomain(
      "foo",
      ".com",
      CONFIG,
      5000,
      deps(() => {
        throw new Error("timeout");
      }),
    );
    expect(r.status).toBe("error");
    expect(r.detail).toContain("timeout");
  });

  it("labels the result with the TLD", async () => {
    expect((await checkDomain("foo", "dev", CONFIG, 5000, deps(json(404)))).registry).toBe(
      "domain:.dev",
    );
  });

  it("rejects names that are not valid domain labels", async () => {
    const r = await checkDomain("my_app", ".com", CONFIG, 5000, deps(json(404)));
    expect(r.status).toBe("unknown");
    expect(r.detail).toContain("not a valid domain label");
  });
});

describe("checkDomain via WHOIS", () => {
  it("uses the configured WHOIS server for TLDs without RDAP", async () => {
    const whois = vi.fn(async () => "Domain not found.\n");
    const r = await checkDomain("foo", ".io", CONFIG, 5000, deps(json(404), whois));
    expect(r.status).toBe("available");
    expect(whois).toHaveBeenCalledWith("whois.nic.io", CONFIG.domains.whois.port, "foo.io", 5000);
  });

  it("uses the configured query format", async () => {
    const whois = vi.fn(async () => "Domain: foo.de\nStatus: free\n");
    const r = await checkDomain("foo", ".de", CONFIG, 5000, deps(json(404), whois));
    expect(r.status).toBe("available");
    expect(whois).toHaveBeenCalledWith(
      "whois.denic.de",
      CONFIG.domains.whois.port,
      "-T dn foo.de",
      5000,
    );
  });

  it("discovers the WHOIS server via IANA for unconfigured TLDs", async () => {
    const whois = vi.fn(async (server: string) =>
      server === CONFIG.domains.whois.ianaServer
        ? "domain: XYZ\nwhois: whois.nic.example\n"
        : "No match for FOO.XYZ\n",
    );
    const r = await checkDomain("foo", ".xyz", CONFIG, 5000, deps(json(404), whois));
    expect(r.status).toBe("available");
    expect(whois).toHaveBeenCalledWith(
      "whois.nic.example",
      CONFIG.domains.whois.port,
      "foo.xyz",
      5000,
    );
  });

  it("returns unknown when no RDAP or WHOIS server exists", async () => {
    const whois = vi.fn(async () => "domain: ZZ\n");
    const r = await checkDomain("foo", ".zz", CONFIG, 5000, deps(json(404), whois));
    expect(r.status).toBe("unknown");
    expect(r.detail).toContain("no RDAP or WHOIS server");
  });

  it("returns error when every WHOIS attempt fails", async () => {
    const whois = vi.fn(async () => {
      throw new Error("ECONNREFUSED");
    });
    const r = await checkDomain("foo", ".io", NO_DELAY, 5000, deps(json(404), whois));
    expect(r.status).toBe("error");
    expect(whois).toHaveBeenCalledTimes(1 + CONFIG.domains.whois.retryCount);
  });

  it("retries after a connection reset and uses the next response", async () => {
    const whois = vi
      .fn<DomainDeps["whois"]>()
      .mockRejectedValueOnce(new Error("read ECONNRESET"))
      .mockResolvedValueOnce("Domain not found.\n");
    const r = await checkDomain("foo", ".io", NO_DELAY, 5000, deps(json(404), whois));
    expect(r.status).toBe("available");
  });

  it("retries a rate-limited response", async () => {
    const whois = vi
      .fn<DomainDeps["whois"]>()
      .mockResolvedValueOnce("Query limit exceeded\n")
      .mockResolvedValueOnce("Domain Name: foo.io\n");
    const r = await checkDomain("foo", ".io", NO_DELAY, 5000, deps(json(404), whois));
    expect(r.status).toBe("taken");
  });
});

describe("classifyWhois with real registry responses", () => {
  const servers = CONFIG.domains.whois.servers;
  const unknown = CONFIG.domains.whois.unknownPatterns;
  const flags = CONFIG.domains.whois.patternFlags;
  const cases: [string, string, string, "available" | "taken"][] = [
    [
      "io",
      "free",
      "Domain not found.\n>>> Last update of WHOIS database: 2026-11-21T14:55:07Z <<<",
      "available",
    ],
    [
      "io",
      "taken",
      "This domain is protected by the Registry Lock service.\nDomain Name: google.io\nRegistry Domain ID: REDACTED",
      "taken",
    ],
    ["co", "free", "The queried object does not exist: DOMAIN NOT FOUND\n", "available"],
    ["co", "taken", "Domain Name: GOOGLE.CO\nRegistry Domain ID: D157997-CNIC\n", "taken"],
    [
      "so",
      "free",
      "Domain Name: x.so\nThe queried object does not exist: No Object Found\n",
      "available",
    ],
    ["gg", "free", "NOT FOUND\n", "available"],
    ["gg", "taken", "Domain:\n     google.gg\nDomain Status:\n     Active\n", "taken"],
    [
      "us",
      "free",
      "No Data Found\nURL of the ICANN Whois Inaccuracy Complaint Form: https://www.icann.org/wicf/\n",
      "available",
    ],
    ["us", "taken", "Domain Name: google.us\nRegistry Domain ID: D775573-US\n", "taken"],
    ["de", "free", "Domain: x.de\nStatus: free\n", "available"],
    ["de", "taken", "Domain: google.de\nNserver: ns1.google.com\n", "taken"],
    ["se", "free", 'domain "x.se" not found.\n', "available"],
    ["se", "taken", "state:            active\ndomain:           google.se\n", "taken"],
    ["eu", "free", "Domain: x.eu\nScript: LATIN\nStatus: AVAILABLE\n", "available"],
    [
      "eu",
      "taken",
      "Domain: google.eu\nScript: LATIN\nRegistrant:\n        NOT DISCLOSED!\n",
      "taken",
    ],
    [
      "jp",
      "free",
      "[ JPRS database provides information on network administration. ]\nNo match!!\n",
      "available",
    ],
    [
      "jp",
      "taken",
      "[ JPRS database provides information on network administration. ]\nDomain Information:\n",
      "taken",
    ],
  ];

  for (const [tld, label, text, expected] of cases) {
    it(`.${tld} ${label} -> ${expected}`, () => {
      expect(classifyWhois(text, servers[tld].availablePatterns ?? [], unknown, flags)).toBe(
        expected,
      );
    });
  }

  it("treats empty and rate-limited responses as unknown", () => {
    expect(classifyWhois("", ["not found"], unknown, flags)).toBe("unknown");
    expect(classifyWhois("Query limit exceeded\n", ["not found"], unknown, flags)).toBe("unknown");
    expect(classifyWhois("% Error: too many requests\n", ["not found"], unknown, flags)).toBe(
      "unknown",
    );
  });

  it("ignores rate-limit wording inside terms of use (real .io response)", () => {
    const terms =
      "Queries to the Whois services are throttled. If too many queries are received " +
      "from a single IP address within a specified time, the service will begin to reject further queries";
    const io = servers.io.availablePatterns ?? [];
    expect(classifyWhois(`Domain Name: google.io\n${terms}\n`, io, unknown, flags)).toBe("taken");
    expect(classifyWhois(`Domain not found.\n${terms}\n`, io, unknown, flags)).toBe("available");
  });
});

describe("domains adapter", () => {
  it("returns one result per TLD", async () => {
    const adapter = createDomainsAdapter(
      "domains",
      CONFIG,
      deps(
        json(404),
        vi.fn(async () => "Domain not found.\n"),
      ),
    );
    const results = await adapter.check("foo", {
      registries: [],
      domains: [".com", ".dev", ".io"],
      concurrency: 1,
      timeout: 5000,
    });
    expect(results.map((r) => r.registry)).toEqual(["domain:.com", "domain:.dev", "domain:.io"]);
  });
});
