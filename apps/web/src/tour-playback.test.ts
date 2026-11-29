import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  createTourEngine,
  type StarOverride,
  type TourCallbacks,
  type TourDefinition,
  type TourKeyframe,
} from "./tour";

/**
 * Playback-clock tests for the tour engine: pause/resume, stepping while
 * paused, the progress feed, the view-mode lock and star-override fades.
 * Time is driven through a stubbed `performance.now()`.
 */

let now = 0;

beforeEach(() => {
  now = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => now);
});

afterEach(() => {
  vi.restoreAllMocks();
});

function keyframe(partial: Partial<TourKeyframe> = {}): TourKeyframe {
  return {
    ra: 100,
    dec: 0,
    fov: 30,
    datetime: "2000-01-01T00:00:00Z",
    holdDuration: 3000,
    transitionDuration: 2000,
    timeMode: "animate",
    ...partial,
  };
}

function makeTour(keyframes: TourKeyframe[], partial: Partial<TourDefinition> = {}): TourDefinition {
  return { id: "t", name: "Test Tour", description: "", keyframes, ...partial };
}

function makeCallbacks(overrides: Partial<TourCallbacks> = {}) {
  let fov = 60;
  const callbacks = {
    animateToRaDec: vi.fn(),
    setFov: vi.fn((next: number) => {
      fov = next;
    }),
    getFov: vi.fn(() => fov),
    setTime: vi.fn(),
    ...overrides,
  } satisfies TourCallbacks;
  return callbacks;
}

/** Advance the stubbed clock in frame-sized steps, updating the engine. */
function run(engine: { update(): void }, ms: number): void {
  const end = now + ms;
  while (now < end) {
    now = Math.min(end, now + 16);
    engine.update();
  }
}

const THREE_KEYFRAMES = [
  keyframe({ caption: "one", datetime: "2000-01-01T00:00:00Z", timeMode: "instant" }),
  keyframe({ caption: "two", datetime: "2000-01-02T00:00:00Z", fov: 10 }),
  keyframe({ caption: "three", datetime: "2000-01-03T00:00:00Z", fov: 5 }),
];

describe("tour pause and resume", () => {
  it("continues from where it was paused instead of counting the pause as elapsed", () => {
    const callbacks = makeCallbacks();
    const engine = createTourEngine(callbacks);
    engine.play(makeTour(THREE_KEYFRAMES));

    run(engine, 5000); // keyframe one done
    run(engine, 500); // 500 ms into keyframe two's 2000 ms transition
    expect(engine.getState()).toMatchObject({ currentKeyframeIndex: 1, phase: "transition" });
    const before = engine.getState();

    engine.pause();
    now += 8000;
    engine.update();

    // Frozen while paused, progress included.
    expect(engine.getState().segmentProgress).toBeCloseTo(before.segmentProgress, 5);
    expect(engine.getState().overallProgress).toBeCloseTo(before.overallProgress, 5);

    engine.resume();
    run(engine, 250);

    const after = engine.getState();
    expect(after).toMatchObject({ currentKeyframeIndex: 1, phase: "transition" });
    expect(after.segmentProgress).toBeCloseTo(750 / 2000, 1);

    // The rest of the transition and the whole hold still play out.
    run(engine, 1300);
    expect(engine.getState()).toMatchObject({ currentKeyframeIndex: 1, phase: "hold" });
    run(engine, 2900);
    expect(engine.getState().currentKeyframeIndex).toBe(1);
    run(engine, 200);
    expect(engine.getState().currentKeyframeIndex).toBe(2);
  });

  it("does not skip a hold that was paused", () => {
    const engine = createTourEngine(makeCallbacks());
    engine.play(makeTour(THREE_KEYFRAMES));
    run(engine, 2500); // 500 ms into keyframe one's hold
    engine.pause();
    now += 60000;
    engine.resume();
    run(engine, 100);
    expect(engine.getState()).toMatchObject({ currentKeyframeIndex: 0, phase: "hold" });
  });
});

describe("stepping a paused tour", () => {
  it("applies the keyframe's time and field of view along with its caption", () => {
    const onCaptionChange = vi.fn();
    const setTime = vi.fn();
    const setFov = vi.fn();
    const engine = createTourEngine(makeCallbacks({ onCaptionChange, setTime, setFov }));
    engine.play(makeTour(THREE_KEYFRAMES));
    run(engine, 2500);
    engine.pause();
    setTime.mockClear();
    setFov.mockClear();

    engine.next();

    expect(onCaptionChange).toHaveBeenLastCalledWith("two");
    expect(setTime).toHaveBeenLastCalledWith(new Date("2000-01-02T00:00:00Z"), true);
    expect(setFov).toHaveBeenLastCalledWith(10);
    expect(engine.getState()).toMatchObject({
      status: "paused",
      currentKeyframeIndex: 1,
      phase: "hold",
      segmentProgress: 0,
    });

    engine.previous();
    expect(onCaptionChange).toHaveBeenLastCalledWith("one");
    expect(setFov).toHaveBeenLastCalledWith(30);
    expect(engine.getState()).toMatchObject({ status: "paused", currentKeyframeIndex: 0 });
  });

  it("starts the new keyframe's hold from zero on resume", () => {
    const engine = createTourEngine(makeCallbacks());
    engine.play(makeTour(THREE_KEYFRAMES));
    run(engine, 2500);
    engine.pause();
    engine.next();
    now += 10000;
    engine.resume();

    run(engine, 2900);
    expect(engine.getState()).toMatchObject({ currentKeyframeIndex: 1, phase: "hold" });
    run(engine, 200);
    expect(engine.getState().currentKeyframeIndex).toBe(2);
  });

  it("applies the keyframe's location and star overrides", () => {
    const setLocation = vi.fn();
    const setStarOverrides = vi.fn();
    const nova: StarOverride = { starHR: -1, ra: 10, dec: 20, magnitude: -4, scale: 4 };
    const engine = createTourEngine(makeCallbacks({ setLocation, setStarOverrides }));
    engine.play(
      makeTour([
        keyframe(),
        keyframe({ location: { latitude: 50, longitude: 14, name: "Prague" }, starOverrides: [nova] }),
      ])
    );
    engine.pause();
    engine.next();

    expect(setLocation).toHaveBeenLastCalledWith(50, 14, "Prague");
    expect(setStarOverrides).toHaveBeenLastCalledWith([nova]);
  });

  it("ends the tour when stepped past the last keyframe", () => {
    const onTourComplete = vi.fn();
    const engine = createTourEngine(makeCallbacks({ onTourComplete }));
    engine.play(makeTour([keyframe()]));
    engine.pause();
    engine.next();
    expect(engine.isActive()).toBe(false);
    expect(onTourComplete).toHaveBeenCalledTimes(1);
  });

  it("still animates a step taken while playing", () => {
    const callbacks = makeCallbacks();
    const engine = createTourEngine(callbacks);
    engine.play(makeTour(THREE_KEYFRAMES));
    run(engine, 2500);
    engine.next();
    expect(engine.getState()).toMatchObject({ status: "playing", currentKeyframeIndex: 1, phase: "transition" });
  });
});

describe("tour progress feed", () => {
  it("reports progress within a transition and a hold, not only at their ends", () => {
    const seen: number[] = [];
    const engine = createTourEngine(makeCallbacks({ onProgress: (p) => seen.push(p) }));
    engine.play(makeTour(THREE_KEYFRAMES));

    run(engine, 1900); // inside keyframe one's transition
    const duringTransition = seen.length;
    expect(duringTransition).toBeGreaterThanOrEqual(15);
    expect(duringTransition).toBeLessThanOrEqual(20); // throttled to ~10 Hz

    run(engine, 2900); // inside its hold
    expect(seen.length - duringTransition).toBeGreaterThanOrEqual(20);

    for (let i = 1; i < seen.length; i++) {
      expect(seen[i]).toBeGreaterThan(seen[i - 1]);
    }
    expect(seen[seen.length - 1]).toBeCloseTo(4800 / 15000, 1);
  });

  it("is silent while paused", () => {
    const onProgress = vi.fn();
    const engine = createTourEngine(makeCallbacks({ onProgress }));
    engine.play(makeTour(THREE_KEYFRAMES));
    run(engine, 1000);
    engine.pause();
    onProgress.mockClear();
    run(engine, 2000);
    expect(onProgress).not.toHaveBeenCalled();
  });
});

describe("tour view-mode lock", () => {
  it("locks geocentric for a tour with no view mode and restores the user's mode", () => {
    let mode = "topocentric";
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

    engine.play(makeTour([keyframe()]));
    expect(mode).toBe("geocentric");

    engine.stop();
    expect(mode).toBe("topocentric");
  });

  it("still honours a tour's own view mode", () => {
    const setViewModeLocked = vi.fn(() => "geocentric" as const);
    const engine = createTourEngine(makeCallbacks({ setViewModeLocked }));
    engine.play(makeTour([keyframe()], { viewMode: "topocentric" }));
    expect(setViewModeLocked).toHaveBeenCalledWith("topocentric");
  });
});

describe("star overrides leaving a tour", () => {
  const nova: StarOverride = { starHR: -1, ra: 10, dec: 20, magnitude: 0, bvColor: 0.2, scale: 2 };

  it("fade out over the next transition and are cleared when it ends", () => {
    const setStarOverrides = vi.fn();
    const clearStarOverrides = vi.fn();
    const engine = createTourEngine(makeCallbacks({ setStarOverrides, clearStarOverrides }));
    engine.play(makeTour([keyframe({ starOverrides: [nova] }), keyframe()]));

    run(engine, 5000); // into keyframe two
    expect(engine.getState().currentKeyframeIndex).toBe(1);
    expect(clearStarOverrides).not.toHaveBeenCalled();

    setStarOverrides.mockClear();
    run(engine, 1000);
    const fading = setStarOverrides.mock.lastCall![0][0] as StarOverride;
    expect(fading.starHR).toBe(-1);
    expect(fading.magnitude).toBeGreaterThan(nova.magnitude!);
    expect(clearStarOverrides).not.toHaveBeenCalled();

    run(engine, 1100);
    expect(engine.getState().phase).toBe("hold");
    expect(clearStarOverrides).toHaveBeenCalledTimes(1);
  });

  it("are cleared at once when stepped over while paused", () => {
    const setStarOverrides = vi.fn();
    const clearStarOverrides = vi.fn();
    const engine = createTourEngine(makeCallbacks({ setStarOverrides, clearStarOverrides }));
    engine.play(makeTour([keyframe({ starOverrides: [nova] }), keyframe()]));
    engine.pause();
    engine.next();
    expect(clearStarOverrides).toHaveBeenCalledTimes(1);
  });
});
