import { format } from "../config/format.js";
import { CONFIG } from "../config/load.js";
import type { NameResult, RegistryAdapter, RunOptions } from "../types.js";
import { ADAPTERS } from "./adapters.js";

async function checkName(
  name: string,
  options: RunOptions,
  adapters: Map<string, RegistryAdapter>,
): Promise<NameResult> {
  const tasks = options.registries
    .map((r) => adapters.get(r))
    .filter((a): a is RegistryAdapter => a !== undefined)
    .map((a) => a.check(name, options));

  const results = await Promise.all(tasks);
  return { name, checks: results.flat() };
}

export async function run(
  names: string[],
  options: RunOptions,
  adapters: Map<string, RegistryAdapter> = ADAPTERS,
): Promise<NameResult[]> {
  for (const r of options.registries) {
    if (!adapters.has(r)) {
      process.stderr.write(`${format(CONFIG.messages.cli.unknownRegistry, { registry: r })}\n`);
    }
  }

  const results: NameResult[] = new Array(names.length);
  let cursor = 0;

  async function worker() {
    while (cursor < names.length) {
      const i = cursor++;
      results[i] = await checkName(names[i], options, adapters);
    }
  }

  const workers = Math.max(1, Math.min(options.concurrency, names.length));
  await Promise.all(Array.from({ length: workers }, worker));
  return results;
}
