/**
 * Sky image gallery + info card.
 *
 * - The gallery dialog lists every deep-field image as a thumbnail, grouped
 *   into collections (Roman first images, Hubble & Webb deep fields, showpiece
 *   galaxies and nebulae), with a "New" badge on recent releases.
 * - Choosing an image turns the image layer on, flies the camera there and
 *   zooms until the image fills the view, then opens the info card.
 * - The info card is non-modal (the sky stays interactive). It shows the
 *   image's telescope, release date, size, description and credit, plus a
 *   fade slider and a Blink button that alternate between the image and the
 *   bare sky so you can see how it sits among the stars.
 * - Clicking an image on the sky opens its card too.
 */

import { DEEP_FIELD_DATA, type DeepField } from "./deepFieldData";
import { formatDecForDSO, formatRAForDSO } from "./coordinate-utils";
import { setupModalClose, showModal, hideModal } from "./modal-utils";
import { closeMobileMenu } from "./mobile-menu";
import {
  findSkyImage,
  formatImageSize,
  frameFovDeg,
  groupSkyImages,
  isNewRelease,
  telescopeLabelFor,
  thumbnailUrl,
} from "./sky-images";

export interface SkyGalleryDeps {
  canvas: HTMLElement;
  /** Turn the image layer on (and keep its checkbox/settings in step). */
  enableImages: () => void;
  animateToRaDec: (ra: number, dec: number, durationMs: number) => void;
  animateFov: (fov: number, durationMs: number) => void;
  /** Blink/compare multiplier for the image layer; must repaint. */
  setImageOpacity: (opacity: number) => void;
  pickImage: (clientX: number, clientY: number) => DeepField | null;
  /** The image whose card is open draws above overlapping images (null when closed). */
  setFocusedImage: (id: string | null) => void;
  now?: () => Date;
}

export interface SkyGallery {
  /** Fly to an image (by id or name), frame it, and open its info card. */
  focusImage: (idOrName: string, durationMs?: number) => boolean;
  showCard: (field: DeepField) => void;
  hideCard: () => void;
  openGallery: () => void;
  /** Turn the image layer on (e.g. when a tour that features images starts). */
  showImages: () => void;
}

const FLY_MS = 1800;
const BLINK_PERIOD_MS = 2400;
/** A press that moves less than this (px) and lifts quickly is a click, not a drag. */
const CLICK_SLOP_PX = 5;
const CLICK_MAX_MS = 500;

function formatReleaseDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}

export function setupSkyGallery(deps: SkyGalleryDeps): SkyGallery {
  const now = deps.now ?? (() => new Date());

  const galleryModal = document.getElementById("sky-gallery-modal");
  const galleryClose = document.getElementById("sky-gallery-close");
  const galleryBody = document.getElementById("sky-gallery-body");
  const galleryBtn = document.getElementById("sky-gallery-btn");

  const card = document.getElementById("sky-image-card");
  const cardClose = document.getElementById("sky-image-card-close");
  const cardName = document.getElementById("sky-image-card-name");
  const cardBadges = document.getElementById("sky-image-card-badges");
  const cardSize = document.getElementById("sky-image-card-size");
  const cardCoords = document.getElementById("sky-image-card-coords");
  const cardDescription = document.getElementById("sky-image-card-description");
  const cardCredit = document.getElementById("sky-image-card-credit");
  const cardFrame = document.getElementById("sky-image-card-frame");
  const cardOpacity = document.getElementById("sky-image-card-opacity") as HTMLInputElement | null;
  const cardBlink = document.getElementById("sky-image-card-blink");

  let currentField: DeepField | null = null;

  // ---------------------------------------------------------------------------
  // Opacity / blink
  // ---------------------------------------------------------------------------

  let sliderOpacity = 1;
  let blinkFrame: number | null = null;
  let blinkStart = 0;

  function stopBlink(): void {
    if (blinkFrame !== null) cancelAnimationFrame(blinkFrame);
    blinkFrame = null;
    cardBlink?.setAttribute("aria-pressed", "false");
    cardBlink?.classList.remove("active");
    deps.setImageOpacity(sliderOpacity);
  }

  function blinkStep(t: number): void {
    // Cosine ease between the slider's opacity and bare sky.
    const phase = ((t - blinkStart) % BLINK_PERIOD_MS) / BLINK_PERIOD_MS;
    deps.setImageOpacity(sliderOpacity * (0.5 + 0.5 * Math.cos(phase * 2 * Math.PI)));
    blinkFrame = requestAnimationFrame(blinkStep);
  }

  function startBlink(): void {
    if (blinkFrame !== null) return;
    blinkStart = performance.now();
    cardBlink?.setAttribute("aria-pressed", "true");
    cardBlink?.classList.add("active");
    blinkFrame = requestAnimationFrame(blinkStep);
  }

  cardBlink?.addEventListener("click", () => (blinkFrame === null ? startBlink() : stopBlink()));

  cardOpacity?.addEventListener("input", () => {
    sliderOpacity = Number(cardOpacity.value) / 100;
    if (blinkFrame === null) deps.setImageOpacity(sliderOpacity);
  });

  function resetOpacity(): void {
    stopBlink();
    sliderOpacity = 1;
    if (cardOpacity) cardOpacity.value = "100";
    deps.setImageOpacity(1);
  }

  // ---------------------------------------------------------------------------
  // Info card
  // ---------------------------------------------------------------------------

  function badge(text: string, extraClass = ""): HTMLSpanElement {
    const el = document.createElement("span");
    el.className = `sky-image-badge ${extraClass}`.trim();
    el.textContent = text;
    return el;
  }

  function showCard(field: DeepField): void {
    if (!card) return;
    // A different image starts fully shown (stops any blink/fade from the last
    // one, e.g. when a tour moves to its next stop).
    if (field !== currentField) resetOpacity();
    currentField = field;
    if (cardName) cardName.textContent = field.name;
    if (cardBadges) {
      cardBadges.replaceChildren();
      const telescope = telescopeLabelFor(field);
      if (telescope) cardBadges.append(badge(telescope, `telescope-${field.telescope.toLowerCase()}`));
      if (field.releaseDate) cardBadges.append(badge(formatReleaseDate(field.releaseDate), "date"));
      if (isNewRelease(field, now())) cardBadges.append(badge("New", "new"));
    }
    if (cardSize) cardSize.textContent = formatImageSize(field);
    if (cardCoords) cardCoords.textContent = `RA ${formatRAForDSO(field.ra)}, Dec ${formatDecForDSO(field.dec)}`;
    if (cardDescription) cardDescription.textContent = field.description;
    if (cardCredit) {
      cardCredit.replaceChildren();
      if (field.credit) cardCredit.append(`Credit: ${field.credit}`);
      if (field.sourceUrl) {
        if (field.credit) cardCredit.append(" · ");
        const a = document.createElement("a");
        a.href = field.sourceUrl;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = "Source";
        cardCredit.append(a);
      }
      cardCredit.hidden = !field.credit && !field.sourceUrl;
    }
    card.classList.remove("hidden");
    deps.setFocusedImage(field.id);
  }

  function hideCard(): void {
    card?.classList.add("hidden");
    currentField = null;
    deps.setFocusedImage(null);
    resetOpacity();
  }

  cardClose?.addEventListener("click", hideCard);
  cardFrame?.addEventListener("click", () => {
    if (currentField) focusField(currentField);
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && card && !card.classList.contains("hidden") && galleryModal?.classList.contains("hidden") !== false) {
      hideCard();
    }
  });

  // ---------------------------------------------------------------------------
  // Fly-to
  // ---------------------------------------------------------------------------

  function focusField(field: DeepField, durationMs = FLY_MS): void {
    closeMobileMenu();
    deps.enableImages();
    const rect = deps.canvas.getBoundingClientRect();
    const aspect = rect.height > 0 ? rect.width / rect.height : 1;
    deps.animateToRaDec(field.ra, field.dec, durationMs);
    deps.animateFov(frameFovDeg(field, aspect), durationMs);
    showCard(field);
  }

  function focusImage(idOrName: string, durationMs = FLY_MS): boolean {
    const field = findSkyImage(idOrName);
    if (!field) return false;
    focusField(field, durationMs);
    return true;
  }

  // ---------------------------------------------------------------------------
  // Gallery dialog
  // ---------------------------------------------------------------------------

  function buildGallery(): void {
    if (!galleryBody) return;
    const today = now();
    const sections = groupSkyImages(DEEP_FIELD_DATA).map((collection) => {
      const section = document.createElement("section");
      section.className = "sky-gallery-section";
      const h = document.createElement("h3");
      h.textContent = collection.title;
      const grid = document.createElement("div");
      grid.className = "sky-gallery-grid";
      for (const field of collection.images) {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "sky-gallery-item";
        item.dataset.imageId = field.id;
        const img = document.createElement("img");
        img.src = thumbnailUrl(field);
        img.alt = "";
        img.loading = "lazy";
        img.decoding = "async";
        const label = document.createElement("span");
        label.className = "sky-gallery-item-name";
        label.textContent = field.name.replace(/ \(Roman\)$/, "");
        const meta = document.createElement("span");
        meta.className = "sky-gallery-item-meta";
        const telescope = telescopeLabelFor(field);
        meta.textContent = telescope ? `${telescope} · ${formatImageSize(field)}` : formatImageSize(field);
        item.append(img, label, meta);
        if (isNewRelease(field, today)) item.append(badge("New", "new"));
        grid.append(item);
      }
      section.append(h, grid);
      return section;
    });
    galleryBody.replaceChildren(...sections);
  }

  let galleryBuilt = false;
  function openGallery(): void {
    if (!galleryModal) return;
    // Build lazily so the thumbnails only download when someone opens it.
    if (!galleryBuilt) {
      buildGallery();
      galleryBuilt = true;
    }
    showModal(galleryModal);
    galleryClose?.focus();
  }

  galleryBtn?.addEventListener("click", openGallery);
  setupModalClose(galleryModal, galleryClose, { returnFocusTo: galleryBtn });
  galleryBody?.addEventListener("click", (e) => {
    const item = (e.target as HTMLElement).closest<HTMLElement>(".sky-gallery-item");
    const id = item?.dataset.imageId;
    if (!id) return;
    hideModal(galleryModal);
    focusImage(id);
  });

  // "New" dot on the gallery button while a recent release exists.
  if (galleryBtn && DEEP_FIELD_DATA.some((f) => isNewRelease(f, now()))) {
    galleryBtn.classList.add("has-new");
  }

  // ---------------------------------------------------------------------------
  // Click an image on the sky
  // ---------------------------------------------------------------------------

  let downX = 0;
  let downY = 0;
  let downT = 0;
  deps.canvas.addEventListener("pointerdown", (e) => {
    downX = e.clientX;
    downY = e.clientY;
    downT = performance.now();
  });
  deps.canvas.addEventListener("pointerup", (e) => {
    if (!e.isPrimary) return;
    const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
    if (moved > CLICK_SLOP_PX || performance.now() - downT > CLICK_MAX_MS) return;
    const field = deps.pickImage(e.clientX, e.clientY);
    if (field) showCard(field);
  });

  return { focusImage, showCard, hideCard, openGallery, showImages: deps.enableImages };
}
