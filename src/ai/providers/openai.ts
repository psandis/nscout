import { CONFIG } from "../../config/load.js";
import { parseNames } from "../parse.js";
import type { ProviderAdapter } from "../types.js";

type ReasoningEffort = NonNullable<
  NonNullable<import("openai").default.Responses.ResponseCreateParams["reasoning"]>["effort"]
>;

const settings = CONFIG.ai.providers.openai;
const apiKey = () => (settings ? (process.env[settings.apiKeyEnv] ?? "") : "");

export const openaiAdapter: ProviderAdapter = {
  name: "openai",
  isAvailable: () => Boolean(apiKey()),
  async complete(prompt, limit) {
    const { default: OpenAI } = await import("openai");
    const client = new OpenAI({ apiKey: apiKey() });
    const res = await client.responses.create({
      model: settings.model,
      input: prompt,
      max_output_tokens: CONFIG.ai.maxTokens,
      reasoning: { effort: settings.effort as ReasoningEffort },
    });
    return parseNames(res.output_text, limit, CONFIG.ai.listMarkerPattern);
  },
};
