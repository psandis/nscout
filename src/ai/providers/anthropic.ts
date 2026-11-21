import type AnthropicSdk from "@anthropic-ai/sdk";
import { CONFIG } from "../../config/load.js";
import { parseNames } from "../parse.js";
import type { ProviderAdapter } from "../types.js";

const settings = CONFIG.ai.providers.anthropic;
const apiKey = () => (settings ? (process.env[settings.apiKeyEnv] ?? "") : "");

export const anthropicAdapter: ProviderAdapter = {
  name: "anthropic",
  isAvailable: () => Boolean(apiKey()),
  async complete(prompt, limit) {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const client = new Anthropic({ apiKey: apiKey() });
    const res = await client.messages.create({
      model: settings.model,
      max_tokens: CONFIG.ai.maxTokens,
      output_config: { effort: settings.effort as AnthropicSdk.OutputConfig["effort"] },
      messages: [{ role: "user", content: prompt }],
    });
    const text = res.content.find((b) => b.type === "text")?.text ?? "";
    return parseNames(text, limit, CONFIG.ai.listMarkerPattern);
  },
};
