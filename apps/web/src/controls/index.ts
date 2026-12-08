/**
 * Celestial Camera Controls
 *
 * Main module for camera controls supporting geocentric (RA/Dec),
 * topocentric (Alt/Az), Hubble, and JWST navigation modes.
 *
 * - Geocentric: Observer at Earth center, quaternion-based free navigation
 * - Topocentric: Observer on Earth surface, Alt/Az with horizon lock
 * - Hubble: Observer on Hubble Space Telescope (LEO), quaternion-based free navigation
 * - JWST: Observer on James Webb Space Telescope (L2), quaternion-based free navigation
 */

import { J2000, horizontalDirectionInto } from "../geometry/precession";

import * as THREE from "three";
import type { CameraState, ViewMode, CelestialControls } from "./types";
import { updateDebug } from "./debug";
import {
  raDecToQuaternion,
  equatorialToHorizontal,
  horizontalToEquatorial,
} from "./coordinates";
import { easeInOutCubic, easeInOutQuad } from "./animation";
import { isKeyOwnedByControl } from "../keyboard-handler";

// Re-export types for convenience
export type { CameraState, ViewMode, CelestialControls } from "./types";

export function createCelestialControls(
  camera: THREE.PerspectiveCamera,
  domElement: HTMLElement
): CelestialControls {
  // View orientation stored as a quaternion
  const viewQuaternion = new THREE.Quaternion();

  // Drag state
  let isDragging = false;
  let lastX = 0;
  let lastY = 0;
  let dragStartX = 0;
  let dragStartY = 0;

  // FOV zoom settings
  // Keep in sync with URL_MIN_FOV / URL_MAX_FOV in url-state.ts (share links).
  const minFov = 0.001; // Allow deep zoom for resolving Pluto and other small bodies
  const maxFov = 100;
  const zoomSpeed = 0.15; // Multiplicative zoom: each wheel tick changes FOV by 15%
  // AR mode is handheld: below ~20° the sensor jitter and hand tremor swamp the
  // view, so pinch-zoom is bounded there and a deeper zoom is reset on entry.
  const arMinFov = 20;
  const arDefaultFov = 60;
  let arMode = false;

  // Animation state
  let isAnimating = false;
  // FOV zoom animation (animateFov), independent of the pointing fly-to so the
  // two can run together when framing a target.
  let fovIsAnimating = false;
  let fovAnimStart = 0;
  let fovAnimFrom = 0;
  let fovAnimTo = 0;
  let fovAnimDuration = 0;
  let animStartTime = 0;
  let animDuration = 1000;
  let apiReady = false;
  let animStartQuaternion = new THREE.Quaternion();
  let animTargetQuaternion = new THREE.Quaternion();

  // View mode state
  let viewMode: ViewMode = "geocentric";

  // Topocentric mode state
  let topoLatitude = 0;
  let topoLST = 0;
  let topoJulianDate = J2000;
  let topoAzimuth = 0;
  let topoAltitude = (30 * Math.PI) / 180;
  const arQuaternion = new THREE.Quaternion();

  // Topocentric target tracking: an RA/Dec target the camera keeps following
  // as the sky turns (time or location changes). Used by tours, whose keyframes
  // aim at a sky position while they also change the time, so the alt/az worked
  // out when the move starts is stale by the time it ends.
  let hasTrackedTarget = false;
  let trackedRa = 0;
  let trackedDec = 0;
  let hasARQuaternion = false;

  // Geocentric mode state (RA/Dec in radians to prevent roll accumulation)

  // Input enabled state
  let inputEnabled = true;

  // Alt/Az animation state (topocentric)
  let altAzAnimStartAlt = 0;
  let altAzAnimStartAz = 0;
  let altAzAnimTargetAlt = 0;
  let altAzAnimTargetAz = 0;
  let altAzAnimDuration = 0;
  let altAzAnimStartTime = 0;
  let altAzIsAnimating = false;

  // Roll correction animation state
  let rollCorrectionStartQuat = new THREE.Quaternion();
  let rollCorrectionTargetQuat = new THREE.Quaternion();
  let rollCorrectionStartTime = 0;
  let rollCorrectionDuration = 600; // ms - slow drift
  let isCorrectingRoll = false;

  // ---------------------------------------------------------------------------
  // Helper functions
  // ---------------------------------------------------------------------------

  function pixelToAngle(pixels: number): number {
    const rect = domElement.getBoundingClientRect();
    const fovRad = (camera.fov * Math.PI) / 180;
    return (pixels / rect.height) * fovRad;
  }

  function getViewDirection(): THREE.Vector3 {
    // Camera looks along local -Z, which maps to viewDir via the quaternion
    // (based on raDecToQuaternion: makeBasis(right, up, -viewDir))
    return new THREE.Vector3(0, 0, -1).applyQuaternion(viewQuaternion);
  }

  function getCameraUp(): THREE.Vector3 {
    return new THREE.Vector3(0, 1, 0).applyQuaternion(viewQuaternion);
  }

  function getCameraRight(): THREE.Vector3 {
    // Camera's right is local +X, which maps to 'right' via the quaternion
    return new THREE.Vector3(1, 0, 0).applyQuaternion(viewQuaternion);
  }

  function getSphericalFromQuaternion(): { theta: number; phi: number } {
    const dir = getViewDirection();
    const phi = Math.acos(Math.max(-1, Math.min(1, dir.y)));
    const theta = Math.atan2(dir.z, dir.x);
    return {
      theta: ((theta % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI),
      phi,
    };
  }

  // ---------------------------------------------------------------------------
  // Camera update functions
  // ---------------------------------------------------------------------------

  function updateCameraDirection(): void {
    const dir = getViewDirection();
    const right = getCameraRight();
    const cameraUp = new THREE.Vector3().crossVectors(right, dir).normalize();
    camera.up.copy(cameraUp);
    camera.lookAt(dir.x * 100, dir.y * 100, dir.z * 100);

    const spherical = getSphericalFromQuaternion();
    updateDebug({
      theta: spherical.theta,
      phi: spherical.phi,
      fov: camera.fov,
    });

    if (apiReady) {
      controlsApi.onCameraChange?.();
    }
  }

  /**
   * Compute the local topocentric ENU basis in Three.js world space for the
   * current observer latitude and local sidereal time. Returns unit vectors:
   * - zenith: straight up (toward RA=LST, Dec=latitude)
   * - north:  horizontal, toward the north celestial-pole projection
   * - east:   horizontal, north × zenith
   * Shared by `updateTopocentricCamera` (alt/az pointing) and
   * `setARQuaternion` (full device orientation) so both use identical geometry.
   */
  function getTopocentricBasis(): {
    zenith: THREE.Vector3;
    north: THREE.Vector3;
    east: THREE.Vector3;
  } {
    const lstDeg = (topoLST * 180) / Math.PI;
    const latDeg = (topoLatitude * 180) / Math.PI;
    const zenith = new THREE.Vector3();
    const north = new THREE.Vector3();
    const east = new THREE.Vector3();
    horizontalDirectionInto(zenith, 90, 0, lstDeg, latDeg, topoJulianDate);
    horizontalDirectionInto(north, 0, 0, lstDeg, latDeg, topoJulianDate);
    horizontalDirectionInto(east, 0, 90, lstDeg, latDeg, topoJulianDate);

    return { zenith, north, east };
  }

  function updateTopocentricCamera(): void {
    const { zenith, north, east } = getTopocentricBasis();

    const cosAlt = Math.cos(topoAltitude);
    const sinAlt = Math.sin(topoAltitude);
    const cosAz = Math.cos(topoAzimuth);
    const sinAz = Math.sin(topoAzimuth);

    const viewDir = new THREE.Vector3()
      .addScaledVector(north, cosAlt * cosAz)
      .addScaledVector(east, cosAlt * sinAz)
      .addScaledVector(zenith, sinAlt)
      .normalize();

    camera.up.copy(zenith);
    camera.lookAt(viewDir.x * 100, viewDir.y * 100, viewDir.z * 100);

    updateDebug({ fov: camera.fov });

    if (apiReady) {
      controlsApi.onCameraChange?.();
    }
  }

  // ---------------------------------------------------------------------------
  // Rotation functions
  // ---------------------------------------------------------------------------

  function applyRotation(angleX: number, angleY: number): void {
    hasTrackedTarget = false;
    if (viewMode === "topocentric") {
      // Negate angleX so dragging right moves stars right (matches geocentric behavior)
      topoAzimuth = (topoAzimuth - angleX + 2 * Math.PI) % (2 * Math.PI);
      topoAltitude = Math.max(
        -Math.PI / 2,
        Math.min(Math.PI / 2, topoAltitude + angleY)
      );
      updateTopocentricCamera();
    } else {
      // Free quaternion rotation for natural "grab and drag" feel
      const up = getCameraUp();
      const yawQuat = new THREE.Quaternion();
      yawQuat.setFromAxisAngle(up, angleX);

      const right = getCameraRight();
      const pitchQuat = new THREE.Quaternion();
      pitchQuat.setFromAxisAngle(right, angleY);

      viewQuaternion.premultiply(yawQuat);
      viewQuaternion.premultiply(pitchQuat);

      updateCameraDirection();
    }
  }

  /**
   * Start animated roll correction to realign "up" toward celestial north.
   * Called after drag ends - animates slowly for a natural drift feel.
   */
  function correctRoll(): void {
    if (viewMode === "topocentric") return;

    const dir = getViewDirection();
    const northPole = new THREE.Vector3(0, 1, 0);

    // Project north pole onto plane perpendicular to view direction
    const targetUp = northPole
      .clone()
      .sub(dir.clone().multiplyScalar(northPole.dot(dir)))
      .normalize();

    // Handle looking directly at poles
    if (targetUp.lengthSq() < 0.001) return;

    const currentUp = getCameraUp();

    // Calculate roll angle between current up and target up
    const dotUp = Math.max(-1, Math.min(1, currentUp.dot(targetUp)));
    const rollAngle = Math.acos(dotUp);

    // Only correct if roll is significant (> 1 degree)
    if (rollAngle > 0.017) {
      // Determine roll direction
      const cross = new THREE.Vector3().crossVectors(currentUp, targetUp);
      const rollSign = cross.dot(dir) > 0 ? 1 : -1;

      // Compute target quaternion with roll corrected
      const rollQuat = new THREE.Quaternion();
      rollQuat.setFromAxisAngle(dir, rollSign * rollAngle);

      rollCorrectionStartQuat.copy(viewQuaternion);
      rollCorrectionTargetQuat.copy(viewQuaternion).premultiply(rollQuat);
      rollCorrectionStartTime = performance.now();
      isCorrectingRoll = true;
    }
  }

  function applyDragDelta(dx: number, dy: number): void {
    const angleX = pixelToAngle(dx);
    const angleY = pixelToAngle(dy);
    applyRotation(angleX, angleY);
  }

  /**
   * Cancel every in-flight camera animation. The topocentric fly-to runs on
   * altAzIsAnimating, so clearing isAnimating alone leaves it running.
   */
  function cancelAnimations(): void {
    isAnimating = false;
    fovIsAnimating = false;
    altAzIsAnimating = false;
    isCorrectingRoll = false;
  }

  // ---------------------------------------------------------------------------
  // Mouse handlers
  // ---------------------------------------------------------------------------

  function onMouseDown(event: MouseEvent): void {
    if (event.button !== 0 || !inputEnabled) return;
    isDragging = true;
    cancelAnimations(); // Stop any fly-to or roll correction when user starts dragging
    hasTrackedTarget = false;
    lastX = event.clientX;
    lastY = event.clientY;
    dragStartX = event.clientX;
    dragStartY = event.clientY;
    domElement.style.cursor = "grabbing";
  }

  function onMouseMove(event: MouseEvent): void {
    if (!isDragging) return;
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    applyDragDelta(dx, dy);

    const spherical = getSphericalFromQuaternion();
    updateDebug({
      theta: spherical.theta,
      phi: spherical.phi,
      startX: dragStartX,
      startY: dragStartY,
      dx: event.clientX - dragStartX,
      dy: event.clientY - dragStartY,
      fov: camera.fov,
    });

    lastX = event.clientX;
    lastY = event.clientY;
  }

  function onMouseUp(): void {
    if (isDragging) {
      correctRoll();
    }
    isDragging = false;
    domElement.style.cursor = "grab";
  }

  function onWheel(event: WheelEvent): void {
    if (!inputEnabled && !arMode) return;
    event.preventDefault();
    fovIsAnimating = false;
    // Use multiplicative zoom so each wheel tick changes FOV by a percentage
    // This prevents overshooting at small FOV values
    const zoomFactor = 1 + (event.deltaY > 0 ? zoomSpeed : -zoomSpeed);
    applyFov(camera.fov * zoomFactor);
  }

  /** Clamp and apply a new FOV, refreshing the camera for the active mode. */
  function applyFov(fov: number): void {
    const newFov = Math.max(arMode ? arMinFov : minFov, Math.min(maxFov, fov));
    if (newFov === camera.fov) return;
    camera.fov = newFov;
    camera.updateProjectionMatrix();
    if (arMode && hasARQuaternion) {
      setARQuaternion(arQuaternion);
    } else if (viewMode === "topocentric") {
      updateTopocentricCamera();
    } else {
      updateCameraDirection();
    }
    controlsApi.onFovChange?.(camera.fov);
  }

  // ---------------------------------------------------------------------------
  // Touch handlers
  // ---------------------------------------------------------------------------

  let initialPinchDistance = 0;
  let initialFov = 60;

  function getTouchDistance(touches: TouchList): number {
    if (touches.length < 2) return 0;
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function onTouchStart(event: TouchEvent): void {
    // AR mode freezes dragging (the device steers) but keeps pinch-zoom.
    if (!inputEnabled && !(arMode && event.touches.length === 2)) return;
    if (event.touches.length === 1) {
      isDragging = true;
      cancelAnimations(); // Stop any fly-to or roll correction when user starts dragging
      hasTrackedTarget = false;
      lastX = event.touches[0].clientX;
      lastY = event.touches[0].clientY;
      dragStartX = lastX;
      dragStartY = lastY;
    } else if (event.touches.length === 2) {
      isDragging = false;
      initialPinchDistance = getTouchDistance(event.touches);
      initialFov = camera.fov;
    }
  }

  function onTouchMove(event: TouchEvent): void {
    event.preventDefault();

    if (event.touches.length === 1 && isDragging) {
      const dx = event.touches[0].clientX - lastX;
      const dy = event.touches[0].clientY - lastY;
      applyDragDelta(dx, dy);
      lastX = event.touches[0].clientX;
      lastY = event.touches[0].clientY;
    } else if (event.touches.length === 2) {
      // A pinch that was never started (input frozen at touchstart) has no
      // baseline; without this guard scale is 0 and FOV slams to the minimum.
      if (!(inputEnabled || arMode) || initialPinchDistance <= 0) return;
      const currentDistance = getTouchDistance(event.touches);
      if (currentDistance <= 0) return;
      applyFov(initialFov * (initialPinchDistance / currentDistance));
    }
  }

  function onTouchEnd(event: TouchEvent): void {
    if (isDragging) {
      correctRoll();
    }
    isDragging = false;
    if (event.touches.length < 2) initialPinchDistance = 0;
  }

  // ---------------------------------------------------------------------------
  // Keyboard handlers
  // ---------------------------------------------------------------------------

  const ARROW_KEY_SPEED = 0.05;

  function onKeyDown(event: KeyboardEvent): void {
    if (!inputEnabled) return;
    // Leave the arrows to a focused form control (caret, slider, date segment)
    if (isKeyOwnedByControl(event.target, event.key)) return;
    let angleX = 0;
    let angleY = 0;

    switch (event.key) {
      case "ArrowLeft":
        angleX = ARROW_KEY_SPEED;
        break;
      case "ArrowRight":
        angleX = -ARROW_KEY_SPEED;
        break;
      case "ArrowUp":
        angleY = ARROW_KEY_SPEED;
        break;
      case "ArrowDown":
        angleY = -ARROW_KEY_SPEED;
        break;
      default:
        return;
    }

    event.preventDefault();
    isAnimating = false;
    altAzIsAnimating = false;
    applyRotation(angleX, angleY);
  }

  // ---------------------------------------------------------------------------
  // Event listener setup
  // ---------------------------------------------------------------------------

  domElement.addEventListener("mousedown", onMouseDown);
  domElement.addEventListener("mousemove", onMouseMove);
  domElement.addEventListener("mouseup", onMouseUp);
  domElement.addEventListener("mouseleave", onMouseUp);
  domElement.addEventListener("wheel", onWheel, { passive: false });
  domElement.addEventListener("touchstart", onTouchStart, { passive: false });
  domElement.addEventListener("touchmove", onTouchMove, { passive: false });
  domElement.addEventListener("touchend", onTouchEnd);
  window.addEventListener("keydown", onKeyDown);

  domElement.style.cursor = "grab";
  updateCameraDirection();

  // ---------------------------------------------------------------------------
  // Animation update loop
  // ---------------------------------------------------------------------------

  function update(): void {
    // FOV zoom animation. Interpolate in log space so a large zoom-in feels
    // even rather than racing through the wide end.
    if (fovIsAnimating) {
      const t = Math.min(1, (performance.now() - fovAnimStart) / fovAnimDuration);
      const eased = easeInOutCubic(t);
      applyFov(Math.exp(Math.log(fovAnimFrom) + (Math.log(fovAnimTo) - Math.log(fovAnimFrom)) * eased));
      if (t >= 1) fovIsAnimating = false;
    }

    // Handle Alt/Az animation
    if (altAzIsAnimating && viewMode === "topocentric") {
      const elapsed = performance.now() - altAzAnimStartTime;
      const t = Math.min(1, elapsed / altAzAnimDuration);
      const eased = easeInOutQuad(t);

      topoAltitude =
        altAzAnimStartAlt + (altAzAnimTargetAlt - altAzAnimStartAlt) * eased;
      topoAzimuth =
        altAzAnimStartAz + (altAzAnimTargetAz - altAzAnimStartAz) * eased;
      topoAzimuth = ((topoAzimuth % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);

      updateTopocentricCamera();

      if (t >= 1) {
        altAzIsAnimating = false;
        isAnimating = false;
      }
    }

    // Handle roll correction animation (slow drift to level)
    if (isCorrectingRoll && viewMode !== "topocentric") {
      const elapsed = performance.now() - rollCorrectionStartTime;
      const t = Math.min(1, elapsed / rollCorrectionDuration);
      const eased = easeInOutQuad(t);

      viewQuaternion.slerpQuaternions(
        rollCorrectionStartQuat,
        rollCorrectionTargetQuat,
        eased
      );

      updateCameraDirection();

      if (t >= 1) {
        isCorrectingRoll = false;
      }
    }

    // Handle quaternion slerp animation for geocentric/hubble/jwst modes
    if (!isAnimating || viewMode === "topocentric") return;

    const now = performance.now();
    const elapsed = now - animStartTime;
    const progress = Math.min(1, elapsed / animDuration);
    const eased = easeInOutCubic(progress);

    viewQuaternion.slerpQuaternions(
      animStartQuaternion,
      animTargetQuaternion,
      eased
    );

    updateCameraDirection();

    if (progress >= 1) {
      isAnimating = false;
    }
  }

  // ---------------------------------------------------------------------------
  // Public API methods
  // ---------------------------------------------------------------------------

  function lookAtRaDec(ra: number, dec: number): void {
    hasTrackedTarget = false;
    if (viewMode === "topocentric") {
      // In topocentric mode, convert RA/Dec to Alt/Az to keep horizon horizontal
      const lstDeg = (topoLST * 180) / Math.PI;
      const latDeg = (topoLatitude * 180) / Math.PI;
      const altAz = equatorialToHorizontal(ra, dec, lstDeg, latDeg, topoJulianDate);
      topoAzimuth = (altAz.azimuth * Math.PI) / 180;
      topoAltitude = (altAz.altitude * Math.PI) / 180;
      isAnimating = false;
      altAzIsAnimating = false;
      updateTopocentricCamera();
      return;
    }

    // Geocentric/Hubble/JWST: use quaternion with roll-corrected orientation
    viewQuaternion.copy(raDecToQuaternion(ra, dec));
    isAnimating = false;
    updateCameraDirection();
  }

  function animateToRaDec(
    ra: number,
    dec: number,
    durationMs: number = 1000,
    track: boolean = false
  ): void {
    hasTrackedTarget = false;
    if (viewMode === "topocentric") {
      // In topocentric mode, convert RA/Dec to Alt/Az and animate there
      // to keep the horizon horizontal
      const lstDeg = (topoLST * 180) / Math.PI;
      const latDeg = (topoLatitude * 180) / Math.PI;
      const altAz = equatorialToHorizontal(ra, dec, lstDeg, latDeg, topoJulianDate);
      console.log('[Controls] animateToRaDec (topocentric):', 'RA:', ra.toFixed(2), 'Dec:', dec.toFixed(2),
        'LST:', lstDeg.toFixed(2), 'Lat:', latDeg.toFixed(2),
        '-> Alt:', altAz.altitude.toFixed(2), 'Az:', altAz.azimuth.toFixed(2));
      animateToAltAz(altAz.altitude, altAz.azimuth, durationMs);
      if (track) {
        hasTrackedTarget = true;
        trackedRa = ra;
        trackedDec = dec;
      }
      return;
    }

    // Geocentric/Hubble/JWST: animate using quaternion slerp
    animStartQuaternion.copy(viewQuaternion);
    animTargetQuaternion.copy(raDecToQuaternion(ra, dec));
    animDuration = durationMs;
    animStartTime = performance.now();
    isAnimating = true;

  }

  function dispose(): void {
    domElement.removeEventListener("mousedown", onMouseDown);
    domElement.removeEventListener("mousemove", onMouseMove);
    domElement.removeEventListener("mouseup", onMouseUp);
    domElement.removeEventListener("mouseleave", onMouseUp);
    domElement.removeEventListener("wheel", onWheel);
    domElement.removeEventListener("touchstart", onTouchStart);
    domElement.removeEventListener("touchmove", onTouchMove);
    domElement.removeEventListener("touchend", onTouchEnd);
    window.removeEventListener("keydown", onKeyDown);
  }

  function getCameraState(): CameraState {
    return {
      quaternion: {
        x: viewQuaternion.x,
        y: viewQuaternion.y,
        z: viewQuaternion.z,
        w: viewQuaternion.w,
      },
      fov: camera.fov,
    };
  }

  function getFov(): number {
    return camera.fov;
  }

  function setCameraState(state: CameraState): void {
    viewQuaternion.set(
      state.quaternion.x,
      state.quaternion.y,
      state.quaternion.z,
      state.quaternion.w
    );

    camera.fov = state.fov;
    camera.updateProjectionMatrix();
    updateCameraDirection();
  }

  function getRaDec(): { ra: number; dec: number } {
    if (viewMode === "topocentric") {
      // Convert current Alt/Az back to RA/Dec
      const altDeg = (topoAltitude * 180) / Math.PI;
      const azDeg = (topoAzimuth * 180) / Math.PI;
      const lstDeg = (topoLST * 180) / Math.PI;
      const latDeg = (topoLatitude * 180) / Math.PI;
      return horizontalToEquatorial(azDeg, altDeg, lstDeg, latDeg, topoJulianDate);
    }

    // Geocentric/Hubble/JWST: compute from view direction
    const dir = getViewDirection();
    let ra = Math.atan2(dir.z, -dir.x) * (180 / Math.PI);
    if (ra < 0) ra += 360;
    const dec = Math.asin(Math.max(-1, Math.min(1, dir.y))) * (180 / Math.PI);
    return { ra, dec };
  }

  function setQuaternion(quaternion: THREE.Quaternion): void {
    viewQuaternion.copy(quaternion);

    isAnimating = false;
    updateCameraDirection();
  }

  /**
   * Set view direction from altitude and azimuth (for AR mode).
   * Forces topocentric mode if not already in it.
   */
  function setAltAz(altitudeDeg: number, azimuthDeg: number): void {
    hasTrackedTarget = false;
    // AR mode should work in topocentric coordinates
    if (viewMode !== "topocentric") {
      viewMode = "topocentric";
    }

    // Update topocentric angles
    topoAltitude = (altitudeDeg * Math.PI) / 180;
    topoAzimuth = (azimuthDeg * Math.PI) / 180;

    // Cancel any animations
    isAnimating = false;
    altAzIsAnimating = false;

    updateTopocentricCamera();
  }

  /**
   * Set the full topocentric camera orientation from a display→ENU quaternion
   * (X = east, Y = north, Z = up). Unlike `setAltAz`, this represents the
   * device's roll: the rendered horizon rotates with the phone instead of being
   * locked to screen level. Forces topocentric mode.
   */
  function setARQuaternion(quaternion: THREE.Quaternion): void {
    arQuaternion.copy(quaternion);
    hasARQuaternion = true;
    hasTrackedTarget = false;
    isCorrectingRoll = false;
    if (viewMode !== "topocentric") {
      viewMode = "topocentric";
    }

    // Back-of-phone (viewing direction) and display-up in ENU.
    const backENU = new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion);
    const upENU = new THREE.Vector3(0, 1, 0).applyQuaternion(quaternion);

    // Map ENU components onto the world-space topocentric basis.
    const { zenith, north, east } = getTopocentricBasis();

    const viewDir = new THREE.Vector3()
      .addScaledVector(east, backENU.x)
      .addScaledVector(north, backENU.y)
      .addScaledVector(zenith, backENU.z)
      .normalize();

    const upDir = new THREE.Vector3()
      .addScaledVector(east, upENU.x)
      .addScaledVector(north, upENU.y)
      .addScaledVector(zenith, upENU.z)
      .normalize();

    // Derive alt/az from the pointing direction for the coordinate readout.
    // ENU: z = up (altitude), azimuth = clockwise-from-north = atan2(east, north).
    topoAltitude = Math.asin(Math.max(-1, Math.min(1, backENU.z)));
    let az = Math.atan2(backENU.x, backENU.y);
    az = ((az % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    topoAzimuth = az;

    // Cancel any animations
    isAnimating = false;
    altAzIsAnimating = false;

    camera.up.copy(upDir);
    camera.lookAt(viewDir.x * 100, viewDir.y * 100, viewDir.z * 100);

    updateDebug({ fov: camera.fov });

    if (apiReady) {
      controlsApi.onCameraChange?.();
    }
  }

  function setEnabled(enabled: boolean): void {
    inputEnabled = enabled;
    // Freezing mid-gesture must not leave a drag or pinch live.
    if (!enabled) {
      isDragging = false;
      initialPinchDistance = 0;
    }
    if (enabled) hasARQuaternion = false;
    domElement.style.cursor = enabled ? "grab" : "default";
  }

  function setARMode(active: boolean): void {
    arMode = active;
    setEnabled(!active);
    // Zoom is bounded in AR, so never start from a FOV the user can't escape.
    if (active && camera.fov < arMinFov) applyFov(arDefaultFov);
  }

  function setViewMode(mode: ViewMode): void {
    if (mode === viewMode) return;
    hasTrackedTarget = false;

    const previousMode = viewMode;

    if (mode === "topocentric") {
      // Entering topocentric: convert RA/Dec to Alt/Az
      const { ra, dec } = getRaDec();
      const lstDeg = (topoLST * 180) / Math.PI;
      const latDeg = (topoLatitude * 180) / Math.PI;
      const altAz = equatorialToHorizontal(ra, dec, lstDeg, latDeg, topoJulianDate);
      topoAzimuth = (altAz.azimuth * Math.PI) / 180;
      topoAltitude = (altAz.altitude * Math.PI) / 180;
      viewMode = mode;
      updateTopocentricCamera();
    } else {
      // Entering geocentric, hubble, or jwst: all use quaternion-based navigation
      if (previousMode === "topocentric") {
        // Convert Alt/Az back to RA/Dec for quaternion mode
        const altDeg = (topoAltitude * 180) / Math.PI;
        const azDeg = (topoAzimuth * 180) / Math.PI;
        const lstDeg = (topoLST * 180) / Math.PI;
        const latDeg = (topoLatitude * 180) / Math.PI;
        const raDec = horizontalToEquatorial(azDeg, altDeg, lstDeg, latDeg, topoJulianDate);
        viewMode = mode;
        lookAtRaDec(raDec.ra, raDec.dec);
      } else {
        // Switching between geocentric/hubble/jwst: keep current orientation
        viewMode = mode;
        updateCameraDirection();
      }
    }

    isAnimating = false;
  }

  function getViewMode(): ViewMode {
    return viewMode;
  }

  function setTopocentricParams(latitudeRad: number, lstRad: number, jd: number = J2000): void {
    topoLatitude = latitudeRad;
    topoLST = lstRad;
    topoJulianDate = jd;

    if (viewMode === "topocentric") {
      if (hasARQuaternion) setARQuaternion(arQuaternion);
      else {
        followTrackedTarget();
        updateTopocentricCamera();
      }
    }
  }

  /**
   * Re-aim at the tracked RA/Dec target for the current time and location:
   * retarget a running alt/az move, or hold the target once it has arrived.
   */
  function followTrackedTarget(): void {
    if (!hasTrackedTarget) return;
    const altAz = equatorialToHorizontal(
      trackedRa,
      trackedDec,
      (topoLST * 180) / Math.PI,
      (topoLatitude * 180) / Math.PI,
      topoJulianDate
    );
    const alt = (altAz.altitude * Math.PI) / 180;
    const az = (altAz.azimuth * Math.PI) / 180;
    if (altAzIsAnimating) {
      // Unwrap against the previous target, not the start: the target only
      // moves a little per call, so this never flips the turn direction when
      // it passes the point opposite the start azimuth.
      let azDiff = (az - altAzAnimTargetAz) % (2 * Math.PI);
      if (azDiff > Math.PI) azDiff -= 2 * Math.PI;
      if (azDiff < -Math.PI) azDiff += 2 * Math.PI;
      altAzAnimTargetAlt = alt;
      altAzAnimTargetAz += azDiff;
    } else {
      topoAltitude = alt;
      topoAzimuth = ((az % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    }
  }

  function clearTrackedTarget(): void {
    hasTrackedTarget = false;
  }

  function getAltAz(): { altitude: number; azimuth: number } | null {
    if (viewMode !== "topocentric") {
      const { ra, dec } = getRaDec();
      const lstDeg = (topoLST * 180) / Math.PI;
      const latDeg = (topoLatitude * 180) / Math.PI;
      return equatorialToHorizontal(ra, dec, lstDeg, latDeg, topoJulianDate);
    }

    return {
      altitude: (topoAltitude * 180) / Math.PI,
      azimuth: (topoAzimuth * 180) / Math.PI,
    };
  }

  function animateToAltAz(
    altitude: number,
    azimuth: number,
    durationMs: number = 1000
  ): void {
    hasTrackedTarget = false;
    if (viewMode !== "topocentric") {
      const lstDeg = (topoLST * 180) / Math.PI;
      const latDeg = (topoLatitude * 180) / Math.PI;
      const raDec = horizontalToEquatorial(azimuth, altitude, lstDeg, latDeg, topoJulianDate);
      animateToRaDec(raDec.ra, raDec.dec, durationMs);
      return;
    }

    altAzAnimStartAlt = topoAltitude;
    altAzAnimStartAz = topoAzimuth;
    altAzAnimTargetAlt = (altitude * Math.PI) / 180;

    let targetAz = ((azimuth % 360) * Math.PI) / 180;
    if (targetAz < 0) targetAz += 2 * Math.PI;

    let azDiff = targetAz - topoAzimuth;
    if (azDiff > Math.PI) azDiff -= 2 * Math.PI;
    if (azDiff < -Math.PI) azDiff += 2 * Math.PI;
    altAzAnimTargetAz = topoAzimuth + azDiff;

    altAzAnimDuration = durationMs;
    altAzAnimStartTime = performance.now();
    altAzIsAnimating = true;
    isAnimating = true;
  }

  function isAnimating_(): boolean {
    return isAnimating || altAzIsAnimating || isCorrectingRoll || fovIsAnimating;
  }

  function animateFov(fov: number, durationMs: number = 1000): void {
    const target = Math.max(arMode ? arMinFov : minFov, Math.min(maxFov, fov));
    if (durationMs <= 0 || target === camera.fov) {
      fovIsAnimating = false;
      applyFov(target);
      return;
    }
    fovAnimFrom = camera.fov;
    fovAnimTo = target;
    fovAnimDuration = durationMs;
    fovAnimStart = performance.now();
    fovIsAnimating = true;
  }

  const controlsApi: CelestialControls = {
    update,
    dispose,
    isAnimating: isAnimating_,
    animateFov,
    lookAtRaDec,
    animateToRaDec,
    getCameraState,
    getFov,
    setCameraState,
    getRaDec,
    setQuaternion,
    setAltAz,
    setARQuaternion,
    setEnabled,
    setARMode,
    clearTrackedTarget,
    setViewMode,
    getViewMode,
    setTopocentricParams,
    getAltAz,
    animateToAltAz,
    onFovChange: undefined,
    onCameraChange: undefined,
  };

  apiReady = true;

  return controlsApi;
}
