import { describe, expect, it } from "vitest";
import { parseAnalysis } from "./verdict";

describe("parseAnalysis", () => {
  it("clamps confidence to 0-100", () => {
    expect(parseAnalysis('{"verdict":"Fake","confidence":140}').confidence).toBe(100);
  });
  it("maps unknown verdicts to Suspicious", () => {
    expect(parseAnalysis('{"verdict":"maybe","confidence":40}').verdict).toBe("Suspicious");
  });
  it("reads Real verdict", () => {
    expect(parseAnalysis('```json\n{"verdict":"real","confidence":91}\n```').verdict).toBe("Real");
  });
});
