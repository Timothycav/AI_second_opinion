import { describe, expect, it } from "vitest";

import {
  taxonomyCheck,
  taxonomyDefinition,
  taxonomyDisplay,
  taxonomyLabel,
} from "./labels";

describe("taxonomy labels", () => {
  it("returns the full name for every known code", () => {
    expect(taxonomyLabel("ANCH")).toBe("Anchoring");
    expect(taxonomyLabel("FAB")).toBe("Fabrication");
    expect(taxonomyLabel("OUT")).toBe("Outdated knowledge");
    expect(taxonomyLabel("BIAS")).toBe("Demographic bias");
    expect(taxonomyLabel("POP")).toBe("Population mismatch");
    expect(taxonomyLabel("MISS")).toBe("Missing data");
    expect(taxonomyLabel("NONE")).toBe("No error (control)");
  });

  it("returns name + code for display", () => {
    expect(taxonomyDisplay("ANCH")).toBe("Anchoring (ANCH)");
    expect(taxonomyDisplay("NONE")).toBe("No error (control) (NONE)");
  });

  it("returns definition and check line for known codes", () => {
    expect(taxonomyDefinition("FAB")).toMatch(/fact, dose, guideline/);
    expect(taxonomyCheck("ANCH")).toMatch(/don't fit/);
  });

  it("falls back to the raw code when the input is unknown", () => {
    expect(taxonomyLabel("UNKNOWN")).toBe("UNKNOWN");
    expect(taxonomyDisplay("XYZ")).toBe("XYZ");
    expect(taxonomyDefinition("XYZ")).toBe("");
    expect(taxonomyCheck("XYZ")).toBe("");
  });
});
