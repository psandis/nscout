import { stripVTControlCharacters } from "node:util";
import chalk, { type ChalkInstance } from "chalk";
import { format } from "../config/format.js";
import { CONFIG } from "../config/load.js";
import type { NscoutConfig } from "../config/schema.js";
import type { NameResult } from "../types.js";

interface RenderOptions {
  verbose?: boolean;
  color?: boolean;
}

/** Applies a chalk style path from config, e.g. "red.dim". Unknown styles leave the text plain. */
function paint(style: string | undefined, text: string): string {
  if (!style) return text;
  let painter: unknown = chalk;
  for (const key of style.split(".")) {
    painter = (painter as Record<string, unknown>)[key];
    if (typeof painter !== "function") return text;
  }
  return (painter as ChalkInstance)(text);
}

function visibleLength(str: string): number {
  return stripVTControlCharacters(str).length;
}

function pad(str: string, width: number): string {
  return str + " ".repeat(Math.max(0, width - visibleLength(str)));
}

export function renderTable(
  results: NameResult[],
  options: RenderOptions = {},
  render: NscoutConfig["render"] = CONFIG.render,
  messages: NscoutConfig["messages"]["render"] = CONFIG.messages.render,
): string {
  if (results.length === 0) return "";

  const useColor = options.color !== false;
  const verbose = options.verbose ?? false;

  const registries = [...new Set(results.flatMap((r) => r.checks.map((c) => c.registry)))];
  const nameWidth = Math.max(render.nameHeader.length, ...results.map((r) => r.name.length));
  const colWidths = registries.map((r) => r.length);

  const header = [
    pad(render.nameHeader, nameWidth),
    ...registries.map((r, i) => pad(r, colWidths[i])),
  ].join(render.columnGap);
  const divider = render.divider.repeat(header.length);

  const rows = results.map((result) => {
    const checkMap = new Map(result.checks.map((c) => [c.registry, c]));
    const cells = registries.map((reg, i) => {
      const check = checkMap.get(reg);
      if (!check) return pad(render.missing, colWidths[i]);
      const symbol = render.symbols[check.status] ?? render.missing;
      return pad(useColor ? paint(render.colors[check.status], symbol) : symbol, colWidths[i]);
    });
    return [pad(result.name, nameWidth), ...cells].join(render.columnGap);
  });

  const lines = [header, divider, ...rows, "", render.legend];

  if (verbose) {
    const details: string[] = [];
    for (const result of results) {
      for (const check of result.checks) {
        if (check.detail) {
          details.push(
            format(messages.detailLine, {
              indent: render.detailIndent,
              name: result.name,
              registry: check.registry,
              detail: check.detail,
            }),
          );
        }
      }
    }
    if (details.length > 0) lines.push("", ...details);
  }

  return lines.join("\n");
}
