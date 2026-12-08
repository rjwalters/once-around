/**
 * Sky Effects Layer (topocentric only): cirrostratus clouds and ice halos.
 *
 * A dome just inside the sky sphere, drawn after the sky and before the
 * ground. Per pixel it models a thin ice-cloud sheet:
 *
 *   - slant optical depth τ_s = τ · texture / sin(alt)  (sheet geometry);
 *   - what lies behind is dimmed by T = exp(-τ_s)  (stars fade, overcast hides);
 *   - light from the Sun/Moon is scattered toward the viewer with
 *     radiance ∝ E · P(Θ)/4π · (1 - T), where the phase function P is
 *       ½ · diffraction peak (Gaussian, gives the bright aureole) +
 *       ½ · geometric-optics map ray-traced by the halo worker (halos,
 *           moon dogs, arcs; see crates/sky_engine_core/src/halos.rs),
 *     for the singly scattered share; multiply scattered light (dominant in
 *     thick cloud) loses the halo structure and becomes a broad glow.
 *
 * Blending writes `scatter + dst · T`, so the cloud both glows and extincts.
 * The texture is fixed to the ground frame and drifts with simulated time,
 * so it only re-renders when something changes (render-on-demand friendly).
 */

import * as THREE from "three";
import { SKY_RADIUS } from "../constants";
import {
  CRYSTAL_PRESETS,
  HALO_ALT_MAX_DEG,
  HALO_ALT_MIN_DEG,
  HALO_ENCODE_MAX,
  HALO_GRID_HEIGHT,
  HALO_GRID_WIDTH,
  HALO_RETRACE_ALT_DEG,
  chooseHaloSource,
  cloudOpticalDepth,
  horizontalFromBasis,
  type CrystalPreset,
  type HaloSource,
} from "../../sky-effects-config";
import type { HaloRequest, HaloResult } from "../../workers/halo-worker";

/** Display gain from scattered radiance (full Moon units) to screen value. */
const HALO_DISPLAY_GAIN = 2.0;
/** Faint skyglow lighting the cloud underside when nothing is up. */
const SKYGLOW = new THREE.Vector3(0.010, 0.011, 0.016);

const VERTEX_SHADER = `
  varying vec3 vDir;
  void main() {
    vDir = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT_SHADER = `
  precision highp float;
  varying vec3 vDir;

  uniform vec3 uZenith;
  uniform vec3 uNorth;
  uniform vec3 uEast;
  uniform vec3 uSrcDir;      // unit vector toward the Sun/Moon
  uniform float uSrcAz;      // radians
  uniform float uSrcAlt;     // radians
  uniform float uTexAlt;     // radians: source altitude the halo map was traced for
  uniform float uSrcBright;  // 0 when no source is up
  uniform vec3 uSrcColor;
  uniform float uHaloReady;
  uniform sampler2D uHaloTex;
  uniform float uTau;
  uniform vec2 uWind;        // cloud-texture offset (ground frame, cloud-height units)
  uniform vec3 uSkyglow;

  const float PI = 3.14159265;
  const float ALT_MIN = ${((HALO_ALT_MIN_DEG * Math.PI) / 180).toFixed(6)};
  const float ALT_SPAN = ${(((HALO_ALT_MAX_DEG - HALO_ALT_MIN_DEG) * Math.PI) / 180).toFixed(6)};
  const float LN_ENC = ${Math.log(1 + HALO_ENCODE_MAX).toFixed(6)};
  const float AUREOLE_SIGMA = ${((2.0 * Math.PI) / 180).toFixed(6)};

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
      v += a * vnoise(p);
      p = mat2(1.6, 1.2, -1.2, 1.6) * p;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 d = normalize(vDir);
    float up = dot(d, uZenith);
    if (up <= 0.0) discard;
    float n = dot(d, uNorth);
    float e = dot(d, uEast);

    // Cloud sheet: project onto a plane one unit overhead (perspective toward
    // the horizon falls out of this), fibrous by stretching one axis.
    vec2 p = vec2(n, e) / max(up, 0.03) + uWind;
    float f = fbm(vec2(p.x * 0.9, p.y * 2.6));
    float streak = fbm(vec2(p.x * 0.35, p.y * 6.0) + 7.3);
    float density = clamp(0.35 + 1.1 * f + 0.4 * (streak - 0.5), 0.05, 1.8);
    // Near the horizon the projected texture is foreshortened past the pixel
    // grid and would alias; fade to its mean there (distant cloud blurs out).
    density = mix(0.9, density, smoothstep(0.04, 0.2, up));
    float tauSlant = uTau * density / max(up, 0.06);
    float T = exp(-tauSlant);
    float scattered = 1.0 - T;

    vec3 col = uSkyglow * scattered;

    if (uSrcBright > 0.0) {
      // Diffraction forward peak: Gaussian, normalised so ∫P dΩ = 4π.
      float theta = acos(clamp(dot(d, uSrcDir), -1.0, 1.0));
      float s2 = AUREOLE_SIGMA * AUREOLE_SIGMA;
      float aureole = (2.0 / s2) * exp(-0.5 * theta * theta / s2);
      vec3 phase = vec3(0.5 * aureole);

      if (uHaloReady > 0.5) {
        float alt = asin(clamp(up, -1.0, 1.0));
        float relaz = atan(e, n) - uSrcAz;
        relaz = mod(relaz + PI, 2.0 * PI) - PI;
        // Small shift if the source has moved since the map was traced.
        float mapAlt = alt - (uSrcAlt - uTexAlt);
        vec2 uv = vec2((relaz + PI) / (2.0 * PI), (mapAlt - ALT_MIN) / ALT_SPAN);
        vec3 enc = texture2D(uHaloTex, uv).rgb;
        phase += 0.5 * (exp(enc * LN_ENC) - 1.0);
      }

      // Single vs multiple scattering. Of the light scattered along this
      // sightline, the singly scattered share is τe^-τ / (1 - e^-τ); the rest
      // has scattered repeatedly and lost the halo structure, becoming a broad
      // forward glow (Gaussian, σ≈25°) plus an isotropic floor.
      float single = tauSlant * T / max(scattered, 1e-4);
      float sB = ${((25 * Math.PI) / 180).toFixed(6)};
      float broad = (2.0 / (sB * sB)) * exp(-0.5 * theta * theta / (sB * sB));
      phase = single * phase + (1.0 - single) * vec3(0.5 * broad + 0.5);

      // Path-length weighting is already in (1 - T); P/4π per steradian.
      col += uSrcColor * uSrcBright * phase * (scattered / (4.0 * PI));
    }

    // Soft shoulder instead of hard clipping, like film/eye saturation.
    col = vec3(1.0) - exp(-col);
    gl_FragColor = vec4(col, 1.0 - T);
  }
`;

export interface SkyEffectsLayer {
  /** Only meaningful in topocentric mode. */
  setEnabled(enabled: boolean): void;
  /** Cloud amount 0–1 (0 hides the layer and stops the halo worker). */
  setCloudAmount(amount: number): void;
  setCrystalPreset(preset: CrystalPreset): void;
  /**
   * Per-frame update with the observer basis and body positions (scene frame).
   * `jd` drives the cloud drift. Allocation-free.
   */
  update(
    zenith: THREE.Vector3,
    north: THREE.Vector3,
    east: THREE.Vector3,
    sunPos: THREE.Vector3,
    moonPos: THREE.Vector3,
    jd: number,
  ): void;
}

export function createSkyEffectsLayer(scene: THREE.Scene, requestRender?: () => void): SkyEffectsLayer {
  const haloData = new Uint8Array(HALO_GRID_WIDTH * HALO_GRID_HEIGHT * 4);
  const haloTexture = new THREE.DataTexture(
    haloData,
    HALO_GRID_WIDTH,
    HALO_GRID_HEIGHT,
    THREE.RGBAFormat,
    THREE.UnsignedByteType,
  );
  haloTexture.wrapS = THREE.RepeatWrapping;
  haloTexture.wrapT = THREE.ClampToEdgeWrapping;
  haloTexture.magFilter = THREE.LinearFilter;
  haloTexture.minFilter = THREE.LinearFilter;
  haloTexture.generateMipmaps = false;
  haloTexture.needsUpdate = true;

  const uniforms = {
    uZenith: { value: new THREE.Vector3(0, 1, 0) },
    uNorth: { value: new THREE.Vector3(1, 0, 0) },
    uEast: { value: new THREE.Vector3(0, 0, 1) },
    uSrcDir: { value: new THREE.Vector3(1, 0, 0) },
    uSrcAz: { value: 0 },
    uSrcAlt: { value: 0 },
    uTexAlt: { value: 0 },
    uSrcBright: { value: 0 },
    uSrcColor: { value: new THREE.Vector3(1, 1, 1) },
    uHaloReady: { value: 0 },
    uHaloTex: { value: haloTexture },
    uTau: { value: 0 },
    uWind: { value: new THREE.Vector2(0, 0) },
    uSkyglow: { value: SKYGLOW },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    side: THREE.BackSide,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS - 0.3, 96, 48), material);
  mesh.renderOrder = 990; // after the sky, before the ground (999)
  mesh.frustumCulled = false;
  mesh.visible = false;
  scene.add(mesh);

  let enabled = false;
  let tau = 0;
  let preset: CrystalPreset = "mixed";

  // Halo worker state.
  let worker: Worker | null = null;
  let seq = 0;
  let requestedAlt = NaN;
  let requestedPreset: CrystalPreset | null = null;
  let haloBody: HaloSource["body"] = null;

  function ensureWorker(): Worker {
    if (worker) return worker;
    worker = new Worker(new URL("../../workers/halo-worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<HaloResult>) => {
      const r = event.data;
      if (r.type !== "result" || r.seq !== seq) return;
      haloData.set(r.rgba);
      haloTexture.needsUpdate = true;
      uniforms.uTexAlt.value = (r.sourceAltDeg * Math.PI) / 180;
      uniforms.uHaloReady.value = 1;
      requestRender?.();
    };
    return worker;
  }

  function requestTrace(altDeg: number): void {
    seq++;
    requestedAlt = altDeg;
    requestedPreset = preset;
    const msg: HaloRequest = { type: "trace", seq, sourceAltDeg: altDeg, mix: CRYSTAL_PRESETS[preset] };
    ensureWorker().postMessage(msg);
  }

  function refreshVisibility(): void {
    mesh.visible = enabled && tau > 0;
  }

  // Scratch (allocation-free update).
  const sunH = { altDeg: 0, azDeg: 0 };
  const moonH = { altDeg: 0, azDeg: 0 };
  const source: HaloSource = { body: null, altDeg: 0, azDeg: 0, brightness: 0 };
  const sunDir = new THREE.Vector3();
  const moonDir = new THREE.Vector3();

  function update(
    zenith: THREE.Vector3,
    north: THREE.Vector3,
    east: THREE.Vector3,
    sunPos: THREE.Vector3,
    moonPos: THREE.Vector3,
    jd: number,
  ): void {
    if (!mesh.visible) return;
    uniforms.uZenith.value.copy(zenith);
    uniforms.uNorth.value.copy(north);
    uniforms.uEast.value.copy(east);

    sunDir.copy(sunPos).normalize();
    moonDir.copy(moonPos).normalize();
    horizontalFromBasis(sunDir, zenith, north, east, sunH);
    horizontalFromBasis(moonDir, zenith, north, east, moonH);
    const elongation = (Math.acos(Math.max(-1, Math.min(1, sunDir.dot(moonDir)))) * 180) / Math.PI;
    chooseHaloSource(sunH, moonH, elongation, source);

    if (source.body === null) {
      uniforms.uSrcBright.value = 0;
    } else {
      // Fade halos out as the source sets.
      const horizonFade = Math.min(1, Math.max(0, (source.altDeg + 1) / 3));
      uniforms.uSrcBright.value = source.brightness * horizonFade * HALO_DISPLAY_GAIN;
      uniforms.uSrcDir.value.copy(source.body === "sun" ? sunDir : moonDir);
      uniforms.uSrcAz.value = (source.azDeg * Math.PI) / 180;
      uniforms.uSrcAlt.value = (source.altDeg * Math.PI) / 180;
      if (source.body === "sun") uniforms.uSrcColor.value.set(1, 1, 1);
      else uniforms.uSrcColor.value.set(1, 0.97, 0.9);

      const alt = Math.max(0, source.altDeg);
      if (
        source.body !== haloBody ||
        requestedPreset !== preset ||
        !(Math.abs(alt - requestedAlt) < HALO_RETRACE_ALT_DEG)
      ) {
        haloBody = source.body;
        requestTrace(alt);
      }
    }

    // Cirrus at ~10 km moving ~25 m/s: 0.0025 cloud-heights per second.
    // Wrap the offset (in double precision) so the shader's floats stay exact.
    const t = ((jd - 2451545) * 86400) % 400_000;
    uniforms.uWind.value.set((t * 0.0025 * 0.8) % 1000, (t * 0.0025 * 0.6) % 1000);
  }

  return {
    setEnabled(v: boolean) {
      enabled = v;
      refreshVisibility();
    },
    setCloudAmount(amount: number) {
      tau = cloudOpticalDepth(amount);
      uniforms.uTau.value = tau;
      refreshVisibility();
    },
    setCrystalPreset(p: CrystalPreset) {
      preset = p;
    },
    update,
  };
}
