import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import videoCatalog from "../public/videos.json";
import {
  VIDEO_MARKER_FADE_END_FOV,
  VIDEO_MARKER_FADE_START_FOV,
  createVideoMarkersLayer,
  matchVideoToBody,
  videoMarkerZoomOpacity,
  type VideoPlacement,
} from "./videos";
import { BODY_NAMES, MINOR_BODY_NAMES } from "./body-positions";
import { createSearchUI } from "./search-ui";
import { positionToRaDec, raDecToPosition } from "./geometry/coordinates";

const movingSubjects: Record<string, string> = {
  "pk95qpndSVM": "Mars",
  "Uypw6qHt_JA": "Mars",
  "3eoqEq-5x-c": "Mars",
  "yyeWHCWMjwM": "Jupiter",
  "u91Em5m8u6U": "Saturn",
  "pkykYCDRdKk": "Sedna",
};
const fixture: VideoPlacement[] = videoCatalog.filter(
  (video) => video.id in movingSubjects || video.id === "IO-bQQQjHGI"
);
// A second upload about the same body must not overwrite the first association.
fixture.push({ ...fixture.find((v) => v.id === "pkykYCDRdKk")!, id: "another-sedna-video" });
movingSubjects["another-sedna-video"] = "Sedna";

function positions(offset: number): Map<string, THREE.Vector3> {
  return new Map(["Mars", "Jupiter", "Saturn", "Sedna"].map((name, i) =>
    [name, raDecToPosition(30 + offset + i * 45, 10 + i, 49.5)]
  ));
}

beforeEach(() => {
  vi.stubGlobal("document", {
    getElementById: () => null,
    createElement: () => ({ getContext: () => ({ fillText: vi.fn() }) }),
  });
  vi.stubGlobal("fetch", vi.fn(async () => ({ json: async () => fixture })));
});
afterEach(() => vi.unstubAllGlobals());

describe("video positions", () => {
  it("tracks every body video and keeps grouped labels distinct after time changes", async () => {
    const scene = new THREE.Scene();
    let ready!: () => void;
    const populated = new Promise<void>((resolve) => { ready = resolve; });
    const initial = positions(0);
    const layer = createVideoMarkersLayer(scene, () => {}, initial, ready);
    await populated;

    for (const [id, body] of Object.entries(movingSubjects)) {
      expect(layer.markers.get(id)!.position.distanceTo(initial.get(body)!)).toBeLessThan(1e-10);
    }

    for (const offset of [50, 100]) {
      const current = positions(offset);
      layer.updateMovingPositions(current);
      for (const [id, body] of Object.entries(movingSubjects)) {
        const marker = layer.markers.get(id)!;
        expect(marker.position.distanceTo(current.get(body)!)).toBeLessThan(1e-10);
        const raycaster = new THREE.Raycaster();
        vi.spyOn(raycaster, "intersectObjects").mockReturnValue([{ object: marker, distance: 1, point: marker.position.clone() }]);
        const selected = layer.getVideoAtPosition(raycaster)!;
        const expected = positionToRaDec(current.get(body)!);
        expect(selected.id).toBe(id);
        expect(selected.ra).toBeCloseTo(expected.ra, 8);
        expect(selected.dec).toBeCloseTo(expected.dec, 8);
      }
      // Both Mars features, the earlier moons video, and repeated Sedna remain separate.
      for (const ids of [["pk95qpndSVM", "Uypw6qHt_JA", "3eoqEq-5x-c"], ["pkykYCDRdKk", "another-sedna-video"]]) {
        for (let i = 1; i < ids.length; i++) {
          expect(layer.labels.get(ids[0])!.position.distanceTo(layer.labels.get(ids[i])!.position)).toBeGreaterThan(1);
        }
      }
    }

    // A near-Earth asteroid without a runtime model must not get a frozen marker.
    expect(videoCatalog.some((video) => video.id === "Y3xnBHMMkI8")).toBe(false);
  });

  it("puts each grouped label beside the arc slice that opens its video", async () => {
    const scene = new THREE.Scene();
    let ready!: () => void;
    const populated = new Promise<void>((resolve) => { ready = resolve; });
    const layer = createVideoMarkersLayer(scene, () => {}, positions(0), ready);
    await populated;
    // Re-place labels exactly (the initial layout also applies label repulsion).
    layer.updateMovingPositions(positions(50));

    const centroid = new THREE.Vector3();
    const vertex = new THREE.Vector3();
    for (const id of ["pk95qpndSVM", "Uypw6qHt_JA", "3eoqEq-5x-c", "pkykYCDRdKk", "another-sedna-video"]) {
      const marker = layer.markers.get(id)!;
      marker.updateMatrixWorld(true);
      const vertices = marker.geometry.getAttribute("position");
      centroid.set(0, 0, 0);
      for (let i = 0; i < vertices.count; i++) {
        centroid.add(vertex.fromBufferAttribute(vertices, i).applyMatrix4(marker.matrixWorld));
      }
      const sliceDirection = centroid.divideScalar(vertices.count).sub(marker.position).normalize();
      const labelDirection = layer.labels.get(id)!.position.clone().sub(marker.position).normalize();
      expect(labelDirection.dot(sliceDirection)).toBeGreaterThan(0.95);
    }
  });

  it("does not select a marker that is hidden behind something", async () => {
    const scene = new THREE.Scene();
    let ready!: () => void;
    const populated = new Promise<void>((resolve) => { ready = resolve; });
    const layer = createVideoMarkersLayer(scene, () => {}, positions(0), ready);
    await populated;

    const hidden = layer.markers.get("yyeWHCWMjwM")!;
    const behind = layer.markers.get("u91Em5m8u6U")!;
    const raycaster = new THREE.Raycaster();
    vi.spyOn(raycaster, "intersectObjects").mockReturnValue([
      { object: hidden, distance: 1, point: hidden.position.clone() },
      { object: behind, distance: 2, point: behind.position.clone() },
    ]);
    expect(layer.getVideoAtPosition(raycaster)!.id).toBe("yyeWHCWMjwM");
    expect(layer.getVideoAtPosition(raycaster, () => false)!.id).toBe("yyeWHCWMjwM");
    expect(layer.getVideoAtPosition(raycaster, (p) => p === hidden.position)!.id).toBe("u91Em5m8u6U");
    expect(layer.getVideoAtPosition(raycaster, () => true)).toBeNull();
  });

  it("fades markers out at deep zoom and makes them unclickable", async () => {
    const scene = new THREE.Scene();
    let ready!: () => void;
    const populated = new Promise<void>((resolve) => { ready = resolve; });
    const layer = createVideoMarkersLayer(scene, () => {}, positions(0), ready);
    await populated;

    const marker = layer.markers.get("yyeWHCWMjwM")!;
    const raycaster = new THREE.Raycaster();
    vi.spyOn(raycaster, "intersectObjects").mockReturnValue([
      { object: marker, distance: 1, point: marker.position.clone() },
    ]);
    const label = layer.labels.get("yyeWHCWMjwM")!;

    layer.updateZoom(VIDEO_MARKER_FADE_START_FOV + 10);
    expect(label.material.opacity).toBe(1);
    expect(layer.getVideoAtPosition(raycaster)!.id).toBe("yyeWHCWMjwM");

    layer.updateZoom((VIDEO_MARKER_FADE_START_FOV + VIDEO_MARKER_FADE_END_FOV) / 2);
    expect(label.material.opacity).toBeCloseTo(0.5, 6);

    layer.updateZoom(VIDEO_MARKER_FADE_END_FOV / 2);
    expect(label.material.visible).toBe(false);
    expect(layer.getVideoAtPosition(raycaster)).toBeNull();

    layer.updateZoom(60);
    expect(label.material.visible).toBe(true);
    expect(layer.getVideoAtPosition(raycaster)!.id).toBe("yyeWHCWMjwM");
  });

  it("videoMarkerZoomOpacity is a smooth 0→1 ramp across the fade band", () => {
    expect(videoMarkerZoomOpacity(VIDEO_MARKER_FADE_END_FOV)).toBe(0);
    expect(videoMarkerZoomOpacity(VIDEO_MARKER_FADE_START_FOV)).toBe(1);
    expect(videoMarkerZoomOpacity(0.5)).toBe(0);
    expect(videoMarkerZoomOpacity(90)).toBe(1);
  });

  it("matches every moving catalog video that names a modelled body", () => {
    expect(matchVideoToBody("Asteroid Bennu")).toBe("Bennu");
    expect(matchVideoToBody("Asteroid Apophis")).toBe("Apophis");
    expect(matchVideoToBody("Huamea")).toBe("Haumea");

    const modelled = [...BODY_NAMES, ...MINOR_BODY_NAMES].filter((name) => name !== "Sun" && name !== "Moon");
    for (const video of videoCatalog.filter((v) => v.moving)) {
      const named = modelled.find((body) => new RegExp(`\\b${body}\\b`, "i").test(video.object));
      if (named) expect(matchVideoToBody(video.object), video.object).toBe(named);
    }
  });

  it("searches body features at the current position while fixed videos keep their catalog position", () => {
    let current = positions(0);
    const navigate = vi.fn();
    const ui = createSearchUI({
      getSearchIndex: () => fixture.map((v) => ({ name: v.object, type: "video", ra: v.ra, dec: v.dec })),
      navigateToResult: navigate,
      getPlanetPosition: (body) => {
        const position = current.get(body);
        return position ? positionToRaDec(position) : null;
      },
    });
    for (const offset of [50, 100]) {
      current = positions(offset);
      for (const [id, body] of Object.entries(movingSubjects)) {
        const video = fixture.find((v) => v.id === id)!;
        expect(ui.navigateToObject(video.object)).toBe(true);
        expect(navigate).toHaveBeenLastCalledWith(expect.objectContaining(positionToRaDec(current.get(body)!)));
      }
    }
    const fixed = fixture.find((v) => v.id === "IO-bQQQjHGI")!;
    ui.navigateToObject(fixed.object);
    expect(navigate).toHaveBeenLastCalledWith(expect.objectContaining({ ra: fixed.ra, dec: fixed.dec }));
  });
});
