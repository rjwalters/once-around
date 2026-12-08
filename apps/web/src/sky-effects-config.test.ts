import { describe, expect, it } from "vitest";
import {
  CRYSTAL_PRESETS,
  chooseHaloSource,
  cloudOpticalDepth,
  horizontalFromBasis,
  isCrystalPreset,
  moonBrightnessRelative,
} from "./sky-effects-config";

describe("sky-effects-config", () => {
  it("maps the cloud slider to optical depth monotonically from clear", () => {
    expect(cloudOpticalDepth(0)).toBe(0);
    expect(cloudOpticalDepth(-1)).toBe(0);
    expect(cloudOpticalDepth(0.5)).toBeLessThan(cloudOpticalDepth(0.6));
    expect(cloudOpticalDepth(2)).toBe(cloudOpticalDepth(1));
  });

  it("follows Allen's lunar phase law", () => {
    expect(moonBrightnessRelative(0)).toBe(1);
    // Quarter Moon (ψ = 90°) is ~2.2 mag fainter than full.
    expect(-2.5 * Math.log10(moonBrightnessRelative(90))).toBeCloseTo(2.6, 1);
  });

  it("prefers the Sun by day and the Moon only in a dark sky", () => {
    const up = { altDeg: 30, azDeg: 120 };
    const down = { altDeg: -20, azDeg: 0 };
    expect(chooseHaloSource(up, up, 90).body).toBe("sun");
    expect(chooseHaloSource(down, up, 180).body).toBe("moon");
    expect(chooseHaloSource(down, up, 180).brightness).toBeCloseTo(1);
    expect(chooseHaloSource({ altDeg: -3, azDeg: 0 }, up, 180).body).toBeNull();
    expect(chooseHaloSource(down, down, 180).body).toBeNull();
  });

  it("computes alt/az from an observer basis (azimuth N through E)", () => {
    const zenith = { x: 0, y: 0, z: 1 };
    const north = { x: 1, y: 0, z: 0 };
    const east = { x: 0, y: 1, z: 0 };
    const h = horizontalFromBasis({ x: 0, y: 1, z: 1 }, zenith, north, east);
    expect(h.altDeg).toBeCloseTo(45);
    expect(h.azDeg).toBeCloseTo(90);
    expect(horizontalFromBasis({ x: 0, y: -1, z: 0 }, zenith, north, east).azDeg).toBeCloseTo(270);
  });

  it("validates presets", () => {
    for (const k of Object.keys(CRYSTAL_PRESETS)) expect(isCrystalPreset(k)).toBe(true);
    expect(isCrystalPreset("hail")).toBe(false);
  });
});
