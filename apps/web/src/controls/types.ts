/**
 * Camera Controls Types
 *
 * Interfaces and types for celestial camera controls.
 */

import * as THREE from "three";

/**
 * Camera state for persistence.
 */
export interface CameraState {
  quaternion: { x: number; y: number; z: number; w: number };
  fov: number;
}

/**
 * View mode type.
 * - geocentric: Observer at Earth's center, RA/Dec navigation, stars fixed
 * - topocentric: Observer on Earth's surface, Alt/Az navigation, horizon fixed
 * - hubble: Observer on Hubble Space Telescope (LEO), looking outward with Earth below
 * - jwst: Observer on James Webb Space Telescope (L2), ~1.5M km from Earth
 */
export type ViewMode = "geocentric" | "topocentric" | "hubble" | "jwst";

/**
 * Celestial camera controls - simple drag-to-rotate model.
 *
 * Dragging the mouse rotates the view proportionally to the drag distance.
 * Uses quaternion-based rotation to avoid pole singularities in geocentric mode.
 * In topocentric mode, navigation is in Alt/Az coordinates with horizon always level.
 */
export interface CelestialControls {
  update(): void;
  dispose(): void;
  /**
   * Whether a multi-frame camera animation is currently running: a quaternion
   * slerp fly-to, a topocentric alt/az fly-to, or a post-drag roll correction.
   * Used by the render scheduler to keep rendering while the camera moves.
   */
  isAnimating(): boolean;
  lookAtRaDec(ra: number, dec: number): void;
  /**
   * Animate to an RA/Dec. With `track`, Topocentric view keeps following that
   * sky position as time or location changes (until the next camera command
   * or manual move) instead of aiming at the alt/az it had when the move began.
   */
  animateToRaDec(ra: number, dec: number, durationMs?: number, track?: boolean): void;
  /**
   * Smoothly zoom to `fov` degrees (clamped to the allowed range). Runs
   * alongside animateToRaDec; any manual zoom or drag cancels it.
   */
  animateFov(fov: number, durationMs?: number): void;
  /** Stop following a target set by `animateToRaDec(..., track)`. */
  clearTrackedTarget(): void;
  getCameraState(): CameraState;
  /** Get the current field of view in degrees (avoids building a CameraState object). */
  getFov(): number;
  setCameraState(state: CameraState): void;
  getRaDec(): { ra: number; dec: number };
  setQuaternion(quaternion: THREE.Quaternion): void;
  setAltAz(altitudeDeg: number, azimuthDeg: number): void;
  /**
   * Set the full topocentric camera orientation (including roll) from a
   * device→ENU quaternion (X = east, Y = north, Z = up), as produced by
   * `deviceOrientationToQuaternion`. Forces topocentric mode. Alt/az readout
   * values are derived from the resulting pointing direction.
   */
  setARQuaternion(quaternion: THREE.Quaternion): void;
  setEnabled(enabled: boolean): void;
  /**
   * Enter/leave AR mode: the device steers, so dragging is frozen, but zoom
   * stays available within a handheld-usable FOV range. Entering resets a
   * deeper zoom to a wide default.
   */
  setARMode(active: boolean): void;
  // Topocentric mode methods
  setViewMode(mode: ViewMode): void;
  getViewMode(): ViewMode;
  setTopocentricParams(latitudeRad: number, lstRad: number, jd?: number): void;
  getAltAz(): { altitude: number; azimuth: number } | null;
  animateToAltAz(altitude: number, azimuth: number, durationMs?: number): void;
  onFovChange?: (fov: number) => void;
  onCameraChange?: () => void;
}
