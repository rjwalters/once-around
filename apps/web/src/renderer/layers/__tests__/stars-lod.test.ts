import { describe, it, expect } from "vitest";
import {
  computeFovLodBucket,
  computeTargetStars,
  rebuildKeyEquals,
  syntheticStarVisibility,
  SYNTHETIC_STAR_HIDDEN_MAG,
  type StarRebuildKey,
} from "../stars-lod";
import {
  LOD_MAX_STARS_WIDE_FOV,
  LOD_MAX_STARS_MEDIUM_FOV,
  LOD_MAX_STARS_NARROW_FOV,
  STARS_CATALOG_CAPACITY,
} from "../../constants";

describe("computeFovLodBucket", () => {
  it("returns 0 for wide FOV (> 70)", () => {
    expect(computeFovLodBucket(120)).toBe(0);
    expect(computeFovLodBucket(70.1)).toBe(0);
  });

  it("returns 1 for medium FOV (40 < fov <= 70)", () => {
    expect(computeFovLodBucket(70)).toBe(1);
    expect(computeFovLodBucket(55)).toBe(1);
    expect(computeFovLodBucket(40.1)).toBe(1);
  });

  it("returns 2 for narrow FOV (<= 40)", () => {
    expect(computeFovLodBucket(40)).toBe(2);
    expect(computeFovLodBucket(10)).toBe(2);
    expect(computeFovLodBucket(1)).toBe(2);
  });

  it("changes bucket exactly at the 70 and 40 boundaries", () => {
    expect(computeFovLodBucket(70.0001)).not.toBe(computeFovLodBucket(70));
    expect(computeFovLodBucket(40.0001)).not.toBe(computeFovLodBucket(40));
  });
});

describe("computeTargetStars", () => {
  const wide = LOD_MAX_STARS_WIDE_FOV;
  const medium = LOD_MAX_STARS_MEDIUM_FOV;
  const narrow = LOD_MAX_STARS_NARROW_FOV;

  it("returns the wide cap for FOV > 70", () => {
    expect(computeTargetStars(90, wide, medium, narrow)).toBe(wide);
  });

  it("returns the narrow cap for FOV <= 40", () => {
    expect(computeTargetStars(40, wide, medium, narrow)).toBe(narrow);
    expect(computeTargetStars(20, wide, medium, narrow)).toBe(narrow);
  });

  it("interpolates linearly across the medium range", () => {
    // At fov=70, t=1 -> medium cap
    expect(computeTargetStars(70, wide, medium, narrow)).toBe(
      Math.floor(narrow + 1 * (medium - narrow))
    );
    // At fov=55, t=0.5 -> midpoint
    expect(computeTargetStars(55, wide, medium, narrow)).toBe(
      Math.floor(narrow + 0.5 * (medium - narrow))
    );
    // Just above 40, t~0 -> near narrow cap
    expect(computeTargetStars(40.0001, wide, medium, narrow)).toBe(
      Math.floor(narrow + ((40.0001 - 40) / 30) * (medium - narrow))
    );
  });

  it("is monotonically non-increasing as FOV widens (more stars when zoomed in)", () => {
    const narrowCount = computeTargetStars(30, wide, medium, narrow);
    const mediumCount = computeTargetStars(55, wide, medium, narrow);
    const wideCount = computeTargetStars(90, wide, medium, narrow);
    expect(narrowCount).toBeGreaterThanOrEqual(mediumCount);
    expect(mediumCount).toBeGreaterThanOrEqual(wideCount);
  });

  // INVARIANT: bucket-1 (medium FOV, 40 < fov <= 70) rebuild-skip losslessness.
  //
  // The FOV-bucket skip key (computeFovLodBucket) reuses the last rebuild's
  // geometry for any time/zoom-only change that stays within the same bucket.
  // For that reuse to be visually lossless, the *rendered* star set must be
  // constant across the entire bucket. In bucket 1, computeTargetStars
  // interpolates the target count from LOD_MAX_STARS_MEDIUM_FOV (at fov=70,
  // t=1 — the MINIMUM of the range) up to LOD_MAX_STARS_NARROW_FOV (near
  // fov=40). Losslessness holds only because this minimum target still exceeds
  // the visible catalog, so faintProbability saturates to 1.0 everywhere in the
  // bucket → all visible stars always render → the set is genuinely constant.
  //
  // fov=70 is the critical point: it yields the smallest target in bucket 1
  // (exactly LOD_MAX_STARS_MEDIUM_FOV). If that value ever drops below
  // STARS_CATALOG_CAPACITY (or the catalog grows past it), faintProbability
  // stops saturating, bucket 1 develops real within-bucket count variation, and
  // the skip logic would render a stale star set during smooth medium-FOV zoom
  // (stars appearing/disappearing late) — exactly the staleness bug the skip
  // mechanism exists to avoid.
  //
  // REMEDIATION if this guard ever fails: either raise LOD_MAX_STARS_MEDIUM_FOV
  // back above STARS_CATALOG_CAPACITY, OR add a coarse target-star-count band to
  // StarRebuildKey so bucket-1 interpolation crossings force a rebuild.
  it("keeps bucket-1 skips lossless: min medium-FOV target (fov=70) >= catalog capacity", () => {
    expect(
      computeTargetStars(
        70,
        LOD_MAX_STARS_WIDE_FOV,
        LOD_MAX_STARS_MEDIUM_FOV,
        LOD_MAX_STARS_NARROW_FOV
      )
    ).toBeGreaterThanOrEqual(STARS_CATALOG_CAPACITY);
  });
});

describe("rebuildKeyEquals", () => {
  const base: StarRebuildKey = {
    magLimit: 6.5,
    visibleCount: 9096,
    totalStars: 9110,
    fovBucket: 1,
    overrideVersion: 0,
  };

  it("is true for identical keys (time-only change -> skip rebuild)", () => {
    expect(rebuildKeyEquals(base, { ...base })).toBe(true);
  });

  it("detects a magnitude-limit change", () => {
    expect(rebuildKeyEquals(base, { ...base, magLimit: 5.0 })).toBe(false);
  });

  it("detects a visible-star count change", () => {
    expect(rebuildKeyEquals(base, { ...base, visibleCount: 5000 })).toBe(false);
  });

  it("detects catalog growth via total stars", () => {
    expect(rebuildKeyEquals(base, { ...base, totalStars: 9200 })).toBe(false);
  });

  it("detects an FOV bucket change (crossing an LOD boundary)", () => {
    expect(rebuildKeyEquals(base, { ...base, fovBucket: 2 })).toBe(false);
  });

  it("detects an override change (tour effects must force a rebuild)", () => {
    expect(rebuildKeyEquals(base, { ...base, overrideVersion: 1 })).toBe(false);
  });
});

describe("syntheticStarVisibility", () => {
  it("hides a synthetic star at the magnitude tours fade it from", () => {
    expect(syntheticStarVisibility(SYNTHETIC_STAR_HIDDEN_MAG)).toBe(0);
    expect(syntheticStarVisibility(SYNTHETIC_STAR_HIDDEN_MAG + 3)).toBe(0);
  });

  it("draws the supernova peaks at full strength", () => {
    for (const mag of [0, -2.5, -4, -6]) {
      expect(syntheticStarVisibility(mag)).toBe(1);
    }
  });

  it("grows steadily as the star brightens, so a fade-in has no pop", () => {
    let previous = 0;
    for (let mag = SYNTHETIC_STAR_HIDDEN_MAG - 0.5; mag >= 2; mag -= 0.5) {
      const v = syntheticStarVisibility(mag);
      expect(v).toBeGreaterThan(previous);
      expect(v - previous).toBeLessThan(0.06);
      previous = v;
    }
  });

  it("draws a star fading from naked-eye view dimmer than one at its peak", () => {
    expect(syntheticStarVisibility(6)).toBeLessThan(syntheticStarVisibility(2));
    expect(syntheticStarVisibility(6)).toBeGreaterThan(0);
  });
});
