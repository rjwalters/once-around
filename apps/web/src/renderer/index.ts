/**
 * Sky Renderer
 *
 * Main orchestrator that creates all rendering layers and coordinates
 * their updates. This is the entry point for the renderer module.
 */

import * as THREE from "three";
import type { SkyEngine } from "../wasm/sky_engine";
import { createRendererContext } from "./context";
import { createMilkyWayLayer } from "./layers/milky-way";
import { createGroundLayer } from "./layers/ground";
import { createStarsLayer } from "./layers/stars";
import { createConstellationsLayer } from "./layers/constellations";
import { createBodiesLayer } from "./layers/bodies";
import { createPlanetaryMoonsLayer } from "./layers/moons";
import { createDSOLayer } from "./layers/dso";
import { createOrbitsLayer } from "./layers/orbits";
import { createCometsLayer } from "./layers/comets";
import { createEclipseLayer } from "./layers/eclipse";
import { createSatellitesLayer } from "./layers/satellites";
import { createEarthLayer } from "./layers/earth";
import { createDeepFieldsLayer } from "./layers/deep-fields";
import { createJWSTLayer } from "./layers/jwst";
import { createMeteorShowerLayer } from "./layers/meteor-showers";
import { createRemoteViewLayer } from "./layers/remote-view";
import { createSkyEffectsLayer } from "./layers/sky-effects";
import { horizontalDirectionInto } from "../geometry/precession";
import type { CrystalPreset } from "../sky-effects-config";
import { LabelManager } from "./label-manager";
import type { MeteorShower } from "../meteorShowerData";
import type { DeepField } from "../deepFieldData";

export interface SkyRenderer {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  updateFromEngine(engine: SkyEngine, fov?: number): void;
  setConstellationsVisible(visible: boolean): void;
  setLabelsVisible(visible: boolean): void;
  setOrbitsVisible(visible: boolean): void;
  focusOrbit(bodyIndex: number | null): void;
  computeOrbits(engine: SkyEngine, centerDate: Date): Promise<void>;
  setMilkyWayVisibility(limitingMagnitude: number): void;
  updateDSOs(fov: number, magLimit: number): void;
  setDSOsVisible(visible: boolean): void;
  updateDeepFields(fov: number): void;
  setDeepFieldsVisible(visible: boolean): void;
  /** Blink/compare multiplier (0–1) for every deep-field image. */
  setDeepFieldOpacity(opacity: number): void;
  /** The deep-field image drawn under a viewport point (client px), or null. */
  pickDeepField(clientX: number, clientY: number): DeepField | null;
  /** Draw this deep-field image above overlapping ones (null = size order). */
  setFocusedDeepField(id: string | null): void;
  setMeteorShowersVisible(visible: boolean): void;
  updateMeteorShowers(currentDate: Date): void;
  getActiveMeteorShowers(): MeteorShower[];
  getRenderedStarCount(): number;
  updateEclipse(sunMoonSeparationDeg: number): void;
  setGroundPlaneVisible(visible: boolean): void;
  updateGroundPlaneOrientation(latitudeDeg: number, longitudeDeg?: number): void;
  updateGroundPlaneForTime(date: Date): void;
  setStarOverrides(overrides: Array<{ starHR: number; ra?: number; dec?: number; magnitude?: number; bvColor?: number; scale?: number }>): void;
  clearStarOverrides(): void;
  setScintillationEnabled(enabled: boolean): void;
  /** Clouds/halos are drawn only in topocentric mode. */
  setSkyEffectsEnabled(enabled: boolean): void;
  /** Cloud amount 0–1. */
  setCloudAmount(amount: number): void;
  setCrystalPreset(preset: CrystalPreset): void;
  /** Per-frame topocentric update of clouds and halos (allocation-free). */
  updateSkyEffects(latitude: number, lst: number, jd: number): void;
  setScintillationIntensity(intensity: number): void;
  updateScintillation(latitude: number, lst: number, jd: number): void;
  setSatellitesVisible(visible: boolean): void;
  getSatellitePosition(index: number, engine: SkyEngine): { x: number; y: number; z: number } | null;
  isSatelliteVisible(index: number): boolean;
  // Legacy ISS methods
  setISSVisible(visible: boolean): void;
  isISSVisible(): boolean;
  hasISSData(): boolean;
  setHorizonCulling(enabled: boolean): void;
  updateHorizonZenith(zenith: THREE.Vector3): void;
  // Hubble mode methods
  /**
   * Hide one satellite's marker because the observer is aboard it (null for
   * none). Returns true if this changed; the caller must then run
   * updateFromEngine for the marker to appear or disappear.
   */
  setObserverSatellite(index: number | null): boolean;
  setHubbleMode(enabled: boolean): void;
  /**
   * Tell the renderer whether Hubble's position is known for the current date.
   * While it is not, Earth and its overlays stay hidden in Hubble mode.
   * Cheap no-op when unchanged, so it is safe to call every rendered frame.
   */
  setHubbleEarthAvailable(available: boolean): void;
  updateEarthPosition(nadirDirection: THREE.Vector3): void;
  updateEarthRotation(date: Date, longitudeDeg: number): void;
  updateEarthSunDirection(sunPosition: THREE.Vector3): void;
  updateLabelOcclusion(): void;
  /** Check if a position is occluded by Earth (for external layers) */
  isOccludedByEarth(position: THREE.Vector3): boolean;
  // JWST mode methods
  setJWSTMode(enabled: boolean): void;
  /** Show/hide the JWST Sun/Earth/Moon layer without leaving JWST mode. */
  setJWSTBodiesVisible(visible: boolean): void;
  updateJWST(fov: number, sunPosition: THREE.Vector3, moonPosition: THREE.Vector3, currentDate: Date): void;
  /** Get Earth's position in JWST mode (for search). Returns null if not in JWST mode. */
  getEarthPositionJWST(): { x: number; y: number; z: number } | null;
  /** Get the Moon's position as drawn in JWST mode (for search). Returns null if not in JWST mode. */
  getMoonPositionJWST(): { x: number; y: number; z: number } | null;
  getSunPosition(): THREE.Vector3;
  getMoonPosition(): THREE.Vector3;
  /** Copy the current Sun position into `out` (allocation-free hot-path read). */
  copySunPositionInto(out: THREE.Vector3): void;
  /** Copy the current Moon position into `out` (allocation-free hot-path read). */
  copyMoonPositionInto(out: THREE.Vector3): void;
  // Remote viewpoint methods (for tour-specific views like Pale Blue Dot)
  setRemoteViewpoint(x: number, y: number, z: number, distanceAU: number): void;
  clearRemoteViewpoint(): void;
  isRemoteViewpointActive(): boolean;
  updateRemoteView(
    fov: number,
    heliocentricBodies?: Map<string, { x: number; y: number; z: number }>
  ): void;
  render(): void;
  resize(width: number, height: number): void;
  /** Whether the eclipse corona is currently rendered (needs continuous frames). */
  isCoronaActive(): boolean;
  /** Whether any managed label is mid-fade (needs continuous frames until settled). */
  hasFadesInProgress(): boolean;
}

// Reused across updateLabelOcclusion() calls to avoid allocating a Vector3 per
// frame while traversing the label group.
const _occlusionWorldPos = new THREE.Vector3();

// Per-label occlusion state tracked on the object so that style / visibility
// writes only happen on transitions (see updateLabelOcclusion).
interface OcclusionState { __lastOccluded?: boolean }

export function createRenderer(
  container: HTMLElement,
  requestRender?: () => void
): SkyRenderer {
  const ctx = createRendererContext(container);
  const { scene, camera, renderer, labelRenderer, labelsGroup } = ctx;

  // Create label manager for priority-based label culling
  const labelManager = new LabelManager();

  // Add the label manager's flagline mesh to the labels group
  labelsGroup.add(labelManager.getFlagLineMesh());

  // Render-on-demand repaint trigger for lazily-loaded textures (issue #5). When
  // a texture for a hidden layer finishes loading on an otherwise static frame,
  // the scene must be marked dirty or the image would not appear until the next
  // user interaction (PR #31). Defaults to a no-op if no scheduler is wired.
  const onTextureLoad = requestRender ?? (() => {});

  // Shared Earth night texture (issue #5). Loaded at most once per session, on
  // the first entry into Hubble or JWST mode (whichever comes first), then reused
  // by both layers — a single /earth-night.jpg request and a single GPU upload.
  const sharedTextureLoader = new THREE.TextureLoader();
  let sharedEarthNightTexture: THREE.Texture | null = null;
  function getSharedEarthNightTexture(): THREE.Texture {
    if (!sharedEarthNightTexture) {
      sharedEarthNightTexture = sharedTextureLoader.load(
        "/earth-night.jpg",
        () => onTextureLoad(),
        undefined,
        () => console.warn("Earth night texture not found: /earth-night.jpg")
      );
      sharedEarthNightTexture.colorSpace = THREE.SRGBColorSpace;
    }
    return sharedEarthNightTexture;
  }

  // Create all layers
  const milkyWayLayer = createMilkyWayLayer(scene, renderer);
  const groundLayer = createGroundLayer(scene);
  const skyEffectsLayer = createSkyEffectsLayer(scene, requestRender);
  const starsLayer = createStarsLayer(scene, labelsGroup);
  const constellationsLayer = createConstellationsLayer(scene, labelsGroup);
  const bodiesLayer = createBodiesLayer(scene, labelsGroup, onTextureLoad);
  const moonsLayer = createPlanetaryMoonsLayer(scene, labelsGroup);
  const dsoLayer = createDSOLayer(scene, labelsGroup);
  const orbitsLayer = createOrbitsLayer(scene);
  const cometsLayer = createCometsLayer(scene, labelsGroup);
  const eclipseLayer = createEclipseLayer(scene);
  const satellitesLayer = createSatellitesLayer(scene, labelsGroup);
  const earthLayer = createEarthLayer(scene, getSharedEarthNightTexture, onTextureLoad);
  const deepFieldsLayer = createDeepFieldsLayer(scene, onTextureLoad);
  const jwstLayer = createJWSTLayer(scene, getSharedEarthNightTexture, onTextureLoad);
  const meteorShowerLayer = createMeteorShowerLayer(scene, labelsGroup);
  const remoteViewLayer = createRemoteViewLayer(scene);

  // Track state
  let labelsVisible = true;
  let satellitesEnabled = true;
  let constellationStarMapInitialized = false;
  let hubbleModeEnabled = false;
  // False while Hubble's ephemeris gives no position for the current date.
  let hubbleEarthAvailable = true;
  let jwstModeEnabled = false;
  let lastUpdateTime = performance.now();
  let currentDsoMagLimit = 6.5; // Default DSO magnitude limit
  let dsosVisible = false;
  let meteorShowersVisible = false;
  let currentMeteorShowerDate: Date | null = null;

  // Cache the container height and re-read it only on resize. Reading
  // clientHeight forces a layout flush; doing it once per resize instead of
  // per frame avoids that cost next to the CSS2D style writes.
  let cachedCanvasHeight = ctx.container.clientHeight;

  function updateFromEngine(engine: SkyEngine, fov: number = 60): void {
    const effectiveFov = fov * 1.2;
    const canvasHeight = ctx.container.clientHeight;

    // Calculate delta time for smooth animations
    const now = performance.now();
    const deltaTime = (now - lastUpdateTime) / 1000;
    lastUpdateTime = now;

    // Begin label manager frame
    labelManager.beginFrame(camera, fov, ctx.container);

    // Build constellation star map once on first call
    if (!constellationStarMapInitialized) {
      starsLayer.buildConstellationStarMap(engine);
      constellationStarMapInitialized = true;
    }

    // Update all layers
    starsLayer.update(engine, effectiveFov, canvasHeight, labelManager);
    constellationsLayer.update(starsLayer.getConstellationStarPositionMap());
    starsLayer.updateLabels(labelsVisible);
    constellationsLayer.setLabelsVisible(labelsVisible);
    bodiesLayer.update(engine, fov, canvasHeight, labelManager);
    moonsLayer.update(engine, fov, labelsVisible, canvasHeight, labelManager);
    cometsLayer.update(engine, bodiesLayer.getSunPosition(), labelsVisible, labelManager);
    if (satellitesEnabled) {
      satellitesLayer.update(engine, labelsVisible, fov, canvasHeight, labelManager);
    }
    // Update DSOs so their labels participate in overlap detection
    if (dsosVisible) {
      dsoLayer.update(fov, currentDsoMagLimit, labelsVisible, canvasHeight, labelManager);
    }
    // Update meteor showers inside the frame window so their labels are
    // registered between beginFrame/endFrame (otherwise registrations from the
    // standalone updateMeteorShowers() are discarded by the next beginFrame()).
    if (meteorShowersVisible && currentMeteorShowerDate) {
      meteorShowerLayer.update(currentMeteorShowerDate, labelsVisible, labelManager);
    }

    // End label manager frame - resolves overlaps and applies fades
    if (labelsVisible) {
      labelManager.endFrame(deltaTime);
    }
  }

  function setConstellationsVisible(visible: boolean): void {
    constellationsLayer.setVisible(visible);
  }

  function setLabelsVisible(visible: boolean): void {
    labelsVisible = visible;
    labelsGroup.visible = visible;
    labelManager.setVisible(visible);
  }

  function setOrbitsVisible(visible: boolean): void {
    orbitsLayer.setVisible(visible);
  }

  function focusOrbit(bodyIndex: number | null): void {
    orbitsLayer.focusOrbit(bodyIndex);
  }

  async function computeOrbits(engine: SkyEngine, centerDate: Date): Promise<void> {
    await orbitsLayer.compute(engine, centerDate);
  }

  function setMilkyWayVisibility(limitingMagnitude: number): void {
    milkyWayLayer.setVisibility(limitingMagnitude);
  }

  function updateDSOs(fov: number, magLimit: number): void {
    currentDsoMagLimit = magLimit;
    dsoLayer.update(fov, magLimit, labelsVisible, cachedCanvasHeight, labelManager);
  }

  function setDSOsVisible(visible: boolean): void {
    dsosVisible = visible;
    dsoLayer.setVisible(visible);
  }

  function updateDeepFields(fov: number): void {
    deepFieldsLayer.update(fov, cachedCanvasHeight, camera);
  }

  function setDeepFieldsVisible(visible: boolean): void {
    deepFieldsLayer.setVisible(visible);
  }

  function setDeepFieldOpacity(opacity: number): void {
    deepFieldsLayer.setImageOpacity(opacity);
  }

  function setFocusedDeepField(id: string | null): void {
    deepFieldsLayer.setFocused(id);
  }

  function pickDeepField(clientX: number, clientY: number): DeepField | null {
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    return deepFieldsLayer.pick(ndcX, ndcY, camera);
  }

  function setMeteorShowersVisible(visible: boolean): void {
    meteorShowersVisible = visible;
    meteorShowerLayer.setVisible(visible);
  }

  function updateMeteorShowers(currentDate: Date): void {
    currentMeteorShowerDate = currentDate;
    meteorShowerLayer.update(currentDate, labelsVisible, labelManager);
  }

  function getActiveMeteorShowers(): MeteorShower[] {
    return meteorShowerLayer.getActiveShowers();
  }

  function getRenderedStarCount(): number {
    return starsLayer.getRenderedCount();
  }

  function updateEclipse(sunMoonSeparationDeg: number): void {
    eclipseLayer.update(sunMoonSeparationDeg, bodiesLayer.sunMesh, camera);
  }

  function setGroundPlaneVisible(visible: boolean): void {
    groundLayer.setVisible(visible);
  }

  function updateGroundPlaneOrientation(latitudeDeg: number, longitudeDeg?: number): void {
    groundLayer.updateOrientation(latitudeDeg, longitudeDeg);
  }

  function updateGroundPlaneForTime(date: Date): void {
    groundLayer.updateForTime(date);
  }

  function setStarOverrides(overrides: Array<{ starHR: number; ra?: number; dec?: number; magnitude?: number; bvColor?: number; scale?: number }>): void {
    starsLayer.setOverrides(overrides);
  }

  function clearStarOverrides(): void {
    starsLayer.clearOverrides();
  }

  function setScintillationEnabled(enabled: boolean): void {
    starsLayer.setScintillationEnabled(enabled);
    bodiesLayer.setScintillationEnabled(enabled);
  }

  function setScintillationIntensity(intensity: number): void {
    starsLayer.setScintillationIntensity(intensity);
    bodiesLayer.setScintillationIntensity(intensity);
  }

  function updateScintillation(latitude: number, lst: number, jd: number): void {
    starsLayer.updateScintillation(latitude, lst, jd);
    bodiesLayer.updateScintillation(latitude, lst, jd);
  }

  function setSatellitesVisible(visible: boolean): void {
    satellitesEnabled = visible;
    satellitesLayer.setEnabled(visible);
  }

  function getSatellitePositionFn(index: number, engine: SkyEngine): { x: number; y: number; z: number } | null {
    return satellitesLayer.getSatellitePosition(index, engine);
  }

  function isSatelliteVisible(index: number): boolean {
    return satellitesLayer.isSatelliteVisible(index);
  }

  // Legacy ISS functions
  function setISSVisible(visible: boolean): void {
    setSatellitesVisible(visible);
  }

  function isISSVisible(): boolean {
    return satellitesLayer.isSatelliteVisible(0); // ISS is index 0
  }

  function hasISSData(): boolean {
    return satellitesLayer.satellites[0]?.hasData ?? false;
  }

  function setHorizonCulling(enabled: boolean): void {
    bodiesLayer.setHorizonCulling(enabled);
  }

  function updateHorizonZenith(zenith: THREE.Vector3): void {
    bodiesLayer.setHorizonCulling(true, zenith);
  }

  function setObserverSatellite(index: number | null): boolean {
    return satellitesLayer.setObserverSatellite(index);
  }

  function setHubbleMode(enabled: boolean): void {
    hubbleModeEnabled = enabled;
    // Hide ground when in Hubble mode
    if (enabled) {
      groundLayer.setVisible(false);
    }
    applyHubbleEarth();
  }

  function setHubbleEarthAvailable(available: boolean): void {
    if (available === hubbleEarthAvailable) return;
    hubbleEarthAvailable = available;
    if (hubbleModeEnabled) applyHubbleEarth();
  }

  // Earth (and what depends on it) is drawn only while Hubble mode is on AND
  // Hubble's position is known; without a position its placement is meaningless.
  function applyHubbleEarth(): void {
    const enabled = hubbleModeEnabled && hubbleEarthAvailable;
    earthLayer.setVisible(enabled);
    if (!enabled) {
      // When Earth goes away, reset all label visibility that may have been
      // hidden by Earth occlusion
      labelsGroup.traverse((obj) => {
        if (obj === labelsGroup) return;
        const css2dObj = obj as THREE.Object3D & { element?: HTMLElement };
        if (css2dObj.element) {
          css2dObj.element.style.opacity = '';
          css2dObj.element.style.pointerEvents = '';
        }
        if (obj instanceof THREE.Sprite || obj instanceof THREE.Mesh) {
          obj.visible = true;
        }
        if (obj instanceof THREE.LineSegments) {
          obj.visible = true;
        }
        // Clear cached occlusion state so the next Hubble session writes fresh
        // style/visibility on the first frame instead of skipping on a stale value.
        (obj.userData as OcclusionState).__lastOccluded = undefined;
      });
    }
    // Enable depth testing on orbits in Hubble mode so they're hidden behind Earth
    orbitsLayer.setDepthTest(enabled);
  }

  function setJWSTMode(enabled: boolean): void {
    jwstModeEnabled = enabled;
    jwstLayer.setVisible(enabled);
    // Hide ground when in JWST mode
    if (enabled) {
      groundLayer.setVisible(false);
    }
  }

  function setJWSTBodiesVisible(visible: boolean): void {
    if (jwstModeEnabled) {
      jwstLayer.setVisible(visible);
    }
  }

  function updateJWST(fov: number, sunPosition: THREE.Vector3, moonPosition: THREE.Vector3, currentDate: Date): void {
    if (!jwstModeEnabled) return;
    const canvasHeight = ctx.container.clientHeight;
    jwstLayer.update(fov, canvasHeight, sunPosition, moonPosition, currentDate);
  }

  function updateEarthPosition(nadirDirection: THREE.Vector3): void {
    if (hubbleModeEnabled) {
      earthLayer.updatePosition(nadirDirection);
    }
  }

  function updateEarthRotation(date: Date, longitudeDeg: number): void {
    if (hubbleModeEnabled) {
      earthLayer.updateRotation(date, longitudeDeg);
    }
  }

  function updateEarthSunDirection(sunPosition: THREE.Vector3): void {
    if (hubbleModeEnabled) {
      earthLayer.updateSunDirection(sunPosition);
    }
  }

  function updateLabelOcclusion(): void {
    if (!hubbleModeEnabled) return;

    // Iterate through all labels in the labelsGroup and hide occluded ones
    labelsGroup.traverse((obj) => {
      // Skip the labelsGroup itself
      if (obj === labelsGroup) return;

      // Labels sit at fixed positions in the identity-transform labelsGroup, so
      // the local position equals the world position. Copying obj.position
      // avoids the parent-chain updateWorldMatrix walk that getWorldPosition
      // forces on every traversed object every frame.
      _occlusionWorldPos.copy(obj.position);

      // Skip objects at origin (invalid position)
      if (_occlusionWorldPos.lengthSq() < 0.01) return;

      const isOccluded = earthLayer.isOccluded(_occlusionWorldPos);

      // Only touch the DOM / Three.js object when the occlusion state changed.
      // Unconditional per-frame writes re-dirty the object and thrash CSS2D
      // style properties even for a static camera.
      const state = obj.userData as OcclusionState;
      if (state.__lastOccluded === isOccluded) return;
      state.__lastOccluded = isOccluded;

      // CSS2DObject has element property
      const css2dObj = obj as THREE.Object3D & { element?: HTMLElement };
      if (css2dObj.element) {
        css2dObj.element.style.opacity = isOccluded ? '0' : '';
        css2dObj.element.style.pointerEvents = isOccluded ? 'none' : '';
      }

      // Sprites and other 3D objects
      if (obj instanceof THREE.Sprite || obj instanceof THREE.Mesh) {
        obj.visible = !isOccluded;
      }

      // Line segments (flag lines connecting markers to labels)
      if (obj instanceof THREE.LineSegments) {
        obj.visible = !isOccluded;
      }
    });
  }

  function isOccludedByEarth(position: THREE.Vector3): boolean {
    if (!hubbleModeEnabled) return false;
    return earthLayer.isOccluded(position);
  }

  function getMoonPositionJWST(): { x: number; y: number; z: number } | null {
    if (!jwstModeEnabled) return null;
    const pos = jwstLayer.getMoonPosition();
    return pos ? { x: pos.x, y: pos.y, z: pos.z } : null;
  }

  function getEarthPositionJWST(): { x: number; y: number; z: number } | null {
    if (!jwstModeEnabled) return null;
    const pos = jwstLayer.getEarthPosition();
    if (pos) {
      return { x: pos.x, y: pos.y, z: pos.z };
    }
    // Fallback: if lastEarthPosition not set yet, use Sun direction directly
    // (Earth appears in Sun's direction from L2)
    const sunPos = bodiesLayer.getSunPosition();
    const len = Math.sqrt(sunPos.x * sunPos.x + sunPos.y * sunPos.y + sunPos.z * sunPos.z);
    if (len === 0) return null;
    return { x: sunPos.x / len, y: sunPos.y / len, z: sunPos.z / len };
  }

  function getSunPosition(): THREE.Vector3 {
    return bodiesLayer.getSunPosition();
  }

  function getMoonPosition(): THREE.Vector3 {
    return bodiesLayer.getMoonPosition();
  }

  const _fxZenith = new THREE.Vector3();
  const _fxNorth = new THREE.Vector3();
  const _fxEast = new THREE.Vector3();
  const _fxSun = new THREE.Vector3();
  const _fxMoon = new THREE.Vector3();

  function updateSkyEffects(latitude: number, lst: number, jd: number): void {
    horizontalDirectionInto(_fxZenith, 90, 0, lst, latitude, jd);
    horizontalDirectionInto(_fxNorth, 0, 0, lst, latitude, jd);
    horizontalDirectionInto(_fxEast, 0, 90, lst, latitude, jd);
    bodiesLayer.copySunPositionInto(_fxSun);
    bodiesLayer.copyMoonPositionInto(_fxMoon);
    skyEffectsLayer.update(_fxZenith, _fxNorth, _fxEast, _fxSun, _fxMoon, jd);
  }

  function copySunPositionInto(out: THREE.Vector3): void {
    bodiesLayer.copySunPositionInto(out);
  }

  function copyMoonPositionInto(out: THREE.Vector3): void {
    bodiesLayer.copyMoonPositionInto(out);
  }

  // Remote viewpoint methods
  function setRemoteViewpoint(x: number, y: number, z: number, distanceAU: number): void {
    remoteViewLayer.setViewpoint(x, y, z, distanceAU);
    bodiesLayer.setRemoteViewActive(true);  // Hide normal body renderings
  }

  function clearRemoteViewpoint(): void {
    remoteViewLayer.clearViewpoint();
    bodiesLayer.setRemoteViewActive(false);  // Restore normal body renderings
  }

  function isRemoteViewpointActive(): boolean {
    return remoteViewLayer.isActive();
  }

  function updateRemoteView(
    fov: number,
    heliocentricBodies?: Map<string, { x: number; y: number; z: number }>
  ): void {
    if (remoteViewLayer.isActive()) {
      const canvasHeight = ctx.container.clientHeight;
      remoteViewLayer.update(fov, canvasHeight, camera, heliocentricBodies);
    }
  }

  function render(): void {
    eclipseLayer.updateTime();
    renderer.render(scene, camera);
    labelRenderer.render(scene, camera);
  }

  function isCoronaActive(): boolean {
    return eclipseLayer.isCoronaActive();
  }

  function hasFadesInProgress(): boolean {
    return labelManager.hasFadesInProgress();
  }

  function resize(width: number, height: number): void {
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    labelRenderer.setSize(width, height);
    // Refresh the cached container height (used by the deep-fields and DSO
    // per-frame updates) once per resize instead of reading it every frame.
    cachedCanvasHeight = ctx.container.clientHeight;
  }

  return {
    scene,
    camera,
    renderer,
    updateFromEngine,
    setConstellationsVisible,
    setLabelsVisible,
    setOrbitsVisible,
    focusOrbit,
    computeOrbits,
    setMilkyWayVisibility,
    updateDSOs,
    setDSOsVisible,
    updateDeepFields,
    setDeepFieldsVisible,
    setDeepFieldOpacity,
    pickDeepField,
    setFocusedDeepField,
    setMeteorShowersVisible,
    updateMeteorShowers,
    getActiveMeteorShowers,
    getRenderedStarCount,
    updateEclipse,
    setGroundPlaneVisible,
    updateGroundPlaneOrientation,
    updateGroundPlaneForTime,
    setStarOverrides,
    clearStarOverrides,
    setScintillationEnabled,
    setSkyEffectsEnabled: skyEffectsLayer.setEnabled,
    setCloudAmount: skyEffectsLayer.setCloudAmount,
    setCrystalPreset: skyEffectsLayer.setCrystalPreset,
    updateSkyEffects,
    setScintillationIntensity,
    updateScintillation,
    setSatellitesVisible,
    getSatellitePosition: getSatellitePositionFn,
    isSatelliteVisible,
    setISSVisible,
    isISSVisible,
    hasISSData,
    setHorizonCulling,
    updateHorizonZenith,
    setObserverSatellite,
    setHubbleMode,
    setHubbleEarthAvailable,
    setJWSTMode,
    setJWSTBodiesVisible,
    updateJWST,
    getEarthPositionJWST,
    getMoonPositionJWST,
    getSunPosition,
    getMoonPosition,
    copySunPositionInto,
    copyMoonPositionInto,
    setRemoteViewpoint,
    clearRemoteViewpoint,
    isRemoteViewpointActive,
    updateRemoteView,
    updateEarthPosition,
    updateEarthRotation,
    updateEarthSunDirection,
    updateLabelOcclusion,
    isOccludedByEarth,
    render,
    resize,
    isCoronaActive,
    hasFadesInProgress,
  };
}
