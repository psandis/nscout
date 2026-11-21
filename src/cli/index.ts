#!/usr/bin/env node
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { Command } from "commander";
import { suggest } from "../ai/suggest.js";
import { format } from "../config/format.js";
import { CONFIG } from "../config/load.js";
import { run } from "../registries/index.js";
import { renderJson } from "../render/json.js";
import { renderTable } from "../render/table.js";

const { defaults, messages } = CONFIG;
const help = messages.help;
const join = (items: string[]) => items.join(messages.listSeparator);
const registryNames = Object.keys(CONFIG.registries);
const styleNames = Object.keys(CONFIG.ai.styles);

if (!existsSync(resolve(CONFIG.envFile))) {
  process.stderr.write(`${messages.cli.noEnvFile}\n`);
}

function list(value: string): string[] {
  return value
    .split(CONFIG.listDelimiter)
    .map((s) => s.trim())
    .filter(Boolean);
}

function positiveInt(option: string, value: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) {
    throw new Error(format(messages.cli.positiveInteger, { option, value }));
  }
  return n;
}

function printRegistries(asJson: boolean): void {
  const entries = registryNames.map((name) => ({
    name,
    type: CONFIG.registries[name].type,
    description: CONFIG.registries[name].description ?? "",
    default: defaults.registries.includes(name),
  }));
  if (asJson) {
    console.log(renderJson(entries));
    return;
  }
  const width = Math.max(...registryNames.map((n) => n.length));
  const { defaultMarker, line, footer } = messages.listRegistries;
  for (const entry of entries) {
    const marker = entry.default ? defaultMarker : " ".repeat(defaultMarker.length);
    console.log(
      format(line, { marker, name: entry.name.padEnd(width), description: entry.description }),
    );
  }
  console.log(`\n${footer}`);
}

const program = new Command();

program
  .name("nscout")
  .description(format(help.description, { registries: join(registryNames) }))
  .helpOption("-h, --help", help.help)
  .argument("[names...]", help.names)
  .option(
    "-r, --registries <list>",
    format(help.registries, { registries: registryNames.join(CONFIG.listDelimiter) }),
    defaults.registries.join(CONFIG.listDelimiter),
  )
  .option("-d, --domains <list>", help.domains, defaults.domains.join(CONFIG.listDelimiter))
  .option("-s, --suggest <description>", help.suggest)
  .option("--style <style>", format(help.style, { styles: join(styleNames) }), defaults.style)
  .option("-n, --limit <n>", help.limit, String(defaults.limit))
  .option("-c, --concurrency <n>", help.concurrency, String(defaults.concurrency))
  .option("-t, --timeout <ms>", help.timeout, String(defaults.timeout))
  .option("--json", help.json)
  .option("--no-color", help.noColor)
  .option("-v, --verbose", help.verbose)
  .option("--list-registries", help.listRegistries)
  .option("--print-config", help.printConfig)
  .action(async (names: string[], opts) => {
    if (opts.printConfig) {
      console.log(renderJson(CONFIG));
      return;
    }

    if (opts.listRegistries) {
      printRegistries(Boolean(opts.json));
      return;
    }

    const registries = list(opts.registries);
    const domains = list(opts.domains);
    const concurrency = positiveInt("--concurrency", opts.concurrency);
    const timeout = positiveInt("--timeout", opts.timeout);
    const limit = positiveInt("--limit", opts.limit);
    const style = String(opts.style);

    if (!styleNames.includes(style)) {
      throw new Error(format(messages.cli.unknownStyle, { style, styles: join(styleNames) }));
    }

    if (opts.suggest) {
      const candidates = await suggest(opts.suggest, style, limit);
      names = [...names, ...candidates];
    }

    if (names.length === 0) {
      program.help();
    }

    const results = await run(names, { registries, domains, concurrency, timeout });

    if (opts.json) {
      console.log(renderJson(results));
    } else {
      console.log(renderTable(results, { verbose: opts.verbose, color: opts.color }));
    }
  });

program.parseAsync().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  process.stderr.write(`${format(messages.cli.error, { message })}\n`);
  process.exit(1);
});
