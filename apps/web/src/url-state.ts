/**
 * URL state management for shareable links.
 */

import { angularSeparation } from "./geometry/coordinates";

/**
 * FOV range accepted from (and written to) the URL, in degrees. Must match the
 * zoom limits in controls/index.ts (minFov / maxFov) so every view the app can
 * reach round-trips through its own share link.
 */
export const URL_MIN_FOV = 0.001;
export const URL_MAX_FOV = 100;

/** Trailing debounce for URL writes, and the longest a pending write may wait. */
const URL_DEBOUNCE_MS = 500;
const URL_MAX_WAIT_MS = 1000;

/**
 * Format a FOV for the URL. One decimal is plenty for wide views; below 1°
 * keep three significant digits so deep zooms (0.07°, 0.001°) survive instead
 * of collapsing to "0.1" / "0.0".
 */
export function formatFovParam(fov: number): string {
  return fov >= 1 ? fov.toFixed(1) : String(Number(fov.toPrecision(3)));
}

/**
 * URL parameter state for shareable links.
 */
export interface UrlState {
  ra?: number;
  dec?: number;
  fov?: number;
  t?: string; // ISO 8601 datetime
  mag?: number;
  lat?: number; // Observer latitude
  lon?: number; // Observer longitude
  object?: string; // Object name for deep linking (searches catalog)
  view?: 'geo' | 'topo' | 'hubble' | 'jwst'; // View mode
  tour?: string; // Tour ID to auto-start (e.g., 'sn-1054')
}

/**
 * Read state from URL parameters.
 */
export function readUrlState(): UrlState {
  const params = new URLSearchParams(window.location.search);
  const state: UrlState = {};

  const ra = params.get("ra");
  if (ra !== null) {
    const val = parseFloat(ra);
    if (!isNaN(val) && val >= 0 && val < 360) state.ra = val;
  }

  const dec = params.get("dec");
  if (dec !== null) {
    const val = parseFloat(dec);
    if (!isNaN(val) && val >= -90 && val <= 90) state.dec = val;
  }

  const fov = params.get("fov");
  if (fov !== null) {
    const val = parseFloat(fov);
    if (!isNaN(val) && val >= URL_MIN_FOV && val <= URL_MAX_FOV) state.fov = val;
  }

  const t = params.get("t");
  if (t !== null) {
    const date = new Date(t);
    if (!isNaN(date.getTime())) state.t = t;
  }

  const mag = params.get("mag");
  if (mag !== null) {
    const val = parseFloat(mag);
    if (!isNaN(val) && val >= -1 && val <= 12) state.mag = val;
  }

  const lat = params.get("lat");
  if (lat !== null) {
    const val = parseFloat(lat);
    if (!isNaN(val) && val >= -90 && val <= 90) state.lat = val;
  }

  const lon = params.get("lon");
  if (lon !== null) {
    const val = parseFloat(lon);
    if (!isNaN(val) && val >= -180 && val <= 180) state.lon = val;
  }

  const object = params.get("object");
  if (object !== null && object.trim().length > 0) {
    state.object = object.trim();
  }

  const view = params.get("view");
  if (view === 'geo' || view === 'topo' || view === 'hubble' || view === 'jwst') {
    state.view = view;
  }

  const tour = params.get("tour");
  if (tour !== null && tour.trim().length > 0) {
    state.tour = tour.trim();
  }

  return state;
}

export interface UrlStateUpdater {
  (state: UrlState): void;
  /** Write any pending state to the URL now (e.g. before page unload). */
  flush: () => void;
}

/**
 * Create a debounced URL state updater.
 * Updates URL parameters without creating history entries.
 */
export function createUrlStateUpdater(): UrlStateUpdater {
  let urlUpdateTimeout: ReturnType<typeof setTimeout> | null = null;
  let pendingUrlState: UrlState | null = null;
  let firstPendingAt = 0;

  function flush(): void {
    if (urlUpdateTimeout) {
      clearTimeout(urlUpdateTimeout);
      urlUpdateTimeout = null;
    }
    if (!pendingUrlState) return;

    const params = new URLSearchParams(window.location.search);

    // Update or remove each parameter
    // 0.01° pointing is fine for wide views but is the whole field at deep
    // zoom, so sub-degree views carry more decimals.
    const fov = pendingUrlState.fov ?? parseFloat(params.get("fov") ?? "");
    const raDecDigits = fov < 1 ? 5 : 2;
    if (pendingUrlState.ra !== undefined) {
      params.set("ra", pendingUrlState.ra.toFixed(raDecDigits));
    }
    if (pendingUrlState.dec !== undefined) {
      params.set("dec", pendingUrlState.dec.toFixed(raDecDigits));
    }
    if (pendingUrlState.fov !== undefined) {
      params.set("fov", formatFovParam(pendingUrlState.fov));
    }
    if (pendingUrlState.t !== undefined) {
      params.set("t", pendingUrlState.t);
    }
    if (pendingUrlState.mag !== undefined) {
      params.set("mag", pendingUrlState.mag.toFixed(1));
    }
    if (pendingUrlState.lat !== undefined) {
      params.set("lat", pendingUrlState.lat.toFixed(4));
    }
    if (pendingUrlState.lon !== undefined) {
      params.set("lon", pendingUrlState.lon.toFixed(4));
    }
    if (pendingUrlState.object !== undefined) {
      if (pendingUrlState.object) {
        params.set("object", pendingUrlState.object);
      } else {
        params.delete("object");
      }
    }
    if (pendingUrlState.view !== undefined) {
      params.set("view", pendingUrlState.view);
    }

    const newUrl = `${window.location.pathname}?${params.toString()}`;
    window.history.replaceState(null, "", newUrl);

    pendingUrlState = null;
  }

  function updateUrlState(state: UrlState): void {
    const now = Date.now();
    if (!pendingUrlState) firstPendingAt = now;

    // Store the latest state
    pendingUrlState = { ...pendingUrlState, ...state };

    // Debounce: update the URL after 500ms of inactivity, but never hold a
    // pending write longer than URL_MAX_WAIT_MS. Without the cap, a steady
    // stream of updates (time playback steps every 200ms) starves the timer
    // and the URL stays frozen until playback stops.
    if (urlUpdateTimeout) {
      clearTimeout(urlUpdateTimeout);
    }
    const maxWaitLeft = firstPendingAt + URL_MAX_WAIT_MS - now;
    urlUpdateTimeout = setTimeout(flush, Math.max(0, Math.min(URL_DEBOUNCE_MS, maxWaitLeft)));
  }

  return Object.assign(updateUrlState, { flush });
}

/**
 * Tracks whether the view is still on the target of an `?object=` deep link,
 * so the parameter can be dropped once the view moves away (otherwise it
 * outlives the view it described and overrides ra/dec on every reload).
 */
export interface UrlObjectTracker {
  /** Record where the deep-linked object is; called when the fly-to starts. */
  setTarget: (ra: number, dec: number) => void;
  /**
   * Feed each camera change. Returns true exactly once, when the view has
   * left the target: it moved off after arriving, or the fly-to was abandoned
   * before arriving. "Off" is relative to the FOV so zooming in on the target
   * keeps the link and a deliberate pan drops it at any zoom level.
   */
  hasLeftTarget: (ra: number, dec: number, fov: number, isAnimating: boolean) => boolean;
}

/** Fraction of the FOV the view centre may sit from the target and still count as on it. */
const URL_OBJECT_ON_TARGET_FOV_FRACTION = 0.02;

export function createUrlObjectTracker(): UrlObjectTracker {
  let hasTarget = false;
  let targetRa = 0;
  let targetDec = 0;
  let arrived = false;

  return {
    setTarget(ra, dec) {
      hasTarget = true;
      targetRa = ra;
      targetDec = dec;
      arrived = false;
    },
    hasLeftTarget(ra, dec, fov, isAnimating) {
      if (!hasTarget) return false;
      const sep = angularSeparation(dec, ra, targetDec, targetRa);
      if (sep <= fov * URL_OBJECT_ON_TARGET_FOV_FRACTION) {
        arrived = true;
        return false;
      }
      // Still flying to the target.
      if (!arrived && isAnimating) return false;
      hasTarget = false;
      return true;
    },
  };
}
