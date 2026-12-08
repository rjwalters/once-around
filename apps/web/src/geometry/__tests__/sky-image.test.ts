/**
 * skyImageQuaternion pins a flat image to the sky with a plate-solved
 * position angle. Check the result with real sky geometry: step from the image
 * center along the rotated local axes, convert back to RA/Dec, and measure the
 * position angle with the standard spherical formula.
 */
import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import { positionToRaDec, raDecToDirection, skyImageQuaternion } from "../coordinates";

const DEG = Math.PI / 180;

/** Position angle (degrees, north through east, 0–360) of point 2 seen from point 1. */
function positionAngle(ra1: number, dec1: number, ra2: number, dec2: number): number {
  const dRa = (ra2 - ra1) * DEG;
  const y = Math.sin(dRa) * Math.cos(dec2 * DEG);
  const x = Math.cos(dec1 * DEG) * Math.sin(dec2 * DEG) - Math.sin(dec1 * DEG) * Math.cos(dec2 * DEG) * Math.cos(dRa);
  return ((Math.atan2(y, x) / DEG) % 360 + 360) % 360;
}

/** PA of a small step along the quad's local `axis`, from its center at (ra, dec). */
function paOfLocalAxis(ra: number, dec: number, pa: number, axis: Vector3): number {
  const q = skyImageQuaternion(ra, dec, pa);
  const center = raDecToDirection(ra, dec);
  const step = center.clone().addScaledVector(axis.clone().applyQuaternion(q), 1e-4);
  const p = positionToRaDec(step);
  return positionAngle(ra, dec, p.ra, p.dec);
}

function angleDiff(a: number, b: number): number {
  return Math.abs((((a - b) % 360) + 540) % 360 - 180);
}

const CASES: Array<[number, number, number]> = [
  [0, 0, 0],
  [50.668, -37.2115, 303.0], // Fornax A (Roman)
  [83.8543, -5.4164, 29.86], // Orion (Roman)
  [159.4023, -58.6669, 79.79], // Carina (Roman)
  [266.42, -29.0, 145],
  [10, 75, 200],
];

describe("skyImageQuaternion", () => {
  it.each(CASES)("puts image-up at the requested PA (ra=%f dec=%f pa=%f)", (ra, dec, pa) => {
    expect(angleDiff(paOfLocalAxis(ra, dec, pa, new Vector3(0, 1, 0)), pa)).toBeLessThan(0.01);
  });

  it.each(CASES)("is not mirrored: image-left is 90° east of up (ra=%f dec=%f pa=%f)", (ra, dec, pa) => {
    expect(angleDiff(paOfLocalAxis(ra, dec, pa, new Vector3(-1, 0, 0)), pa + 90)).toBeLessThan(0.01);
  });

  it.each(CASES)("faces the observer at the origin (ra=%f dec=%f pa=%f)", (ra, dec, pa) => {
    const normal = new Vector3(0, 0, 1).applyQuaternion(skyImageQuaternion(ra, dec, pa));
    expect(normal.dot(raDecToDirection(ra, dec))).toBeCloseTo(-1, 6);
  });
});
