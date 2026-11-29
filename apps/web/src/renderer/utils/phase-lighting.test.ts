import { describe, it, expect } from "vitest";
import * as THREE from "three";
import {
  BODY_RADII_KM,
  distanceFromAngularDiameter,
  sunDirectionFromBodyInto,
} from "./phase-lighting";

const AU_KM = 149_597_870.7;
const SKY_RADIUS = 100;
const SUN = 0;
const VENUS = 3;
const JUPITER = 5;

/**
 * What the renderer is given for a body at heliocentric position `helio` (AU,
 * observer at `earth`): a point on the sky sphere plus an angular diameter
 * computed the way the engine does it.
 */
function observe(bodyIdx: number, helio: THREE.Vector3, earth: THREE.Vector3) {
  const toBody = helio.clone().sub(earth);
  const distanceKm = toBody.length() * AU_KM;
  return {
    pos: toBody.clone().normalize().multiplyScalar(SKY_RADIUS),
    angularDiameter: 2 * Math.atan(BODY_RADII_KM[bodyIdx] / distanceKm),
    distanceKm,
  };
}

/**
 * Illuminated fraction of the disk the renderer would draw: the shader lights
 * the hemisphere facing `sunDirection`, and the observer looks along `-pos`.
 */
function illuminatedFraction(bodyIdx: number, helio: THREE.Vector3, earth: THREE.Vector3): number {
  const sun = observe(SUN, new THREE.Vector3(0, 0, 0), earth);
  const body = observe(bodyIdx, helio, earth);
  const sunDir = sunDirectionFromBodyInto(
    new THREE.Vector3(),
    sun.pos,
    distanceFromAngularDiameter(BODY_RADII_KM[SUN], sun.angularDiameter),
    body.pos,
    distanceFromAngularDiameter(BODY_RADII_KM[bodyIdx], body.angularDiameter)
  );
  const toObserver = body.pos.clone().normalize().negate();
  return (1 + sunDir.dot(toObserver)) / 2;
}

/** The illuminated fraction the pre-fix code produced (both on one sphere). */
function flawedFraction(bodyIdx: number, helio: THREE.Vector3, earth: THREE.Vector3): number {
  const sun = observe(SUN, new THREE.Vector3(0, 0, 0), earth);
  const body = observe(bodyIdx, helio, earth);
  const sunDir = new THREE.Vector3().subVectors(sun.pos, body.pos).normalize();
  return (1 + sunDir.dot(body.pos.clone().normalize().negate())) / 2;
}

describe("distanceFromAngularDiameter", () => {
  it("inverts the engine's angular diameter", () => {
    for (const [idx, distanceKm] of [[SUN, AU_KM], [VENUS, 0.28 * AU_KM], [JUPITER, 5.2 * AU_KM]]) {
      const angDiam = 2 * Math.atan(BODY_RADII_KM[idx] / distanceKm);
      expect(distanceFromAngularDiameter(BODY_RADII_KM[idx], angDiam)).toBeCloseTo(distanceKm, 3);
    }
  });

  it("is still accurate through the f32 buffer the renderer reads", () => {
    const distanceKm = 0.7 * AU_KM;
    const angDiam = Math.fround(2 * Math.atan(BODY_RADII_KM[VENUS] / distanceKm));
    const recovered = distanceFromAngularDiameter(BODY_RADII_KM[VENUS], angDiam);
    expect(Math.abs(recovered / distanceKm - 1)).toBeLessThan(1e-6);
  });
});

describe("planet phase lighting", () => {
  const earth = new THREE.Vector3(1, 0, 0);
  const VENUS_ORBIT_AU = 0.723;

  /** Venus on its orbit, `angleDeg` round from the Earth-Sun line. */
  const venusAt = (angleDeg: number) => {
    const a = (angleDeg * Math.PI) / 180;
    return new THREE.Vector3(Math.cos(a), Math.sin(a), 0).multiplyScalar(VENUS_ORBIT_AU);
  };

  it("shows Venus half lit at greatest elongation", () => {
    // Greatest elongation: the Sun-Venus-Earth angle is a right angle.
    const angle = (Math.acos(VENUS_ORBIT_AU) * 180) / Math.PI;
    expect(illuminatedFraction(VENUS, venusAt(angle), earth)).toBeCloseTo(0.5, 6);
  });

  it("shows a thin crescent near inferior conjunction", () => {
    const k = illuminatedFraction(VENUS, venusAt(5), earth);
    expect(k).toBeGreaterThan(0);
    expect(k).toBeLessThan(0.03);
    // The old lighting drew this as a half-lit disk.
    expect(flawedFraction(VENUS, venusAt(5), earth)).toBeGreaterThan(0.4);
  });

  it("shows a nearly full disk near superior conjunction", () => {
    expect(illuminatedFraction(VENUS, venusAt(175), earth)).toBeGreaterThan(0.99);
    // The old lighting drew this as a half-lit disk too.
    expect(flawedFraction(VENUS, venusAt(175), earth)).toBeLessThan(0.6);
  });

  it("matches the textbook phase formula all the way round the orbit", () => {
    for (let angle = 3; angle < 180; angle += 7) {
      const venus = venusAt(angle);
      // k = (1 + cos i) / 2, with i the Sun-planet-Earth angle.
      const toSun = venus.clone().negate().normalize();
      const toEarth = earth.clone().sub(venus).normalize();
      const expected = (1 + toSun.dot(toEarth)) / 2;
      expect(illuminatedFraction(VENUS, venus, earth)).toBeCloseTo(expected, 6);
    }
  });

  it("keeps an outer planet almost full even at quadrature", () => {
    // Jupiter 90 degrees from the Sun in the sky: phase angle is only ~11 degrees.
    const jupiter = new THREE.Vector3(1, 5.1, 0);
    expect(illuminatedFraction(JUPITER, jupiter, earth)).toBeGreaterThan(0.99);
    // The old lighting put the terminator well onto the disk.
    expect(flawedFraction(JUPITER, jupiter, earth)).toBeLessThan(0.9);
  });

  it("writes into the vector it is given", () => {
    const out = new THREE.Vector3();
    const result = sunDirectionFromBodyInto(
      out,
      new THREE.Vector3(SKY_RADIUS, 0, 0),
      1,
      new THREE.Vector3(0, SKY_RADIUS, 0),
      0.5
    );
    expect(result).toBe(out);
    expect(out.length()).toBeCloseTo(1, 12);
  });
});
