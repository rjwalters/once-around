import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createViewModeManager, type ViewModeManagerOptions } from "./view-mode";
import type { ViewMode } from "./settings";

/**
 * The manager looks its DOM elements up defensively, so a document that finds
 * nothing is enough to exercise the mode/callback logic without a browser.
 */
beforeEach(() => {
  vi.stubGlobal("document", { getElementById: () => null, querySelector: () => null });
});
afterEach(() => vi.unstubAllGlobals());

function setup(initialMode: ViewMode) {
  const calls: string[] = [];
  const options: ViewModeManagerOptions = {
    initialMode,
    getObserverLocation: () => ({ latitude: 37.7749, longitude: -122.4194 }),
    getCurrentDate: () => new Date("2026-11-29T18:00:00Z"),
    onModeChange: (mode) => calls.push(`mode:${mode}`),
    onHorizonChange: (visible) => calls.push(`horizon:${visible}`),
    onLSTChange: () => {},
    setControlsViewMode: () => {},
    setTopocentricParams: () => {},
    animateToAltAz: () => {},
    onHubbleModeChange: (enabled) => calls.push(`hubble:${enabled}`),
    onJWSTModeChange: (enabled) => calls.push(`jwst:${enabled}`),
    onScintillationChange: () => {},
    onResetVideoOcclusion: () => {},
  };
  return { calls, manager: createViewModeManager(options) };
}

describe("view mode manager horizon auto-toggle", () => {
  it.each<ViewMode>(["geocentric", "topocentric", "hubble", "jwst"])(
    "does not override the saved horizon choice when starting in %s",
    (mode) => {
      const { calls } = setup(mode);
      expect(calls.filter((c) => c.startsWith("horizon:"))).toEqual([]);
    }
  );

  it("still auto-toggles the horizon on a real mode switch", () => {
    const { calls, manager } = setup("geocentric");
    manager.setMode("topocentric");
    manager.setMode("geocentric");
    expect(calls.filter((c) => c.startsWith("horizon:"))).toEqual(["horizon:true", "horizon:false"]);
  });

  it("enables the space-telescope rendering on start-up in Hubble/JWST", () => {
    expect(setup("hubble").calls).toContain("hubble:true");
    expect(setup("jwst").calls).toContain("jwst:true");
  });

  it("turns Hubble/JWST rendering on after the horizon auto-toggle, so their checkbox state wins", () => {
    for (const [mode, tag] of [["hubble", "hubble:true"], ["jwst", "jwst:true"]] as const) {
      const { calls, manager } = setup("topocentric");
      manager.setMode(mode);
      expect(calls.indexOf("horizon:false")).toBeGreaterThanOrEqual(0);
      expect(calls.indexOf(tag)).toBeGreaterThan(calls.indexOf("horizon:false"));
    }
  });

  it("turns the previous space mode off when a URL override replaces the saved mode", () => {
    const { calls, manager } = setup("hubble");
    manager.setMode("geocentric");
    expect(calls).toContain("hubble:false");
    expect(manager.getMode()).toBe("geocentric");
  });
});
