/**
 * Tour / Scene Replay System
 *
 * Provides planetarium-style guided tours that control both camera position
 * and simulation time for scripted astronomical experiences.
 */

import { SYNTHETIC_STAR_HIDDEN_MAG } from "./renderer/layers/stars-lod";

// ============================================================================
// Types
// ============================================================================

/**
 * Target body names that can be used in keyframes.
 * These are resolved to RA/Dec at runtime based on the keyframe datetime.
 */
export type TargetBody =
  | 'sun'
  | 'moon'
  | 'mercury'
  | 'venus'
  | 'mars'
  | 'jupiter'
  | 'saturn'
  | 'uranus'
  | 'neptune'
  // Comets
  | 'halley'
  | 'encke'
  | 'churyumov-gerasimenko'
  | 'wirtanen'
  | 'neowise'
  | 'tsuchinshan-atlas'
  | 'hale-bopp'
  | 'great-comet-1811'
  | 'ikeya-seki';

/**
 * Observer location for a keyframe.
 */
export interface TourLocation {
  /** Latitude in degrees (-90 to +90) */
  latitude: number;

  /** Longitude in degrees (-180 to +180) */
  longitude: number;

  /** Optional location name for display */
  name?: string;
}

/**
 * Observer viewpoint for a keyframe.
 * Allows positioning the observer at different locations in the solar system.
 *
 * When type is 'geocentric' (default), the observer is at Earth's center.
 * When type is 'spacecraft', the observer is at a spacecraft's position.
 * When type is 'coordinates', the observer is at explicit heliocentric coordinates.
 */
export interface TourViewpoint {
  /** Type of viewpoint */
  type: 'geocentric' | 'spacecraft' | 'coordinates';

  /** Spacecraft identifier (e.g., 'voyager1') - required if type is 'spacecraft' */
  spacecraft?: string;

  /** Heliocentric position in AU - required if type is 'coordinates' */
  position?: { x: number; y: number; z: number };

  /** Distance from Sun in AU - auto-calculated if not specified */
  distanceAU?: number;
}

/**
 * Star property override for special effects during tours.
 * Used for hypothetical events like supernovae.
 *
 * Can either modify an existing star (by starHR) or create a synthetic star
 * at a specific position (by ra/dec with a negative starHR as identifier).
 */
export interface StarOverride {
  /**
   * Harvard Revised catalog number for existing stars (e.g., 2061 for Betelgeuse).
   * For synthetic stars, use a unique negative number (e.g., -1054 for SN 1054).
   */
  starHR: number;

  /** Override apparent magnitude */
  magnitude?: number;

  /** Override B-V color index (-0.4 to 2.0) */
  bvColor?: number;

  /** Size multiplier (1.0 = normal) */
  scale?: number;

  /**
   * Right Ascension in degrees (0-360) for synthetic stars.
   * Only used when starHR is negative.
   */
  ra?: number;

  /**
   * Declination in degrees (-90 to +90) for synthetic stars.
   * Only used when starHR is negative.
   */
  dec?: number;
}

/**
 * A single keyframe in a tour sequence.
 */
export interface TourKeyframe {
  /** Right Ascension in degrees (0-360). Required if target is not specified. */
  ra?: number;

  /** Declination in degrees (-90 to +90). Required if target is not specified. */
  dec?: number;

  /** Target body to point at. If specified, ra/dec are computed from the body's position at datetime. */
  target?: TargetBody;

  /** Field of view in degrees (0.5-100) */
  fov: number;

  /** Simulation datetime (ISO 8601 string) */
  datetime: string;

  /** Duration to hold at this keyframe before transitioning (ms) */
  holdDuration: number;

  /** Duration of transition TO this keyframe from previous (ms). First keyframe uses this for initial setup. */
  transitionDuration: number;

  /** How time progresses during transition: 'instant' jumps, 'animate' interpolates */
  timeMode: 'instant' | 'animate';

  /** Optional observer location. If specified, moves observer to this location. */
  location?: TourLocation;

  /** Optional caption/annotation for this keyframe */
  caption?: string;

  /** Optional star property overrides for special effects (e.g., supernovae) */
  starOverrides?: StarOverride[];

  /**
   * Sky image (deep-field id) to feature at this keyframe: its info card opens
   * when the keyframe is reached. Tours that use this should set
   * `showSkyImages` so the image layer is on.
   */
  skyImage?: string;

  /** Optional observer viewpoint. If not specified, geocentric view is used. */
  viewpoint?: TourViewpoint;
}

/**
 * A complete tour definition.
 */
export interface TourDefinition {
  /** Unique identifier */
  id: string;

  /** Display name */
  name: string;

  /** Short description */
  description: string;

  /** Ordered sequence of keyframes */
  keyframes: TourKeyframe[];

  /** Whether tour should loop (default: false) */
  loop?: boolean;

  /** Turn the sky image layer on when the tour starts. */
  showSkyImages?: boolean;

  /** Required view mode for this tour (locks view mode while tour is active) */
  viewMode?: 'geocentric' | 'topocentric' | 'hubble' | 'jwst';
}

/**
 * Current state of tour playback.
 */
export interface TourPlaybackState {
  /** Current status */
  status: 'idle' | 'playing' | 'paused';

  /** Currently playing tour (null if idle) */
  currentTour: TourDefinition | null;

  /** Index of current keyframe (0-based) */
  currentKeyframeIndex: number;

  /** Progress within current segment (0-1) */
  segmentProgress: number;

  /** Whether in hold phase or transition phase */
  phase: 'hold' | 'transition';

  /** Overall tour progress (0-1) */
  overallProgress: number;

  /** Current caption text (if any) */
  currentCaption: string | null;
}

/**
 * Resolved position for a celestial body.
 */
export interface BodyPosition {
  ra: number; // degrees
  dec: number; // degrees
}

/**
 * Callbacks provided to the tour engine for integration.
 */
export interface TourCallbacks {
  /** Animate camera to RA/Dec position */
  animateToRaDec: (ra: number, dec: number, durationMs: number) => void;

  /** Set camera FOV directly */
  setFov: (fov: number) => void;

  /** Get current camera FOV */
  getFov: () => number;

  /**
   * Set simulation time and trigger updates.
   * @param force When true, bypass any engine-update throttle and apply this
   *   time immediately. Used for discrete/terminal sets (instant time mode and
   *   the exact final keyframe time) so engine time never lingers on a stale
   *   throttle step. Omitted (falsy) for per-frame interpolation, which is
   *   throttled by the integration layer.
   */
  setTime: (date: Date, force?: boolean) => void;

  /** Set observer location (lat/lon) */
  setLocation?: (latitude: number, longitude: number, name?: string) => void;

  /** Get current observer location */
  getLocation?: () => TourLocation;

  /** Resolve a body's position at a given datetime. Required if using target-based keyframes. */
  resolveBodyPosition?: (target: TargetBody, datetime: Date) => BodyPosition;

  /**
   * Called when a tour begins playing (at the start of `play()`), before any
   * camera/time/viewpoint changes are applied. Used to tear down interaction
   * modes that must not coexist with a tour (e.g. the FGS guide-star lock,
   * which otherwise keeps snapping the camera back during keyframe dwells).
   */
  onTourStart?: (tour: TourDefinition) => void;

  /** Called when playback state changes */
  onStateChange?: (state: TourPlaybackState) => void;

  /**
   * Called about ten times a second while playing with the overall tour
   * progress (0-1), so a progress bar can move within a transition or hold.
   */
  onProgress?: (overallProgress: number) => void;

  /** Called when tour completes */
  onTourComplete?: () => void;

  /** Called when user should see a caption */
  onCaptionChange?: (caption: string | null) => void;

  /** Apply star property overrides (for special effects like supernovae) */
  setStarOverrides?: (overrides: StarOverride[]) => void;

  /** Clear all star property overrides */
  clearStarOverrides?: () => void;

  /** Set observer viewpoint (for remote locations like spacecraft) */
  setViewpoint?: (viewpoint: TourViewpoint, date: Date) => void;

  /** Reset viewpoint to geocentric (Earth-centered) view */
  resetViewpoint?: () => void;

  /** Get current view mode */
  getViewMode?: () => 'geocentric' | 'topocentric' | 'hubble' | 'jwst';

  /** Set view mode and lock it (returns previous mode for restoration) */
  setViewModeLocked?: (mode: 'geocentric' | 'topocentric' | 'hubble' | 'jwst') => 'geocentric' | 'topocentric' | 'hubble' | 'jwst';

  /** Unlock view mode and restore to given mode */
  unlockViewMode?: (mode: 'geocentric' | 'topocentric' | 'hubble' | 'jwst') => void;
}

/**
 * Tour engine interface.
 */
export interface TourEngine {
  /** Start playing a tour from the beginning */
  play(tour: TourDefinition): void;

  /** Pause playback */
  pause(): void;

  /** Resume from paused state */
  resume(): void;

  /** Stop playback and reset to idle */
  stop(): void;

  /** Skip to next keyframe */
  next(): void;

  /** Go to previous keyframe */
  previous(): void;

  /** Get current playback state */
  getState(): TourPlaybackState;

  /** Called each frame to update interpolation */
  update(): void;

  /** Check if tour is currently active */
  isActive(): boolean;
}

// ============================================================================
// Implementation
// ============================================================================

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * Resolve a keyframe's RA/Dec position.
 * If the keyframe has a target body, compute the position from the engine.
 * Otherwise, use the explicit ra/dec values.
 */
function resolveKeyframePosition(
  keyframe: TourKeyframe,
  resolveBodyPosition?: (target: TargetBody, datetime: Date) => BodyPosition
): { ra: number; dec: number } {
  if (keyframe.target) {
    if (!resolveBodyPosition) {
      console.error(
        `Tour keyframe has target '${keyframe.target}' but no resolveBodyPosition callback provided`
      );
      return { ra: keyframe.ra ?? 0, dec: keyframe.dec ?? 0 };
    }
    const datetime = new Date(keyframe.datetime);
    return resolveBodyPosition(keyframe.target, datetime);
  }

  if (keyframe.ra === undefined || keyframe.dec === undefined) {
    console.error('Tour keyframe must have either target or ra/dec specified');
    return { ra: 0, dec: 0 };
  }

  return { ra: keyframe.ra, dec: keyframe.dec };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpTime(fromDate: Date, toDate: Date, t: number): Date {
  const fromMs = fromDate.getTime();
  const toMs = toDate.getTime();
  return new Date(lerp(fromMs, toMs, t));
}

/**
 * Interpolate star overrides between two keyframes.
 * Matches stars by HR number and interpolates their properties.
 */
/** Minimum interval between `onProgress` calls while playing (ms). */
const PROGRESS_NOTIFY_INTERVAL_MS = 100;

export function interpolateStarOverrides(
  from: StarOverride[],
  to: StarOverride[],
  t: number
): StarOverride[] {
  // Build a map of target overrides for quick lookup
  const toMap = new Map<number, StarOverride>();
  for (const override of to) {
    toMap.set(override.starHR, override);
  }

  // Build a map of source overrides
  const fromMap = new Map<number, StarOverride>();
  for (const override of from) {
    fromMap.set(override.starHR, override);
  }

  // Interpolate all stars that appear in either source or target
  const allStars = new Set([...fromMap.keys(), ...toMap.keys()]);
  const result: StarOverride[] = [];

  for (const starHR of allStars) {
    const fromOverride = fromMap.get(starHR);
    const toOverride = toMap.get(starHR);

    // Synthetic stars (negative HR, e.g. a supernova) exist only through their
    // override, so its position must survive interpolation or nothing is drawn.
    const ra = toOverride?.ra ?? fromOverride?.ra;
    const dec = toOverride?.dec ?? fromOverride?.dec;
    const position = ra !== undefined && dec !== undefined ? { ra, dec } : {};
    // A catalogue star fades from/to its own appearance (only Betelgeuse is
    // overridden today); a synthetic one fades from/to invisibility.
    const synthetic = starHR < 0;
    const restMag = synthetic ? SYNTHETIC_STAR_HIDDEN_MAG : 0.42;

    if (fromOverride && toOverride) {
      result.push({
        starHR,
        ...position,
        magnitude: lerp(fromOverride.magnitude ?? 0, toOverride.magnitude ?? 0, t),
        bvColor: lerp(fromOverride.bvColor ?? 0, toOverride.bvColor ?? 0, t),
        scale: lerp(fromOverride.scale ?? 1, toOverride.scale ?? 1, t),
      });
    } else if (toOverride) {
      // Only in target - fade in
      const restBv = synthetic ? toOverride.bvColor ?? 0 : 1.85;
      result.push({
        starHR,
        ...position,
        magnitude: lerp(restMag, toOverride.magnitude ?? restMag, t),
        bvColor: lerp(restBv, toOverride.bvColor ?? restBv, t),
        scale: lerp(1, toOverride.scale ?? 1, t),
      });
    } else if (fromOverride) {
      // Only in source - fade out
      const restBv = synthetic ? fromOverride.bvColor ?? 0 : 1.85;
      result.push({
        starHR,
        ...position,
        magnitude: lerp(fromOverride.magnitude ?? restMag, restMag, t),
        bvColor: lerp(fromOverride.bvColor ?? restBv, restBv, t),
        scale: lerp(fromOverride.scale ?? 1, 1, t),
      });
    }
  }

  return result;
}

/**
 * Create a tour engine instance.
 */
export function createTourEngine(callbacks: TourCallbacks): TourEngine {
  // Playback state
  let status: 'idle' | 'playing' | 'paused' = 'idle';
  let currentTour: TourDefinition | null = null;
  let currentKeyframeIndex = 0;
  let phase: 'hold' | 'transition' = 'transition';
  let segmentStartTime = 0;
  // When the tour was paused. The segment clock stops here until resume().
  let pausedAt = 0;
  let lastProgressNotify = 0;

  // Interpolation state (for FOV, time, and location)
  let startFov = 60;
  let targetFov = 60;
  let startTime: Date = new Date();
  let targetTime: Date = new Date();
  let currentTimeMode: 'instant' | 'animate' = 'instant';

  // Location interpolation state
  let startLocation: TourLocation | null = null;
  let targetLocation: TourLocation | null = null;
  let hasLocationChange = false;

  // View mode state (for restoring after tour ends)
  let savedViewMode: 'geocentric' | 'topocentric' | 'hubble' | 'jwst' | null = null;

  // Star override interpolation state
  let startStarOverrides: StarOverride[] = [];
  let targetStarOverrides: StarOverride[] = [];
  let hasStarOverrideChange = false;

  function getState(): TourPlaybackState {
    const overallProgress = calculateOverallProgress();
    const currentKeyframe = currentTour?.keyframes[currentKeyframeIndex];

    return {
      status,
      currentTour,
      currentKeyframeIndex,
      segmentProgress: calculateSegmentProgress(),
      phase,
      overallProgress,
      currentCaption: currentKeyframe?.caption ?? null,
    };
  }

  function calculateSegmentProgress(): number {
    if (status === 'idle' || !currentTour) return 0;

    const keyframe = currentTour.keyframes[currentKeyframeIndex];
    const now = status === 'paused' ? pausedAt : performance.now();
    const elapsed = now - segmentStartTime;
    const duration = phase === 'transition' ? keyframe.transitionDuration : keyframe.holdDuration;

    if (duration === 0) return 1;
    return Math.min(1, elapsed / duration);
  }

  function calculateOverallProgress(): number {
    if (!currentTour || currentTour.keyframes.length === 0) return 0;

    // Calculate total tour duration
    let totalDuration = 0;
    let elapsedDuration = 0;

    for (let i = 0; i < currentTour.keyframes.length; i++) {
      const kf = currentTour.keyframes[i];
      const keyframeDuration = kf.transitionDuration + kf.holdDuration;
      totalDuration += keyframeDuration;

      if (i < currentKeyframeIndex) {
        elapsedDuration += keyframeDuration;
      } else if (i === currentKeyframeIndex) {
        const segmentProgress = calculateSegmentProgress();
        if (phase === 'transition') {
          elapsedDuration += kf.transitionDuration * segmentProgress;
        } else {
          elapsedDuration += kf.transitionDuration + kf.holdDuration * segmentProgress;
        }
      }
    }

    return totalDuration > 0 ? elapsedDuration / totalDuration : 0;
  }

  function notifyStateChange(): void {
    lastProgressNotify = performance.now();
    callbacks.onStateChange?.(getState());
  }

  function play(tour: TourDefinition): void {
    if (tour.keyframes.length === 0) {
      console.warn('Cannot play empty tour');
      return;
    }

    // Tear down interaction modes that must not coexist with a tour. Fired
    // before any camera/time changes so a lingering FGS guide-star lock is
    // released up front (most tours carry no viewMode, so the view-mode-change
    // path never runs and would otherwise leave the lock fighting the tour).
    // Unwind a tour that is still running, so its view-mode lock is released
    // and the user's own mode restored before this tour takes its snapshot.
    // Otherwise a tour without a view mode would forget the lock for good.
    if (status !== 'idle') stop();

    callbacks.onTourStart?.(tour);

    currentTour = tour;
    currentKeyframeIndex = 0;
    status = 'playing';
    phase = 'transition';
    segmentStartTime = performance.now();

    // Lock the view mode for the tour. A tour that names none is scripted for
    // the horizon-less geocentric sky: its keyframe times take no account of
    // where the observer is, so in Topocentric the subject is often below the
    // horizon and the camera would be aimed at the ground.
    savedViewMode = callbacks.setViewModeLocked
      ? callbacks.setViewModeLocked(tour.viewMode ?? 'geocentric')
      : null;

    // Set up first keyframe transition
    const firstKeyframe = tour.keyframes[0];
    startFov = callbacks.getFov();
    targetFov = firstKeyframe.fov;
    startTime = new Date();
    targetTime = new Date(firstKeyframe.datetime);
    currentTimeMode = firstKeyframe.timeMode;

    // Set up location interpolation
    if (firstKeyframe.location && callbacks.setLocation) {
      startLocation = callbacks.getLocation?.() ?? null;
      targetLocation = firstKeyframe.location;
      hasLocationChange = true;
      // For first keyframe, set location immediately (no smooth transition from unknown start)
      callbacks.setLocation(
        targetLocation.latitude,
        targetLocation.longitude,
        targetLocation.name
      );
    } else {
      hasLocationChange = false;
      targetLocation = null;
    }

    // Set up star override interpolation
    if (firstKeyframe.starOverrides && callbacks.setStarOverrides) {
      startStarOverrides = [];
      targetStarOverrides = firstKeyframe.starOverrides;
      hasStarOverrideChange = true;
      // For first keyframe, apply star overrides immediately
      callbacks.setStarOverrides(targetStarOverrides);
    } else {
      hasStarOverrideChange = false;
      startStarOverrides = [];
      targetStarOverrides = [];
    }

    // Handle viewpoint (no interpolation - instant cut)
    if (firstKeyframe.viewpoint && callbacks.setViewpoint) {
      callbacks.setViewpoint(firstKeyframe.viewpoint, new Date(firstKeyframe.datetime));
    } else if (callbacks.resetViewpoint) {
      callbacks.resetViewpoint();
    }

    // Resolve position (either from target body or explicit ra/dec)
    const { ra, dec } = resolveKeyframePosition(firstKeyframe, callbacks.resolveBodyPosition);

    // Start camera animation
    callbacks.animateToRaDec(ra, dec, firstKeyframe.transitionDuration);
    
    // If instant time mode, set time immediately (forced: discrete set)
    if (firstKeyframe.timeMode === 'instant') {
      callbacks.setTime(targetTime, true);
    }

    // Notify caption
    callbacks.onCaptionChange?.(firstKeyframe.caption ?? null);

    notifyStateChange();
  }

  function pause(): void {
    if (status === 'playing') {
      status = 'paused';
      pausedAt = performance.now();
      notifyStateChange();
    }
  }

  function resume(): void {
    if (status === 'paused') {
      // Shift the segment start by the time spent paused, so the transition
      // or hold carries on from where it stopped.
      segmentStartTime += performance.now() - pausedAt;
      status = 'playing';
      notifyStateChange();
    }
  }

  function stop(): void {
    // Unlock view mode and restore previous if we locked it
    if (savedViewMode !== null && callbacks.unlockViewMode) {
      callbacks.unlockViewMode(savedViewMode);
      savedViewMode = null;
    }

    status = 'idle';
    currentTour = null;
    currentKeyframeIndex = 0;
    phase = 'transition';
    callbacks.onCaptionChange?.(null);
    callbacks.clearStarOverrides?.();
    callbacks.resetViewpoint?.();
    notifyStateChange();
  }

  function advanceToKeyframe(index: number): void {
    if (!currentTour) return;

    if (index >= currentTour.keyframes.length) {
      // Tour complete
      if (currentTour.loop) {
        index = 0;
      } else {
        stop();
        callbacks.onTourComplete?.();
        return;
      }
    }

    if (index < 0) {
      index = 0;
    }

    const prevKeyframe = currentTour.keyframes[currentKeyframeIndex];
    currentKeyframeIndex = index;
    const keyframe = currentTour.keyframes[index];

    // Start transition phase
    phase = 'transition';
    segmentStartTime = performance.now();
    
    // Set up interpolation
    startFov = callbacks.getFov();
    targetFov = keyframe.fov;
    startTime = prevKeyframe ? new Date(prevKeyframe.datetime) : new Date();
    targetTime = new Date(keyframe.datetime);
    currentTimeMode = keyframe.timeMode;

    // Set up location interpolation
    if (keyframe.location && callbacks.setLocation) {
      startLocation = prevKeyframe?.location ?? callbacks.getLocation?.() ?? null;
      targetLocation = keyframe.location;
      hasLocationChange = true;
    } else {
      hasLocationChange = false;
      startLocation = null;
      targetLocation = null;
    }

    // Set up star override interpolation
    if (keyframe.starOverrides && callbacks.setStarOverrides) {
      startStarOverrides = prevKeyframe?.starOverrides ?? [];
      targetStarOverrides = keyframe.starOverrides;
      hasStarOverrideChange = true;
      // Apply immediately if instant transition
      if (keyframe.transitionDuration === 0) {
        callbacks.setStarOverrides(targetStarOverrides);
      }
    } else if (
      prevKeyframe?.starOverrides &&
      callbacks.setStarOverrides &&
      callbacks.clearStarOverrides &&
      keyframe.transitionDuration > 0
    ) {
      // Previous keyframe had overrides but this one doesn't - fade them out
      // over the transition; they are cleared when it ends.
      startStarOverrides = prevKeyframe.starOverrides;
      targetStarOverrides = [];
      hasStarOverrideChange = true;
    } else if (prevKeyframe?.starOverrides && callbacks.clearStarOverrides) {
      // Nothing to fade over - clear them
      callbacks.clearStarOverrides();
      hasStarOverrideChange = false;
      startStarOverrides = [];
      targetStarOverrides = [];
    } else {
      hasStarOverrideChange = false;
    }

    // Handle viewpoint changes (no interpolation - instant cut)
    if (keyframe.viewpoint && callbacks.setViewpoint) {
      callbacks.setViewpoint(keyframe.viewpoint, new Date(keyframe.datetime));
    } else if (prevKeyframe?.viewpoint && callbacks.resetViewpoint) {
      // Previous keyframe had a remote viewpoint, this one doesn't - reset to geocentric
      callbacks.resetViewpoint();
    }

    // Resolve position (either from target body or explicit ra/dec)
    const { ra, dec } = resolveKeyframePosition(keyframe, callbacks.resolveBodyPosition);

    // Start camera animation
    callbacks.animateToRaDec(ra, dec, keyframe.transitionDuration);
    
    // If instant time mode, set time immediately (forced: discrete set)
    if (keyframe.timeMode === 'instant') {
      callbacks.setTime(targetTime, true);
    }

    // Update caption
    callbacks.onCaptionChange?.(keyframe.caption ?? null);

    notifyStateChange();
  }

  /**
   * Jump straight to the end of the current keyframe's transition. Used when
   * the user steps while paused: update() is not running to interpolate, so
   * without this the caption would change over a sky still at the old time.
   */
  function settlePausedKeyframe(): void {
    if (status !== 'paused' || !currentTour) return;

    callbacks.setFov(targetFov);
    if (currentTimeMode === 'animate') {
      callbacks.setTime(targetTime, true);
    }
    if (hasLocationChange && targetLocation && callbacks.setLocation) {
      callbacks.setLocation(
        targetLocation.latitude,
        targetLocation.longitude,
        targetLocation.name
      );
    }
    if (hasStarOverrideChange) {
      if (targetStarOverrides.length === 0) {
        callbacks.clearStarOverrides?.();
      } else {
        callbacks.setStarOverrides?.(targetStarOverrides);
      }
    }

    // Resuming starts this keyframe's hold from the beginning.
    phase = 'hold';
    segmentStartTime = performance.now();
    pausedAt = segmentStartTime;
    notifyStateChange();
  }

  function next(): void {
    if (status === 'idle' || !currentTour) return;
    advanceToKeyframe(currentKeyframeIndex + 1);
    settlePausedKeyframe();
  }

  function previous(): void {
    if (status === 'idle' || !currentTour) return;
    advanceToKeyframe(currentKeyframeIndex - 1);
    settlePausedKeyframe();
  }

  function update(): void {
    if (status !== 'playing' || !currentTour) return;

    const keyframe = currentTour.keyframes[currentKeyframeIndex];
    const now = performance.now();
    const elapsed = now - segmentStartTime;

    if (callbacks.onProgress && now - lastProgressNotify >= PROGRESS_NOTIFY_INTERVAL_MS) {
      lastProgressNotify = now;
      callbacks.onProgress(calculateOverallProgress());
    }

    if (phase === 'transition') {
      const duration = keyframe.transitionDuration;

      if (duration === 0) {
        // Instant transition
        callbacks.setFov(targetFov);
        if (currentTimeMode === 'animate') {
          callbacks.setTime(targetTime, true);
        }
        // Set location immediately for instant transitions
        if (hasLocationChange && targetLocation && callbacks.setLocation) {
          callbacks.setLocation(
            targetLocation.latitude,
            targetLocation.longitude,
            targetLocation.name
          );
        }
        phase = 'hold';
        segmentStartTime = performance.now();
        notifyStateChange();
        return;
      }

      const t = Math.min(1, elapsed / duration);
      const eased = easeInOutCubic(t);

      // Interpolate FOV
      const newFov = lerp(startFov, targetFov, eased);
      callbacks.setFov(newFov);

      // Interpolate time if in animate mode. Per-frame sets are throttled by
      // the integration layer (setTimeForTour); the exact terminal time is
      // applied via a forced set in the t >= 1 branch below.
      if (currentTimeMode === 'animate') {
        const newTime = lerpTime(startTime, targetTime, eased);
        callbacks.setTime(newTime);
      }

      // Interpolate location if changing
      if (hasLocationChange && targetLocation && callbacks.setLocation) {
        if (startLocation) {
          // Smooth interpolation between locations
          const newLat = lerp(startLocation.latitude, targetLocation.latitude, eased);
          const newLon = lerp(startLocation.longitude, targetLocation.longitude, eased);
          callbacks.setLocation(newLat, newLon, targetLocation.name);
        } else {
          // No start location, just set target
          callbacks.setLocation(
            targetLocation.latitude,
            targetLocation.longitude,
            targetLocation.name
          );
        }
      }

      // Interpolate star overrides if changing
      if (hasStarOverrideChange && callbacks.setStarOverrides) {
        const interpolated = interpolateStarOverrides(startStarOverrides, targetStarOverrides, eased);
        callbacks.setStarOverrides(interpolated);
      }

      // Check if transition complete
      if (t >= 1) {
        // Apply the exact terminal time, bypassing the engine-update throttle,
        // so engine state lands precisely on targetTime rather than the last
        // ~15Hz throttle step.
        if (currentTimeMode === 'animate') {
          callbacks.setTime(targetTime, true);
        }
        // Overrides that were fading out are gone now.
        if (hasStarOverrideChange && targetStarOverrides.length === 0) {
          callbacks.clearStarOverrides?.();
        }
        phase = 'hold';
        segmentStartTime = performance.now();
        notifyStateChange();
      }
    } else {
      // Hold phase
      const duration = keyframe.holdDuration;

      if (duration === 0 || elapsed >= duration) {
        // Hold complete, advance to next keyframe
        advanceToKeyframe(currentKeyframeIndex + 1);
      }
    }
  }

  function isActive(): boolean {
    return status !== 'idle';
  }

  return {
    play,
    pause,
    resume,
    stop,
    next,
    previous,
    getState,
    update,
    isActive,
  };
}
