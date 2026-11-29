import { describe, it, expect, vi } from "vitest";
import {
  createTourEngine,
  interpolateStarOverrides,
  type TourCallbacks,
  type TourDefinition,
} from "./tour";

/**
 * Regression tests for the FGS guide-star lock / tour interaction.
 *
 * A tour started while the guide-star lock is engaged must release the lock so
 * it does not keep snapping the camera back onto the guide star during keyframe
 * dwells. The release is driven by the tour engine's `onTourStart` callback,
 * which must fire for EVERY tour — including the 21-of-23 tours that carry no
 * `viewMode` (the exact case the view-mode-change release path never covers).
 */

function makeCallbacks(overrides: Partial<TourCallbacks> = {}): TourCallbacks {
  return {
    animateToRaDec: vi.fn(),
    setFov: vi.fn(),
    getFov: vi.fn(() => 60),
    setTime: vi.fn(),
    ...overrides,
  };
}

function makeTour(partial: Partial<TourDefinition> = {}): TourDefinition {
  return {
    id: "t",
    name: "Test Tour",
    description: "",
    keyframes: [
      {
        ra: 100,
        dec: 0,
        fov: 30,
        datetime: "2000-01-01T00:00:00Z",
        holdDuration: 1000,
        transitionDuration: 1000,
        timeMode: "instant",
      },
    ],
    ...partial,
  };
}

describe("tour onTourStart callback", () => {
  it("fires when a tour begins playing", () => {
    const onTourStart = vi.fn();
    const engine = createTourEngine(makeCallbacks({ onTourStart }));
    engine.play(makeTour());
    expect(onTourStart).toHaveBeenCalledTimes(1);
  });

  it("fires even when the tour carries no viewMode (the lock-hijack case)", () => {
    const onTourStart = vi.fn();
    const setViewModeLocked = vi.fn();
    const engine = createTourEngine(
      makeCallbacks({ onTourStart, setViewModeLocked })
    );

    const tour = makeTour();
    expect(tour.viewMode).toBeUndefined();

    engine.play(tour);

    // A geocentric user's mode does not change (no viewMode means the tour
    // locks geocentric), so onViewModeChange never fires — but onTourStart
    // must still run to drop the lock.
    expect(setViewModeLocked).toHaveBeenCalledWith("geocentric");
    expect(onTourStart).toHaveBeenCalledTimes(1);
  });

  it("fires before any camera move so the lock is dropped up front", () => {
    const calls: string[] = [];
    const engine = createTourEngine(
      makeCallbacks({
        onTourStart: () => calls.push("start"),
        animateToRaDec: () => calls.push("animate"),
      })
    );
    engine.play(makeTour());
    expect(calls[0]).toBe("start");
  });

  it("does not fire for an empty tour (play is a no-op)", () => {
    const onTourStart = vi.fn();
    const engine = createTourEngine(makeCallbacks({ onTourStart }));
    engine.play(makeTour({ keyframes: [] }));
    expect(onTourStart).not.toHaveBeenCalled();
  });
});

describe("starting a tour over a running one", () => {
  it("releases the first tour's view-mode lock before the second begins", () => {
    // Stand-in for the view-mode manager: one lock, restored on unlock.
    let mode = "geocentric";
    let locked = false;
    const setViewModeLocked = vi.fn((next: string) => {
      const previous = mode;
      mode = next;
      locked = true;
      return previous;
    });
    const unlockViewMode = vi.fn((restore: string) => {
      mode = restore;
      locked = false;
    });
    const engine = createTourEngine(
      makeCallbacks({
        setViewModeLocked: setViewModeLocked as TourCallbacks["setViewModeLocked"],
        unlockViewMode: unlockViewMode as TourCallbacks["unlockViewMode"],
      })
    );

    engine.play(makeTour({ id: "locked", viewMode: "topocentric" }));
    expect(locked).toBe(true);
    engine.play(makeTour({ id: "free" }));
    engine.stop();

    expect(locked).toBe(false);
    expect(mode).toBe("geocentric");
  });

  it("restores the user's own mode after two view-locked tours in a row", () => {
    let mode = "hubble";
    const setViewModeLocked = vi.fn((next: string) => {
      const previous = mode;
      mode = next;
      return previous;
    });
    const unlockViewMode = vi.fn((restore: string) => {
      mode = restore;
    });
    const engine = createTourEngine(
      makeCallbacks({
        setViewModeLocked: setViewModeLocked as TourCallbacks["setViewModeLocked"],
        unlockViewMode: unlockViewMode as TourCallbacks["unlockViewMode"],
      })
    );

    engine.play(makeTour({ id: "a", viewMode: "topocentric" }));
    engine.play(makeTour({ id: "b", viewMode: "geocentric" }));
    engine.stop();
    expect(mode).toBe("hubble");
  });
});

describe("interpolateStarOverrides", () => {
  const nova = { starHR: -1054, ra: 83.63, dec: 22.01, magnitude: -6, bvColor: -0.1, scale: 6 };

  it("keeps a synthetic star's position, without which it is never drawn", () => {
    const fadedIn = interpolateStarOverrides([], [nova], 1)[0];
    expect(fadedIn).toMatchObject({ starHR: -1054, ra: 83.63, dec: 22.01, magnitude: -6 });

    const between = interpolateStarOverrides([{ ...nova, magnitude: 0 }], [nova], 0.5)[0];
    expect(between).toMatchObject({ ra: 83.63, dec: 22.01, magnitude: -3 });

    const fadingOut = interpolateStarOverrides([nova], [], 0.5)[0];
    expect(fadingOut).toMatchObject({ ra: 83.63, dec: 22.01 });
  });

  it("fades a synthetic star in from invisibility, not from Betelgeuse's brightness", () => {
    const start = interpolateStarOverrides([], [nova], 0)[0];
    expect(start.magnitude).toBeGreaterThan(8);
    expect(start.bvColor).toBeCloseTo(-0.1);
  });

  it("still fades a catalogue star from its own appearance", () => {
    const start = interpolateStarOverrides([], [{ starHR: 2061, magnitude: -8, bvColor: 0 }], 0)[0];
    expect(start.magnitude).toBeCloseTo(0.42);
    expect(start.ra).toBeUndefined();
  });
});
