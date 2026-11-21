import { describe, expect, it } from "vitest";
import { format } from "../../src/config/format.js";

describe("format", () => {
  it("fills placeholders", () => {
    expect(format("{a} and {b}", { a: 1, b: "two" })).toBe("1 and two");
  });

  it("leaves unknown placeholders as they are", () => {
    expect(format("{a} {missing}", { a: "x" })).toBe("x {missing}");
  });
});
