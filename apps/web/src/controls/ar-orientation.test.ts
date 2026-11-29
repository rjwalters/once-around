import { afterEach, expect, it, vi } from "vitest";
import { PerspectiveCamera, Quaternion, Vector3 } from "three";
import { createCelestialControls } from "./index";

vi.mock("./debug", () => ({ updateDebug: vi.fn() }));
afterEach(() => vi.unstubAllGlobals());

it("preserves AR roll through time/location updates and releases it for manual controls", () => {
  vi.stubGlobal("window", new EventTarget());
  const element = Object.assign(new EventTarget(), {
    style: { cursor: "" },
  }) as unknown as HTMLElement;
  const camera = new PerspectiveCamera();
  const controls = createCelestialControls(camera, element);
  controls.setEnabled(false);
  controls.setTopocentricParams(0, 0);
  // North-facing with a quarter-turn roll: back points north, display up points east.
  controls.setARQuaternion(new Quaternion(0.5, 0.5, -0.5, 0.5));
  const initial = camera.quaternion.clone();
  controls.setTopocentricParams(0, 0);
  expect(camera.quaternion.angleTo(initial)).toBeLessThan(1e-7);
  expect(
    camera.getWorldDirection(new Vector3()).distanceTo(new Vector3(0, 1, 0)),
  ).toBeLessThan(1e-12);
  expect(camera.up.distanceTo(new Vector3(0, 0, 1))).toBeLessThan(1e-12);

  // Six sidereal hours later, east rotates from world +Z to +X.
  controls.setTopocentricParams(0, Math.PI / 2);
  expect(
    camera.getWorldDirection(new Vector3()).distanceTo(new Vector3(0, 1, 0)),
  ).toBeLessThan(1e-12);
  expect(camera.up.distanceTo(new Vector3(1, 0, 0))).toBeLessThan(1e-12);
  controls.setTopocentricParams(Math.PI / 4, Math.PI / 2);
  expect(
    camera
      .getWorldDirection(new Vector3())
      .distanceTo(new Vector3(0, Math.SQRT1_2, -Math.SQRT1_2)),
  ).toBeLessThan(1e-12);
  expect(camera.up.distanceTo(new Vector3(1, 0, 0))).toBeLessThan(1e-12);

  // An epoch update must rotate both the pointing direction and the retained
  // rolled-up vector into J2000. Independent ERFA t_pmat76 reference at
  // MJD 50123.9999: transpose its north/east rows, then map XYZ -> (-X, Z, Y).
  // This catches either losing the epoch argument or resetting AR roll while
  // reapplying the time/location basis after a live-clock tick.
  controls.setTopocentricParams(0, 0, 2400000.5 + 50123.9999);
  expect(
    camera
      .getWorldDirection(new Vector3())
      .distanceTo(
        new Vector3(
          0.0003779153474950335,
          0.999999928589979,
          -0.0000001643306746147367,
        ),
      ),
  ).toBeLessThan(1e-12);
  expect(
    camera.up.distanceTo(
      new Vector3(
        0.0008696632209485112,
        -0.0000001643284776111886,
        0.9999996218428561,
      ),
    ),
  ).toBeLessThan(1e-12);

  controls.setEnabled(true);
  controls.setTopocentricParams(0, 0);
  expect(camera.up.distanceTo(new Vector3(-1, 0, 0))).toBeLessThan(1e-12);
  controls.dispose();
});

function setup(fov: number) {
  vi.stubGlobal("window", new EventTarget());
  const element = Object.assign(new EventTarget(), {
    style: { cursor: "" },
  }) as unknown as HTMLElement;
  const camera = new PerspectiveCamera(fov);
  const controls = createCelestialControls(camera, element);
  const touch = (type: string, ...points: [number, number][]) =>
    element.dispatchEvent(
      Object.assign(new Event(type), {
        touches: points.map(([clientX, clientY]) => ({ clientX, clientY })),
      }),
    );
  return { camera, controls, touch };
}

it("never strands AR mode at an unusable zoom", () => {
  const { camera, controls, touch } = setup(0.5);
  const onFovChange = vi.fn();
  controls.onFovChange = onFovChange;

  // Entering AR from a deep zoom resets to a wide handheld view.
  controls.setARMode(true);
  expect(camera.fov).toBe(60);
  expect(onFovChange).toHaveBeenLastCalledWith(60);

  // Pinch-zoom still works in AR, but only down to the handheld floor.
  touch("touchstart", [0, 0], [100, 0]);
  touch("touchmove", [0, 0], [150, 0]);
  expect(camera.fov).toBeCloseTo(40);
  touch("touchmove", [0, 0], [100000, 0]);
  expect(camera.fov).toBe(20);
  touch("touchmove", [0, 0], [50, 0]);
  expect(camera.fov).toBe(100);
  touch("touchend");

  // Leaving AR restores the full zoom range.
  controls.setARMode(false);
  touch("touchstart", [0, 0], [100, 0]);
  touch("touchmove", [0, 0], [1000, 0]);
  expect(camera.fov).toBeCloseTo(10);
  controls.dispose();
});

it("ignores a two-finger touch while navigation is frozen", () => {
  const { camera, controls, touch } = setup(60);
  controls.setEnabled(false);
  touch("touchstart", [0, 0], [100, 0]);
  touch("touchmove", [0, 0], [150, 0]);
  expect(camera.fov).toBe(60);
  controls.dispose();
});

it("keeps a tracked RA/Dec target in view as the sky turns (tours in Topocentric)", () => {
  const { camera, controls } = setup(60);
  const now = vi.spyOn(performance, "now");
  now.mockReturnValue(0);
  controls.setViewMode("topocentric");
  controls.setTopocentricParams(0.6, 0);

  // Aim at RA 90, Dec +20 with tracking, then turn the sky 3 sidereal hours
  // mid-move and let the move finish.
  controls.animateToRaDec(90, 20, 1000, true);
  controls.setTopocentricParams(0.6, Math.PI / 4);
  now.mockReturnValue(2000);
  controls.update();
  const tracked = controls.getRaDec();
  expect(tracked.ra).toBeCloseTo(90, 3);
  expect(tracked.dec).toBeCloseTo(20, 3);

  // It keeps following after arriving...
  controls.setTopocentricParams(0.6, Math.PI / 2);
  expect(controls.getRaDec().ra).toBeCloseTo(90, 3);
  expect(controls.getRaDec().dec).toBeCloseTo(20, 3);

  // ...until released, after which the view holds its alt/az instead.
  controls.clearTrackedTarget();
  const held = controls.getAltAz()!;
  controls.setTopocentricParams(0.6, Math.PI);
  expect(controls.getAltAz()).toEqual(held);
  expect(Math.abs(controls.getRaDec().ra - 90)).toBeGreaterThan(10);

  // An untracked move aims at the alt/az the target had when it started.
  controls.animateToRaDec(90, 20, 1000);
  const aimed = controls.getAltAz();
  controls.setTopocentricParams(0.6, Math.PI * 1.25);
  now.mockReturnValue(5000);
  controls.update();
  expect(Math.abs(controls.getRaDec().ra - 90)).toBeGreaterThan(10);
  expect(aimed).not.toBeNull();
  now.mockRestore();
  camera.clear();
  controls.dispose();
});

it("does not whip the camera when a tracked target passes opposite the start", () => {
  // Near the pole, turning the sky moves a target's azimuth by almost the same
  // angle. Start a move to a target ~175 degrees of azimuth away, then turn
  // the sky a degree per step so the target crosses the point opposite the
  // start mid-move. One of the two directions makes that crossing happen.
  const lat = (89 * Math.PI) / 180;
  for (const direction of [1, -1]) {
    const { controls } = setup(60);
    const now = vi.spyOn(performance, "now");
    now.mockReturnValue(0);
    controls.setViewMode("topocentric");
    controls.setTopocentricParams(lat, 0);
    controls.lookAtRaDec(0, 30);
    controls.animateToRaDec(175, 30, 1000, true);

    let previous = controls.getAltAz()!.azimuth;
    let largestStep = 0;
    for (let step = 1; step <= 10; step++) {
      controls.setTopocentricParams(lat, (direction * step * Math.PI) / 180);
      now.mockReturnValue(step * 100);
      controls.update();
      const azimuth = controls.getAltAz()!.azimuth;
      const delta = Math.abs(((((azimuth - previous) % 360) + 540) % 360) - 180);
      largestStep = Math.max(largestStep, delta);
      previous = azimuth;
    }
    // A smooth ~180 degree turn in ten eased steps never moves more than ~40
    // degrees at once; reversing direction mid-move jumps by far more.
    expect(largestStep).toBeLessThan(60);
    expect(controls.getRaDec().ra).toBeCloseTo(175, 1);
    now.mockRestore();
    controls.dispose();
  }
});
