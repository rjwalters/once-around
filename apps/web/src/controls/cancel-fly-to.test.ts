import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PerspectiveCamera } from "three";
import { createCelestialControls } from "./index";

vi.mock("./debug", () => ({ updateDebug: vi.fn() }));

let now = 0;
let windowTarget: EventTarget;

beforeEach(() => {
  now = 0;
  windowTarget = new EventTarget();
  vi.stubGlobal("window", windowTarget);
  vi.spyOn(performance, "now").mockImplementation(() => now);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function makeTopocentricControls() {
  const element = Object.assign(new EventTarget(), {
    style: { cursor: "" },
  }) as unknown as HTMLElement;
  const controls = createCelestialControls(new PerspectiveCamera(), element);
  controls.setTopocentricParams(0.7, 1.2);
  controls.setViewMode("topocentric");
  controls.animateToAltAz(START.altitude, START.azimuth, 1);
  now = 10;
  controls.update();
  now = 0;
  return { controls, element };
}

const START = { altitude: 10, azimuth: 140 };
const TARGET = { altitude: 31, azimuth: 63 };

/** Start a 1 s fly-to, interrupt it at 150 ms, then run it well past its end. */
function interruptFlyTo(
  controls: ReturnType<typeof createCelestialControls>,
  interrupt: () => void,
  startFlyTo: () => void = () => controls.animateToAltAz(TARGET.altitude, TARGET.azimuth, 1000),
) {
  startFlyTo();
  now = 150;
  controls.update();
  expect(controls.isAnimating()).toBe(true);
  interrupt();
  const atInterrupt = controls.getAltAz()!;
  now = 3000;
  controls.update();
  return atInterrupt;
}

describe("topocentric fly-to is cancelled by user input", () => {
  it("runs to the target when undisturbed", () => {
    const { controls } = makeTopocentricControls();
    interruptFlyTo(controls, () => {});
    expect(controls.getAltAz()!.altitude).toBeCloseTo(TARGET.altitude, 6);
    expect(controls.getAltAz()!.azimuth).toBeCloseTo(TARGET.azimuth, 6);
    expect(controls.isAnimating()).toBe(false);
  });

  it("stops where it is on mouse press", () => {
    const { controls, element } = makeTopocentricControls();
    const atPress = interruptFlyTo(controls, () =>
      element.dispatchEvent(
        Object.assign(new Event("mousedown"), { button: 0, clientX: 800, clientY: 300 }),
      ),
    );
    expect(controls.isAnimating()).toBe(false);
    expect(controls.getAltAz()).toEqual(atPress);
    expect(Math.abs(atPress.azimuth - START.azimuth)).toBeLessThan(10);
  });

  it("stops where it is on touch", () => {
    const { controls, element } = makeTopocentricControls();
    const atPress = interruptFlyTo(controls, () =>
      element.dispatchEvent(
        Object.assign(new Event("touchstart"), { touches: [{ clientX: 800, clientY: 300 }] }),
      ),
    );
    expect(controls.isAnimating()).toBe(false);
    expect(controls.getAltAz()).toEqual(atPress);
  });

  it("stops on an arrow key and keeps the key's own rotation", () => {
    const { controls } = makeTopocentricControls();
    const afterKey = interruptFlyTo(controls, () =>
      windowTarget.dispatchEvent(
        Object.assign(new Event("keydown"), { key: "ArrowUp" }),
      ),
    );
    expect(controls.isAnimating()).toBe(false);
    expect(controls.getAltAz()).toEqual(afterKey);
  });

  it("does not snap to the fly-to target on the next time update after a press (tracked target)", () => {
    const { controls, element } = makeTopocentricControls();
    const atPress = interruptFlyTo(
      controls,
      () =>
        element.dispatchEvent(
          Object.assign(new Event("mousedown"), { button: 0, clientX: 800, clientY: 300 }),
        ),
      // A tracked fly-to re-aims at its RA/Dec target on every time/location update.
      () => controls.animateToRaDec(279.23, 38.78, 1000, true),
    );
    // A later time tick re-aims a still-tracked target; the press must have released it.
    controls.setTopocentricParams(0.7, 1.25);
    expect(controls.getAltAz()).toEqual(atPress);
  });
});
