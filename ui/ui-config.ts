import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadDotenv } from "dotenv";

const here = dirname(fileURLToPath(import.meta.url));

interface UiFileConfig {
  host: string;
  port: number;
  bin: string;
  binArgSeparator: string;
  envFile: string;
  staticDir: string;
  apiPrefix: string;
  messages: Record<string, string>;
}

const file = JSON.parse(readFileSync(resolve(here, "ui.config.json"), "utf8")) as UiFileConfig;
loadDotenv({ path: resolve(here, file.envFile), quiet: true });

/** UI settings: ui.config.json, with PORT and NSCOUT_BIN from the environment taking precedence. */
export const UI_CONFIG = {
  host: file.host,
  port: Number(process.env.PORT || file.port),
  bin: (process.env.NSCOUT_BIN || file.bin).split(file.binArgSeparator),
  staticDir: resolve(here, file.staticDir),
  outDir: file.staticDir,
  apiPrefix: file.apiPrefix,
  messages: file.messages,
};

/** Fills `{key}` placeholders in a UI message. */
export function format(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}
