# Changelog

All notable changes to nscout are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
Under each version, commits are listed newest first with their commit date and hash.

## [0.2.3] - 2026-12-08

### Changed

- Updated dependencies to their latest versions: @anthropic-ai/sdk 1.11.0 to 1.17.0,
  openai 7.62.0 to 7.71.0, @biomejs/biome 2.6.8 to 2.6.10, @types/node 26.6.6 to 26.6.11,
  vitest 5.1.1 to 5.1.2. No known vulnerabilities (`pnpm audit`).
- The schema address in `.biome.json` points to Biome 2.6.10.

## [0.2.2] - 2026-11-21

### Fixed

- Domain checks were broken. rdap.org rejected requests without a User-Agent (HTTP 403),
  so every domain showed `?`. All requests now send a User-Agent.
- Domains on TLDs without RDAP (`.io`, `.sh`, `.co`, `.me`, `.de`, `.eu`, `.se`, `.us`,
  `.jp` and others) were reported as available even when taken, because rdap.org answers
  404 for TLDs it cannot serve. These TLDs are now checked over WHOIS.
- Docker Hub only checked official images (`library/{name}`). It now also checks user and
  organization namespaces.
- The published 0.2.1 package contained the local `.env` file (no API keys were set in it).
  The package contents are now defined by `files` in `package.json` and `.npmignore` is removed.
- The web UI passed names to the CLI as arguments, so a name such as `--suggest` was read
  as an option. Names are now passed after `--` and request bodies are validated.
- The web UI dev proxy always pointed to port 3000 and ignored `PORT`.
- `--concurrency 0` produced an empty result list and a crash. Numeric options are now
  validated, and at least one worker always runs.
- An unknown `--style` was sent to the AI provider as `undefined`. It is now rejected with
  the list of valid styles.
- `NSCOUT_AI_MAX_TOKENS` was ignored by the OpenAI provider.
- `pnpm check` failed because `.biome.json` used the Biome 1.x `organizeImports` key.
  Migrated to the Biome 2 format; lint now covers `src` and `tests`.
- pnpm 12 failed every install on the ignored esbuild build script. Replaced
  `ignoredBuiltDependencies` with `allowBuilds`.

### Added

- `config/nscout.json`: one JSON file with all registries, URLs, HTTP status codes, TLDs,
  WHOIS servers and patterns, retry settings, User-Agent, symbols, colors, AI prompt,
  styles and models, and the mapping from environment variables to config paths.
- `NSCOUT_CONFIG`: path to a user JSON config merged over the built-in config. New
  registries can be added this way without code changes.
- Generic `http` registry type. A registry is defined by URLs, `taken` and `available`
  status codes, and optional headers, auth, labels and retry settings.
- Registries `crates`, `rubygems`, `homebrew` and `nuget` (available with `-r`, not on by default).
- Domains: RDAP servers taken from the IANA bootstrap, WHOIS fallback with per-TLD server,
  query format and "not found" patterns, WHOIS server discovery via `whois.iana.org`,
  retries for WHOIS connection resets and rate limits.
- Retry for transient HTTP statuses (429, 500, 502, 503, 504) on all `http` registries.
- `--list-registries` and `--print-config` options.
- `NSCOUT_USER_AGENT` environment variable.
- Web UI reads registries, defaults and symbols from the config (`GET /api/config`).
- `ui/ui.config.json`: web UI host, port, binary, build folder and API prefix. `PORT` and
  `NSCOUT_BIN` override port and binary. The server now listens on `localhost` only
  (previously all network interfaces).
- Table layout (name header, divider, column gap, detail indent, JSON indent) and the
  AI reply list marker pattern are in the config.
- `messages` section in `config/nscout.json` and `ui/ui.config.json`: every user-facing
  text (help, warnings, errors, check details, UI labels) with `{placeholder}` templates.
  Messages can be changed or translated through `NSCOUT_CONFIG`.
- `envFile` and `listDelimiter` in the config: the dotenv file name and the list separator
  for environment variables and CLI options.
- Tests for the config loader, the `http` type, RDAP, WHOIS classification against real
  registry responses, retries, the AI prompt, message formatting, and the CLI itself
  (108 tests).

### Changed

- Default TLDs: `.com .net .org .io .dev .app .ai .co .sh` (was `.com .dev .io .sh`).
- `npm`, `github`, `pypi` and `dockerhub` are config entries of the `http` type instead of
  separate source files.
- `.env.example` leaves values empty so the config file is the single source of defaults.
- AI defaults: `claude-haiku-5-5` (was `claude-haiku-4-5-20251001`) and `gpt-6-luna`
  (was `gpt-4.1-mini`), both with effort `low` from the config (`OPENAI_EFFORT`,
  `ANTHROPIC_EFFORT`). `ai.maxTokens` raised from 512 to 16000 because reasoning tokens
  count toward the limit and 512 could end a reply before any names.
- Updated all dependencies to their latest versions.
  - CLI: @anthropic-ai/sdk 0.100.1 to 1.11.0, openai 6.39.1 to 7.62.0, chalk 5.6.2 to 6.0.1,
    dotenv 17.4.2 to 18.0.10, commander 15.0.0 to 15.1.0, typescript 6.0.3 to 7.0.2,
    vitest 4.1.7 to 5.1.1, @types/node 25.9.1 to 26.6.6, @biomejs/biome 2.4.16 to 2.6.8,
    tsx 4.22.3 to 4.23.15.
  - UI: dotenv 17.4.2 to 18.0.10, typescript 6.0.3 to 7.0.2, @types/node 25.9.1 to 26.6.6,
    hono 4.12.23 to 4.13.19, @hono/node-server 2.0.4 to 2.1.11, vite 8.0.14 to 8.3.8,
    vue 3.5.35 to 3.5.46, @vitejs/plugin-vue 6.0.7 to 6.0.11, concurrently 10.0.0 to 10.0.7,
    tsx 4.22.3 to 4.23.15.

### Removed

- `src/config/defaults.ts` and the per-registry source files `npm.ts`, `github.ts`,
  `pypi.ts`, `dockerhub.ts` and `rdap.ts`.
- `.npmignore`.

### Documentation

- Added this changelog.
- README rewritten for the config-driven architecture: configuration layers, environment
  variables with their config paths, adding a registry, domain checking, real output.

## [0.2.1] - 2026-05-31

### 2026-05-31 01:01 `b8db5b6` Update README: add Web UI section

- Added the Web UI section to the README: requirements, start commands and development mode.

### 2026-05-31 00:56 `505b5ce` Add nscout-ui web interface, bump to 0.2.1

- New `ui/` package in the pnpm workspace.
- Hono server with `POST /api/check`. It runs `nscout --json --no-color` with the given
  names, registries and TLDs and returns the JSON result.
- Vue frontend: name input, registry checkboxes, TLD input and a result table with the
  same symbols as the CLI.
- New environment variables `PORT` (default `3000`) and `NSCOUT_BIN` (default `nscout`).
- Version bumped from 0.1.3 to 0.2.1.

### 2026-05-31 00:07 `2b051cc` Clean up roadmap and README

- Removed the Homebrew, premium-domain and watch-mode items from the roadmap.
- OpenClaw section now points to `NSCOUT_AI_PROVIDER` instead of `psclawmcp`.

## [0.1.3] - 2026-05-30

### 2026-05-30 23:55 `3acfbaa` Add Docker Hub registry adapter, bump to 0.1.3

- New `dockerhub` registry. Queries `hub.docker.com/v2/repositories/library/{name}`:
  HTTP 200 is taken, 404 is available.
- `dockerhub` added to the default `NSCOUT_REGISTRIES`.
- Added `tests/registries/dockerhub.test.ts`.
- Version bumped to 0.1.3.

## [0.1.2] - 2026-05-30

### 2026-05-30 23:23 `a729a1e` Bump version to 0.1.2

- Version bumped from 0.1.1 to 0.1.2.

### 2026-05-30 23:21 `009a57e` Refactor to adapter pattern, full config-driven architecture, bug fixes

- Registry checks refactored to a `RegistryAdapter` interface with one registry map in
  `src/registries/adapters.ts`. A new registry needs one file and one line in the map.
- All URLs, headers, symbols, retry settings and AI token limits moved to
  `src/config/defaults.ts`.
- Every default can be set with an environment variable: `NSCOUT_REGISTRIES`,
  `NSCOUT_DOMAINS`, `NSCOUT_CONCURRENCY`, `NSCOUT_TIMEOUT`, `NSCOUT_LIMIT`, `NSCOUT_STYLE`,
  `NSCOUT_EXPIRING_THRESHOLD_DAYS`, `NSCOUT_RDAP_RETRY_DELAY_MS`, `NSCOUT_RDAP_RETRY_COUNT`
  and `NSCOUT_AI_MAX_TOKENS`. `.env.example` documents all of them.
- GitHub check now covers both users and organizations (`/users/{name}` and `/orgs/{name}`
  in parallel). The name is taken if either exists.
- Timeouts use `AbortSignal.timeout()` instead of manual `setTimeout` and `clearTimeout`.
- Warnings on stderr when `.env` is missing, when an unknown registry is passed to
  `--registries`, and when `--suggest` falls back to the stub provider.
- Fixed: the table took its columns from the first result only. It now uses all results.
- Fixed: unhandled CLI errors now print `Error: ...` and exit with code 1.
- Removed unused server configuration (`PORT`, `HOST`) and the `dev:server` and
  `start:server` scripts.
- Added `tests/registries/github.test.ts`.
- README rewritten: architecture, full configuration reference and more examples.

### 2026-05-30 00:23 `4c58f31` Add RDAP retry with configurable delay to handle rate limiting

- A non-404 RDAP error response is retried once after 600 ms.

### 2026-05-30 00:21 `150d07b` Add OpenClaw section to README

- README explains how to use nscout as an OpenClaw skill.

## [0.1.1] - 2026-05-30

### 2026-05-30 00:18 `92403cc` Fix bin path for npm publish, add .npmignore

- Fixed the `bin` path in `package.json` so the `nscout` command works after
  `npm install -g`.
- Added `.npmignore` to leave sources, tests and tool configuration out of the package.
- Version bumped from 0.1.0 to 0.1.1.

## [0.1.0] - 2026-05-29

### 2026-05-29 23:58 `5ecdc81` Initial release: CLI to scout names across npm, GitHub, PyPI, and domains

- Checks npm, GitHub users, PyPI and domains via RDAP (`.com`, `.dev`, `.io`, `.sh`).
- RDAP statuses: available, taken, reserved and expiring (within 30 days).
- AI suggest mode (`--suggest`) with OpenAI, Anthropic and a stub provider, and four
  naming styles: `free`, `claw`, `short` and `portmanteau`.
- Terminal table with colors and legend, and JSON output (`--json`).
- Options for registries, TLDs, suggestion count, concurrency, timeout and verbose output.
- Vitest tests for registries, AI providers and renderers.
