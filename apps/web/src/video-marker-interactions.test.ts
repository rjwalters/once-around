import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { setupVideoMarkerInteractions } from "./video-marker-interactions";
import type { VideoPlacement } from "./videos";

const video: VideoPlacement = {
  id: "abc", title: "Once Around Somewhere", object: "Somewhere", ra: 10, dec: 20, moving: false, url: "",
};

type Listener = (event: { clientX: number; clientY: number }) => void;

function setup(isOccluded?: (position: THREE.Vector3) => boolean) {
  const listeners = new Map<string, Listener>();
  const domElement = {
    style: { cursor: "grab" },
    addEventListener: (type: string, listener: Listener) => {
      listeners.set(type, listener);
    },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1400, height: 900 }),
  } as unknown as HTMLCanvasElement;
  const getVideoAtPosition = vi.fn(
    (_raycaster: THREE.Raycaster, _isOccluded?: (position: THREE.Vector3) => boolean) => video
  );
  const onVideoClick = vi.fn();
  const lookAtRaDec = vi.fn();
  setupVideoMarkerInteractions({
    domElement,
    camera: new THREE.PerspectiveCamera(),
    videoMarkers: { group: { visible: true }, getVideoAtPosition },
    onVideoClick,
    lookAtRaDec,
    isOccluded,
  });
  const fire = (type: string, clientX: number, clientY: number) => listeners.get(type)!({ clientX, clientY });
  return { fire, getVideoAtPosition, onVideoClick, lookAtRaDec };
}

describe("video marker interactions", () => {
  it("opens the video on a click, including one with a little pointer jitter", () => {
    const { fire, onVideoClick, lookAtRaDec } = setup();
    fire("pointerdown", 700, 450);
    fire("click", 700, 450);
    fire("pointerdown", 700, 450);
    fire("click", 703, 452);
    expect(onVideoClick).toHaveBeenCalledTimes(2);
    expect(lookAtRaDec).toHaveBeenLastCalledWith(video.ra, video.dec);
  });

  it("treats a press that is dragged away as a pan, not a click", () => {
    const { fire, getVideoAtPosition, onVideoClick, lookAtRaDec } = setup();
    fire("pointerdown", 700, 450);
    fire("click", 820, 520);
    expect(getVideoAtPosition).not.toHaveBeenCalled();
    expect(onVideoClick).not.toHaveBeenCalled();
    expect(lookAtRaDec).not.toHaveBeenCalled();
  });

  it("passes the occlusion check to click and hover hit tests", () => {
    const isOccluded = () => true;
    const { fire, getVideoAtPosition } = setup(isOccluded);
    fire("pointerdown", 700, 450);
    fire("click", 700, 450);
    fire("mousemove", 700, 450);
    expect(getVideoAtPosition).toHaveBeenCalledTimes(2);
    for (const call of getVideoAtPosition.mock.calls) expect(call[1]).toBe(isOccluded);
  });
});
