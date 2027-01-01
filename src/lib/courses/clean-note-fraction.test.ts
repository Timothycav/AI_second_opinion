import { describe, expect, it } from "vitest";

import { computeCleanNoteFraction } from "./clean-note-fraction";

describe("computeCleanNoteFraction", () => {
  it("flags empty sets", () => {
    const summary = computeCleanNoteFraction([]);
    expect(summary.status).toBe("empty");
    expect(summary.warning).toMatch(/at least one/i);
  });

  it("flags 0% clean-note sets (low)", () => {
    const summary = computeCleanNoteFraction([false, false, false, false, false]);
    expect(summary.status).toBe("low");
    expect(summary.fractionBp).toBe(0);
    expect(summary.warning).not.toBeNull();
  });

  it("accepts ~20% clean-note (one of five)", () => {
    const summary = computeCleanNoteFraction([true, false, false, false, false]);
    expect(summary.status).toBe("ok");
    expect(summary.fractionBp).toBe(2000);
    expect(summary.warning).toBeNull();
  });

  it("accepts 10% clean-note (within tolerance)", () => {
    const summary = computeCleanNoteFraction([
      true, false, false, false, false, false, false, false, false, false,
    ]);
    expect(summary.status).toBe("ok");
    expect(summary.fractionBp).toBe(1000);
  });

  it("flags high clean-note sets", () => {
    const summary = computeCleanNoteFraction([true, true, true, false]);
    expect(summary.status).toBe("high");
    expect(summary.fractionBp).toBe(7500);
    expect(summary.warning).not.toBeNull();
  });
});
