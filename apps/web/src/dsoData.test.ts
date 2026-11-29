import { describe, it, expect } from "vitest";
import { getVisibleDSOs } from "./dsoData";

const ids = (magLimit: number) => getVisibleDSOs(magLimit).map((d) => d.id);

describe("getVisibleDSOs", () => {
  it("shows the naked-eye showpieces at the default limit, not telescopic ones", () => {
    const visible = ids(6.5);
    for (const id of ["M31", "M42", "M45", "LMC", "SMC", "Mel25"]) {
      expect(visible).toContain(id);
    }
    for (const id of ["M57", "M27", "M82"]) {
      expect(visible).not.toContain(id);
    }
  });

  it("reveals fainter objects as the limit rises", () => {
    expect(ids(3)).toContain("M45");
    expect(ids(3)).not.toContain("M42");
    expect(ids(9)).toContain("M57");
    expect(ids(9).length).toBeGreaterThan(ids(6.5).length);
  });

  it("keeps the dark-nebula rule", () => {
    expect(ids(4)).not.toContain("Coalsack");
    expect(ids(4.5)).toContain("Coalsack");
  });
});
