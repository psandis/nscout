import { format } from "../config/format.js";
import { CONFIG } from "../config/load.js";
import type { HttpRegistryConfig, NscoutConfig, RegistryConfig } from "../config/schema.js";
import type { RegistryAdapter } from "../types.js";
import { createDomainsAdapter } from "./domains.js";
import { createHttpAdapter } from "./http.js";

type AdapterFactory = (key: string, def: RegistryConfig, config: NscoutConfig) => RegistryAdapter;

/**
 * Registry types. Config entries pick one with `"type"`. Most registries need only the
 * declarative `http` type; add a factory here for registries that need custom logic.
 */
export const ADAPTER_TYPES = new Map<string, AdapterFactory>([
  ["http", (key, def, config) => createHttpAdapter(key, def as HttpRegistryConfig, config)],
  ["domains", (key, _def, config) => createDomainsAdapter(key, config)],
]);

function buildAdapters(config: NscoutConfig): Map<string, RegistryAdapter> {
  const adapters = new Map<string, RegistryAdapter>();
  for (const [key, def] of Object.entries(config.registries)) {
    const factory = ADAPTER_TYPES.get(def.type);
    if (!factory) {
      throw new Error(
        format(config.messages.config.unknownRegistryType, { registry: key, type: def.type }),
      );
    }
    adapters.set(key, factory(key, def, config));
  }
  return adapters;
}

export const ADAPTERS = buildAdapters(CONFIG);
