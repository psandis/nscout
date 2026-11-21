import { format } from "../config/format.js";
import { CONFIG } from "../config/load.js";
import type { Style } from "../types.js";
import { anthropicAdapter } from "./providers/anthropic.js";
import { openaiAdapter } from "./providers/openai.js";
import { stubAdapter } from "./providers/stub.js";
import { register, resolve } from "./registry.js";

register(openaiAdapter);
register(anthropicAdapter);
register(stubAdapter);

export function buildPrompt(description: string, style: Style, limit: number): string {
  const instruction = CONFIG.ai.styles[style];
  if (instruction === undefined) {
    throw new Error(
      format(CONFIG.messages.cli.unknownStyle, {
        style,
        styles: Object.keys(CONFIG.ai.styles).join(CONFIG.messages.listSeparator),
      }),
    );
  }
  return CONFIG.ai.prompt
    .map((line) => format(line, { limit, description, style: instruction }))
    .join("\n");
}

export async function suggest(description: string, style: Style, limit: number): Promise<string[]> {
  const prompt = buildPrompt(description, style, limit);
  const adapter = resolve(CONFIG.ai.provider);
  if (adapter.name === "stub") {
    const keys = Object.values(CONFIG.ai.providers)
      .map((p) => p.apiKeyEnv)
      .join(CONFIG.messages.ai.keySeparator);
    process.stderr.write(`${format(CONFIG.messages.ai.noProvider, { keys })}\n`);
  }
  return adapter.complete(prompt, limit);
}
