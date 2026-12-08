/**
 * Sky image gallery helpers.
 *
 * Pure, WASM-free logic shared by the gallery panel, the image info card, the
 * search integration and the Roman tour: grouping the catalog into gallery
 * collections, deciding what counts as a new release, and working out the
 * field of view that frames an image on screen.
 */

import { DEEP_FIELD_DATA, type DeepField } from "./deepFieldData";

/** How long after its release date an image carries a "New" badge. */
export const NEW_RELEASE_DAYS = 90;

/** Margin around an image when the camera frames it (1 = edge to edge). */
export const FRAME_MARGIN = 1.25;

export const TELESCOPE_LABELS: Record<DeepField["telescope"], string> = {
  HST: "Hubble",
  JWST: "Webb",
  Roman: "Roman",
};

/**
 * Telescope label to show for an image, or null when the source isn't
 * documented. The showpiece galaxy/nebula/cluster textures are recorded as
 * "HST" but several are far wider than any Hubble field (e.g. the 3° M31), so
 * the UI doesn't claim a telescope for that collection.
 */
export function telescopeLabelFor(field: DeepField): string | null {
  return collectionOf(field) === "showpieces" ? null : TELESCOPE_LABELS[field.telescope];
}

export interface SkyImageCollection {
  id: "roman" | "deep-fields" | "showpieces";
  title: string;
  images: DeepField[];
}

/** Which gallery collection an image belongs to. */
export function collectionOf(field: DeepField): SkyImageCollection["id"] {
  if (field.telescope === "Roman") return "roman";
  return field.category === "messier" ? "showpieces" : "deep-fields";
}

const COLLECTION_TITLES: Record<SkyImageCollection["id"], string> = {
  roman: "Roman Space Telescope: First Images",
  "deep-fields": "Hubble & Webb Deep Fields",
  showpieces: "Galaxies, Nebulae & Clusters",
};

/**
 * Group images into gallery collections, newest collection first. Images keep
 * their catalog order inside a collection; empty collections are dropped.
 */
export function groupSkyImages(fields: readonly DeepField[] = DEEP_FIELD_DATA): SkyImageCollection[] {
  const order: SkyImageCollection["id"][] = ["roman", "deep-fields", "showpieces"];
  return order
    .map((id) => ({ id, title: COLLECTION_TITLES[id], images: fields.filter((f) => collectionOf(f) === id) }))
    .filter((c) => c.images.length > 0);
}

/** True when the image was released within NEW_RELEASE_DAYS before `now`. */
export function isNewRelease(field: DeepField, now: Date): boolean {
  if (!field.releaseDate) return false;
  const released = Date.parse(`${field.releaseDate}T00:00:00Z`);
  if (Number.isNaN(released)) return false;
  const ageDays = (now.getTime() - released) / 86_400_000;
  return ageDays >= 0 && ageDays <= NEW_RELEASE_DAYS;
}

/** Image height in arcminutes (square images have none recorded). */
export function imageHeightArcmin(field: DeepField): number {
  return field.heightArcmin ?? field.sizeArcmin;
}

/**
 * Vertical field of view (degrees) that fits the whole image on a canvas of
 * the given aspect ratio (width / height), with FRAME_MARGIN to spare.
 */
export function frameFovDeg(field: DeepField, canvasAspect: number): number {
  const aspect = canvasAspect > 0 ? canvasAspect : 1;
  const neededArcmin = Math.max(imageHeightArcmin(field), field.sizeArcmin / aspect);
  return (neededArcmin / 60) * FRAME_MARGIN;
}

/** Small preview used by the gallery grid. */
export function thumbnailUrl(field: DeepField): string {
  return `/deep-fields/thumbs/${field.id.toLowerCase()}.jpg`;
}

/** Human-readable angular size, e.g. "42.5′ × 23.9′" or "1.7° × 1.8°". */
export function formatImageSize(field: DeepField): string {
  const w = field.sizeArcmin;
  const h = imageHeightArcmin(field);
  const fmt = (arcmin: number) =>
    arcmin >= 90 ? `${(arcmin / 60).toFixed(1)}°` : `${arcmin < 10 ? arcmin.toFixed(1) : Math.round(arcmin)}′`;
  return w === h ? fmt(w) : `${fmt(w)} × ${fmt(h)}`;
}

/** Look up an image by id or display name (search results carry the name). */
export function findSkyImage(idOrName: string, fields: readonly DeepField[] = DEEP_FIELD_DATA): DeepField | undefined {
  return fields.find((f) => f.id === idOrName) ?? fields.find((f) => f.name === idOrName);
}
