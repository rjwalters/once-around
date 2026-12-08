import "./styles.css";
import { isCrystalPreset } from "./sky-effects-config";
import * as THREE from "three";
import { createEngine, getBodiesPositionBuffer, getMinorBodiesBuffer, getCometsBuffer, getSatellitePosition, loadAllSatelliteEphemerides } from "./engine";
import { createRenderer } from "./renderer";
import { createCelestialControls } from "./controls";
import { setupUI, applyTimeToEngine } from "./ui";
import { createVideoMarkersLayer, createVideoPopup, type VideoPlacement } from "./videos";
import { loadSettings, createSettingsSaver } from "./settings";
import { createLocationManager, formatObservingLocation, type ObserverLocation } from "./location";
import type { SkyEngine } from "./wasm/sky_engine";
import { createTimeControls, formatDatetimeLocal } from "./time-controls";
import { createARClock } from "./ar-clock";
import { setupSimpleModal, setupModalClose } from "./modal-utils";
import { createViewModeManager, type ViewIndicatorInfo } from "./view-mode";
import { SATELLITE_HUBBLE, SATELLITE_ISS } from "./satellites-config";
import type { ViewMode } from "./controls/types";
import { formatLST } from "./coordinate-utils";
import { createARModeManager, type ARModeManager } from "./ar-mode";
import { magneticDeclination } from "./geometry/magnetic-declination";
import { createLocationUI } from "./location-ui";
import { setupTourUI } from "./tour-ui";
import { getTourById } from "./tourData";
import { createCoordinateDisplay } from "./coordinate-display";
import { setupVideoMarkerInteractions } from "./video-marker-interactions";
import { createEclipseHandler } from "./eclipse-handler";
import { setupInfoModals } from "./info-modals";
import { setupKeyboardHandler } from "./keyboard-handler";
import { renderShortcutHelp } from "./keyboard-shortcuts";
import { setupOrbitFocus } from "./orbit-focus";
import { readUrlState, createUrlStateUpdater, createUrlObjectTracker, type UrlState } from "./url-state";
import { ISSPassesUI } from "./iss-passes-ui";
import { passJumpTime } from "./iss-passes";
import { RiseSetUI } from "./rise-set-ui";
import {
  getBodyPositions,
  positionToRaDec,
  calculateSunMoonSeparation,
  type BodyPositions,
} from "./body-positions";
import { setupTourSystem } from "./tour-setup";
import { setupSearch } from "./search-setup";
import { setupSkyGallery, type SkyGallery } from "./sky-gallery";
import { findSkyImage } from "./sky-images";
import { createAnimationLoop } from "./animation-loop";
import { createRenderScheduler } from "./render-scheduler";
import { createGuideStarLock } from "./guide-star";
import { showToast } from "./toast";

// Build-time constants injected by Vite
declare const __BUILD_TIME__: string;
declare const __GIT_COMMIT__: string;

// Helper to get body positions from engine
function getBodyPositionsFromEngine(engine: SkyEngine): BodyPositions {
  return getBodyPositions({
    bodies: getBodiesPositionBuffer(engine),
    minorBodies: getMinorBodiesBuffer(engine),
    comets: getCometsBuffer(engine),
  });
}

async function main(): Promise<void> {
  console.log("Initializing Once Around...");

  // Get container
  const container = document.getElementById("app");
  if (!container) {
    throw new Error("Container #app not found");
  }

  // Initialize WASM engine
  console.log("Loading sky engine...");
  const engine = await createEngine();
  console.log(
    `Engine loaded: ${engine.total_stars()} stars, ${engine.visible_stars()} visible`
  );

  // Load saved settings
  const settings = loadSettings();
  const settingsSaver = createSettingsSaver();

  // Set initial observer location for topocentric Moon corrections
  engine.set_observer_location(settings.observerLatitude, settings.observerLongitude);

  // Render-on-demand scheduler. Every code path that changes something the
  // renderer draws must call requestRender(); the animation loop skips the
  // WebGL + CSS2D render calls on clean, static frames. Starts dirty so the
  // first frame always renders. Created before the renderer so lazily-loaded
  // layer textures can request a repaint when they arrive (issue #5).
  const renderScheduler = createRenderScheduler();
  const requestRender = renderScheduler.requestRender;

  // Create Three.js renderer
  const renderer = createRenderer(container, requestRender);

  // Helper to update rendered star count display
  const starCountEl = document.getElementById("star-count");
  function updateRenderedStars(): void {
    if (starCountEl) {
      starCountEl.textContent = renderer.getRenderedStarCount().toLocaleString();
    }
  }

  // Create camera controls
  const controls = createCelestialControls(
    renderer.camera,
    renderer.renderer.domElement
  );

  // Read URL state (takes precedence over localStorage)
  const urlState = readUrlState();
  const updateUrlState = createUrlStateUpdater();
  const urlObjectTracker = createUrlObjectTracker();
  const hasUrlState = urlState.ra !== undefined || urlState.dec !== undefined;

  // Restore camera state from settings or URL
  if (hasUrlState && urlState.ra !== undefined && urlState.dec !== undefined) {
    // URL has position - set FOV first, then look at RA/Dec
    const fov = urlState.fov ?? settings.fov;
    controls.setCameraState({
      quaternion: settings.cameraQuaternion, // Start with saved quaternion (will be overwritten)
      fov,
    });
    controls.lookAtRaDec(urlState.ra, urlState.dec);
  } else {
    // Use saved settings
    controls.setCameraState({
      quaternion: settings.cameraQuaternion,
      fov: urlState.fov ?? settings.fov,
    });
  }

  // Initial render from engine (pass FOV for consistent LOD)
  const initialFov = urlState.fov ?? settings.fov;
  renderer.updateFromEngine(engine, initialFov);

  // Track current RA/Dec for URL updates
  let currentRaDec = { ra: 0, dec: 0 };

  // ============================================================================
  // Tour System
  // ============================================================================

  // Location manager holder - set later when locationManager is created
  let locationManagerRef: {
    getLocation: () => { latitude: number; longitude: number; name?: string };
    setLocation: (location: { latitude: number; longitude: number; name?: string }) => void;
  } | null = null;

  // View mode manager holder - set later when viewModeManager is created
  let viewModeManagerRef: {
    getMode: () => 'geocentric' | 'topocentric' | 'hubble' | 'jwst';
    setMode: (mode: 'geocentric' | 'topocentric' | 'hubble' | 'jwst') => void;
    updateTopocentricParamsForTime: (date: Date) => void;
    lockAndSetMode: (mode: 'geocentric' | 'topocentric' | 'hubble' | 'jwst') => 'geocentric' | 'topocentric' | 'hubble' | 'jwst';
    unlockAndRestoreMode: (mode: 'geocentric' | 'topocentric' | 'hubble' | 'jwst') => void;
    setIndicatorLabel: (info: ViewIndicatorInfo | null) => void;
  } | null = null;

  // Guide-star lock holder - set later when guideStarLock is created, referenced
  // from the view-mode change callback (which is defined before creation).
  let guideStarLockRef: {
    onViewModeChange: (mode: 'geocentric' | 'topocentric' | 'hubble' | 'jwst') => void;
    release: () => void;
  } | null = null;

  // Sky image gallery - set once the deep-field checkbox is wired up, but
  // referenced earlier by the tour callbacks (a tour can start during init).
  let skyGalleryRef: SkyGallery | null = null;

  // Track current date (set later after initialization)
  let currentDate = new Date();
  let arModeManagerRef: ARModeManager | null = null;

  // ---------------------------------------------------------------------------
  // Observer frame: surface observer vs Earth's centre
  // ---------------------------------------------------------------------------
  // Only Topocentric view has an observer standing somewhere on the surface.
  // Geocentric / Hubble / JWST place the observer at Earth's centre, so the
  // Moon and satellites must not depend on the observer location there, and
  // the location controls are hidden. Features that are about a place on the
  // surface (solar eclipses) switch to Topocentric view rather than bending
  // this rule.
  function syncObserverFrame(mode: ViewMode): void {
    const surface = mode === 'topocentric';

    const locationSection = document.getElementById("location-section");
    if (locationSection) locationSection.style.display = surface ? '' : 'none';

    // Aboard Hubble, its own marker is not part of the sky.
    const aboardChanged = renderer.setObserverSatellite(
      mode === 'hubble' ? SATELLITE_HUBBLE : null
    );

    if (engine.observer_parallax() !== surface) {
      engine.set_observer_parallax(surface);
      engine.recompute();
    } else if (!aboardChanged) {
      return;
    }
    renderer.updateFromEngine(engine, renderer.camera.fov);
    const bodyPos = getBodyPositionsFromEngine(engine);
    videoMarkersRef?.updateMovingPositions(bodyPos);
    const sunMoonSep = calculateSunMoonSeparation(bodyPos);
    if (sunMoonSep !== null) renderer.updateEclipse(sunMoonSep);
    requestRender();
  }

  const { tourEngine, handleTourInterrupt } = setupTourSystem({
    engine,
    renderer,
    controls,
    getViewModeManager: () => viewModeManagerRef,
    getBodyPositions: () => getBodyPositionsFromEngine(engine),
    getCurrentDate: () => currentDate,
    getLocationManager: () => locationManagerRef,
    getDefaultLocation: () => ({
      latitude: settings.observerLatitude,
      longitude: settings.observerLongitude,
    }),
    getMagnitude: () => {
      const magInput = document.getElementById("magnitude") as HTMLInputElement | null;
      return magInput ? parseFloat(magInput.value) : 6.5;
    },
    // Release any FGS guide-star lock when a tour starts: most tours carry no
    // viewMode, so the view-mode-change release path never fires, and a lingering
    // lock would keep snapping the camera back onto the guide star during the
    // tour's keyframe dwells.
    onTourStart: (tour) => {
      arModeManagerRef?.disable();
      guideStarLockRef?.release();
      if (tour.showSkyImages) skyGalleryRef?.showImages();
      // Stop any in-flight gallery zoom so it can't fight the tour's FOV.
      controls.animateFov(controls.getFov(), 0);
    },
    // Tours that feature sky images open each image's info card on arrival.
    onSkyImageKeyframe: (imageId) => {
      const field = findSkyImage(imageId);
      if (field) skyGalleryRef?.showCard(field);
    },
    // Tours drive the engine clock directly; keep the app clock and the
    // Topocentric sidereal time in step with it.
    onTimeChange: (date) => {
      currentDate = date;
      viewModeManagerRef?.updateTopocentricParamsForTime(date);
    },
    // A tour's camera and location already reach the URL and saved settings;
    // persist the time it ended on too, so a reload or shared link shows the
    // same scene instead of the tour's pointing at the pre-tour time.
    onTourEnd: () => {
      settingsSaver.save({ datetime: currentDate.toISOString() });
      updateUrlState({ t: currentDate.toISOString() });
    },
  });

  // Add listeners for user interactions that should pause tour
  renderer.renderer.domElement.addEventListener("mousedown", handleTourInterrupt);
  renderer.renderer.domElement.addEventListener("wheel", handleTourInterrupt);
  renderer.renderer.domElement.addEventListener("touchstart", handleTourInterrupt);

  // Save camera changes (debounced) and update URL
  controls.onCameraChange = () => {
    // Any camera movement (drag, zoom, keyboard, programmatic jump, controls
    // fly-to animation, or AR device orientation) routes through here — mark
    // the scene dirty so the next frame re-renders.
    requestRender();
    const state = controls.getCameraState();
    settingsSaver.save({
      cameraQuaternion: state.quaternion,
      fov: state.fov,
    });

    // Use getRaDec() which correctly handles topocentric mode (Alt/Az → RA/Dec)
    currentRaDec = controls.getRaDec();

    // Update URL with current view state
    updateUrlState({
      ra: currentRaDec.ra,
      dec: currentRaDec.dec,
      fov: state.fov,
    });
    // An ?object= deep link only describes the view while it is on that object.
    if (urlObjectTracker.hasLeftTarget(currentRaDec.ra, currentRaDec.dec, state.fov, controls.isAnimating())) {
      updateUrlState({ object: "" });
    }
  };

  // Debounced star LOD update for zooming (updateFromEngine is expensive)
  let fovUpdateTimeout: ReturnType<typeof setTimeout> | null = null;
  let pendingFov: number | null = null;

  function debouncedFovUpdate(fov: number): void {
    pendingFov = fov;
    if (fovUpdateTimeout === null) {
      fovUpdateTimeout = setTimeout(() => {
        if (pendingFov !== null) {
          renderer.updateFromEngine(engine, pendingFov);
          // Update DSO sizes based on new FOV
          const magInput = document.getElementById("magnitude") as HTMLInputElement | null;
          const mag = magInput ? parseFloat(magInput.value) : 6.5;
          renderer.updateDSOs(pendingFov, mag);
          requestRender();
        }
        fovUpdateTimeout = null;
        pendingFov = null;
      }, 150); // Wait 150ms after last zoom before updating stars
    }
  }

  // Update star LOD when FOV changes (zooming) - debounced for performance
  controls.onFovChange = (fov: number) => {
    // FOV change repaints immediately; the debounced updateFromEngine below
    // will request another render once the star LOD is recomputed.
    requestRender();
    debouncedFovUpdate(fov);
  };

  // Get UI elements for settings restoration
  const datetimeInput = document.getElementById("datetime") as HTMLInputElement | null;
  const magnitudeInput = document.getElementById("magnitude") as HTMLInputElement | null;

  // Restore datetime from URL or settings (URL takes precedence)
  // This initialDate will be used for currentDate to ensure consistency
  let initialDate = new Date(); // Default to now
  const initialDateStr = urlState.t ?? settings.datetime;
  if (initialDateStr) {
    try {
      const savedDate = new Date(initialDateStr);
      if (!isNaN(savedDate.getTime())) {
        initialDate = savedDate;
      }
    } catch {
      // Ignore invalid date, use default
    }
  }

  // Set the datetime input to show the initial date in local time
  if (datetimeInput) {
    datetimeInput.value = formatDatetimeLocal(initialDate);
  }

  // Apply the initial date to the engine
  applyTimeToEngine(engine, initialDate);
  engine.recompute();

  // Restore magnitude from URL or settings (URL takes precedence)
  const initialMag = urlState.mag ?? settings.magnitude;
  if (magnitudeInput) {
    magnitudeInput.value = String(initialMag);
    engine.set_mag_limit(initialMag);
    engine.recompute();
  }

  // ---------------------------------------------------------------------------
  // Time step controls
  // ---------------------------------------------------------------------------
  const timeControls = datetimeInput ? createTimeControls({
    datetimeInput,
    onBeforeTimeChange: () => arModeManagerRef?.disable(),
    getCurrentDate: () => currentDate,
    // Hoisted declaration; only invoked on user input, after initialization.
    onTimeChange: (date) => updateObservationTime(date, true),
  }) : null;
  timeControls?.setupEventListeners();

  // ---------------------------------------------------------------------------
  // Next Total Eclipse handler (used by dynamically generated button)
  // ---------------------------------------------------------------------------
  const handleNextEclipseClick = createEclipseHandler({
    getDatetimeInputValue: () => datetimeInput?.value,
    setDatetimeInputValue: (value) => { if (datetimeInput) datetimeInput.value = value; },
    stopTimePlayback: () => {
      arModeManagerRef?.disable();
      timeControls?.stopPlayback();
    },
    // Shared observation-time path (hoisted declaration; only invoked at
    // event time, after riseSetUI etc. are initialized).
    setObservationTime: (date) => updateObservationTime(date, true),
    getBodyPositions: () => getBodyPositionsFromEngine(engine),
    positionToRaDec,
    calculateSunMoonSeparation,
    animateToRaDec: (ra, dec, dur) => controls.animateToRaDec(ra, dec, dur),
    getObserverLocation: () => ({
      latitude: settings.observerLatitude,
      longitude: settings.observerLongitude,
    }),
    setObserverLocation: (location) => locationManagerRef?.setLocation(location),
    // A solar eclipse only makes sense for an observer on the surface.
    enterSurfaceView: () => {
      // A running tour may hold the view-mode lock; end it first.
      if (tourEngine.isActive()) tourEngine.stop();
      if (viewModeManagerRef && viewModeManagerRef.getMode() !== 'topocentric') {
        viewModeManagerRef.setMode('topocentric');
      }
    },
  });

  // Update display after restoring settings (pass saved FOV for consistent LOD)
  renderer.updateFromEngine(engine, settings.fov);
  renderer.setMilkyWayVisibility(settings.magnitude);

  // ISS Passes UI (initialized after ephemerides load)
  let issPassesUI: ISSPassesUI | null = null;

  // Load satellite ephemerides in background (non-blocking)
  // Store promise so search index can rebuild after satellites are available
  const satellitesLoadedPromise = loadAllSatelliteEphemerides(engine).then(() => {
    console.log("Satellite ephemerides loaded - satellite tracking enabled");
    // Defer heavy update to avoid blocking interaction
    setTimeout(() => {
      renderer.updateFromEngine(engine, renderer.camera.fov);
      requestRender();
    }, 0);

    // Initialize ISS pass predictions UI
    issPassesUI = new ISSPassesUI({
      containerId: 'iss-passes-section',
      onPassClick: (pass) => {
        // Jump to the pass rise time, to the second: a pass can be shorter
        // than a minute, and the minute it starts in begins with the ISS
        // still below the horizon.
        const datetimeInput = document.getElementById("datetime") as HTMLInputElement;
        if (datetimeInput) {
          datetimeInput.value = formatDatetimeLocal(passJumpTime(pass));
          datetimeInput.dispatchEvent(new Event('change'));
          // The change handler has recomputed the sky for that instant, so
          // turn to where the ISS now is (same transform as the search path).
          const iss = getSatellitePosition(engine, SATELLITE_ISS);
          if (iss.aboveHorizon) {
            const { ra, dec } = positionToRaDec({ x: -iss.x, y: iss.z, z: iss.y });
            controls.animateToRaDec(ra, dec, 1000);
          }
        }
      },
      minAltitude: 10,
      maxPasses: 10
    });
    issPassesUI.setEngine(engine);
    // Show if the view is topocentric now. The live mode, not the one the page
    // loaded with: the user (or an eclipse jump) may have switched while the
    // ephemerides were still loading, and that switch found no panel to show.
    const currentMode = settings.viewMode ?? 'geocentric';
    const urlViewMode = urlState.view === 'topo' ? 'topocentric' : urlState.view === 'geo' ? 'geocentric' : urlState.view;
    issPassesUI.setVisible((viewModeManagerRef?.getMode() ?? (urlViewMode || currentMode)) === 'topocentric');
  });

  // Update currentDate to use initialDate from restoration
  currentDate = initialDate;

  // Rise/Set Times UI (sun/moon/planet observing times for the selected date).
  // Independent of satellite ephemerides, so it is wired up immediately. Shown
  // only in topocentric mode; recomputes on location/date/mode change (see below).
  const riseSetUI = new RiseSetUI({
    containerId: "rise-set-section",
    onTimeClick: (time: Date) => {
      const datetimeInput = document.getElementById("datetime") as HTMLInputElement | null;
      if (datetimeInput) {
        const pad = (n: number) => n.toString().padStart(2, "0");
        datetimeInput.value =
          `${time.getFullYear()}-${pad(time.getMonth() + 1)}-${pad(time.getDate())}` +
          `T${pad(time.getHours())}:${pad(time.getMinutes())}`;
        datetimeInput.dispatchEvent(new Event("change"));
      }
    },
  });
  riseSetUI.setEngine(engine);
  riseSetUI.setDate(initialDate);

  // Reference to video markers layer (set later after creation)
  let videoMarkersRef: { updateMovingPositions: (bodyPositions: BodyPositions) => void } | null = null;

  // Orbit focus handler (set later, used by checkbox handler)
  let orbitFocus: { resetFocus: () => void } | null = null;

  // Live observation and manual time changes share the same engine/sky update.
  // Only manual changes persist a timestamp or update the share URL.
  function updateObservationTime(date: Date, persist: boolean): void {
    currentDate = date;
    applyTimeToEngine(engine, date);
    engine.recompute();
    renderer.updateFromEngine(engine, renderer.camera.fov);
    updateRenderedStars();
    // Update topocentric parameters (LST changes with time)
    viewModeManager.updateTopocentricParamsForTime(date);
    // Recompute orbits if they are visible
    if (orbitsCheckbox?.checked) {
      void renderer.computeOrbits(engine, currentDate);
    }
    // Update moving video markers (planets)
    const bodyPos = getBodyPositionsFromEngine(engine);
    if (videoMarkersRef) {
      videoMarkersRef.updateMovingPositions(bodyPos);
    }
    // Update meteor showers (radiant positions drift slightly, activity changes with date)
    renderer.updateMeteorShowers(date);

    const eclipseBanner = document.getElementById("eclipse-banner");
    if (eclipseBanner) {
      eclipseBanner.classList.add("hidden");
    }

    // Update eclipse rendering (corona visibility based on actual separation)
    const sunMoonSep = calculateSunMoonSeparation(bodyPos);
    if (sunMoonSep !== null) {
      renderer.updateEclipse(sunMoonSep);
    }
    // Update rise/set times (recomputes only when the civil date changes,
    // so scrubbing the time slider within a day does no extra work).
    riseSetUI.setDate(date);
    if (persist) {
      settingsSaver.save({ datetime: date.toISOString() });
      updateUrlState({ t: date.toISOString() });
    }
    requestRender();
  }

  // Setup UI
  setupUI(engine, {
    onTimeChange: (date: Date) => {
      arModeManagerRef?.disable();
      updateObservationTime(date, true);
    },
    onMagnitudeChange: (mag: number) => {
      engine.set_mag_limit(mag);
      engine.recompute();
      renderer.updateFromEngine(engine, renderer.camera.fov);
      renderer.setMilkyWayVisibility(mag);
      updateRenderedStars();
      // Update DSO visibility based on new magnitude limit
      const currentFov = controls.getCameraState().fov;
      renderer.updateDSOs(currentFov, mag);
      settingsSaver.save({ magnitude: mag });
      // Update URL with new magnitude
      updateUrlState({ mag });
      requestRender();
    },
  });

  // Constellation checkbox
  const constellationCheckbox = document.getElementById("constellations") as HTMLInputElement | null;
  if (constellationCheckbox) {
    // Restore from settings
    constellationCheckbox.checked = settings.constellationsVisible;
    renderer.setConstellationsVisible(settings.constellationsVisible);

    constellationCheckbox.addEventListener("change", () => {
      renderer.setConstellationsVisible(constellationCheckbox.checked);
      settingsSaver.save({ constellationsVisible: constellationCheckbox.checked });
      requestRender();
    });
  }

  // Labels checkbox
  const labelsCheckbox = document.getElementById("labels") as HTMLInputElement | null;
  if (labelsCheckbox) {
    // Restore from settings
    labelsCheckbox.checked = settings.labelsVisible;
    renderer.setLabelsVisible(settings.labelsVisible);

    labelsCheckbox.addEventListener("change", () => {
      renderer.setLabelsVisible(labelsCheckbox.checked);
      // Per-label visibility is only written by the layer updates
      renderer.updateFromEngine(engine, renderer.camera.fov);
      settingsSaver.save({ labelsVisible: labelsCheckbox.checked });
      requestRender();
    });
  }

  // ---------------------------------------------------------------------------
  // Video markers layer
  // ---------------------------------------------------------------------------
  const videoPopup = createVideoPopup();

  // Get current body positions for matching moving object videos to planets
  const bodyPositions = getBodyPositionsFromEngine(engine);

  // Synchronous: returns an empty, hidden marker layer immediately and populates
  // it from the shared /videos.json fetch in the background (issue #6). Nothing
  // downstream needs resolved markers at init, so the render loop and loading
  // overlay no longer wait on this network request.
  const videoMarkers = createVideoMarkersLayer(
    renderer.scene,
    (video: VideoPlacement) => {
      videoPopup.show(video);
    },
    bodyPositions,
    // Markers are added to an already-live, render-on-demand scene (PR #31), so
    // request a render once they populate to make them appear without a user
    // interaction.
    requestRender
  );

  // Set reference for time change updates
  videoMarkersRef = videoMarkers;

  // Videos checkbox
  const videosCheckbox = document.getElementById("videos") as HTMLInputElement | null;
  if (videosCheckbox) {
    // Restore from settings
    videosCheckbox.checked = settings.videosVisible;
    videoMarkers.setVisible(settings.videosVisible);
    videoMarkers.setLabelsVisible(settings.videosVisible);

    videosCheckbox.addEventListener("change", () => {
      videoMarkers.setVisible(videosCheckbox.checked);
      videoMarkers.setLabelsVisible(videosCheckbox.checked);
      settingsSaver.save({ videosVisible: videosCheckbox.checked });
      requestRender();
    });
  }

  // Orbits checkbox
  const orbitsCheckbox = document.getElementById("orbits") as HTMLInputElement | null;
  // Track if we need to compute orbits after loading (deferred for performance)
  let deferredOrbitsCompute = false;
  if (orbitsCheckbox) {
    // Restore from settings
    orbitsCheckbox.checked = settings.orbitsVisible;
    renderer.setOrbitsVisible(settings.orbitsVisible);

    // Defer orbit computation until after loading overlay is dismissed
    // Computing 840 ephemeris points synchronously blocks the main thread
    if (settings.orbitsVisible) {
      deferredOrbitsCompute = true;
    }

    orbitsCheckbox.addEventListener("change", () => {
      renderer.setOrbitsVisible(orbitsCheckbox.checked);
      // Compute orbits when turning on (they may not have been computed yet)
      if (orbitsCheckbox.checked) {
        void renderer.computeOrbits(engine, currentDate);
      }
      // Clear any focused orbit when toggling
      orbitFocus?.resetFocus();
      settingsSaver.save({ orbitsVisible: orbitsCheckbox.checked });
      requestRender();
    });
  }

  // DSOs (deep sky objects) checkbox
  const dsosCheckbox = document.getElementById("dsos") as HTMLInputElement | null;
  if (dsosCheckbox) {
    // Restore from settings
    dsosCheckbox.checked = settings.dsosVisible ?? false;
    renderer.setDSOsVisible(settings.dsosVisible ?? false);

    // Initialize DSO positions if restored as visible
    if (settings.dsosVisible) {
      const currentFov = controls.getCameraState().fov;
      const currentMag = magnitudeInput ? parseFloat(magnitudeInput.value) : 6.5;
      renderer.updateDSOs(currentFov, currentMag);
    }

    dsosCheckbox.addEventListener("change", () => {
      renderer.setDSOsVisible(dsosCheckbox.checked);
      // Update DSOs immediately when toggled on
      if (dsosCheckbox.checked) {
        const currentFov = controls.getCameraState().fov;
        const currentMag = magnitudeInput ? parseFloat(magnitudeInput.value) : 6.5;
        renderer.updateDSOs(currentFov, currentMag);
      }
      settingsSaver.save({ dsosVisible: dsosCheckbox.checked });
      requestRender();
    });
  }

  // Deep fields (Hubble/JWST imagery) checkbox
  const deepFieldsCheckbox = document.getElementById("deep-fields") as HTMLInputElement | null;
  if (deepFieldsCheckbox) {
    // Restore from settings
    deepFieldsCheckbox.checked = settings.deepFieldsVisible ?? false;
    renderer.setDeepFieldsVisible(settings.deepFieldsVisible ?? false);

    // Initialize deep field positions if restored as visible
    if (settings.deepFieldsVisible) {
      const currentFov = controls.getCameraState().fov;
      renderer.updateDeepFields(currentFov);
    }

    deepFieldsCheckbox.addEventListener("change", () => {
      applyDeepFieldsVisible(deepFieldsCheckbox.checked);
    });
  }

  /** Show/hide the sky image layer, keeping checkbox, settings and frame in step. */
  function applyDeepFieldsVisible(visible: boolean): void {
    if (deepFieldsCheckbox) deepFieldsCheckbox.checked = visible;
    renderer.setDeepFieldsVisible(visible);
    // Update deep fields immediately when toggled on
    if (visible) {
      renderer.updateDeepFields(controls.getCameraState().fov);
    }
    settingsSaver.save({ deepFieldsVisible: visible });
    requestRender();
  }

  // Sky image gallery, info card, click-to-identify and blink compare
  const skyGallery = setupSkyGallery({
    canvas: renderer.renderer.domElement,
    enableImages: () => {
      if (!deepFieldsCheckbox?.checked) applyDeepFieldsVisible(true);
    },
    animateToRaDec: (ra, dec, ms) => controls.animateToRaDec(ra, dec, ms),
    animateFov: (fov, ms) => controls.animateFov(fov, ms),
    setImageOpacity: (opacity) => {
      renderer.setDeepFieldOpacity(opacity);
      requestRender();
    },
    pickImage: (x, y) => renderer.pickDeepField(x, y),
    setFocusedImage: (id) => {
      renderer.setFocusedDeepField(id);
      requestRender();
    },
  });
  skyGalleryRef = skyGallery;

  // Meteor showers checkbox
  const meteorShowersCheckbox = document.getElementById("meteor-showers") as HTMLInputElement | null;
  if (meteorShowersCheckbox) {
    // Restore from settings
    meteorShowersCheckbox.checked = settings.meteorShowersVisible ?? false;
    renderer.setMeteorShowersVisible(settings.meteorShowersVisible ?? false);

    // Initialize meteor shower positions if restored as visible
    if (settings.meteorShowersVisible) {
      renderer.updateMeteorShowers(currentDate);
    }

    meteorShowersCheckbox.addEventListener("change", () => {
      renderer.setMeteorShowersVisible(meteorShowersCheckbox.checked);
      // Update meteor showers immediately when toggled on
      if (meteorShowersCheckbox.checked) {
        renderer.updateMeteorShowers(currentDate);
      }
      settingsSaver.save({ meteorShowersVisible: meteorShowersCheckbox.checked });
      requestRender();
    });
  }

  // ISS (International Space Station) checkbox
  const issCheckbox = document.getElementById("iss") as HTMLInputElement | null;
  if (issCheckbox) {
    // Restore from settings
    issCheckbox.checked = settings.issVisible ?? true;
    renderer.setISSVisible(settings.issVisible ?? true);

    issCheckbox.addEventListener("change", () => {
      renderer.setISSVisible(issCheckbox.checked);
      settingsSaver.save({ issVisible: issCheckbox.checked });
      requestRender();
    });
  }

  // Night vision mode checkbox
  const nightVisionCheckbox = document.getElementById("night-vision") as HTMLInputElement | null;

  function setNightVision(enabled: boolean): void {
    document.body.classList.toggle("night-vision", enabled);
    if (nightVisionCheckbox) {
      nightVisionCheckbox.checked = enabled;
    }
    settingsSaver.save({ nightVisionEnabled: enabled });
    // Night vision is a CSS filter on the canvas (no WebGL repaint strictly
    // required), but request a frame so the change is reflected promptly.
    requestRender();
  }

  if (nightVisionCheckbox) {
    // Restore from settings
    const initialNightVision = settings.nightVisionEnabled ?? false;
    nightVisionCheckbox.checked = initialNightVision;
    document.body.classList.toggle("night-vision", initialNightVision);

    nightVisionCheckbox.addEventListener("change", () => {
      setNightVision(nightVisionCheckbox.checked);
    });
  }

  // Horizon/ground plane checkbox
  const horizonCheckbox = document.getElementById("horizon") as HTMLInputElement | null;
  if (horizonCheckbox) {
    // Restore from settings
    const initialHorizon = settings.horizonVisible ?? false;
    horizonCheckbox.checked = initialHorizon;
    renderer.setGroundPlaneVisible(initialHorizon);

    // Initialize ground plane orientation with location from settings
    renderer.updateGroundPlaneOrientation(settings.observerLatitude, settings.observerLongitude);

    horizonCheckbox.addEventListener("change", () => {
      applyHorizonToggle(horizonCheckbox.checked);
    });
  }

  // The shared checkbox (and the H key) toggles what its label names in the
  // current mode: Earth in Hubble, the Sun/Earth/Moon layer in JWST, and the
  // observer's ground plane otherwise. Only the ground choice is persisted.
  function applyHorizonToggle(checked: boolean): void {
    const mode = viewModeManager.getMode();
    if (mode === 'hubble') {
      renderer.setHubbleMode(checked);
    } else if (mode === 'jwst') {
      renderer.setJWSTBodiesVisible(checked);
    } else {
      renderer.setGroundPlaneVisible(checked);
      settingsSaver.save({ horizonVisible: checked });
    }
    requestRender();
  }

  // ---------------------------------------------------------------------------
  // View Mode Toggle (Geocentric vs Topocentric)
  // ---------------------------------------------------------------------------
  // Atmospheric seeing control
  const seeingControl = document.getElementById("seeing-control") as HTMLDivElement | null;
  const seeingSelect = document.getElementById("seeing-select") as HTMLSelectElement | null;

  // Initialize seeing intensity from settings or default
  const initialSeeingIntensity = settings.seeingIntensity ?? 0.7;
  renderer.setScintillationIntensity(initialSeeingIntensity);
  if (seeingSelect) {
    seeingSelect.value = String(initialSeeingIntensity);
  }

  const viewModeManager = createViewModeManager({
    initialMode: settings.viewMode ?? 'geocentric',
    getObserverLocation: () => ({
      latitude: settings.observerLatitude,
      longitude: settings.observerLongitude,
    }),
    getCurrentDate: () => currentDate,
    onModeChange: (mode) => {
      if (mode !== 'topocentric') arModeManagerRef?.disable();
      syncObserverFrame(mode);
      // Enable/disable scintillation based on view mode
      // Scintillation only makes sense in topocentric (surface observer) mode
      renderer.setScintillationEnabled(mode === 'topocentric');
      renderer.setSkyEffectsEnabled(mode === 'topocentric');
      // Enable/disable horizon culling (hide bodies below horizon)
      renderer.setHorizonCulling(mode === 'topocentric');
      // Show/hide atmospheric seeing control
      if (seeingControl) {
        seeingControl.style.display = mode === 'topocentric' ? 'block' : 'none';
      }
      // Show/hide LST display
      const lstContainer = document.getElementById("location-lst-container");
      if (lstContainer) {
        lstContainer.style.display = mode === 'topocentric' ? 'block' : 'none';
      }
      // Show/hide ISS pass predictions (only relevant in topocentric mode)
      if (issPassesUI) {
        issPassesUI.setVisible(mode === 'topocentric');
      }
      // Show/hide rise/set times (only relevant in topocentric mode)
      riseSetUI.setVisible(mode === 'topocentric');
      // Show/hide the guide-star lock button; auto-release when leaving space modes.
      guideStarLockRef?.onViewModeChange(mode);
      settingsSaver.save({ viewMode: mode });
      // Keep URL in sync with view mode
      const viewModeUrlMap: Record<string, UrlState['view']> = {
        geocentric: 'geo', topocentric: 'topo', hubble: 'hubble', jwst: 'jwst',
      };
      updateUrlState({ view: viewModeUrlMap[mode] });
      requestRender();
    },
    onHorizonChange: (visible) => {
      // No "checkbox already matches" shortcut: in Hubble/JWST the checkbox
      // tracks Earth / Sun-Earth rather than the ground plane.
      if (horizonCheckbox) {
        horizonCheckbox.checked = visible;
        renderer.setGroundPlaneVisible(visible);
        settingsSaver.save({ horizonVisible: visible });
        requestRender();
      }
    },
    onLSTChange: (lstDeg) => {
      const lstDisplay = document.getElementById("location-lst");
      if (lstDisplay) {
        lstDisplay.textContent = formatLST(lstDeg);
      }
    },
    setControlsViewMode: (mode) => controls.setViewMode(mode),
    setTopocentricParams: (latRad, lstRad, jd) => controls.setTopocentricParams(latRad, lstRad, jd),
    animateToAltAz: (alt, az, duration) => controls.animateToAltAz(alt, az, duration),
    // Space telescope mode callbacks
    // Entering a space mode shows Earth / Sun-Earth, so the shared checkbox
    // (relabelled "Show Earth" / "Show Sun/Earth") starts checked.
    onHubbleModeChange: (enabled) => {
      renderer.setHubbleMode(enabled);
      if (enabled && horizonCheckbox) horizonCheckbox.checked = true;
      requestRender();
    },
    onJWSTModeChange: (enabled) => {
      renderer.setJWSTMode(enabled);
      if (enabled && horizonCheckbox) horizonCheckbox.checked = true;
      requestRender();
    },
    onScintillationChange: (enabled) => {
      renderer.setScintillationEnabled(enabled);
      requestRender();
    },
    onResetVideoOcclusion: () => {
      videoMarkers.resetOcclusion();
      requestRender();
    },
  });

  // Set the reference for tour system to use
  viewModeManagerRef = viewModeManager;

  // Guide-star (FGS) lock — simulates space-telescope fine-guidance pointing.
  // Available only in Hubble/JWST modes; acquires the nearest bright star to the
  // current pointing, holds it centered, and draws an FGS crosshair reticle.
  const guideStarLock = createGuideStarLock({
    container,
    camera: renderer.camera,
    controls,
    getViewMode: () => viewModeManager.getMode(),
    requestRender,
  });
  guideStarLockRef = guideStarLock;
  guideStarLock.setupEventListeners();

  viewModeManager.setupEventListeners();

  // Apply view mode from URL if specified (overrides saved settings)
  if (urlState.view) {
    const viewModeMap: Record<string, 'geocentric' | 'topocentric' | 'hubble' | 'jwst'> = {
      'geo': 'geocentric',
      'topo': 'topocentric',
      'hubble': 'hubble',
      'jwst': 'jwst',
    };
    const targetMode = viewModeMap[urlState.view];
    if (targetMode) {
      viewModeManager.setMode(targetMode);
    }
  }

  // Show seeing control, LST display, ISS passes, and enable horizon culling if starting in topocentric mode
  // URL view param takes precedence over saved settings
  const effectiveViewMode = urlState.view
    ? (urlState.view === 'topo' ? 'topocentric' : urlState.view === 'geo' ? 'geocentric' : urlState.view === 'hubble' ? 'hubble' : 'jwst')
    : settings.viewMode;
  syncObserverFrame(effectiveViewMode);
  renderer.setSkyEffectsEnabled(effectiveViewMode === 'topocentric');
  if (effectiveViewMode === 'topocentric') {
    if (seeingControl) {
      seeingControl.style.display = 'block';
    }
    const lstContainer = document.getElementById("location-lst-container");
    if (lstContainer) {
      lstContainer.style.display = 'block';
    }
    renderer.setHorizonCulling(true);
    // ISS passes panel visibility is set once the ephemeris finishes loading
    // (see the satellitesLoadedPromise handler above); issPassesUI is not yet
    // constructed at this synchronous point in startup.
    // The rise/set panel has no such dependency, so show it now.
    riseSetUI.setVisible(true);
  }

  // Clouds + ice-crystal halos (topocentric only; shown inside the seeing control)
  const cloudSlider = document.getElementById("cloud-amount") as HTMLInputElement | null;
  const cloudValue = document.getElementById("cloud-amount-value");
  const crystalSelect = document.getElementById("crystal-select") as HTMLSelectElement | null;
  const describeClouds = (a: number): string =>
    a <= 0 ? "Clear" : a < 0.25 ? "Thin veil" : a < 0.5 ? "Cirrostratus" : a < 0.8 ? "Thick" : "Overcast";
  const applyClouds = (amount: number): void => {
    renderer.setCloudAmount(amount);
    if (cloudValue) cloudValue.textContent = describeClouds(amount);
  };
  const initialClouds = Math.min(1, Math.max(0, Number(settings.cloudAmount) || 0));
  applyClouds(initialClouds);
  if (cloudSlider) {
    cloudSlider.value = String(Math.round(initialClouds * 100));
    cloudSlider.addEventListener("input", () => {
      const amount = Number(cloudSlider.value) / 100;
      applyClouds(amount);
      settingsSaver.save({ cloudAmount: amount });
      requestRender();
    });
  }
  const initialPreset = isCrystalPreset(settings.crystalPreset) ? settings.crystalPreset : "mixed";
  renderer.setCrystalPreset(initialPreset);
  if (crystalSelect) {
    crystalSelect.value = initialPreset;
    crystalSelect.addEventListener("change", () => {
      if (!isCrystalPreset(crystalSelect.value)) return;
      renderer.setCrystalPreset(crystalSelect.value);
      settingsSaver.save({ crystalPreset: crystalSelect.value });
      requestRender();
    });
  }

  // Handle seeing control changes
  if (seeingSelect) {
    seeingSelect.addEventListener("change", () => {
      const intensity = parseFloat(seeingSelect.value);
      renderer.setScintillationIntensity(intensity);
      settingsSaver.save({ seeingIntensity: intensity });
      requestRender();
    });
  }

  // ---------------------------------------------------------------------------
  // Observer Location
  // ---------------------------------------------------------------------------
  // Magnetic declination at the observer, used to correct compass-derived AR
  // azimuths to true north. Uses the real present time (the physical compass),
  // not the simulated sky time.
  let observerDeclination = magneticDeclination(
    settings.observerLatitude,
    settings.observerLongitude,
    new Date()
  );

  // Create location manager with initial location from settings
  const locationManager = createLocationManager(
    {
      latitude: settings.observerLatitude,
      longitude: settings.observerLongitude,
      name: settings.observerName,
    },
    {
      onStateChange: (state) => {
        arModeManagerRef?.setStatusMessage(`Live sky · updates every 5 seconds\n${formatObservingLocation(state)}`);
      },
      onLocationChange: (location: ObserverLocation) => {
        // Keep the AR compass correction in sync with the observer
        observerDeclination = magneticDeclination(location.latitude, location.longitude, new Date());
        // Update UI
        locationUI.updateDisplay(location);
        // Update engine's observer location (for topocentric Moon correction)
        engine.set_observer_location(location.latitude, location.longitude);
        engine.recompute();
        renderer.updateFromEngine(engine, renderer.camera.fov);
        const bodyPos = getBodyPositionsFromEngine(engine);
        videoMarkersRef?.updateMovingPositions(bodyPos);
        const sunMoonSep = calculateSunMoonSeparation(bodyPos);
        if (sunMoonSep !== null) renderer.updateEclipse(sunMoonSep);
        // Update ground plane orientation for topocentric view
        renderer.updateGroundPlaneOrientation(location.latitude, location.longitude);
        // Update in-memory settings for topocentric calculations
        settings.observerLatitude = location.latitude;
        settings.observerLongitude = location.longitude;
        // Update topocentric camera if in that mode
        if (viewModeManager.getMode() === 'topocentric') {
          viewModeManager.updateTopocentricParams();
        }
        // Save to settings
        settingsSaver.save({
          observerLatitude: location.latitude,
          observerLongitude: location.longitude,
          observerName: location.name ?? "Custom",
        });
        // Update URL params
        updateUrlState({
          lat: location.latitude,
          lon: location.longitude,
        });
        // Refresh ISS pass predictions for new location
        if (issPassesUI) {
          issPassesUI.refresh();
        }
        // Recompute rise/set times for the new observer location.
        riseSetUI.refresh();
        // Ground plane / topocentric orientation changed — repaint.
        requestRender();
      },
    }
  );

  // Wire up location manager for tour system
  locationManagerRef = locationManager;

  // Create location UI handlers
  const locationUI = createLocationUI({
    searchCities: (query) => locationManager.searchCities(query),
    setLocationFromCity: (city) => locationManager.setLocationFromCity(city),
    setLocation: (loc) => locationManager.setLocation(loc),
    requestGeolocation: () => locationManager.requestGeolocation(),
    getLocation: () => locationManager.getLocation(),
  });
  locationUI.setupEventListeners();
  locationUI.checkUrlParams();

  // ---------------------------------------------------------------------------
  // AR Mode (Device Orientation)
  // ---------------------------------------------------------------------------
  const arClock = createARClock((date) => {
    if (datetimeInput) datetimeInput.value = formatDatetimeLocal(date);
    updateObservationTime(date, false);
  });
  const arModeManager = createARModeManager({
    onBeforeEnable: () => {
      timeControls?.stopPlayback();
      tourEngine.stop();
      guideStarLockRef?.release();
    },
    // Device compasses report magnetic north; rotate the device→ENU orientation
    // about the local up-axis by the declination so the view is true-north
    // referenced. Adding d degrees to a clockwise-from-north azimuth is a
    // rotation of -d radians about ENU +z (up).
    onOrientationChange: ({ quaternion }) => {
      const declRad = (-observerDeclination * Math.PI) / 180;
      const correction = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 0, 1),
        declRad
      );
      controls.setARQuaternion(correction.multiply(quaternion));
    },
    setControlsEnabled: (enabled) => controls.setARMode(!enabled),
    onModeChange: (enabled) => {
      settingsSaver.save({ arModeEnabled: enabled });
      if (enabled) {
        // AR is a surface-observer experience: switch the whole app (renderers,
        // horizon culling, UI) into topocentric mode rather than only the camera...
        if (viewModeManager.getMode() !== 'topocentric') {
          viewModeManager.setMode('topocentric');
        }
        arClock.start();
        // Preserve a usable selected site while making GPS progress/failure explicit.
        void locationManager.requestGeolocation();
      } else {
        arClock.stop();
      }
    },
  });
  arModeManagerRef = arModeManager;
  arModeManager.setStatusMessage(`Live sky · updates every 5 seconds\n${formatObservingLocation(locationManager.getState())}`);
  arModeManager.setupEventListeners();

  // Re-apply URL camera position now that view mode and location are fully initialized.
  // The initial lookAtRaDec at startup fired before mode/location were set from URL params,
  // so the RA/Dec → Alt/Az conversion used wrong parameters. This also cancels the default
  // "look south" animation that setMode('topocentric') triggers.
  if (hasUrlState && urlState.ra !== undefined && urlState.dec !== undefined) {
    controls.lookAtRaDec(urlState.ra, urlState.dec);
  }

  // ---------------------------------------------------------------------------
  // Search functionality
  // ---------------------------------------------------------------------------
  const { searchUI, navigateToUrlObject } = setupSearch({
    engine,
    controls,
    getBodyPositions: () => getBodyPositionsFromEngine(engine),
    getEarthPositionJWST: () => renderer.getEarthPositionJWST(),
    getMoonPositionJWST: () => renderer.getMoonPositionJWST(),
    getViewMode: () => viewModeManager.getMode(),
    satellitesLoadedPromise,
    onUrlObjectNavigate: (ra, dec) => urlObjectTracker.setTarget(ra, dec),
    onSkyImageSelected: (name) => skyGallery.focusImage(name),
  });
  searchUI.setupEventListeners();

  // Handle object URL parameter (deep linking)
  if (urlState.object) {
    navigateToUrlObject(urlState.object);
  }

  // About modal
  setupSimpleModal(
    document.getElementById("about-btn"),
    document.getElementById("about-modal"),
    document.getElementById("about-close")
  );

  // About Paul Fellows modal (his biography, beside the videos checkbox)
  setupSimpleModal(
    document.getElementById("about-paul-btn"),
    document.getElementById("about-paul-modal"),
    document.getElementById("about-paul-close")
  );

  // Help modal (keyboard shortcuts)
  const helpModal = document.getElementById("help-modal");
  const helpSections = document.getElementById("help-modal-sections");
  if (helpSections) {
    // Build the shortcut rows from the single-source-of-truth registry so the
    // overlay can't drift from the actual key bindings.
    renderShortcutHelp(helpSections);
  }
  setupModalClose(helpModal, document.getElementById("help-modal-close"), { closeOnEscape: true });

  // Populate build info
  const buildInfo = document.getElementById("build-info");
  if (buildInfo) {
    const buildDate = new Date(__BUILD_TIME__).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "America/Los_Angeles",
    });
    buildInfo.textContent = `Build: ${buildDate} (${__GIT_COMMIT__})`;
  }

  // ---------------------------------------------------------------------------
  // Info modals (star, constellation, DSO, comet)
  // ---------------------------------------------------------------------------
  setupInfoModals();

  // Handle clicks on planet labels to focus orbit
  orbitFocus = setupOrbitFocus({
    isOrbitsVisible: () => orbitsCheckbox?.checked ?? false,
    setOrbitsVisible: (visible) => {
      if (orbitsCheckbox) orbitsCheckbox.checked = visible;
      renderer.setOrbitsVisible(visible);
      requestRender();
    },
    focusOrbit: (bodyIndex) => {
      renderer.focusOrbit(bodyIndex);
      requestRender();
    },
    computeOrbits: () => void renderer.computeOrbits(engine, currentDate),
    saveOrbitsVisible: (visible) => settingsSaver.save({ orbitsVisible: visible }),
  });

  // Click and hover handling for video markers
  setupVideoMarkerInteractions({
    domElement: renderer.renderer.domElement,
    camera: renderer.camera,
    videoMarkers,
    onVideoClick: (video) => videoPopup.show(video),
    lookAtRaDec: (ra, dec) => controls.lookAtRaDec(ra, dec),
    isOccluded: renderer.isOccludedByEarth,
  });

  // Handle window resize
  window.addEventListener("resize", () => {
    renderer.resize(window.innerWidth, window.innerHeight);
    requestRender();
  });

  // Keyboard shortcuts
  setupKeyboardHandler({
    toggleLabels: () => {
      if (labelsCheckbox) {
        labelsCheckbox.checked = !labelsCheckbox.checked;
        renderer.setLabelsVisible(labelsCheckbox.checked);
        renderer.updateFromEngine(engine, renderer.camera.fov);
        settingsSaver.save({ labelsVisible: labelsCheckbox.checked });
        requestRender();
      }
    },
    toggleConstellations: () => {
      if (constellationCheckbox) {
        constellationCheckbox.checked = !constellationCheckbox.checked;
        renderer.setConstellationsVisible(constellationCheckbox.checked);
        settingsSaver.save({ constellationsVisible: constellationCheckbox.checked });
        requestRender();
      }
    },
    toggleVideos: () => {
      if (videosCheckbox) {
        videosCheckbox.checked = !videosCheckbox.checked;
        videoMarkers.setVisible(videosCheckbox.checked);
        videoMarkers.setLabelsVisible(videosCheckbox.checked);
        settingsSaver.save({ videosVisible: videosCheckbox.checked });
        requestRender();
      }
    },
    toggleOrbits: () => {
      if (orbitsCheckbox) {
        orbitsCheckbox.checked = !orbitsCheckbox.checked;
        renderer.setOrbitsVisible(orbitsCheckbox.checked);
        if (orbitsCheckbox.checked) {
          void renderer.computeOrbits(engine, currentDate);
        }
        orbitFocus?.resetFocus();
        settingsSaver.save({ orbitsVisible: orbitsCheckbox.checked });
        requestRender();
      }
    },
    toggleDSOs: () => {
      if (dsosCheckbox) {
        dsosCheckbox.checked = !dsosCheckbox.checked;
        renderer.setDSOsVisible(dsosCheckbox.checked);
        if (dsosCheckbox.checked) {
          const currentFov = controls.getCameraState().fov;
          const currentMag = magnitudeInput ? parseFloat(magnitudeInput.value) : 6.5;
          renderer.updateDSOs(currentFov, currentMag);
        }
        settingsSaver.save({ dsosVisible: dsosCheckbox.checked });
        requestRender();
      }
    },
    toggleDeepFields: () => {
      if (deepFieldsCheckbox) {
        applyDeepFieldsVisible(!deepFieldsCheckbox.checked);
      }
    },
    openSkyGallery: () => skyGallery.openGallery(),
    toggleMeteorShowers: () => {
      if (meteorShowersCheckbox) {
        meteorShowersCheckbox.checked = !meteorShowersCheckbox.checked;
        renderer.setMeteorShowersVisible(meteorShowersCheckbox.checked);
        if (meteorShowersCheckbox.checked) {
          renderer.updateMeteorShowers(currentDate);
        }
        settingsSaver.save({ meteorShowersVisible: meteorShowersCheckbox.checked });
        requestRender();
      }
    },
    toggleNightVision: () => {
      setNightVision(!document.body.classList.contains("night-vision"));
    },
    toggleHorizon: () => {
      if (horizonCheckbox) {
        horizonCheckbox.checked = !horizonCheckbox.checked;
        applyHorizonToggle(horizonCheckbox.checked);
      }
    },
    handleNextEclipse: handleNextEclipseClick,
    jumpToNow: () => timeControls?.jumpToNow(),
    animateToGalacticCenter: () => controls.animateToRaDec(266.4, -29, 1500),
    stepTimeBackward: () => {
      timeControls?.stopPlayback();
      timeControls?.stepTime(-1);
    },
    stepTimeForward: () => {
      timeControls?.stopPlayback();
      timeControls?.stepTime(1);
    },
    togglePlayback: () => timeControls?.togglePlayback(),
    focusSearch: () => document.getElementById("search")?.focus(),
    showHelp: () => {
      // Toggle: `?` opens the overlay, and pressing `?` again closes it.
      const helpModal = document.getElementById("help-modal");
      helpModal?.classList.toggle("hidden");
    },
    toggleGuideStarLock: () => guideStarLock.toggle(),
  });

  // Flush settings before page unload
  window.addEventListener("beforeunload", () => {
    settingsSaver.flush();
    updateUrlState.flush();
  });

  // ============================================================================
  // Tour UI Event Handlers
  // ============================================================================
  setupTourUI({
    tourEngine,
    onNextEclipse: handleNextEclipseClick,
    stopTimePlayback: () => timeControls?.stopPlayback(),
    disableARMode: () => arModeManager.disable(),
  });

  // Coordinate display
  createCoordinateDisplay({
    getViewMode: () => viewModeManager.getMode(),
    getCameraState: () => controls.getCameraState(),
    getRaDec: () => controls.getRaDec(),
    getAltAz: () => controls.getAltAz(),
    onCameraChange: (callback) => {
      const original = controls.onCameraChange;
      controls.onCameraChange = () => {
        original?.();
        callback();
      };
    },
  });

  // Animation loop
  const animate = createAnimationLoop({
    controls,
    tourEngine,
    renderer,
    videoMarkers,
    getViewMode: () => viewModeManager.getMode(),
    getCurrentDate: () => currentDate,
    getObserverLocation: () => ({
      latitude: settings.observerLatitude,
      longitude: settings.observerLongitude,
    }),
    getBodyPositions: () => getBodyPositionsFromEngine(engine),
    engine,
    renderScheduler,
    isARModeEnabled: () => arModeManager.isEnabled(),
    guideStar: guideStarLock,
    onHubblePositionUnavailable: () => {
      showToast("Hubble position unavailable - ephemeris data doesn't cover this date");
    },
  });

  // Key the start-up render state on the effective mode: a `view=` URL param
  // may already have overridden the saved `settings.viewMode`.
  const startMode = viewModeManager.getMode();

  // Enable scintillation if starting in topocentric mode
  if (startMode === 'topocentric') {
    renderer.setScintillationEnabled(true);
  }

  // Enable Hubble mode if starting in that mode
  if (startMode === 'hubble') {
    renderer.setHubbleMode(true);
  }

  // Enable JWST mode if starting in that mode
  if (startMode === 'jwst') {
    renderer.setJWSTMode(true);
  }

  // Eagerly compile all shaders while the loading screen is still visible.
  // Without this, Three.js lazily compiles each shader on first render, which
  // causes multi-second freezes on mobile GPUs.
  renderer.renderer.compile(renderer.scene, renderer.camera);

  animate();

  // Do heavy initialization work first, then dismiss overlay
  // This ensures the app is truly ready before removing the loading screen
  requestAnimationFrame(() => {
    // Force a full update to ensure everything is initialized
    renderer.updateFromEngine(engine, settings.fov);
    updateRenderedStars();
    requestRender();

    // Initial eclipse detection
    const initialBodyPos = getBodyPositionsFromEngine(engine);
    const initialSunMoonSep = calculateSunMoonSeparation(initialBodyPos);
    if (initialSunMoonSep !== null) {
      renderer.updateEclipse(initialSunMoonSep);
    }

    // Wait for the GPU to finish processing the first rendered frames.
    // Mobile GPUs need additional time after shader compilation for texture
    // uploads and pipeline warmup. We use a readPixels call to force a
    // CPU/GPU sync, ensuring the render pipeline is truly flushed before
    // we dismiss the loading screen.
    requestAnimationFrame(() => {
      // Force GPU synchronization - readPixels blocks until the GPU has
      // finished all pending work including texture uploads and buffer copies
      const gl = renderer.renderer.getContext();
      const pixel = new Uint8Array(4);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);

      // Dismiss loading overlay with a fade transition
      const loadingOverlay = document.getElementById("loading");
      if (loadingOverlay) {
        loadingOverlay.classList.add("hidden");
        loadingOverlay.addEventListener("transitionend", () => {
          loadingOverlay.remove();
        }, { once: true });
        // Fallback removal if transitionend doesn't fire (e.g. reduced motion)
        setTimeout(() => {
          if (loadingOverlay.parentNode) {
            loadingOverlay.remove();
          }
        }, 600);
      }
    });

    // Auto-start tour from URL parameter (e.g., ?tour=sn-1054)
    if (urlState.tour) {
      const tour = getTourById(urlState.tour);
      if (tour) {
        console.log(`Starting tour from URL: ${urlState.tour}`);
        arModeManager.disable();
        tourEngine.play(tour);
      } else {
        console.warn(`Tour not found: ${urlState.tour}`);
      }
    }

    // Compute deferred orbits using requestIdleCallback to avoid blocking
    if (deferredOrbitsCompute) {
      const computeOrbits = () => {
        void renderer.computeOrbits(engine, currentDate);
      };
      if ('requestIdleCallback' in window) {
        requestIdleCallback(computeOrbits, { timeout: 2000 });
      } else {
        setTimeout(computeOrbits, 100);
      }
    }
  });

  console.log("Once Around ready!");
}

main().catch((err) => {
  console.error("Failed to initialize:", err);
  // Hide loading overlay on error
  const loadingOverlay = document.getElementById("loading");
  if (loadingOverlay) {
    loadingOverlay.remove();
  }
  const container = document.getElementById("app");
  if (container) {
    container.innerHTML = `
      <div style="color: #ff4444; padding: 20px; font-family: monospace;">
        <h2>Failed to initialize</h2>
        <pre>${err.message}</pre>
        <p>Make sure to build the WASM module first:</p>
        <code>cd crates/sky_engine && wasm-pack build --target web --out-dir ../../apps/web/src/wasm</code>
      </div>
    `;
  }
});

// Register service worker for offline support (PWA)
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/sw.js")
      .then((registration) => {
        console.log("Service worker registered:", registration.scope);

        // Check for updates
        registration.addEventListener("updatefound", () => {
          const newWorker = registration.installing;
          if (newWorker) {
            newWorker.addEventListener("statechange", () => {
              if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
                // New content available, could prompt user to refresh
                console.log("New version available - refresh to update");
              }
            });
          }
        });
      })
      .catch((error) => {
        console.log("Service worker registration failed:", error);
      });
  });
}
