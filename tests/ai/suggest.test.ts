import { describe, expect, it } from "vitest";
import { parseNames } from "../../src/ai/parse.js";
import { buildPrompt } from "../../src/ai/suggest.js";
import { CONFIG } from "../../src/config/load.js";

describe("buildPrompt", () => {
  it("fills the template from config", () => {
    const prompt = buildPrompt("image tool", "short", 5);
    expect(prompt).toContain("Generate 5");
    expect(prompt).toContain('"image tool"');
    expect(prompt).toContain(CONFIG.ai.styles.short);
  });

  it("rejects unknown styles", () => {
    expect(() => buildPrompt("x", "nope", 1)).toThrow('Unknown style "nope"');
  });
});

describe("parseNames", () => {
  it("strips numbering and bullets and respects the limit", () => {
    expect(
      parseNames("1. alpha\n- beta\n* gamma\n\ndelta", 3, CONFIG.ai.listMarkerPattern),
    ).toEqual(["alpha", "beta", "gamma"]);
  });
});
