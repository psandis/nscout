export type CheckStatus = "available" | "taken" | "reserved" | "expiring" | "unknown" | "error";

/** Naming style for --suggest. Valid values are the keys of `ai.styles` in the config. */
export type Style = string;

export interface CheckResult {
  registry: string;
  status: CheckStatus;
  detail?: string;
}

export interface NameResult {
  name: string;
  checks: CheckResult[];
}

export interface RunOptions {
  registries: string[];
  domains: string[];
  concurrency: number;
  timeout: number;
}

export interface RegistryAdapter {
  readonly name: string;
  check(name: string, options: RunOptions): Promise<CheckResult[]>;
}
