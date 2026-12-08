/**
 * Sky effects (clouds + ice-crystal halos): shared constants and pure helpers.
 *
 * WASM-free on purpose so unit tests can import it (see CLAUDE.md).
 * The physics of the halos lives in `crates/sky_engine_core/src/halos.rs`.
 */

/** Halo map grid: relative azimuth [-180°, 180°) x altitude [ALT_MIN, ALT_MAX]. */
export const HALO_GRID_WIDTH = 720;
export const HALO_GRID_HEIGHT = 200;
export const HALO_ALT_MIN_DEG = -10;
export const HALO_ALT_MAX_DEG = 90;
/** Must match `HALO_ENCODE_MAX` in crates/sky_engine/src/lib.rs. */
export const HALO_ENCODE_MAX = 1000;

/** Re-trace the halo map once the source has moved this far in altitude. */
export const HALO_RETRACE_ALT_DEG = 0.5;

/** Ray budget: first batch is quick (noisy), refinement continues to the total. */
export const HALO_FIRST_BATCH_RAYS = 150_000;
export const HALO_BATCH_RAYS = 400_000;
export const HALO_TOTAL_RAYS = 4_000_000;

export type CrystalPreset = "mixed" | "plates" | "columns" | "random";

export interface CrystalMix {
  random: number;
  plates: number;
  columns: number;
  plateTiltDeg: number;
  columnTiltDeg: number;
}

/**
 * Crystal populations offered in the UI. "Plates" is the classic moon-dog
 * cloud; "columns" gives tangent arcs; "random" gives a plain 22°/46° halo.
 */
export const CRYSTAL_PRESETS: Record<CrystalPreset, CrystalMix> = {
  mixed: { random: 0.55, plates: 0.3, columns: 0.15, plateTiltDeg: 1.5, columnTiltDeg: 1.5 },
  plates: { random: 0.25, plates: 0.75, columns: 0, plateTiltDeg: 1.0, columnTiltDeg: 1.0 },
  columns: { random: 0.3, plates: 0, columns: 0.7, plateTiltDeg: 1.0, columnTiltDeg: 1.0 },
  random: { random: 1, plates: 0, columns: 0, plateTiltDeg: 1.0, columnTiltDeg: 1.0 },
};

export function isCrystalPreset(v: unknown): v is CrystalPreset {
  return typeof v === "string" && v in CRYSTAL_PRESETS;
}

/** Slider (0–1) to vertical optical depth of the cirrostratus sheet. */
export function cloudOpticalDepth(amount: number): number {
  const a = Math.min(1, Math.max(0, amount));
  // Quadratic so the low end of the slider gives the thin veils that make
  // the best halos; the top end (τ≈3) is an overcast that hides most stars.
  return 3 * a * a;
}

/**
 * Brightness of the Moon relative to full, from its phase angle (degrees;
 * 0 = full). Allen's relation: V = -12.73 + 0.026|ψ| + 4e-9 ψ⁴.
 */
export function moonBrightnessRelative(phaseAngleDeg: number): number {
  const psi = Math.min(180, Math.abs(phaseAngleDeg));
  const dm = 0.026 * psi + 4e-9 * psi ** 4;
  return Math.pow(10, -0.4 * dm);
}

/** Moon phase angle (deg) from Sun–Moon elongation (deg), geocentric approx. */
export function moonPhaseAngleFromElongation(elongationDeg: number): number {
  return 180 - elongationDeg;
}

export interface HaloSource {
  /** "sun" in daylight/twilight, "moon" at night, or null if neither is up. */
  body: "sun" | "moon" | null;
  altDeg: number;
  azDeg: number;
  /** Display brightness of the halo source, 0–1 (full Moon = 1). */
  brightness: number;
}

/**
 * Pick the light source whose halos to draw: the Sun when it is up (or in
 * civil twilight, where it still drowns the Moon), otherwise the Moon.
 */
export function chooseHaloSource(
  sun: { altDeg: number; azDeg: number },
  moon: { altDeg: number; azDeg: number },
  sunMoonElongationDeg: number,
  out: HaloSource = { body: null, altDeg: 0, azDeg: 0, brightness: 0 },
): HaloSource {
  if (sun.altDeg > -1) {
    out.body = "sun";
    out.altDeg = sun.altDeg;
    out.azDeg = sun.azDeg;
    out.brightness = 1;
  } else if (moon.altDeg > -1 && sun.altDeg < -6) {
    out.body = "moon";
    out.altDeg = moon.altDeg;
    out.azDeg = moon.azDeg;
    out.brightness = moonBrightnessRelative(moonPhaseAngleFromElongation(sunMoonElongationDeg));
  } else {
    out.body = null;
    out.altDeg = 0;
    out.azDeg = 0;
    out.brightness = 0;
  }
  return out;
}

/**
 * Horizontal coordinates (deg) of a direction, given the observer's zenith,
 * north and east unit vectors in the same frame. Azimuth is N→E, 0–360.
 */
export function horizontalFromBasis(
  d: { x: number; y: number; z: number },
  zenith: { x: number; y: number; z: number },
  north: { x: number; y: number; z: number },
  east: { x: number; y: number; z: number },
  out: { altDeg: number; azDeg: number } = { altDeg: 0, azDeg: 0 },
): { altDeg: number; azDeg: number } {
  const len = Math.hypot(d.x, d.y, d.z) || 1;
  const u = (d.x * zenith.x + d.y * zenith.y + d.z * zenith.z) / len;
  const n = (d.x * north.x + d.y * north.y + d.z * north.z) / len;
  const e = (d.x * east.x + d.y * east.y + d.z * east.z) / len;
  const altDeg = (Math.asin(Math.max(-1, Math.min(1, u))) * 180) / Math.PI;
  let azDeg = (Math.atan2(e, n) * 180) / Math.PI;
  if (azDeg < 0) azDeg += 360;
  out.altDeg = altDeg;
  out.azDeg = azDeg;
  return out;
}
