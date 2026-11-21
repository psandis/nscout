export interface EnvOverride {
  path: string;
  type: "list" | "number" | "string";
}

export interface HttpRetryConfig {
  statuses: number[];
  count: number;
  delayMs: number;
}

export interface HttpRegistryConfig {
  type: "http";
  description?: string;
  urls: string[];
  labels?: string[];
  headers?: Record<string, string>;
  auth?: { env: string; header: string; prefix?: string };
  taken: number[];
  available: number[];
  /** Overrides the global `http.retry` for this registry. */
  retry?: HttpRetryConfig;
}

interface DomainsRegistryConfig {
  type: "domains";
  description?: string;
}

export type RegistryConfig =
  | HttpRegistryConfig
  | DomainsRegistryConfig
  | { type: string; description?: string };

interface WhoisServerConfig {
  server: string;
  query?: string;
  availablePatterns?: string[];
}

export interface DomainsConfig {
  label: string;
  namePattern: string;
  expiringThresholdDays: number;
  rdap: {
    bootstrapUrl: string;
    preferredScheme: string;
    domainPath: string;
    accept: string;
    retryCount: number;
    retryDelayMs: number;
    available: number[];
    reservedStatuses: string[];
    expiringStatuses: string[];
    expirationEvent: string;
  };
  whois: {
    port: number;
    ianaServer: string;
    ianaServerPattern: string;
    patternFlags: string;
    query: string;
    availablePatterns: string[];
    unknownPatterns: string[];
    retryCount: number;
    retryDelayMs: number;
    servers: Record<string, WhoisServerConfig>;
  };
}

interface AiProviderConfig {
  apiKeyEnv: string;
  model: string;
  /** Reasoning effort sent to the provider, e.g. "low". */
  effort: string;
}

export interface NscoutConfig {
  userAgent: string;
  /** Separator for list values in environment variables and CLI options. */
  listDelimiter: string;
  /** Dotenv file read from the current working directory. */
  envFile: string;
  http: { retry: HttpRetryConfig };
  defaults: {
    registries: string[];
    domains: string[];
    concurrency: number;
    timeout: number;
    limit: number;
    style: string;
  };
  env: Record<string, EnvOverride>;
  registries: Record<string, RegistryConfig>;
  domains: DomainsConfig;
  render: {
    symbols: Record<string, string>;
    colors: Record<string, string>;
    legend: string;
    missing: string;
    nameHeader: string;
    divider: string;
    columnGap: string;
    detailIndent: string;
    jsonIndent: number;
  };
  ai: {
    provider: string | null;
    maxTokens: number;
    providers: Record<string, AiProviderConfig>;
    prompt: string[];
    listMarkerPattern: string;
    styles: Record<string, string>;
    stub: { suffixes: string[]; wordPattern: string; fallbackWord: string };
  };
  messages: Messages;
}

/** Every user-facing text. `{key}` placeholders are filled by `format()`. */
export interface Messages {
  listSeparator: string;
  help: {
    description: string;
    names: string;
    registries: string;
    domains: string;
    suggest: string;
    style: string;
    limit: string;
    concurrency: string;
    timeout: string;
    json: string;
    noColor: string;
    verbose: string;
    listRegistries: string;
    printConfig: string;
    help: string;
  };
  listRegistries: { defaultMarker: string; line: string; footer: string };
  cli: {
    error: string;
    noEnvFile: string;
    positiveInteger: string;
    unknownStyle: string;
    unknownRegistry: string;
  };
  config: {
    userConfigNotFound: string;
    unreadable: string;
    invalidEnv: string;
    notANumber: string;
    unknownRegistryType: string;
  };
  checks: {
    httpStatus: string;
    labeled: string;
    unlabeled: string;
    requestFailed: string;
    rdapStatus: string;
    invalidDomainLabel: string;
    noDomainServer: string;
    whoisUnrecognized: string;
    whoisTimeout: string;
  };
  render: { detailLine: string };
  ai: { noProvider: string; keySeparator: string; unknownProvider: string; noStub: string };
}
