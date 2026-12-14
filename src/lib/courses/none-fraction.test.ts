import { describe, expect, it } from "vitest";

import { computeNoneFraction } from "./none-fraction";

describe("computeNoneFraction", () => {
  it("flags empty sets", () => {
    const summary = computeNoneFraction([]);
    expect(summary.status).toBe("empty");
    expect(summary.warning).toMatch(/at least one/i);
  });

  it("flags low-NONE sets", () => {
    const summary = computeNoneFraction(["FAB", "OUT", "BIAS", "POP"]);
    expect(summary.status).toBe("low");
    expect(summary.fractionBp).toBe(0);
  });

  it("accepts the 25–30% band", () => {
    const summary = computeNoneFraction(["FAB", "OUT", "BIAS", "NONE"]);
    expect(summary.status).toBe("ok");
    expect(summary.fractionBp).toBe(2500);
    expect(summary.warning).toBeNull();
  });

  it("flags high-NONE sets", () => {
    const errorTypes = ["NONE", "NONE", "FAB"];
    const summary = computeNoneFraction(errorTypes);
    expect(summary.status).toBe("high");
    expect(summary.fractionBp).toBe(6667);
  });
});
