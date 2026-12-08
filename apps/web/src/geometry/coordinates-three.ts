/**
 * Three.js-dependent coordinate helpers.
 *
 * These functions return / operate on Three.js math types (Vector3, Quaternion,
 * Matrix4) and are therefore split out from the pure-math `coordinates.ts`. This
 * separation keeps `coordinates.ts` free of any `three` import so that
 * dependency-light entry points (e.g. the standalone /test AR diagnostics page)
 * can import the pure horizontal/equatorial conversions without pulling the
 * ~480 kB Three.js bundle into their chunk.
 *
 * `coordinates.ts` re-exports everything here, so existing
 * `import { raDecToDirection } from "./coordinates"` call sites are unaffected.
 */

import { Matrix4, Quaternion, Vector3 } from "three";

/**
 * Convert RA/Dec (degrees) to a unit direction vector in Three.js coordinates.
 *
 * Coordinate convention:
 *   -X → RA=0°, Dec=0°  |  Y → North celestial pole  |  +Z → RA=90°, Dec=0°
 */
export function raDecToDirection(raDeg: number, decDeg: number): Vector3 {
  const raRad = (raDeg * Math.PI) / 180;
  const decRad = (decDeg * Math.PI) / 180;
  const cosDec = Math.cos(decRad);
  return new Vector3(
    -cosDec * Math.cos(raRad),
    Math.sin(decRad),
    cosDec * Math.sin(raRad)
  );
}

/**
 * Convert RA/Dec (degrees) to a 3D position on a sky sphere of the given radius.
 * Same coordinate convention as raDecToDirection.
 */
export function raDecToPosition(ra: number, dec: number, radius: number): Vector3 {
  const raRad = (ra * Math.PI) / 180;
  const decRad = (dec * Math.PI) / 180;
  return new Vector3(
    -radius * Math.cos(decRad) * Math.cos(raRad),
    radius * Math.sin(decRad),
    radius * Math.cos(decRad) * Math.sin(raRad)
  );
}

/**
 * Create a quaternion that orients the camera to look at the given RA/Dec,
 * with "up" aligned toward the celestial north pole.
 * Prevents roll accumulation during navigation.
 */
export function raDecToQuaternion(ra: number, dec: number): Quaternion {
  const raRad = (ra * Math.PI) / 180;
  const decRad = (dec * Math.PI) / 180;

  const cosDec = Math.cos(decRad);
  const viewDir = new Vector3(
    -cosDec * Math.cos(raRad),
    Math.sin(decRad),
    cosDec * Math.sin(raRad)
  );

  const northPole = new Vector3(0, 1, 0);
  const up = northPole
    .clone()
    .sub(viewDir.clone().multiplyScalar(northPole.dot(viewDir)))
    .normalize();

  // At poles, use RA=0 direction as reference for "up"
  if (up.lengthSq() < 0.001) {
    const ra0Dir = new Vector3(-1, 0, 0);
    up.copy(
      ra0Dir.sub(viewDir.clone().multiplyScalar(ra0Dir.dot(viewDir))).normalize()
    );
  }

  const right = new Vector3().crossVectors(viewDir, up).normalize();

  // Camera looks along -Z in its local space:
  //   right = local +X, up = local +Y, -viewDir = local +Z
  const m = new Matrix4();
  m.makeBasis(right, up, viewDir.clone().negate());

  const quat = new Quaternion();
  quat.setFromRotationMatrix(m);
  return quat;
}

/**
 * Orientation for a flat image pinned to the sky at (ra, dec).
 *
 * Returns a quaternion that rotates a Three.js plane (image up = local +Y,
 * image right = local +X) so that, seen from the origin (the observer at the
 * center of the celestial sphere), the image's "up" points at position angle
 * `positionAngleDeg` — measured from celestial north through east, the
 * astronomical convention — and the image is not mirrored (east is 90°
 * counter-clockwise from up, i.e. on the left for a north-up image).
 *
 * `positionAngleDeg` is the plate-solved PA of the image's up direction.
 */
export function skyImageQuaternion(raDeg: number, decDeg: number, positionAngleDeg: number): Quaternion {
  const raRad = (raDeg * Math.PI) / 180;
  const decRad = (decDeg * Math.PI) / 180;
  const sinRa = Math.sin(raRad), cosRa = Math.cos(raRad);
  const sinDec = Math.sin(decRad), cosDec = Math.cos(decRad);

  // Local tangent basis (unit vectors): d/dDec and d/dRA of raDecToDirection.
  const north = new Vector3(sinDec * cosRa, cosDec, -sinDec * sinRa);
  const east = new Vector3(sinRa, 0, cosRa);

  const pa = (positionAngleDeg * Math.PI) / 180;
  const cosPa = Math.cos(pa), sinPa = Math.sin(pa);
  // Image up at PA; image right is 90° clockwise from up as seen from inside
  // the sphere, i.e. toward PA - 90° (west for a north-up image).
  const up = north.clone().multiplyScalar(cosPa).addScaledVector(east, sinPa);
  const right = north.clone().multiplyScalar(sinPa).addScaledVector(east, -cosPa);
  // right × up points back toward the observer, so the plane's front face is visible.
  const normal = new Vector3().crossVectors(right, up);

  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(right, up, normal));
}
