import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { BodyPositions } from "./body-positions";
import { raDecToPosition, positionToRaDec } from "./geometry/coordinates";

// Re-export for consumers that imported from here
export type { BodyPositions };

// Video placement data structure
export interface VideoPlacement {
  id: string;
  title: string;
  object: string;
  ra: number;   // degrees
  dec: number;  // degrees
  moving: boolean;
  url: string;
}

/**
 * Wrap a zero-arg async factory so it runs at most once; every subsequent call
 * returns the same in-flight/settled promise. Used to guarantee a single
 * `/videos.json` network request per session, shared by the marker layer and
 * the search index (issue #6).
 */
export function once<T>(factory: () => Promise<T>): () => Promise<T> {
  let cached: Promise<T> | null = null;
  return () => (cached ??= factory());
}

/**
 * Shared, deduplicated loader for `/videos.json`. The fetch is lazy (fires on
 * first call) and memoized, so the marker layer and the search index share a
 * single request. Failures resolve to an empty array so callers degrade
 * gracefully instead of rejecting.
 */
export const getVideosData = once<VideoPlacement[]>(() =>
  fetch("/videos.json")
    .then((response) => response.json() as Promise<VideoPlacement[]>)
    .catch((e) => {
      console.warn("Failed to load videos.json:", e);
      return [] as VideoPlacement[];
    })
);

const SKY_RADIUS = 50;
const VIDEO_MARKER_COLOR = new THREE.Color(0.6, 0.3, 0.9); // Purple
// Markers are sized in world units for wide views (labels are ~1.4° tall), so
// deep zoom would blow them up over the very object being inspected. They fade
// out as the field of view narrows from FADE_START to FADE_END degrees.
export const VIDEO_MARKER_FADE_START_FOV = 12;
export const VIDEO_MARKER_FADE_END_FOV = 6;

/** Marker/label opacity multiplier (0–1) for a vertical field of view in degrees. */
export function videoMarkerZoomOpacity(fovDeg: number): number {
  const t = (fovDeg - VIDEO_MARKER_FADE_END_FOV) / (VIDEO_MARKER_FADE_START_FOV - VIDEO_MARKER_FADE_END_FOV);
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

const LABEL_REPULSION_DISTANCE = 3.5; // Minimum distance between labels before repulsion kicks in
const LABEL_REPULSION_STRENGTH = 0.3; // How strongly labels repel each other
const LABEL_REPULSION_ITERATIONS = 8; // Number of iterations to settle labels

// Co-location grouping constants
const COORDINATE_TOLERANCE = 0.01; // degrees (~36 arcsec) for grouping nearby videos
const ARC_GAP = 0.08; // radians (~4.5 degrees) gap between pie slices

// Match video object names to body names for moving objects
// Returns the body name if matched, null otherwise
export function matchVideoToBody(objectName: string): string | null {
  // Catalog names may carry a category prefix ("Asteroid Bennu").
  const lowerName = objectName.toLowerCase().replace(/^asteroid\s+/, "");

  // Exact matches (case-insensitive)
  // Planets
  const exactMatches: Record<string, string> = {
    mercury: "Mercury",
    venus: "Venus",
    mars: "Mars",
    jupiter: "Jupiter",
    saturn: "Saturn",
    uranus: "Uranus",
    neptune: "Neptune",
    // Dwarf planets and TNOs
    pluto: "Pluto",
    ceres: "Ceres",
    eris: "Eris",
    makemake: "Makemake",
    haumea: "Haumea",
    huamea: "Haumea", // catalog spelling, mirrors the video title
    sedna: "Sedna",
    quaoar: "Quaoar",
    gonggong: "Gonggong",
    orcus: "Orcus",
    varuna: "Varuna",
    // Asteroids
    vesta: "Vesta",
    pallas: "Pallas",
    hygiea: "Hygiea",
    apophis: "Apophis",
    bennu: "Bennu",
  };

  for (const [key, bodyName] of Object.entries(exactMatches)) {
    if (lowerName === key) {
      return bodyName;
    }
  }

  // "the Moons of X" patterns
  const moonsMatch = lowerName.match(/^the moons of (\w+)$/);
  if (moonsMatch) {
    const planet = moonsMatch[1].toLowerCase();
    if (planet === "neptune") return "Neptune";
    if (planet === "mars") return "Mars";
    if (planet === "jupiter") return "Jupiter";
    if (planet === "saturn") return "Saturn";
    if (planet === "uranus") return "Uranus";
    if (planet === "pluto") return "Pluto";
    if (planet === "haumea") return "Haumea";
    if (planet === "eris") return "Eris"; // Dysnomia
    if (planet === "quaoar") return "Quaoar"; // Weywot
    if (planet === "orcus") return "Orcus"; // Vanth
    if (planet === "gonggong") return "Gonggong"; // Xiangliu
  }

  // Surface and atmospheric features follow their parent planet.
  if (lowerName === "the two hemispheres of mars" || lowerName === "olympus mons") return "Mars";
  if (lowerName === "the great red spot") return "Jupiter";

  // Special cases for specific moons
  if (lowerName === "triton") return "Neptune"; // Triton is Neptune's moon
  if (lowerName === "janus and epimetheus") return "Saturn"; // Saturn's moons
  // Saturn moons
  if (lowerName === "hyperion") return "Saturn";
  if (lowerName === "enceladus") return "Saturn";
  if (lowerName === "mimas") return "Saturn";
  if (lowerName === "titan") return "Saturn";
  if (lowerName === "iapetus") return "Saturn";
  if (lowerName === "phoebe") return "Saturn";
  // Jupiter moons
  if (lowerName === "amalthea") return "Jupiter";
  if (lowerName === "callisto") return "Jupiter";
  if (lowerName === "ganymede") return "Jupiter";
  if (lowerName === "europa") return "Jupiter";
  if (lowerName === "io") return "Jupiter";
  // Transit event placed at Venus
  if (lowerName === "the transit of venus") return "Venus";
  if (lowerName === "the ice giants") return "Uranus"; // Pick Uranus for ice giants
  if (lowerName === "dysnomia") return "Eris"; // Eris's moon
  if (lowerName === "charon") return "Pluto"; // Pluto's large moon
  if (lowerName === "vanth") return "Orcus"; // Orcus's moon
  // Mars moons
  if (lowerName === "phobos") return "Mars";
  if (lowerName === "deimos") return "Mars";
  if (lowerName === "phobos and deimos") return "Mars";
  // Uranus moons
  if (lowerName === "miranda") return "Uranus";
  if (lowerName === "ariel") return "Uranus";
  if (lowerName === "umbriel") return "Uranus";
  if (lowerName === "titania") return "Uranus";
  if (lowerName === "oberon") return "Uranus";

  return null;
}

// Interface for grouped videos at the same location
interface VideoGroup {
  ra: number;
  dec: number;
  position: THREE.Vector3;
  videos: VideoPlacement[];
}


// Group videos that share the same or very close coordinates
// For moving objects, use body positions if available to match by name
function groupVideosByLocation(
  videos: VideoPlacement[],
  bodyPositions?: BodyPositions
): VideoGroup[] {
  const groups: VideoGroup[] = [];
  // Track which body each group is associated with (for matching moving objects)
  const groupBodyNames = new Map<VideoGroup, string>();

  for (const video of videos) {
    let targetBodyName: string | null = null;

    // For moving objects, try to match to a body by name
    if (video.moving && bodyPositions) {
      targetBodyName = matchVideoToBody(video.object);
    }

    // Find existing group - either by body name match or by coordinate proximity
    let foundGroup: VideoGroup | null = null;

    for (const group of groups) {
      const groupBodyName = groupBodyNames.get(group);

      // If both this video and the group are associated with the same body, group them
      if (targetBodyName && groupBodyName === targetBodyName) {
        foundGroup = group;
        break;
      }

      // For non-body-matched videos, use original coordinate tolerance
      if (!targetBodyName && !groupBodyName) {
        const raDiff = Math.abs(group.ra - video.ra);
        const decDiff = Math.abs(group.dec - video.dec);
        if (raDiff < COORDINATE_TOLERANCE && decDiff < COORDINATE_TOLERANCE) {
          foundGroup = group;
          break;
        }
      }
    }

    if (foundGroup) {
      foundGroup.videos.push(video);
    } else {
      // Compute position: use body position for matched moving videos, else use RA/Dec
      let position: THREE.Vector3;
      if (targetBodyName && bodyPositions && bodyPositions.has(targetBodyName)) {
        position = bodyPositions.get(targetBodyName)!.clone();
      } else {
        position = raDecToPosition(video.ra, video.dec, SKY_RADIUS - 0.5);
      }

      const newGroup: VideoGroup = {
        ra: video.ra,
        dec: video.dec,
        position,
        videos: [video],
      };
      groups.push(newGroup);
      if (targetBodyName) {
        groupBodyNames.set(newGroup, targetBodyName);
      }
    }
  }

  return groups;
}

// Create ring geometry for video markers
function createRingGeometry(innerRadius: number, outerRadius: number, segments: number = 32): THREE.BufferGeometry {
  const geometry = new THREE.RingGeometry(innerRadius, outerRadius, segments);
  return geometry;
}

// Create arc geometry for pie-slice markers when multiple videos share a location
function createArcGeometry(
  innerRadius: number,
  outerRadius: number,
  sliceIndex: number,
  totalSlices: number,
  segments: number = 24
): THREE.BufferGeometry {
  // Calculate arc parameters
  const totalGap = ARC_GAP * totalSlices;
  const availableAngle = Math.PI * 2 - totalGap;
  const arcLength = availableAngle / totalSlices;

  // Each slice starts after the previous slice plus a gap
  const thetaStart = sliceIndex * (arcLength + ARC_GAP);

  // THREE.RingGeometry accepts thetaStart and thetaLength
  const geometry = new THREE.RingGeometry(
    innerRadius,
    outerRadius,
    segments,
    1,
    thetaStart,
    arcLength
  );

  return geometry;
}

// Create arc hit detection geometry for clickable area
function createArcHitGeometry(
  outerRadius: number,
  sliceIndex: number,
  totalSlices: number,
  segments: number = 24
): THREE.BufferGeometry {
  const totalGap = ARC_GAP * totalSlices;
  const availableAngle = Math.PI * 2 - totalGap;
  const arcLength = availableAngle / totalSlices;
  const thetaStart = sliceIndex * (arcLength + ARC_GAP);

  // Use RingGeometry with small inner radius for hit detection
  // Larger outer radius for easier clicking
  const geometry = new THREE.RingGeometry(
    0.2, // Small inner radius
    outerRadius * 1.3, // Larger outer radius for easier clicking
    segments,
    1,
    thetaStart,
    arcLength
  );

  return geometry;
}

// Scratch vectors reused by grouped-label updates in the render loop.
const groupedLabelRadial = new THREE.Vector3();
const groupedLabelEast = new THREE.Vector3();
const groupedLabelNorth = new THREE.Vector3();

// Calculate label position for videos in a group, spreading them radially
function calculateGroupedLabelPosition(
  markerPosition: THREE.Vector3,
  sliceIndex: number,
  totalSlices: number,
  labelOffset: number,
  out = new THREE.Vector3()
): THREE.Vector3 {
  const radial = groupedLabelRadial.copy(markerPosition).normalize();

  // Calculate tangent vectors on the sphere surface
  const east = groupedLabelEast.set(0, 1, 0).cross(radial).normalize();
  const north = groupedLabelNorth.crossVectors(radial, east).normalize();

  // Calculate arc center angle for this slice
  const totalGap = ARC_GAP * totalSlices;
  const availableAngle = Math.PI * 2 - totalGap;
  const arcLength = availableAngle / totalSlices;
  const thetaStart = sliceIndex * (arcLength + ARC_GAP);
  const arcCenter = thetaStart + arcLength / 2;

  // Direction from marker center toward arc center (on tangent plane). The
  // arcs are drawn by meshes oriented with lookAt(0,0,0), whose local +X is
  // -east and local +Y is +north, so the slice at angle c lies along
  // -east*cos(c) + north*sin(c).
  out.copy(markerPosition)
    .addScaledVector(east, -Math.cos(arcCenter) * labelOffset)
    .addScaledVector(north, Math.sin(arcCenter) * labelOffset);
  return out.normalize().multiplyScalar(markerPosition.length());
}

// Create a text sprite using canvas
function createTextSprite(text: string, color: string = "#b366ff"): THREE.Sprite {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d")!;

  // Set canvas size (power of 2 for better texture handling)
  canvas.width = 512;
  canvas.height = 64;

  // Configure text style
  context.font = "bold 32px -apple-system, BlinkMacSystemFont, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";

  // Draw text shadow for better visibility
  context.fillStyle = "rgba(0, 0, 0, 0.8)";
  context.fillText(text, canvas.width / 2 + 2, canvas.height / 2 + 2);

  // Draw text
  context.fillStyle = color;
  context.fillText(text, canvas.width / 2, canvas.height / 2);

  // Create texture and sprite
  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;

  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });

  const sprite = new THREE.Sprite(material);

  // Scale sprite to reasonable size (width based on text length, height proportional)
  const aspectRatio = canvas.width / canvas.height;
  const spriteHeight = 1.2;
  sprite.scale.set(spriteHeight * aspectRatio, spriteHeight, 1);

  return sprite;
}

// Apply repulsion between labels to prevent overlapping
// Labels are pushed apart on the sphere surface while staying close to their markers
function applyLabelRepulsion(
  labelPositions: Map<string, THREE.Vector3>,
  markerPositions: Map<string, THREE.Vector3>
): void {
  const ids = Array.from(labelPositions.keys());

  for (let iteration = 0; iteration < LABEL_REPULSION_ITERATIONS; iteration++) {
    // Calculate repulsion forces for each label
    const forces = new Map<string, THREE.Vector3>();

    for (const id of ids) {
      forces.set(id, new THREE.Vector3(0, 0, 0));
    }

    // Calculate pairwise repulsion
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const id1 = ids[i];
        const id2 = ids[j];
        const pos1 = labelPositions.get(id1)!;
        const pos2 = labelPositions.get(id2)!;

        const distance = pos1.distanceTo(pos2);

        if (distance < LABEL_REPULSION_DISTANCE && distance > 0.01) {
          // Calculate repulsion direction (tangent to sphere)
          const midpoint = pos1.clone().add(pos2).multiplyScalar(0.5);
          const radial = midpoint.clone().normalize();

          // Direction from pos2 to pos1
          const rawDir = pos1.clone().sub(pos2).normalize();

          // Project onto tangent plane (remove radial component)
          const tangentDir = rawDir.clone().sub(
            radial.clone().multiplyScalar(rawDir.dot(radial))
          ).normalize();

          // Repulsion strength decreases with distance
          const strength = LABEL_REPULSION_STRENGTH * (1 - distance / LABEL_REPULSION_DISTANCE);

          // Apply equal and opposite forces
          forces.get(id1)!.add(tangentDir.clone().multiplyScalar(strength));
          forces.get(id2)!.add(tangentDir.clone().multiplyScalar(-strength));
        }
      }
    }

    // Apply forces and re-project to sphere
    for (const id of ids) {
      const pos = labelPositions.get(id)!;
      const force = forces.get(id)!;
      const markerPos = markerPositions.get(id)!;

      // Apply force
      pos.add(force);

      // Re-project to sphere surface at same radius
      const radius = markerPos.length();
      pos.normalize().multiplyScalar(radius);

      // Constrain: don't let label drift too far from its marker
      const maxDrift = 4.0; // Maximum distance from marker
      const driftDistance = pos.distanceTo(markerPos);
      if (driftDistance > maxDrift) {
        // Pull back toward marker
        const toMarker = markerPos.clone().sub(pos).normalize();
        pos.add(toMarker.multiplyScalar(driftDistance - maxDrift));
        pos.normalize().multiplyScalar(radius);
      }
    }
  }
}

export interface VideoMarkersLayer {
  group: THREE.Group;
  markers: Map<string, THREE.Mesh>;
  labels: Map<string, THREE.Sprite>;
  setVisible(visible: boolean): void;
  setLabelsVisible(visible: boolean): void;
  /**
   * Find the marker under the ray. Markers whose position `isOccluded` reports
   * as hidden (e.g. behind the Earth in Hubble view) are not clickable.
   */
  getVideoAtPosition(
    raycaster: THREE.Raycaster,
    isOccluded?: (position: THREE.Vector3) => boolean
  ): VideoPlacement | null;
  updateMovingPositions(bodyPositions: BodyPositions): void;
  /** Update occlusion visibility based on a checker function */
  updateOcclusion(isOccluded: (position: THREE.Vector3) => boolean): void;
  /** Reset all markers and labels to visible (when leaving Hubble mode) */
  resetOcclusion(): void;
  /**
   * Fade markers, labels and flag lines with zoom (see
   * videoMarkerZoomOpacity). Fully faded markers are not clickable. Cheap to
   * call every frame: it only touches materials when the opacity changes.
   */
  updateZoom(fovDeg: number): void;
}

export function createVideoMarkersLayer(
  scene: THREE.Scene,
  _onVideoClick: (video: VideoPlacement) => void,
  bodyPositions?: BodyPositions,
  onReady?: () => void
): VideoMarkersLayer {
  // The layer is created and returned synchronously with empty, hidden groups,
  // then populated once the shared /videos.json fetch resolves (issue #6). This
  // keeps the render loop and loading-overlay dismissal off the network critical
  // path. All three consumer closures below tolerate the pre-population empty
  // state (movingVideoMeshes / labels iterate as no-ops; markerMeshes starts []).

  // Create group for all video markers
  const group = new THREE.Group();
  group.visible = false; // Start hidden
  scene.add(group);

  // Create labels group
  const labelsGroup = new THREE.Group();
  labelsGroup.visible = false;
  group.add(labelsGroup);

  // Store markers and labels for raycasting
  const markers = new Map<string, THREE.Mesh>();
  const labels = new Map<string, THREE.Sprite>();
  const videoDataMap = new Map<string, VideoPlacement>();

  // Track moving videos and their associated meshes for position updates
  // Maps body name -> array of {videoId, ringMesh, hitMesh}
  const movingVideoMeshes = new Map<string, Array<{ videoId: string; ringMesh: THREE.Mesh; hitMesh: THREE.Mesh }>>();

  // Create marker material (visible ring/arc)
  // depthWrite: false ensures rings don't occlude stars behind them
  const markerMaterial = new THREE.MeshBasicMaterial({
    color: VIDEO_MARKER_COLOR,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
  });

  // Create invisible hit area material (larger clickable area)
  const hitAreaMaterial = new THREE.MeshBasicMaterial({
    color: VIDEO_MARKER_COLOR,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.0, // Invisible
    depthWrite: false,
  });

  // Store positions for repulsion calculation. Populated during async build and
  // later mutated by updateMovingPositions().
  const labelPositions = new Map<string, THREE.Vector3>();
  const markerPositions = new Map<string, THREE.Vector3>();

  // Maps video ID -> flag line segment index (filled during async population).
  const videoFlagLineIndex = new Map<string, number>();

  // Flag lines connecting markers to labels. Created empty up front and filled
  // once video data resolves; updateMovingPositions() mutates this same geometry.
  const flagLinesGeometry = new THREE.BufferGeometry();
  flagLinesGeometry.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array(0), 3)
  );
  const flagLinesMaterial = new THREE.LineBasicMaterial({
    color: VIDEO_MARKER_COLOR,
    transparent: true,
    opacity: 0.6,
  });
  // Current zoom fade (1 = fully shown); see updateZoom().
  let zoomOpacity = 1;
  const flagLines = new THREE.LineSegments(flagLinesGeometry, flagLinesMaterial);
  labelsGroup.add(flagLines);

  // Hit-mesh snapshot for raycasting. Empty until population completes, then
  // reassigned (issue #6: this must be a reassignable binding, not a one-time
  // const snapshot, or getVideoAtPosition would never find any marker).
  let markerMeshes: THREE.Mesh[] = [];

  // Populate markers/labels from the shared, deduplicated videos.json fetch. The
  // layer object below is returned synchronously; this callback fills the groups
  // in place once the network resolves (issue #6).
  void getVideosData().then((videos) => {
    // Group videos by location to handle co-located videos.
    // Pass body positions so moving objects can be matched to their planets.
    const videoGroups = groupVideosByLocation(videos, bodyPositions);

    // Static (non-moving) ring/arc geometries have their world transform baked in
    // and are merged into a single mesh after the loop, collapsing ~80 static rings
    // into one draw call. Moving markers keep individual meshes (see below).
    const staticRingGeometries: THREE.BufferGeometry[] = [];
    const bakeObject = new THREE.Object3D();
    const bakeTransform = (geometry: THREE.BufferGeometry, pos: THREE.Vector3): void => {
      // Reproduce mesh.position.copy(pos); mesh.lookAt(0,0,0) as a baked vertex transform.
      bakeObject.position.copy(pos);
      bakeObject.lookAt(0, 0, 0);
      bakeObject.updateMatrix();
      geometry.applyMatrix4(bakeObject.matrix);
    };

    // Process each video group
    for (const videoGroup of videoGroups) {
      const totalInGroup = videoGroup.videos.length;
      const position = videoGroup.position;

      for (let sliceIndex = 0; sliceIndex < totalInGroup; sliceIndex++) {
        const video = videoGroup.videos[sliceIndex];

        // Create geometry based on whether this is a single video or grouped
        let ringGeometry: THREE.BufferGeometry;
        let hitGeometry: THREE.BufferGeometry;

        if (totalInGroup === 1) {
          // Single video: use full ring (existing behavior)
          ringGeometry = createRingGeometry(0.475, 0.625, 24);
          hitGeometry = new THREE.CircleGeometry(1.2, 24);
        } else {
          // Multiple videos: use arc slices (pie chart style)
          ringGeometry = createArcGeometry(0.475, 0.625, sliceIndex, totalInGroup, 24);
          hitGeometry = createArcHitGeometry(1.2, sliceIndex, totalInGroup, 24);
        }

        // Create the larger clickable hit-area mesh. It shares a single material
        // (no per-marker clone) and is hidden: Raycaster.intersectObjects tests the
        // mesh array directly and does not consult visibility, so hit-testing is
        // unchanged while the hidden mesh costs zero draw calls / fill.
        const marker = new THREE.Mesh(hitGeometry, hitAreaMaterial);
        marker.position.copy(position);
        marker.lookAt(0, 0, 0);
        marker.visible = false;
        marker.userData = { videoId: video.id };
        markers.set(video.id, marker);
        videoDataMap.set(video.id, video);
        group.add(marker);

        // Create the visible ring/arc.
        // - Moving markers (planets/moons/comets) update their position each frame,
        //   so they keep an individual mesh sharing the single marker material.
        // - Static markers have their transform baked into the geometry and are
        //   merged into one mesh after the loop (single draw call).
        const movingBodyName = video.moving ? matchVideoToBody(video.object) : null;
        if (movingBodyName) {
          const ringMesh = new THREE.Mesh(ringGeometry, markerMaterial);
          ringMesh.position.copy(position);
          ringMesh.lookAt(0, 0, 0);
          group.add(ringMesh);

          if (!movingVideoMeshes.has(movingBodyName)) {
            movingVideoMeshes.set(movingBodyName, []);
          }
          movingVideoMeshes.get(movingBodyName)!.push({ videoId: video.id, ringMesh, hitMesh: marker });
        } else {
          bakeTransform(ringGeometry, position);
          staticRingGeometries.push(ringGeometry);
        }

        // Store marker position for repulsion constraint
        markerPositions.set(video.id, position.clone());

        // Create label sprite
        const labelText = video.object || video.title;
        const labelSprite = createTextSprite(labelText);

        // Calculate label position based on whether this is grouped or single
        let labelPosition: THREE.Vector3;

        if (totalInGroup === 1) {
          // Single video: use "down" direction (existing behavior)
          const radial = position.clone().normalize();
          const worldUp = new THREE.Vector3(0, 1, 0);
          const east = new THREE.Vector3().crossVectors(worldUp, radial).normalize();
          const down = new THREE.Vector3().crossVectors(radial, east).normalize();
          const labelOffset = 1.5;
          labelPosition = position.clone().add(down.multiplyScalar(labelOffset));
        } else {
          // Grouped videos: radial positioning based on arc slice
          labelPosition = calculateGroupedLabelPosition(position, sliceIndex, totalInGroup, 2.0);
        }

        // Store initial label position for repulsion
        labelPositions.set(video.id, labelPosition.clone());

        // Labels arrive asynchronously: apply the current zoom fade.
        labelSprite.material.opacity = zoomOpacity;
        labelSprite.material.visible = zoomOpacity >= 0.01;
        labels.set(video.id, labelSprite);
        labelsGroup.add(labelSprite);
      }
    }

    // Merge all static ring/arc geometries into a single mesh -> one draw call.
    if (staticRingGeometries.length > 0) {
      const mergedRingGeometry = mergeGeometries(staticRingGeometries, false);
      if (mergedRingGeometry) {
        group.add(new THREE.Mesh(mergedRingGeometry, markerMaterial));
        // The vertex data was copied into the merged buffer; free the sources.
        for (const geometry of staticRingGeometries) geometry.dispose();
      } else {
        // Defensive fallback (uniform RingGeometry should always merge): render the
        // individual geometries, whose transforms are already baked in.
        for (const geometry of staticRingGeometries) {
          group.add(new THREE.Mesh(geometry, markerMaterial));
        }
      }
    }

    // Apply repulsion to spread out overlapping labels
    applyLabelRepulsion(labelPositions, markerPositions);

    // Update sprite positions with repelled positions
    for (const [id, sprite] of labels) {
      const newPosition = labelPositions.get(id);
      if (newPosition) {
        sprite.position.copy(newPosition);
      }
    }

    // Create flag lines connecting markers to labels
    const flagLinePositions: number[] = [];
    for (const video of videos) {
      const markerPos = markerPositions.get(video.id);
      const labelPos = labelPositions.get(video.id);
      if (markerPos && labelPos) {
        // Line from marker to label
        flagLinePositions.push(markerPos.x, markerPos.y, markerPos.z);
        flagLinePositions.push(labelPos.x, labelPos.y, labelPos.z);
      }
    }

    flagLinesGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(flagLinePositions), 3)
    );

    // Build video ID -> flag line index map (used by updateMovingPositions).
    for (let i = 0; i < videos.length; i++) {
      videoFlagLineIndex.set(videos[i].id, i);
    }

    // Refresh the raycast hit-mesh snapshot now that markers exist (issue #6).
    markerMeshes = Array.from(markers.values());

    // Markers were added to an already-live, render-on-demand scene (PR #31), so
    // request a render to make them appear without waiting for user interaction.
    onReady?.();
  });

  // Click handling. The hit-mesh set is fixed after population (moving markers
  // reuse the same mesh objects and only mutate their transforms), so it is
  // snapshotted once at the end of population above instead of rebuilt on every
  // pointer move / click.
  function getVideoAtPosition(
    raycaster: THREE.Raycaster,
    isOccluded?: (position: THREE.Vector3) => boolean
  ): VideoPlacement | null {
    if (zoomOpacity < 0.01) return null;
    const intersects = raycaster.intersectObjects(markerMeshes);

    for (const hit of intersects) {
      // A marker the user cannot see (its ring and label are hidden) must not
      // be clickable either.
      if (isOccluded?.(hit.object.position)) continue;
      const videoId = hit.object.userData.videoId;
      const video = videoDataMap.get(videoId);
      if (!video) return null;
      // Clicks must navigate to the moving marker, not its catalog epoch.
      if (video.moving && matchVideoToBody(video.object)) {
        return { ...video, ...positionToRaDec(hit.object.position) };
      }
      return video;
    }
    return null;
  }

  function updateMovingPositions(newBodyPositions: BodyPositions): void {
    const flagPosAttr = flagLinesGeometry.getAttribute("position") as THREE.BufferAttribute;

    for (const [bodyName, videoMeshList] of movingVideoMeshes) {
      const bodyPos = newBodyPositions.get(bodyName);
      if (!bodyPos) continue;

      for (let sliceIndex = 0; sliceIndex < videoMeshList.length; sliceIndex++) {
        const { videoId, ringMesh, hitMesh } = videoMeshList[sliceIndex];
        // Update mesh positions
        ringMesh.position.copy(bodyPos);
        ringMesh.lookAt(0, 0, 0);
        hitMesh.position.copy(bodyPos);
        hitMesh.lookAt(0, 0, 0);

        // Update stored marker position
        markerPositions.get(videoId)!.copy(bodyPos);

        // Update label position relative to new marker position
        const label = labels.get(videoId);
        if (label) {
          const newLabelPos = label.position;
          if (videoMeshList.length > 1) {
            calculateGroupedLabelPosition(bodyPos, sliceIndex, videoMeshList.length, 2.0, newLabelPos);
          } else {
            // Single labels sit below the marker. Reuse the same scratch vectors.
            const radial = groupedLabelRadial.copy(bodyPos).normalize();
            const east = groupedLabelEast.set(0, 1, 0).cross(radial).normalize();
            const down = groupedLabelNorth.crossVectors(radial, east).normalize();
            newLabelPos.copy(bodyPos).addScaledVector(down, 1.5);
          }
          labelPositions.get(videoId)!.copy(newLabelPos);

          // Update flag line (marker to label)
          const flagIndex = videoFlagLineIndex.get(videoId);
          if (flagIndex !== undefined) {
            const baseIdx = flagIndex * 6; // 2 points * 3 coords per video
            flagPosAttr.array[baseIdx] = bodyPos.x;
            flagPosAttr.array[baseIdx + 1] = bodyPos.y;
            flagPosAttr.array[baseIdx + 2] = bodyPos.z;
            flagPosAttr.array[baseIdx + 3] = newLabelPos.x;
            flagPosAttr.array[baseIdx + 4] = newLabelPos.y;
            flagPosAttr.array[baseIdx + 5] = newLabelPos.z;
          }
        }
      }
    }

    flagPosAttr.needsUpdate = true;
  }

  return {
    group,
    markers,
    labels,
    setVisible(visible: boolean) {
      group.visible = visible;
    },
    setLabelsVisible(visible: boolean) {
      labelsGroup.visible = visible;
    },
    getVideoAtPosition,
    updateMovingPositions,
    updateOcclusion(isOccluded: (position: THREE.Vector3) => boolean) {
      // Hide labels that are occluded. Only write sprite.visible on a state
      // change so a static camera doesn't re-dirty every sprite each frame.
      for (const [_id, sprite] of labels) {
        const occluded = isOccluded(sprite.position);
        if (sprite.userData.wasOccluded !== occluded) {
          sprite.userData.wasOccluded = occluded;
          sprite.visible = !occluded;
        }
      }
      // Marker hit meshes are intentionally kept hidden (they carry opacity 0 and
      // exist only for raycasting), so occlusion no longer toggles their
      // visibility — doing so would re-introduce their draw calls with no visible
      // effect. This matches prior behavior, where toggling invisible hit meshes
      // had no visual impact.
      // Hide flag lines if any labels are occluded
      // (flagLines is the last child of labelsGroup)
      if (labelsGroup.children.length > 0) {
        const lastChild = labelsGroup.children[labelsGroup.children.length - 1];
        if (lastChild instanceof THREE.LineSegments) {
          // For simplicity, hide all flag lines if in occlusion mode
          // A more sophisticated approach would check each line segment
          lastChild.visible = true; // Keep visible, individual labels handle themselves
        }
      }
    },
    updateZoom(fovDeg: number) {
      const opacity = videoMarkerZoomOpacity(fovDeg);
      if (opacity === zoomOpacity) return;
      zoomOpacity = opacity;
      const shown = opacity >= 0.01;
      markerMaterial.opacity = 0.8 * opacity;
      markerMaterial.visible = shown;
      flagLinesMaterial.opacity = 0.6 * opacity;
      flagLinesMaterial.visible = shown;
      for (const sprite of labels.values()) {
        sprite.material.opacity = opacity;
        sprite.material.visible = shown;
      }
    },
    resetOcclusion() {
      // Reset all labels to visible and clear cached occlusion state so the next
      // updateOcclusion() writes fresh visibility instead of skipping on a stale
      // value.
      for (const [_id, sprite] of labels) {
        sprite.visible = true;
        sprite.userData.wasOccluded = undefined;
      }
      // Marker hit meshes stay hidden by design (raycast-only); see updateOcclusion.
    },
  };
}

// YouTube embed popup management
export function createVideoPopup(): {
  show: (video: VideoPlacement) => void;
  hide: () => void;
  element: HTMLElement;
} {
  // Create popup container
  const popup = document.createElement("div");
  popup.id = "video-popup";
  popup.className = "video-popup hidden";
  popup.innerHTML = `
    <div class="video-popup-content">
      <button class="video-popup-close">&times;</button>
      <h3 class="video-popup-title"></h3>
      <div class="video-popup-embed"></div>
    </div>
  `;
  document.body.appendChild(popup);

  const titleEl = popup.querySelector(".video-popup-title") as HTMLElement;
  const embedEl = popup.querySelector(".video-popup-embed") as HTMLElement;
  const closeBtn = popup.querySelector(".video-popup-close") as HTMLElement;

  function show(video: VideoPlacement) {
    titleEl.textContent = video.title;
    embedEl.innerHTML = `
      <iframe
        width="560"
        height="315"
        src="https://www.youtube.com/embed/${video.id}?autoplay=1"
        frameborder="0"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowfullscreen
      ></iframe>
    `;
    popup.classList.remove("hidden");
  }

  function hide() {
    popup.classList.add("hidden");
    embedEl.innerHTML = ""; // Stop video
  }

  closeBtn.addEventListener("click", hide);
  popup.addEventListener("click", (e) => {
    if (e.target === popup) hide();
  });

  // ESC key closes popup
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") hide();
  });

  return { show, hide, element: popup };
}
