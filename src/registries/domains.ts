import { format } from "../config/format.js";
import type { DomainsConfig, NscoutConfig } from "../config/schema.js";
import type { CheckResult, CheckStatus, RegistryAdapter, RunOptions } from "../types.js";
import { type WhoisQuery, whoisQuery } from "./whois.js";

interface RdapEvent {
  eventAction: string;
  eventDate: string;
}
interface RdapResponse {
  status?: string[];
  events?: RdapEvent[];
}
interface RdapBootstrap {
  services: [string[], string[]][];
}

export interface DomainDeps {
  fetch: typeof fetch;
  whois: WhoisQuery;
}

const defaultDeps: DomainDeps = {
  fetch: (...args) => fetch(...args),
  whois: whoisQuery,
};

/** Per-process caches: IANA RDAP bootstrap and WHOIS servers discovered via IANA. */
let bootstrapCache: Promise<Map<string, string>> | null = null;
const whoisServerCache = new Map<string, Promise<string | null>>();

export function resetDomainCaches(): void {
  bootstrapCache = null;
  whoisServerCache.clear();
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function regexes(patterns: string[], flags: string): RegExp[] {
  return patterns.map((p) => new RegExp(p, flags));
}

function loadBootstrap(cfg: DomainsConfig, userAgent: string, timeout: number, deps: DomainDeps) {
  bootstrapCache ??= deps
    .fetch(cfg.rdap.bootstrapUrl, {
      headers: { "User-Agent": userAgent },
      signal: AbortSignal.timeout(timeout),
    })
    .then(async (res) => {
      // Without a bootstrap every TLD falls back to WHOIS.
      if (!res.ok) return new Map<string, string>();
      const data = (await res.json()) as RdapBootstrap;
      const map = new Map<string, string>();
      for (const [tlds, urls] of data.services) {
        const base = urls.find((u) => u.startsWith(cfg.rdap.preferredScheme)) ?? urls[0];
        if (!base) continue;
        for (const tld of tlds) map.set(tld.toLowerCase(), base.endsWith("/") ? base : `${base}/`);
      }
      return map;
    })
    .catch(() => new Map<string, string>());
  return bootstrapCache;
}

function resolveRdapStatus(data: RdapResponse, cfg: DomainsConfig): CheckStatus {
  const statuses = (data.status ?? []).map((s) => s.toLowerCase());
  if (statuses.some((s) => cfg.rdap.reservedStatuses.includes(s))) return "reserved";
  if (statuses.some((s) => cfg.rdap.expiringStatuses.includes(s))) return "expiring";
  const expiry = data.events?.find((e) => e.eventAction === cfg.rdap.expirationEvent);
  if (expiry) {
    const days = (new Date(expiry.eventDate).getTime() - Date.now()) / 86_400_000;
    if (days <= cfg.expiringThresholdDays) return "expiring";
  }
  return "taken";
}

async function checkRdap(
  url: string,
  registry: string,
  config: NscoutConfig,
  timeout: number,
  retries: number,
  deps: DomainDeps,
): Promise<CheckResult> {
  const cfg = config.domains;
  const res = await deps.fetch(url, {
    headers: { "User-Agent": config.userAgent, Accept: cfg.rdap.accept },
    signal: AbortSignal.timeout(timeout),
  });
  if (cfg.rdap.available.includes(res.status)) return { registry, status: "available" };
  if (!res.ok) {
    if (retries > 0) {
      await new Promise((r) => setTimeout(r, cfg.rdap.retryDelayMs));
      return checkRdap(url, registry, config, timeout, retries - 1, deps);
    }
    return {
      registry,
      status: "unknown",
      detail: format(config.messages.checks.rdapStatus, { status: res.status }),
    };
  }
  const data = (await res.json()) as RdapResponse;
  return { registry, status: resolveRdapStatus(data, cfg) };
}

function discoverWhoisServer(tld: string, cfg: DomainsConfig, timeout: number, deps: DomainDeps) {
  let cached = whoisServerCache.get(tld);
  if (!cached) {
    cached = deps
      .whois(cfg.whois.ianaServer, cfg.whois.port, tld, timeout)
      .then(
        (text) =>
          text.match(new RegExp(cfg.whois.ianaServerPattern, cfg.whois.patternFlags))?.[1] ?? null,
      )
      .catch(() => null);
    whoisServerCache.set(tld, cached);
  }
  return cached;
}

export function classifyWhois(
  text: string,
  available: string[],
  unknown: string[],
  flags: string,
): CheckStatus {
  if (!text.trim()) return "unknown";
  if (regexes(available, flags).some((r) => r.test(text))) return "available";
  if (regexes(unknown, flags).some((r) => r.test(text))) return "unknown";
  return "taken";
}

async function checkWhois(
  domain: string,
  tld: string,
  registry: string,
  config: NscoutConfig,
  timeout: number,
  deps: DomainDeps,
): Promise<CheckResult> {
  const cfg = config.domains;
  const text = config.messages.checks;
  const known = cfg.whois.servers[tld];
  const server = known?.server ?? (await discoverWhoisServer(tld, cfg, timeout, deps));
  if (!server) {
    return { registry, status: "unknown", detail: format(text.noDomainServer, { tld }) };
  }

  const query = (known?.query ?? cfg.whois.query).replaceAll("{domain}", domain);
  const available = known?.availablePatterns ?? cfg.whois.availablePatterns;

  // Retry connection errors and rate-limited or empty responses.
  for (let attempt = 0; ; attempt++) {
    const retry = attempt < cfg.whois.retryCount;
    let reply: string;
    try {
      reply = await deps.whois(server, cfg.whois.port, query, timeout);
    } catch (err) {
      if (retry) {
        await new Promise((r) => setTimeout(r, cfg.whois.retryDelayMs));
        continue;
      }
      throw err;
    }
    const status = classifyWhois(
      reply,
      available,
      cfg.whois.unknownPatterns,
      cfg.whois.patternFlags,
    );
    if (status !== "unknown") return { registry, status };
    if (!retry) {
      return { registry, status, detail: format(text.whoisUnrecognized, { server }) };
    }
    await new Promise((r) => setTimeout(r, cfg.whois.retryDelayMs));
  }
}

export async function checkDomain(
  name: string,
  tldInput: string,
  config: NscoutConfig,
  timeout: number,
  deps: DomainDeps = defaultDeps,
): Promise<CheckResult> {
  const cfg = config.domains;
  const tld = tldInput.replace(/^\./, "").toLowerCase();
  const registry = cfg.label.replaceAll("{tld}", `.${tld}`);
  const label = name.toLowerCase();

  if (!new RegExp(cfg.namePattern).test(label)) {
    return {
      registry,
      status: "unknown",
      detail: format(config.messages.checks.invalidDomainLabel, { name }),
    };
  }
  const domain = `${label}.${tld}`;

  try {
    const bootstrap = await loadBootstrap(cfg, config.userAgent, timeout, deps);
    const base = bootstrap.get(tld);
    if (base) {
      const url = `${base}${cfg.rdap.domainPath.replaceAll("{domain}", domain)}`;
      return await checkRdap(url, registry, config, timeout, cfg.rdap.retryCount, deps);
    }
    return await checkWhois(domain, tld, registry, config, timeout, deps);
  } catch (err) {
    return { registry, status: "error", detail: errorMessage(err) };
  }
}

export function createDomainsAdapter(
  key: string,
  config: NscoutConfig,
  deps: DomainDeps = defaultDeps,
): RegistryAdapter {
  return {
    name: key,
    check(name: string, options: RunOptions): Promise<CheckResult[]> {
      return Promise.all(
        options.domains.map((tld) => checkDomain(name, tld, config, options.timeout, deps)),
      );
    },
  };
}
