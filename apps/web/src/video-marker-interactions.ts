/**
 * Video marker click and hover interactions.
 */

import * as THREE from "three";
import type { VideoPlacement } from "./videos";

export interface VideoMarkersLayer {
  group: { visible: boolean };
  getVideoAtPosition: (
    raycaster: THREE.Raycaster,
    isOccluded?: (position: THREE.Vector3) => boolean
  ) => VideoPlacement | null;
}

export interface VideoMarkerInteractionsOptions {
  domElement: HTMLCanvasElement;
  camera: THREE.Camera;
  videoMarkers: VideoMarkersLayer;
  onVideoClick: (video: VideoPlacement) => void;
  lookAtRaDec: (ra: number, dec: number) => void;
  /** Reports markers hidden behind something (the Earth in Hubble view). */
  isOccluded?: (position: THREE.Vector3) => boolean;
}

const MOUSE_MOVE_THROTTLE = 50; // ms
// A press that travels further than this before release is a pan, not a click.
const CLICK_MOVE_TOLERANCE = 5; // px

/**
 * Set up click and hover interactions for video markers.
 */
export function setupVideoMarkerInteractions(options: VideoMarkerInteractionsOptions): void {
  const { domElement, camera, videoMarkers, onVideoClick, lookAtRaDec, isOccluded } = options;

  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();

  let isHovering = false;
  let lastMouseMoveTime = 0;

  // The browser fires "click" after any press and release on the canvas, even
  // when the pointer was dragged in between. Remember where the press started
  // so a pan that begins on a marker does not open its video.
  let pressX = 0;
  let pressY = 0;
  let hasPress = false;
  domElement.addEventListener("pointerdown", (event) => {
    pressX = event.clientX;
    pressY = event.clientY;
    hasPress = true;
  });

  // Click handler
  domElement.addEventListener("click", (event) => {
    if (!videoMarkers.group.visible) return;
    if (
      hasPress &&
      Math.hypot(event.clientX - pressX, event.clientY - pressY) > CLICK_MOVE_TOLERANCE
    ) {
      return;
    }

    const rect = domElement.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);

    const video = videoMarkers.getVideoAtPosition(raycaster, isOccluded);
    if (video) {
      lookAtRaDec(video.ra, video.dec);
      onVideoClick(video);
    }
  });

  // Hover handler (throttled)
  domElement.addEventListener("mousemove", (event) => {
    if (!videoMarkers.group.visible) {
      if (isHovering) {
        domElement.style.cursor = "grab";
        isHovering = false;
      }
      return;
    }

    const now = performance.now();
    if (now - lastMouseMoveTime < MOUSE_MOVE_THROTTLE) {
      return;
    }
    lastMouseMoveTime = now;

    const rect = domElement.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);

    const video = videoMarkers.getVideoAtPosition(raycaster, isOccluded);
    if (video) {
      if (!isHovering) {
        domElement.style.cursor = "pointer";
        isHovering = true;
      }
    } else {
      if (isHovering) {
        domElement.style.cursor = "grab";
        isHovering = false;
      }
    }
  });
}
