import { execFile } from "node:child_process";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { format, UI_CONFIG } from "./ui-config.js";

const [bin, ...binArgs] = UI_CONFIG.bin;

function runNscout(args: string[]): Promise<string> {
  return new Promise((resolvePromise, reject) => {
    execFile(bin, [...binArgs, ...args], { env: { ...process.env } }, (err, stdout, stderr) => {
      if (err) reject(new Error(stderr || err.message));
      else resolvePromise(stdout);
    });
  });
}

interface CliConfig {
  listDelimiter: string;
  registries: Record<string, { type: string; description?: string }>;
  defaults: { registries: string[]; domains: string[] };
  render: { symbols: Record<string, string>; legend: string; missing: string };
}

/** The nscout CLI's resolved config, read once via --print-config. */
let cliConfig: Promise<CliConfig> | null = null;
function getCliConfig(): Promise<CliConfig> {
  cliConfig ??= runNscout(["--print-config"])
    .then((out) => JSON.parse(out) as CliConfig)
    .catch((err) => {
      cliConfig = null;
      throw err;
    });
  return cliConfig;
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === "string");
}

const app = new Hono();

/** Registries, defaults and display symbols from the nscout config. */
app.get(`${UI_CONFIG.apiPrefix}/config`, async (c) => {
  try {
    const cfg = await getCliConfig();
    return c.json({
      registries: Object.entries(cfg.registries).map(([name, def]) => ({
        name,
        type: def.type,
        description: def.description ?? "",
      })),
      defaults: cfg.defaults,
      listDelimiter: cfg.listDelimiter,
      symbols: cfg.render.symbols,
      legend: cfg.render.legend,
      missing: cfg.render.missing,
    });
  } catch (err) {
    return c.json({ error: errorText(err) }, 500);
  }
});

app.post(`${UI_CONFIG.apiPrefix}/check`, async (c) => {
  const { names, registries, domains } = await c.req.json<Record<string, unknown>>();
  if (!isStringArray(names) || !isStringArray(registries) || !isStringArray(domains)) {
    return c.json({ error: UI_CONFIG.messages.invalidBody }, 400);
  }

  try {
    const { listDelimiter } = await getCliConfig();
    // Options first, then "--" so that names are never parsed as CLI options.
    const args = [
      "--json",
      "--no-color",
      "--registries",
      registries.join(listDelimiter),
      "--domains",
      domains.join(listDelimiter),
      "--",
      ...names,
    ];
    return c.json(JSON.parse(await runNscout(args)));
  } catch (err) {
    return c.json({ error: errorText(err) }, 500);
  }
});

app.use("/*", serveStatic({ root: UI_CONFIG.staticDir }));

serve({ fetch: app.fetch, hostname: UI_CONFIG.host, port: UI_CONFIG.port }, () => {
  const url = `http://${UI_CONFIG.host}:${UI_CONFIG.port}`;
  process.stdout.write(`${format(UI_CONFIG.messages.running, { url })}\n`);
});
