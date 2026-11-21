import { format } from "../config/format.js";
import { CONFIG } from "../config/load.js";
import type { ProviderAdapter } from "./types.js";

const adapters = new Map<string, ProviderAdapter>();

export function register(adapter: ProviderAdapter): void {
  adapters.set(adapter.name, adapter);
}

export function resolve(providerName: string | null): ProviderAdapter {
  if (providerName) {
    const adapter = adapters.get(providerName);
    if (!adapter) {
      throw new Error(format(CONFIG.messages.ai.unknownProvider, { provider: providerName }));
    }
    return adapter;
  }
  for (const adapter of adapters.values()) {
    if (adapter.isAvailable()) return adapter;
  }
  const stub = adapters.get("stub");
  if (!stub) throw new Error(CONFIG.messages.ai.noStub);
  return stub;
}
