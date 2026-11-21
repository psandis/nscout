import { CONFIG } from "../../config/load.js";
import type { ProviderAdapter } from "../types.js";

/** Deterministic offline provider: words from the prompt plus suffixes from config. */
export const stubAdapter: ProviderAdapter = {
  name: "stub",
  isAvailable: () => true,
  async complete(prompt, limit) {
    const { suffixes, wordPattern, fallbackWord } = CONFIG.ai.stub;
    const words = prompt.match(new RegExp(wordPattern, "gi")) ?? [fallbackWord];
    const results: string[] = [];
    for (let i = 0; i < limit; i++) {
      const word = words[i % words.length].toLowerCase();
      const suffix = suffixes[i % suffixes.length];
      results.push(`${word}${suffix}`);
    }
    return results;
  },
};
