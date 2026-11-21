import { format } from "../config/format.js";
import type { HttpRegistryConfig, HttpRetryConfig, NscoutConfig } from "../config/schema.js";
import type { CheckResult, RegistryAdapter, RunOptions } from "../types.js";

function errorMessage(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

/** Fetches a URL, retrying transient HTTP statuses (e.g. 429, 503) as configured. */
async function fetchWithRetry(
  url: string,
  init: { headers: Record<string, string>; timeout: number },
  retry: HttpRetryConfig,
): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      headers: init.headers,
      signal: AbortSignal.timeout(init.timeout),
    });
    if (attempt >= retry.count || !retry.statuses.includes(res.status)) return res;
    await new Promise((r) => setTimeout(r, retry.delayMs));
  }
}

/**
 * Registry defined entirely in config: one or more URLs with `{name}` placeholders.
 * Taken if any URL returns a `taken` status, available if every URL returns an `available` status.
 */
export function createHttpAdapter(
  key: string,
  def: HttpRegistryConfig,
  config: Pick<NscoutConfig, "userAgent" | "http" | "messages">,
): RegistryAdapter {
  const retry = def.retry ?? config.http.retry;
  const text = config.messages.checks;
  return {
    name: key,
    async check(name: string, options: RunOptions): Promise<CheckResult[]> {
      const headers: Record<string, string> = { "User-Agent": config.userAgent, ...def.headers };
      if (def.auth) {
        const token = process.env[def.auth.env];
        if (token) headers[def.auth.header] = `${def.auth.prefix ?? ""}${token}`;
      }

      const settled = await Promise.allSettled(
        def.urls.map((url) =>
          fetchWithRetry(
            url.replaceAll("{name}", encodeURIComponent(name)),
            { headers, timeout: options.timeout },
            retry,
          ),
        ),
      );
      const statuses = settled.map((s) => (s.status === "fulfilled" ? s.value.status : null));

      if (statuses.some((s) => s !== null && def.taken.includes(s))) {
        return [{ registry: key, status: "taken" }];
      }
      if (statuses.every((s) => s !== null && def.available.includes(s))) {
        return [{ registry: key, status: "available" }];
      }

      /** Prefixes a detail with the URL's label when the registry has several URLs. */
      const labeled = (i: number, detail: string) =>
        def.urls.length > 1
          ? format(text.labeled, {
              label: def.labels?.[i] ?? format(text.unlabeled, { index: i + 1 }),
              detail,
            })
          : detail;

      if (statuses.every((s) => s === null)) {
        const first = settled.find((s) => s.status === "rejected");
        const detail =
          first?.status === "rejected" ? errorMessage(first.reason) : text.requestFailed;
        return [{ registry: key, status: "error", detail }];
      }

      const detail = settled
        .map((s, i) => {
          if (s.status === "rejected") return labeled(i, errorMessage(s.reason));
          if (!def.available.includes(s.value.status)) {
            return labeled(i, format(text.httpStatus, { status: s.value.status }));
          }
          return null;
        })
        .filter(Boolean)
        .join(config.messages.listSeparator);
      return [{ registry: key, status: "unknown", detail }];
    },
  };
}
