/**
 * Phase lighting geometry for the planets.
 *
 * WASM-free on purpose (see `satellites-config.ts`): the distances come from
 * the angular diameters the engine already hands the renderer, so this needs
 * nothing from the engine and can be unit-tested in the geometry job.
 */

import type * as THREE from "three";

/**
 * Mean radius in km of each body, in body-buffer order (Sun, Moon, Mercury,
 * Venus, Mars, Jupiter, Saturn, Uranus, Neptune). Must match the radii in
 * `crates/sky_engine_core/src/planets.rs`, which the engine turns into the
 * angular diameters read back here.
 */
export const BODY_RADII_KM = [
  696340, 1737.4, 2439.7, 6051.8, 3389.5, 69911, 58232, 25362, 24622,
];

/**
 * Distance in km of a body of radius `radiusKm` whose disk spans
 * `angularDiameterRad`: the inverse of the engine's `2 * atan(radius / distance)`.
 */
export function distanceFromAngularDiameter(
  radiusKm: number,
  angularDiameterRad: number
): number {
  return radiusKm / Math.tan(angularDiameterRad / 2);
}

/**
 * Write into `out` the unit direction of sunlight arriving at a body: from the
 * body towards the Sun.
 *
 * The renderer draws the Sun and the planets on one sky sphere, so
 * `sunPos - bodyPos` there is not that direction: it would light Venus as
 * half full at inferior conjunction and never show a crescent. Each direction
 * has to be scaled by the body's real distance first. Only the ratio of the two
 * distances matters, so any common unit will do.
 *
 * @param out - Destination vector (written in place and returned)
 * @param sunPos - Sun's position on the sky sphere
 * @param sunDistance - Observer-to-Sun distance
 * @param bodyPos - Body's position on the same sky sphere
 * @param bodyDistance - Observer-to-body distance, in the same unit
 */
export function sunDirectionFromBodyInto(
  out: THREE.Vector3,
  sunPos: THREE.Vector3,
  sunDistance: number,
  bodyPos: THREE.Vector3,
  bodyDistance: number
): THREE.Vector3 {
  return out
    .copy(sunPos)
    .multiplyScalar(sunDistance / bodyDistance)
    .sub(bodyPos)
    .normalize();
}
