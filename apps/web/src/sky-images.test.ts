import { describe, expect, it } from "vitest";
import { DEEP_FIELD_DATA, type DeepField } from "./deepFieldData";
import {
  FRAME_MARGIN,
  NEW_RELEASE_DAYS,
  findSkyImage,
  formatImageSize,
  frameFovDeg,
  groupSkyImages,
  isNewRelease,
  thumbnailUrl,
} from "./sky-images";
import { ROMAN_FIRST_IMAGES_TOUR } from "./tourData";

// Vite glob (keys only, nothing loaded) keeps this test free of Node types.
const PUBLIC_JPEGS = new Set(
  Object.keys(import.meta.glob("../public/{deep-fields,messier}/**/*.jpg")).map((k) => k.replace("../public", ""))
);

const base: DeepField = {
  id: "X",
  name: "Test",
  ra: 0,
  dec: 0,
  sizeArcmin: 60,
  textureUrl: "/deep-fields/x.jpg",
  rotationAngle: 0,
  description: "",
  telescope: "Roman",
};

describe("groupSkyImages", () => {
  it("puts every catalog image in exactly one collection, Roman first", () => {
    const groups = groupSkyImages();
    expect(groups[0].id).toBe("roman");
    const ids = groups.flatMap((g) => g.images.map((f) => f.id));
    expect(ids.sort()).toEqual(DEEP_FIELD_DATA.map((f) => f.id).sort());
  });

  it("drops empty collections", () => {
    expect(groupSkyImages([base]).map((g) => g.id)).toEqual(["roman"]);
  });
});

describe("isNewRelease", () => {
  const field = { ...base, releaseDate: "2026-12-07" };
  it("is new from release day through NEW_RELEASE_DAYS later", () => {
    expect(isNewRelease(field, new Date("2026-12-07T12:00:00Z"))).toBe(true);
    expect(isNewRelease(field, new Date(Date.parse("2026-12-07T00:00:00Z") + NEW_RELEASE_DAYS * 86_400_000))).toBe(true);
  });
  it("is not new before release, long after, or without a date", () => {
    expect(isNewRelease(field, new Date("2026-12-06T00:00:00Z"))).toBe(false);
    expect(isNewRelease(field, new Date("2027-06-01T00:00:00Z"))).toBe(false);
    expect(isNewRelease(base, new Date("2026-12-07T00:00:00Z"))).toBe(false);
  });
});

describe("frameFovDeg", () => {
  it("fits the height when the image is taller than the screen shape", () => {
    // 60' x 60' on a 16:9 screen: height-limited -> 1° * margin
    expect(frameFovDeg(base, 16 / 9)).toBeCloseTo(FRAME_MARGIN, 6);
  });
  it("fits the width of a wide image on a narrow screen", () => {
    const wide = { ...base, sizeArcmin: 120, heightArcmin: 30 };
    // portrait 0.5 aspect: 120' wide needs 240' of vertical FOV
    expect(frameFovDeg(wide, 0.5)).toBeCloseTo(4 * FRAME_MARGIN, 6);
  });
});

describe("formatImageSize", () => {
  it("uses arcminutes, switching to degrees for large fields", () => {
    expect(formatImageSize({ ...base, sizeArcmin: 42.5, heightArcmin: 23.9 })).toBe("43′ × 24′");
    expect(formatImageSize({ ...base, sizeArcmin: 2.6 })).toBe("2.6′");
    expect(formatImageSize({ ...base, sizeArcmin: 600 })).toBe("10.0°");
  });
});

describe("catalog assets", () => {
  it.each(DEEP_FIELD_DATA.map((f) => [f.id, f] as const))("%s has its texture and gallery thumbnail", (_id, field) => {
    expect(PUBLIC_JPEGS.has(field.textureUrl)).toBe(true);
    expect(PUBLIC_JPEGS.has(thumbnailUrl(field))).toBe(true);
  });

  it("pinned images record a real width and height", () => {
    for (const f of DEEP_FIELD_DATA.filter((f) => f.positionAngle !== undefined)) {
      expect(f.heightArcmin, f.id).toBeGreaterThan(0);
    }
  });
});

describe("findSkyImage", () => {
  it("finds by id or by display name", () => {
    expect(findSkyImage("ROMAN-ORION")?.id).toBe("ROMAN-ORION");
    expect(findSkyImage("Orion Nebula (Roman)")?.id).toBe("ROMAN-ORION");
    expect(findSkyImage("nope")).toBeUndefined();
  });
});

describe("Roman first images tour", () => {
  it("turns images on and visits every Roman image", () => {
    expect(ROMAN_FIRST_IMAGES_TOUR.showSkyImages).toBe(true);
    const visited = ROMAN_FIRST_IMAGES_TOUR.keyframes.flatMap((k) => (k.skyImage ? [k.skyImage] : []));
    const roman = DEEP_FIELD_DATA.filter((f) => f.telescope === "Roman").map((f) => f.id);
    expect(visited.sort()).toEqual(roman.sort());
    for (const id of visited) expect(findSkyImage(id), id).toBeDefined();
  });
});
