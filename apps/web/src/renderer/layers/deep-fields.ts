/**
 * Deep Fields Layer
 *
 * Renders telescope images (Hubble, JWST, Roman) at their celestial coordinates:
 * plate-solved images are pinned to the sky, the rest billboard toward the camera.
 * Images fade in when zoomed in sufficiently to show meaningful detail.
 */

import * as THREE from "three";
import { DEEP_FIELD_DATA, type DeepField } from "../../deepFieldData";
import { SKY_RADIUS, DEEP_FIELD_FADE_START_PX, DEEP_FIELD_FADE_END_PX } from "../constants";
import { deepFieldVertexShader, deepFieldFragmentShader } from "../shaders";
import { raDecToPosition } from "../utils/coordinates";
import { skyImageQuaternion } from "../../geometry/coordinates-three";
import { smoothstep } from "../utils/math";

interface DeepFieldMesh {
  field: DeepField;
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  /** True when pinned to the sky by a plate-solved position angle (no billboarding). */
  skyAligned: boolean;
}

export interface DeepFieldsLayer {
  /** Update deep field visibility based on FOV */
  update(fov: number, canvasHeight: number, camera: THREE.Camera): void;
  /** Set whether deep fields are visible */
  setVisible(visible: boolean): void;
  /** Check if deep fields are enabled */
  isVisible(): boolean;
  /**
   * Global opacity multiplier (0–1) on top of the zoom-based fade, used by the
   * info card's blink control to compare an image with the bare sky.
   */
  setImageOpacity(opacity: number): void;
  /**
   * The image under a screen point (normalized device coordinates), or null.
   * Only images currently drawn are considered; when several overlap, the
   * narrowest (most detailed) wins.
   */
  pick(ndcX: number, ndcY: number, camera: THREE.Camera): DeepField | null;
  /** Draw this image (by id) above any it overlaps; null restores size order. */
  setFocused(id: string | null): void;
}

/**
 * Calculate the apparent size of a deep field in pixels.
 * @param sizeArcmin - Angular size in arcminutes
 * @param fovDegrees - Current field of view in degrees
 * @param canvasHeight - Canvas height in pixels
 * @returns Size in pixels
 */
function calculateSizePixels(sizeArcmin: number, fovDegrees: number, canvasHeight: number): number {
  // Convert arcminutes to degrees
  const sizeDegrees = sizeArcmin / 60;
  // Calculate what fraction of the FOV this object subtends
  const fractionOfFov = sizeDegrees / fovDegrees;
  // Convert to pixels
  return fractionOfFov * canvasHeight;
}

/**
 * Create the deep fields layer.
 *
 * The ~18 MB of deep-field / Messier textures are NOT loaded at construction.
 * The layer starts hidden (checkbox defaults off), so the meshes, materials, and
 * textures are only created on the first `setVisible(true)` — i.e. when the user
 * toggles deep fields on. This keeps the textures off the startup critical path.
 *
 * @param scene - The Three.js scene to add meshes to
 * @param onTextureLoad - Called when a deep-field texture finishes loading, so a
 *   render-on-demand scene repaints the newly-arrived image on an otherwise
 *   static frame (PR #31).
 * @returns DeepFieldsLayer interface
 */
export function createDeepFieldsLayer(
  scene: THREE.Scene,
  onTextureLoad?: () => void
): DeepFieldsLayer {
  const textureLoader = new THREE.TextureLoader();
  const deepFieldMeshes: DeepFieldMesh[] = [];

  // Track visibility state
  let visible = true;
  // Blink/compare multiplier applied to every image's zoom fade.
  let imageOpacity = 1;
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  // Cache the last fov/canvasHeight used to size deep fields. The per-mesh
  // opacity only depends on these two values, so when neither changes we can
  // skip recomputing 30 uniform sizes and only refresh the billboard rotation.
  let lastFov = NaN;
  let lastCanvasHeight = NaN;

  // Lazy-load guard. The mesh/material/texture creation below defers until the
  // layer is first shown (issue #5).
  let texturesLoaded = false;

  /**
   * Build the deep-field meshes and kick off their texture loads. Runs once, on
   * the first activation of the layer. Idempotent.
   */
  function ensureTexturesLoaded(): void {
    if (texturesLoaded) return;
    texturesLoaded = true;

    // Create a mesh for each deep field
    for (const field of DEEP_FIELD_DATA) {
      // Calculate the world-space size of the quad
      // The quad needs to subtend the correct angular size on the sky sphere
      // Angular size in radians = arcmin / 60 * PI / 180, and for small angles
      // the chord length at SKY_RADIUS is ≈ r * θ.
      const arcminToWorld = (arcmin: number) => SKY_RADIUS * (arcmin / 60) * (Math.PI / 180);

      // Create plane geometry - sized to match angular extent on sky
      // (square unless the field gives its own height)
      const geometry = new THREE.PlaneGeometry(
        arcminToWorld(field.sizeArcmin),
        arcminToWorld(field.heightArcmin ?? field.sizeArcmin)
      );

      // Load texture (with error handling for missing textures). The onLoad
      // callback requests a render so the image appears on the current static
      // frame instead of waiting for the next user interaction.
      let mesh: THREE.Mesh | null = null;
      const texture = textureLoader.load(
        field.textureUrl,
        (tex) => {
          // Unsolved images record only a width: keep the picture's own aspect
          // ratio instead of stretching it into a square.
          const img = tex.image as { width?: number; height?: number } | undefined;
          if (mesh && field.heightArcmin === undefined && img?.width && img?.height) {
            mesh.scale.y = img.height / img.width;
          }
          onTextureLoad?.();
        },
        undefined,
        () => {
          // Texture failed to load - create a placeholder
          console.warn(`Deep field texture not found: ${field.textureUrl}`);
        }
      );

      // Configure texture for best quality
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.anisotropy = 4;

      // Create shader material
      const material = new THREE.ShaderMaterial({
        vertexShader: deepFieldVertexShader,
        fragmentShader: deepFieldFragmentShader,
        uniforms: {
          uTexture: { value: texture },
          uOpacity: { value: 0 },
          uPinned: { value: field.positionAngle !== undefined ? 1 : 0 },
        },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      });

      // Create mesh
      mesh = new THREE.Mesh(geometry, material);
      // Render on top of DSO ellipses (renderOrder 5). Wider images draw first,
      // so a smaller, more detailed image that overlaps a wide-field one (e.g.
      // Hubble's M42 inside Roman's Orion mosaic) stays on top.
      mesh.renderOrder = baseRenderOrder(field);

      // Position on the sky sphere (slightly in front to prevent z-fighting with stars)
      const pos = raDecToPosition(field.ra, field.dec, SKY_RADIUS - 0.5);
      mesh.position.copy(pos);

      // Plate-solved images are pinned to the sky once; the rest billboard
      // toward the camera in update().
      const skyAligned = field.positionAngle !== undefined;
      if (skyAligned) {
        mesh.quaternion.copy(skyImageQuaternion(field.ra, field.dec, field.positionAngle!));
      }

      // Initially hidden
      mesh.visible = false;

      scene.add(mesh);

      deepFieldMeshes.push({
        field,
        mesh,
        material,
        skyAligned,
      });
    }
    applyFocus();
  }

  function update(fov: number, canvasHeight: number, camera: THREE.Camera): void {
    if (!visible) {
      // Hide all meshes when layer is disabled
      for (const dfm of deepFieldMeshes) {
        dfm.mesh.visible = false;
      }
      return;
    }

    // Opacity/visibility only depend on fov and canvasHeight. When neither has
    // changed, skip the 30 size/opacity recomputations and only refresh the
    // billboard orientation of already-visible meshes.
    const dimensionsChanged = fov !== lastFov || canvasHeight !== lastCanvasHeight;
    if (dimensionsChanged) {
      lastFov = fov;
      lastCanvasHeight = canvasHeight;
    }

    for (const dfm of deepFieldMeshes) {
      if (dimensionsChanged) {
        // Calculate apparent size in pixels
        const sizePixels = calculateSizePixels(dfm.field.sizeArcmin, fov, canvasHeight);

        // Calculate opacity based on size thresholds
        const opacity = imageOpacity * smoothstep(DEEP_FIELD_FADE_START_PX, DEEP_FIELD_FADE_END_PX, sizePixels);

        // Update material opacity
        dfm.material.uniforms.uOpacity.value = opacity;

        // Show/hide mesh based on opacity
        dfm.mesh.visible = opacity > 0.01;
      }

      if (dfm.mesh.visible && !dfm.skyAligned) {
        // Billboard toward camera - copy camera orientation so plane faces viewer
        dfm.mesh.quaternion.copy(camera.quaternion);
      }
    }
  }

  function setVisible(isVisible: boolean): void {
    visible = isVisible;
    // Build the meshes + load textures on the first activation (issue #5).
    if (isVisible) {
      ensureTexturesLoaded();
    }
    // Force the next update() to recompute opacity/visibility regardless of
    // whether fov/canvasHeight changed while the layer was toggled.
    lastFov = NaN;
    if (!isVisible) {
      for (const dfm of deepFieldMeshes) {
        dfm.mesh.visible = false;
      }
    }
  }

  function isVisibleFn(): boolean {
    return visible;
  }

  function setImageOpacity(opacity: number): void {
    const clamped = Math.max(0, Math.min(1, opacity));
    if (clamped === imageOpacity) return;
    imageOpacity = clamped;
    // Force the next update() to recompute every image's opacity.
    lastFov = NaN;
  }

  function baseRenderOrder(field: DeepField): number {
    return 6 - field.sizeArcmin / 10000;
  }

  let focusedId: string | null = null;
  function applyFocus(): void {
    for (const dfm of deepFieldMeshes) {
      dfm.mesh.renderOrder = dfm.field.id === focusedId ? 6.5 : baseRenderOrder(dfm.field);
    }
  }

  function setFocused(id: string | null): void {
    focusedId = id;
    applyFocus();
  }

  function pick(ndcX: number, ndcY: number, camera: THREE.Camera): DeepField | null {
    if (!visible) return null;
    const candidates = deepFieldMeshes.filter((dfm) => dfm.mesh.visible);
    if (candidates.length === 0) return null;
    pointer.set(ndcX, ndcY);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(candidates.map((dfm) => dfm.mesh), false);
    let best: DeepField | null = null;
    for (const hit of hits) {
      const field = candidates.find((dfm) => dfm.mesh === hit.object)?.field;
      if (field && (!best || field.sizeArcmin < best.sizeArcmin)) best = field;
    }
    return best;
  }

  return {
    update,
    setVisible,
    isVisible: isVisibleFn,
    setImageOpacity,
    pick,
    setFocused,
  };
}
