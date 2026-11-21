import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadDotenv } from "dotenv";
import { format } from "./format.js";
import type { EnvOverride, NscoutConfig } from "./schema.js";

/** Built-in configuration shipped with the package: <package root>/config/nscout.json */
const BUILTIN_CONFIG_PATH = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../config/nscout.json",
);

/** Environment variable that points to a user configuration file merged over the built-in one. */
const USER_CONFIG_ENV = "NSCOUT_CONFIG";

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function reason(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Objects merge key by key. Arrays and scalars from `override` replace the base value. */
export function deepMerge<T>(base: T, override: unknown): T {
  if (!isObject(base) || !isObject(override))
    return (override === undefined ? base : override) as T;
  const out: Json = { ...base };
  for (const [key, value] of Object.entries(override)) {
    out[key] = key in out ? deepMerge(out[key], value) : value;
  }
  return out as T;
}

function setPath(target: Json, path: string, value: unknown): void {
  const keys = path.split(".");
  let node: Json = target;
  for (const key of keys.slice(0, -1)) {
    if (!isObject(node[key])) node[key] = {};
    node = node[key] as Json;
  }
  node[keys[keys.length - 1]] = value;
}

function parseEnvValue(raw: string, type: EnvOverride["type"], config: NscoutConfig): unknown {
  if (type === "number") {
    const n = Number(raw);
    if (!Number.isFinite(n))
      throw new Error(format(config.messages.config.notANumber, { value: raw }));
    return n;
  }
  if (type === "list") {
    return raw
      .split(config.listDelimiter)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return raw;
}

export function applyEnv(config: NscoutConfig, env: NodeJS.ProcessEnv): NscoutConfig {
  const out = structuredClone(config) as unknown as Json;
  for (const [name, override] of Object.entries(config.env)) {
    const raw = env[name];
    if (raw === undefined || raw === "") continue;
    try {
      setPath(out, override.path, parseEnvValue(raw, override.type, config));
    } catch (err) {
      throw new Error(
        format(config.messages.config.invalidEnv, { variable: name, reason: reason(err) }),
      );
    }
  }
  return out as unknown as NscoutConfig;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): NscoutConfig {
  // The built-in file holds the messages, so a failure to read it can only report Node's own error.
  let config = JSON.parse(readFileSync(BUILTIN_CONFIG_PATH, "utf8")) as NscoutConfig;
  const userPath = env[USER_CONFIG_ENV];
  if (userPath) {
    const path = resolve(userPath);
    const messages = config.messages.config;
    if (!existsSync(path)) {
      throw new Error(format(messages.userConfigNotFound, { variable: USER_CONFIG_ENV, path }));
    }
    let user: unknown;
    try {
      user = JSON.parse(readFileSync(path, "utf8"));
    } catch (err) {
      throw new Error(format(messages.unreadable, { path, reason: reason(err) }));
    }
    config = deepMerge(config, user);
  }
  return applyEnv(config, env);
}

/** Loads the dotenv file named in the config into `process.env`, then resolves the config. */
function loadFromProcess(): NscoutConfig {
  const base = loadConfig();
  loadDotenv({ path: resolve(base.envFile), quiet: true });
  return loadConfig();
}

export const CONFIG: NscoutConfig = loadFromProcess();
