import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createUrlObjectTracker,
  createUrlStateUpdater,
  formatFovParam,
  readUrlState,
} from "./url-state";

// Minimal window stub: just the location/history surface url-state.ts touches.
let search = "";
let replaceCount = 0;

beforeEach(() => {
  vi.useFakeTimers();
  search = "";
  replaceCount = 0;
  vi.stubGlobal("window", {
    location: {
      pathname: "/",
      get search() {
        return search;
      },
    },
    history: {
      replaceState: (_data: unknown, _unused: string, url: string) => {
        replaceCount++;
        const q = url.indexOf("?");
        search = q >= 0 ? url.slice(q) : "";
      },
    },
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("fov round-trip", () => {
  it("accepts the full zoom range the controls allow", () => {
    for (const [param, expected] of [["0.001", 0.001], ["0.07", 0.07], ["0.5", 0.5], ["100", 100]] as const) {
      search = `?fov=${param}`;
      expect(readUrlState().fov).toBe(expected);
    }
  });

  it("rejects values outside the zoom range", () => {
    for (const param of ["0", "0.0", "0.0005", "100.5", "-1", "abc"]) {
      search = `?fov=${param}`;
      expect(readUrlState().fov).toBeUndefined();
    }
  });

  it("formats sub-degree zooms without collapsing them", () => {
    expect(formatFovParam(60)).toBe("60.0");
    expect(formatFovParam(2.34)).toBe("2.3");
    expect(formatFovParam(0.75)).toBe("0.75");
    expect(formatFovParam(0.07)).toBe("0.07");
    expect(formatFovParam(0.0712345)).toBe("0.0712");
    expect(formatFovParam(0.001)).toBe("0.001");
  });

  it("restores the fov the updater wrote, down to the zoom limit", () => {
    const update = createUrlStateUpdater();
    for (const fov of [0.001, 0.07, 0.75, 2, 60]) {
      update({ ra: 100, dec: 10, fov });
      update.flush();
      const restored = readUrlState();
      expect(restored.fov).toBeCloseTo(fov, 6);
      expect(restored.ra).toBeCloseTo(100, 6);
      expect(restored.dec).toBeCloseTo(10, 6);
    }
  });

  it("keeps enough pointing precision for the field at deep zoom", () => {
    const update = createUrlStateUpdater();
    update({ ra: 101.287155, dec: -16.716116, fov: 0.01 });
    update.flush();
    const deep = readUrlState();
    expect(Math.abs(deep.ra! - 101.287155)).toBeLessThan(1e-5);
    expect(Math.abs(deep.dec! - -16.716116)).toBeLessThan(1e-5);

    update({ ra: 101.287155, dec: -16.716116, fov: 60 });
    update.flush();
    expect(search).toContain("ra=101.29&");
  });
});

describe("createUrlStateUpdater debounce", () => {
  it("writes once, 500ms after the last of a short burst", () => {
    const update = createUrlStateUpdater();
    update({ mag: 5 });
    vi.advanceTimersByTime(300);
    update({ mag: 6 });
    vi.advanceTimersByTime(499);
    expect(replaceCount).toBe(0);
    vi.advanceTimersByTime(1);
    expect(replaceCount).toBe(1);
    expect(search).toBe("?mag=6.0");
  });

  it("is not starved by a steady stream of updates (time playback)", () => {
    const update = createUrlStateUpdater();
    update({ view: "geo" });
    // Playback steps every 200ms, faster than the 500ms debounce.
    for (let step = 1; step <= 25; step++) {
      vi.advanceTimersByTime(200);
      update({ t: `2026-06-15T12:00:${String(step).padStart(2, "0")}Z` });
    }
    // 5 seconds of playback: about one write per second, not zero and not 25.
    expect(replaceCount).toBeGreaterThanOrEqual(4);
    expect(replaceCount).toBeLessThanOrEqual(6);
    const state = readUrlState();
    expect(state.view).toBe("geo");
    expect(state.t! >= "2026-06-15T12:00:20Z").toBe(true);
  });

  it("flush writes pending state immediately and cancels the timer", () => {
    const update = createUrlStateUpdater();
    update({ view: "topo", t: "2026-06-15T12:00:00Z" });
    update.flush();
    expect(replaceCount).toBe(1);
    expect(readUrlState()).toMatchObject({ view: "topo", t: "2026-06-15T12:00:00Z" });
    vi.advanceTimersByTime(2000);
    expect(replaceCount).toBe(1);
    update.flush(); // nothing pending
    expect(replaceCount).toBe(1);
  });

  it("removes the object parameter when it is set to an empty string", () => {
    search = "?view=geo&object=Sirius";
    const update = createUrlStateUpdater();
    update({ ra: 279.23, dec: 38.78, fov: 60, object: "" });
    update.flush();
    expect(readUrlState().object).toBeUndefined();
    expect(search).toBe("?view=geo&ra=279.23&dec=38.78&fov=60.0");
  });
});

describe("createUrlObjectTracker", () => {
  const SIRIUS = { ra: 101.29, dec: -16.72 };

  it("never reports leaving without a deep-link target", () => {
    const tracker = createUrlObjectTracker();
    expect(tracker.hasLeftTarget(10, 10, 60, false)).toBe(false);
  });

  it("keeps the link through the fly-to and while parked on the target", () => {
    const tracker = createUrlObjectTracker();
    tracker.setTarget(SIRIUS.ra, SIRIUS.dec);
    expect(tracker.hasLeftTarget(270, 0, 60, true)).toBe(false); // mid-flight
    expect(tracker.hasLeftTarget(150, -10, 60, true)).toBe(false);
    expect(tracker.hasLeftTarget(SIRIUS.ra, SIRIUS.dec, 60, true)).toBe(false); // final frame
    expect(tracker.hasLeftTarget(SIRIUS.ra, SIRIUS.dec, 60, false)).toBe(false);
  });

  it("keeps the link when zooming in on the target", () => {
    const tracker = createUrlObjectTracker();
    tracker.setTarget(SIRIUS.ra, SIRIUS.dec);
    expect(tracker.hasLeftTarget(SIRIUS.ra, SIRIUS.dec, 60, false)).toBe(false);
    for (const fov of [30, 5, 0.5, 0.01, 0.001]) {
      expect(tracker.hasLeftTarget(SIRIUS.ra, SIRIUS.dec, fov, false)).toBe(false);
    }
  });

  it("reports leaving once when the view is dragged off the target", () => {
    const tracker = createUrlObjectTracker();
    tracker.setTarget(SIRIUS.ra, SIRIUS.dec);
    expect(tracker.hasLeftTarget(SIRIUS.ra, SIRIUS.dec, 60, false)).toBe(false);
    expect(tracker.hasLeftTarget(SIRIUS.ra + 5, SIRIUS.dec, 60, false)).toBe(true);
    expect(tracker.hasLeftTarget(SIRIUS.ra + 10, SIRIUS.dec, 60, false)).toBe(false);
  });

  it("reports leaving when another fly-to (search, tour) starts from the target", () => {
    const tracker = createUrlObjectTracker();
    tracker.setTarget(SIRIUS.ra, SIRIUS.dec);
    expect(tracker.hasLeftTarget(SIRIUS.ra, SIRIUS.dec, 60, false)).toBe(false);
    expect(tracker.hasLeftTarget(120, 0, 60, true)).toBe(true);
  });

  it("reports leaving when the fly-to is abandoned before arriving", () => {
    const tracker = createUrlObjectTracker();
    tracker.setTarget(SIRIUS.ra, SIRIUS.dec);
    expect(tracker.hasLeftTarget(200, 0, 60, true)).toBe(false);
    expect(tracker.hasLeftTarget(205, 3, 60, false)).toBe(true); // user grabbed the sky
  });

  it("scales the on-target tolerance with the field of view", () => {
    const wide = createUrlObjectTracker();
    wide.setTarget(SIRIUS.ra, SIRIUS.dec);
    expect(wide.hasLeftTarget(SIRIUS.ra, SIRIUS.dec + 0.05, 60, false)).toBe(false);

    const deep = createUrlObjectTracker();
    deep.setTarget(SIRIUS.ra, SIRIUS.dec);
    expect(deep.hasLeftTarget(SIRIUS.ra, SIRIUS.dec, 0.1, false)).toBe(false);
    expect(deep.hasLeftTarget(SIRIUS.ra, SIRIUS.dec + 0.05, 0.1, false)).toBe(true);
  });
});
