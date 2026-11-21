# nscout

[![npm](https://img.shields.io/npm/v/nscout)](https://www.npmjs.com/package/nscout)

Scout a name across package registries, GitHub, Docker Hub, and domains before you commit to it.
Optional AI suggest mode generates candidates from a description, then runs them all
through the same check pipeline.

Every registry, URL, TLD, WHOIS server, symbol and AI prompt lives in one JSON config
file. Adding a registry is a config change, not a code change.

## Requirements

- Node 24+
- Outbound HTTPS (registries, RDAP) and TCP port 43 (WHOIS for TLDs without RDAP)
- Optional: OpenAI or Anthropic API key for `--suggest` mode

## Install

Install globally:

```bash
npm install -g nscout
```

Or build from source:

```bash
pnpm install
pnpm build
```

**Before first use, create your `.env` file:**

macOS / Linux:

```bash
cp .env.example .env
```

Windows (PowerShell):

```powershell
Copy-Item .env.example .env
```

Edit `.env` to add API keys or override defaults. nscout reads `.env` from the current
working directory. If no `.env` is found, nscout warns on startup and runs with the
defaults from `config/nscout.json`.

## Quick start

Check names with the default registries and TLDs:

```bash
nscout myapp mytool myproject
```

Check only specific registries (e.g. a JS package):

```bash
nscout myapp mytool -r npm,github
```

Check registries that are not on by default:

```bash
nscout myapp -r crates,rubygems,homebrew,nuget
```

Check with custom TLDs:

```bash
nscout myapp -d .com,.fi,.de,.eu
```

Show error details and expiry dates:

```bash
nscout myapp -v
```

AI-generate candidates from a description:

```bash
nscout --suggest "image to ascii cli" --style claw
```

Combine explicit names with AI-generated candidates in one run:

```bash
nscout myapp --suggest "fast cli tool for images"
```

JSON output for scripting (no ANSI codes):

```bash
nscout myapp mytool --json --no-color
```

Filter to fully available names with jq:

```bash
nscout myapp mytool --json | jq '.[] | select(.checks | all(.status == "available"))'
```

## Usage

```text
Usage: nscout [options] [names...]

Options:
  -r, --registries <list>      registries to check
                               (npm,github,pypi,dockerhub,crates,rubygems,homebrew,nuget,domains)
                               (default: "npm,github,pypi,dockerhub,domains")
  -d, --domains <list>         TLDs to probe (comma-separated) (default:
                               ".com,.net,.org,.io,.dev,.app,.ai,.co,.sh")
  -s, --suggest <description>  AI-generate candidate names from a description
  --style <style>              naming style: claw, short, portmanteau, free
                               (default: "free")
  -n, --limit <n>              number of AI suggestions to generate (default:
                               "10")
  -c, --concurrency <n>        parallel name checks (default: "4")
  -t, --timeout <ms>           per-request timeout in ms (default: "8000")
  --json                       print JSON instead of a table
  --no-color                   disable ANSI colors
  -v, --verbose                print extra detail (errors, expiry dates)
  --list-registries            list available registries and exit
  --print-config               print the resolved configuration as JSON and exit
  -h, --help                   display help for command
```

The registry list, defaults, styles and every description in the help text come from
the config file.

## Output

Each column is one registry or TLD. Each cell shows availability. Real output:

```text
name              npm  github  pypi  dockerhub  domain:.com  domain:.net  domain:.org  domain:.io  domain:.dev  domain:.app  domain:.ai  domain:.co  domain:.sh
---------------------------------------------------------------------------------------------------------------------------------------------------------------
myapp             ✗    ✗       ✗     ✗          ✗            ✗            ✗            ✗           ✗            ✗            ✗           ✗           ✗
mytool            ✗    ✗       ✓     ✗          ✗            ✗            ✗            ✗           ✗            ✗            ✗           ✗           ✓
zzqqxxnotreal123  ✓    ✓       ✓     ✓          ✓            ✓            ✓            ✓           ✓            ✓            ✓           ✓           ✓

legend: ✓ available   ✗ taken   ⚠ reserved   ⏳ expiring   ? unknown   ! error
```

| Symbol | Meaning |
| --- | --- |
| ✓ | Name or domain is available |
| ✗ | Name or domain is taken |
| ⚠ | Domain is reserved by the registry |
| ⏳ | Domain is expiring within 30 days |
| ? | Could not determine status (unexpected response, rate limit, no RDAP or WHOIS server) |
| ! | Request failed or timed out |

Pass `-v` to show the reason for every `?` and `!` below the table.

## What it checks

Run `nscout --list-registries` to see the registries in your config. Real output:

```text
* npm        npm package
* github     GitHub user or organization
* pypi       PyPI package
* dockerhub  Docker Hub official image, user or organization
  crates     crates.io (Rust) crate
  rubygems   RubyGems gem
  homebrew   Homebrew formula or cask
  nuget      NuGet package
* domains    Domain names via RDAP, with WHOIS for TLDs without RDAP

* checked by default
```

| Registry | Endpoint | Taken when |
| --- | --- | --- |
| `npm` | `registry.npmjs.org/{name}` | the package exists |
| `github` | `api.github.com/users/{name}`, `api.github.com/orgs/{name}` | a user or an organization exists |
| `pypi` | `pypi.org/pypi/{name}/json` | the package exists |
| `dockerhub` | `hub.docker.com/v2/repositories/library/{name}`, `/v2/users/{name}`, `/v2/orgs/{name}` | an official image, user or organization exists |
| `crates` | `crates.io/api/v1/crates/{name}` | the crate exists |
| `rubygems` | `rubygems.org/api/v1/gems/{name}.json` | the gem exists |
| `homebrew` | `formulae.brew.sh/api/formula/{name}.json`, `/api/cask/{name}.json` | a formula or cask exists |
| `nuget` | `api.nuget.org/v3-flatcontainer/{name}/index.json` | the package exists |

Transient HTTP errors (429, 500, 502, 503, 504) are retried before a check reports `?`.

### Domains

Each TLD is checked in this order:

1. **RDAP.** nscout downloads the IANA RDAP bootstrap (`data.iana.org/rdap/dns.json`)
   once per run and queries the TLD's own RDAP server. RDAP distinguishes available,
   taken, reserved and expiring, which most domain checkers collapse into one answer.
2. **WHOIS.** TLDs without RDAP (for example `.io`, `.co`, `.sh`, `.me`, `.de`, `.eu`,
   `.se`, `.us`, `.jp`) are checked over WHOIS. Known TLDs use the server, query format
   and "not found" pattern from the config. Other TLDs get their WHOIS server from
   `whois.iana.org`.
3. If a TLD has neither, the result is `?` with the reason shown under `-v`.

Verified against real registries for `.com .net .org .io .dev .app .ai .co .sh .me .de
.eu .fi .se .us .xyz`.

## AI suggest mode

Add your API key to `.env`, then generate and check candidates in one command:

```bash
nscout --suggest "rss reader with AI digest" --style claw -n 8
```

Without a key, `--suggest` falls back to a deterministic stub and prints a warning
to stderr. The CLI still runs end-to-end. The prompt template, styles, models, effort
and token limit are in the config file.

Default models: `claude-haiku-5-5` (Anthropic) and `gpt-6-luna` (OpenAI), both with
effort `low`. Both models reason before answering, and reasoning counts toward
`ai.maxTokens` (default 16000). You are billed only for the tokens used.

## Configuration

Configuration is layered. Each layer overrides the one before it:

1. **`config/nscout.json`**: built-in config shipped with the package. All defaults,
   registries, URLs, TLDs, WHOIS servers, retry settings, symbols, colors, table layout,
   AI prompts and every user-facing message.
2. **Your config file**: a JSON file named in `NSCOUT_CONFIG`. It is merged over the
   built-in config, so it only needs the keys you add or change. Objects merge key by
   key; arrays replace.
3. **Environment variables**: from `.env` or the shell (table below).
4. **CLI flags**.

Print the final merged config:

```bash
nscout --print-config
```

### Environment variables

Empty variables keep the value from the config file.

| Variable | Config path | What it does |
| --- | --- | --- |
| `NSCOUT_CONFIG` | | Path to your own JSON config file |
| `NSCOUT_REGISTRIES` | `defaults.registries` | Registries to check by default |
| `NSCOUT_DOMAINS` | `defaults.domains` | TLDs to check when the domains registry is enabled |
| `NSCOUT_USER_AGENT` | `userAgent` | User-Agent for every HTTP request |
| `NSCOUT_CONCURRENCY` | `defaults.concurrency` | Number of names checked in parallel |
| `NSCOUT_TIMEOUT` | `defaults.timeout` | Per-request timeout in milliseconds |
| `NSCOUT_LIMIT` | `defaults.limit` | Number of name candidates to generate with `--suggest` |
| `NSCOUT_STYLE` | `defaults.style` | Default naming style |
| `NSCOUT_AI_PROVIDER` | `ai.provider` | Force a provider: `openai` or `anthropic`. Auto-selects if not set |
| `NSCOUT_AI_MAX_TOKENS` | `ai.maxTokens` | Output token ceiling for the AI provider, reasoning included |
| `OPENAI_API_KEY` | | Enables OpenAI-backed suggestions |
| `OPENAI_MODEL` | `ai.providers.openai.model` | OpenAI model ID |
| `OPENAI_EFFORT` | `ai.providers.openai.effort` | OpenAI reasoning effort |
| `ANTHROPIC_API_KEY` | | Enables Anthropic-backed suggestions |
| `ANTHROPIC_MODEL` | `ai.providers.anthropic.model` | Anthropic model ID |
| `ANTHROPIC_EFFORT` | `ai.providers.anthropic.effort` | Anthropic effort level |
| `GITHUB_TOKEN` | | Raises the GitHub API rate limit from 60 to 5000 req/hr |
| `NSCOUT_RDAP_RETRY_COUNT` | `domains.rdap.retryCount` | Retry attempts on non-404 RDAP errors |
| `NSCOUT_RDAP_RETRY_DELAY_MS` | `domains.rdap.retryDelayMs` | Delay between RDAP retries |
| `NSCOUT_EXPIRING_THRESHOLD_DAYS` | `domains.expiringThresholdDays` | Domains expiring within this many days show as expiring |
| `PORT` | `port` in `ui/ui.config.json` | Port for the nscout-ui web server |
| `NSCOUT_BIN` | `bin` in `ui/ui.config.json` | nscout binary for the web UI |

The mapping from variable to config path is itself in the `env` section of the config file.

### Messages

Every text nscout prints is in the `messages` section of `config/nscout.json`: help
descriptions, warnings, errors and the details shown with `-v`. Placeholders in braces
are filled at runtime. To change or translate a message, override it in your
`NSCOUT_CONFIG` file:

```json
{
  "messages": {
    "cli": { "unknownRegistry": "Varoitus: tuntematon rekisteri \"{registry}\" ohitettiin." }
  }
}
```

The web UI texts are in the `messages` section of `ui/ui.config.json`.

### Adding a registry

Any registry that answers a name lookup with a distinct HTTP status can be added
without code. Create a JSON file:

```json
{
  "registries": {
    "pubdev": {
      "type": "http",
      "description": "pub.dev (Dart/Flutter) package",
      "urls": ["https://pub.dev/api/packages/{name}"],
      "taken": [200],
      "available": [404]
    }
  }
}
```

Point `NSCOUT_CONFIG` at it, then use the registry like any other:

macOS / Linux:

```bash
export NSCOUT_CONFIG=~/nscout.config.json
nscout http zzqqxxnotreal123 -r pubdev,npm
```

Windows (PowerShell):

```powershell
$env:NSCOUT_CONFIG = "$HOME\nscout.config.json"
nscout http zzqqxxnotreal123 -r pubdev,npm
```

Real output:

```text
name              pubdev  npm
-----------------------------
http              ✗       ✗
zzqqxxnotreal123  ✓       ✓

legend: ✓ available   ✗ taken   ⚠ reserved   ⏳ expiring   ? unknown   ! error
```

Fields for `"type": "http"` registries:

| Field | Required | What it does |
| --- | --- | --- |
| `urls` | yes | One or more URLs. `{name}` is replaced with the URL-encoded name |
| `taken` | yes | HTTP statuses that mean taken. Taken if **any** URL returns one |
| `available` | yes | HTTP statuses that mean available. Available only if **every** URL returns one |
| `description` | no | Shown in `--list-registries` and the web UI |
| `labels` | no | Names for each URL, used in `-v` details (e.g. `["user", "org"]`) |
| `headers` | no | Extra request headers |
| `auth` | no | `{ "env": "TOKEN_VAR", "header": "Authorization", "prefix": "Bearer " }`. Header is sent only when the variable is set |
| `retry` | no | `{ "statuses": [...], "count": n, "delayMs": n }`. Overrides the global `http.retry` |

To support a new domain TLD that has no RDAP and a non-standard WHOIS reply, add it
under `domains.whois.servers` with its `server`, optional `query` format and
`availablePatterns` (case-insensitive regular expressions).

## Web UI

nscout includes a web interface in the `ui/` folder. It reads the registry list,
defaults and symbols from the nscout config and runs the nscout CLI for each check.
It is not part of the npm package.

UI settings are in `ui/ui.config.json`:

| Key | Default | What it does |
| --- | --- | --- |
| `host` | `localhost` | Interface the server listens on, also used by the dev proxy |
| `port` | `3000` | Server port, also used by the dev proxy. Overridden by `PORT` |
| `bin` | `nscout` | nscout binary the server runs. Overridden by `NSCOUT_BIN` |
| `staticDir` | `dist/app` | Build output folder, served by the server |
| `apiPrefix` | `/api` | Path prefix of the API routes |
| `binArgSeparator` | `" "` | Separator between the binary and its arguments in `bin` |
| `envFile` | `../.env` | Dotenv file the server reads |
| `nameSeparatorPattern` | `\s+` | Regular expression that splits the name input |
| `messages` | | Every text shown in the web UI |

### Web UI requirements

- nscout built or installed globally
- `.env` configured (same file as CLI)

### Start

```bash
cd ui
pnpm install
pnpm build
pnpm start
```

Open `http://localhost:3000` (or the port you set).

In development (live reload):

```bash
pnpm dev
```

The server exposes `GET /api/config` and `POST /api/check`. Names are passed to the
CLI after `--`, so a name can never be read as a CLI option.

## Architecture

```text
config/
  nscout.json       all data: registries, URLs, TLDs, WHOIS servers, retries,
                    symbols, colors, AI prompts, env variable mapping
src/
  config/
    load.ts         loads nscout.json, merges NSCOUT_CONFIG, reads .env, applies env variables
    schema.ts       TypeScript types for the config
    format.ts       fills {placeholders} in messages
  registries/
    adapters.ts     builds one adapter per config entry from its "type"
    http.ts         "http" type: any registry defined by URLs and status codes
    domains.ts      "domains" type: RDAP via IANA bootstrap, WHOIS fallback
    whois.ts        WHOIS client over TCP port 43
    index.ts        orchestrator, bounded concurrency
  ai/
    suggest.ts      prompt from config, provider selection
    registry.ts     provider registry, auto-resolves an available provider
    parse.ts        turns a model reply into a list of names
    providers/      openai | anthropic | stub
  render/
    table.ts        terminal table, symbols and colors from config
    json.ts         JSON output
  cli/
    index.ts        CLI entry point, Commander wiring
  types.ts          shared interfaces: RegistryAdapter, CheckResult, RunOptions, NameResult
ui/
  ui.config.json    UI settings and texts: host, port, binary, build folder, API prefix, messages
  ui-config.ts      loads ui.config.json and applies PORT and NSCOUT_BIN
  server.ts         Hono server: GET /api/config, POST /api/check
  src/App.vue       Vue frontend
tests/              Vitest tests, mirroring src/, plus CLI tests in tests/cli/
```

Design rules:

- Data and text live in `config/nscout.json` (CLI) and `ui/ui.config.json` (web UI).
  Source files contain logic only: no URLs, TLDs, status codes, ports, symbols, table
  layout, model IDs, prompts or user-facing messages. What remains in code are
  identifiers the config refers to: option flags, registry type names, status names.
- A registry is a config entry with a `type`. The `http` type covers any registry that
  answers with HTTP status codes. Code is needed only for a new `type`, registered in
  `ADAPTER_TYPES` in `src/registries/adapters.ts`.
- Every adapter implements `RegistryAdapter` from `types.ts` and returns `CheckResult[]`.
- Tests make no network calls: the `http` type is tested with a stubbed global `fetch`,
  the `domains` type with injected `fetch` and WHOIS clients, and the CLI tests use only
  options that need no network.
- Unknown registry names passed via `--registries` print a warning to stderr and are skipped.

## Development

```bash
pnpm test         # Vitest
pnpm typecheck    # tsc --noEmit
pnpm check        # Biome lint and format check for src and tests
pnpm build        # compile to dist/
```

## Notes on the lane

There is a comprehensive incumbent in this space: `bradtraversy/namescout-cli`
plus a website at namescout.dev, shipped May 2026. It checks more surfaces
(VS Code Marketplace and others) and scores names. `nscout` is intentionally smaller
and built around Claw conventions: fast, focused, config-driven, and the AI suggest
mode is the headline that differentiates it.

## Roadmap

- [x] Docker Hub check.
- [x] Homebrew check.
- [ ] VS Code Marketplace check.

## OpenClaw

nscout works standalone or as an OpenClaw skill. Once installed globally, your
OpenClaw agent can check name availability on demand:

> "Check if mytool is available on npm and as a .com domain"

The `--json` output makes nscout agent-friendly: structured results that any
agent or script can parse and act on.

To use `--suggest` through your OpenClaw agent's configured LLM instead of a
separate API key, configure `NSCOUT_AI_PROVIDER` in your `.env`.

## Changelog

See [CHANGELOG.md](CHANGELOG.md).

## License

MIT. See [LICENSE](LICENSE).
