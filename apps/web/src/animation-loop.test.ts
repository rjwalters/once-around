import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
// `animation-loop.ts` imports `SkyEngine` type-only, so this test never loads
// WASM (CI geometry job).
import { createAnimationLoop, type AnimationLoopDependencies } from "./animation-loop";
import type { SkyEngine } from "./wasm/sky_engine";

/**
 * Hubble view outside the ephemeris window: with no Hubble position the loop
 * must tell the renderer to hide Earth (rather than leave it frozen) and
 * report the gap once per out-of-range spell, not once per frame.
 */

type Mode = "geocentric" | "topocentric" | "hubble" | "jwst";

function setup() {
  const state = {
    mode: "hubble" as Mode,
    loaded: true,
    position: { x: 1, y: 0, z: 0 } as { x: number; y: number; z: number } | null,
  };
  const available: boolean[] = [];
  const updateEarthPosition = vi.fn();
  const onHubblePositionUnavailable = vi.fn();
  const noop = () => {};

  const deps: AnimationLoopDependencies = {
    controls: { update: noop, getFov: () => 60, isAnimating: () => false },
    tourEngine: { update: noop, isActive: () => false },
    renderer: {
      render: noop,
      isCoronaActive: () => false,
      hasFadesInProgress: () => false,
      updateGroundPlaneForTime: noop,
      updateScintillation: noop,
      updateSkyEffects: noop,
      updateHorizonZenith: noop,
      updateDeepFields: noop,
      updateJWST: noop,
      getSatellitePosition: () => state.position,
      setHubbleEarthAvailable: (value) => available.push(value),
      updateEarthPosition,
      updateEarthRotation: noop,
      updateEarthSunDirection: noop,
      updateLabelOcclusion: noop,
      isOccludedByEarth: () => false,
      getSunPosition: () => new THREE.Vector3(),
      getMoonPosition: () => new THREE.Vector3(),
      copySunPositionInto: noop,
      copyMoonPositionInto: noop,
      updateRemoteView: noop,
      isRemoteViewpointActive: () => false,
    },
    videoMarkers: { updateOcclusion: noop, updateZoom: noop },
    getViewMode: () => state.mode,
    getCurrentDate: () => new Date("2026-11-29T18:00:00Z"),
    getObserverLocation: () => ({ latitude: 0, longitude: 0 }),
    getBodyPositions: () => new Map(),
    engine: { has_satellite_ephemeris: () => state.loaded } as unknown as SkyEngine,
    renderScheduler: { requestRender: noop, shouldRender: () => true, peekNeedsRender: () => true },
    isARModeEnabled: () => false,
    onHubblePositionUnavailable,
  };
  return { state, available, updateEarthPosition, onHubblePositionUnavailable, frame: createAnimationLoop(deps) };
}

beforeEach(() => vi.stubGlobal("requestAnimationFrame", () => 0));
afterEach(() => vi.unstubAllGlobals());

describe("Hubble view without a Hubble position", () => {
  it("positions Earth and reports it available while the ephemeris covers the date", () => {
    const { frame, available, updateEarthPosition, onHubblePositionUnavailable } = setup();
    frame();
    expect(updateEarthPosition).toHaveBeenCalledTimes(1);
    expect(available).toEqual([true]);
    expect(onHubblePositionUnavailable).not.toHaveBeenCalled();
  });

  it("hides Earth and notifies once, not per frame, when the date is out of range", () => {
    const { frame, state, available, updateEarthPosition, onHubblePositionUnavailable } = setup();
    state.position = null;
    frame();
    frame();
    frame();
    expect(updateEarthPosition).not.toHaveBeenCalled();
    expect(available).toEqual([false, false, false]);
    expect(onHubblePositionUnavailable).toHaveBeenCalledTimes(1);
  });

  it("notifies again for a new out-of-range spell after the position came back", () => {
    const { frame, state, available, onHubblePositionUnavailable } = setup();
    state.position = null;
    frame();
    state.position = { x: 0, y: 1, z: 0 };
    frame();
    state.position = null;
    frame();
    expect(available).toEqual([false, true, false]);
    expect(onHubblePositionUnavailable).toHaveBeenCalledTimes(2);
  });

  it("notifies again when Hubble view is re-entered while still out of range", () => {
    const { frame, state, onHubblePositionUnavailable } = setup();
    state.position = null;
    frame();
    state.mode = "geocentric";
    frame();
    state.mode = "hubble";
    frame();
    expect(onHubblePositionUnavailable).toHaveBeenCalledTimes(2);
  });

  it("hides Earth without a message while the ephemeris is still loading", () => {
    const { frame, state, available, onHubblePositionUnavailable } = setup();
    state.position = null;
    state.loaded = false;
    frame();
    expect(available).toEqual([false]);
    expect(onHubblePositionUnavailable).not.toHaveBeenCalled();
    state.loaded = true;
    frame();
    expect(onHubblePositionUnavailable).toHaveBeenCalledTimes(1);
  });

  it("leaves the Earth availability alone outside Hubble view", () => {
    const { frame, state, available } = setup();
    state.mode = "geocentric";
    frame();
    expect(available).toEqual([]);
  });
});
