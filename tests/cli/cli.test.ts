import { execFile } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CONFIG } from "../../src/config/load.js";

const CLI = resolve(import.meta.dirname, "../../src/cli/index.ts");
/** Resolved from the project, because the CLI runs in a temp directory without node_modules. */
const TSX = import.meta.resolve("tsx");

/** Every nscout variable cleared, so the user's shell and .env do not affect the tests. */
const CLEAN_ENV = Object.fromEntries(
  Object.entries(process.env).filter(
    ([k]) => !Object.keys(CONFIG.env).includes(k) && k !== "NSCOUT_CONFIG",
  ),
);

interface Result {
  code: number;
  stdout: string;
  stderr: string;
}

/** Runs the CLI from an empty temp directory, so no .env file is loaded. */
function nscout(args: string[], env: Record<string, string> = {}): Promise<Result> {
  const cwd = mkdtempSync(join(tmpdir(), "nscout-cli-"));
  return new Promise((done) => {
    execFile(
      process.execPath,
      ["--import", TSX, CLI, ...args],
      { cwd, env: { ...CLEAN_ENV, ...env } },
      (err, stdout, stderr) => {
        const code = err ? ((err as { code?: number }).code ?? 1) : 0;
        done({ code, stdout, stderr });
      },
    );
  });
}

describe("nscout CLI", () => {
  it("lists every registry from the config as JSON", async () => {
    const { code, stdout } = await nscout(["--list-registries", "--json"]);
    expect(code).toBe(0);
    const list = JSON.parse(stdout) as { name: string; default: boolean }[];
    expect(list.map((r) => r.name)).toEqual(Object.keys(CONFIG.registries));
    expect(list.filter((r) => r.default).map((r) => r.name)).toEqual(
      Object.keys(CONFIG.registries).filter((r) => CONFIG.defaults.registries.includes(r)),
    );
  });

  it("prints the resolved config", async () => {
    const { code, stdout } = await nscout(["--print-config"]);
    expect(code).toBe(0);
    expect(JSON.parse(stdout).registries).toEqual(CONFIG.registries);
  });

  it("applies environment variables to the printed config", async () => {
    const { stdout } = await nscout(["--print-config"], { NSCOUT_TIMEOUT: "1234" });
    expect(JSON.parse(stdout).defaults.timeout).toBe(1234);
  });

  it("adds registries from a NSCOUT_CONFIG file", async () => {
    const dir = mkdtempSync(join(tmpdir(), "nscout-cfg-"));
    const file = join(dir, "config.json");
    writeFileSync(
      file,
      JSON.stringify({
        registries: {
          extra: {
            type: "http",
            urls: ["https://example.test/{name}"],
            taken: [200],
            available: [404],
          },
        },
      }),
    );
    const { stdout } = await nscout(["--list-registries", "--json"], { NSCOUT_CONFIG: file });
    expect((JSON.parse(stdout) as { name: string }[]).map((r) => r.name)).toContain("extra");
  });

  it("rejects a non-positive concurrency", async () => {
    const { code, stderr } = await nscout(["foo", "-c", "0"]);
    expect(code).toBe(1);
    expect(stderr).toContain("--concurrency must be a positive integer");
  });

  it("rejects an unknown style", async () => {
    const { code, stderr } = await nscout(["foo", "--style", "nope"]);
    expect(code).toBe(1);
    expect(stderr).toContain('Unknown style "nope"');
  });

  it("warns about unknown registries and skips them", async () => {
    const { code, stdout, stderr } = await nscout(["foo", "-r", "nonexistent", "--json"]);
    expect(code).toBe(0);
    expect(stderr).toContain('Unknown registry "nonexistent" skipped');
    expect(JSON.parse(stdout)).toEqual([{ name: "foo", checks: [] }]);
  });

  it("fails with a clear message when NSCOUT_CONFIG is missing", async () => {
    const { code, stderr } = await nscout(["--print-config"], {
      NSCOUT_CONFIG: "/nonexistent/nscout.json",
    });
    expect(code).not.toBe(0);
    expect(stderr).toContain("not found");
  });
});
