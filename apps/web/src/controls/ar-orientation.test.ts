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
