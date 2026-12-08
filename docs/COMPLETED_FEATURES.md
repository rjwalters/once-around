# Completed Features

Historical record of implemented features in Once Around the Night Sky.

## Table of Contents

- [Core Features](#core-features)
- [Guided Tours](#guided-tours)
- [Mobile & Touch](#mobile--touch)
- [Comet System](#comet-system)
- [Observer Location & Topocentric Mode](#observer-location--topocentric-mode)
- [View Mode System](#view-mode-system)
- [Space Telescope Tools](#space-telescope-tools)
- [Eclipse Path Integration](#eclipse-path-integration)
- [Deep Sky Objects](#deep-sky-objects)
- [Stellar Scintillation](#stellar-scintillation)
- [Clouds & Ice-Crystal Halos](#clouds--ice-crystal-halos)
- [UI Framework](#ui-framework)
- [Astronomical Corrections](#astronomical-corrections)
- [Solar System Objects](#solar-system-objects)
- [Satellite Tracking](#satellite-tracking)
- [Meteor Showers](#meteor-showers)
- [ISS Pass Predictions](#iss-pass-predictions)
- [Rise & Set Times](#rise--set-times)
- [PWA Support](#pwa-support)
- [Accuracy Validation](#accuracy-validation)

---

## Core Features

- **Search / Go-to** - Fuzzy matching and autocomplete for stars, planets, constellations, DSOs, satellites. Enter key selects first result.
- **URL deep linking** - Share specific views with `ra`, `dec`, `fov`, `t`, `mag`, `lat`, `lon`, `view`, `object` and `tour` parameters
- **Keyboard shortcuts** - L/C/V/O/D/F/M/H/R/G/E/N/P, arrows, space, `/`, `?` (source of truth: `keyboard-shortcuts.ts`)
- **Night vision mode** - Red-only color scheme for outdoor observing (toggle with R key)

---

## Guided Tours

Planetarium-style guided tours with keyframe animation. 23 tours available.

**Features:**
- Smooth camera transitions between keyframes
- Time animation during tours
- Star/object overrides for special effects (synthetic stars for supernovae)
- Location changes per keyframe
- URL deep linking (`?tour=sn-1054`)

**Eclipse & Planetary Tours:**
- 2024 Total Solar Eclipse (from Dallas, Texas)
- Jupiter's Galilean Moons (watch Io orbit in 42 hours)
- Betelgeuse Nova (hypothetical supernova)

**Comet Tours:**
- NEOWISE 2020
- Hale-Bopp 1997
- Halley 1986
- Halley 2061 (preview the next return)
- Great Comet of 1811 (visible ~9 months)
- Ikeya-Seki 1965 (Kreutz sungrazer, visible in daylight)

**Historical Supernova Tours:**
- SN 1054: Birth of the Crab Nebula (from Kaifeng, China)
- SN 1572: Tycho's Supernova (from Hven Island, Denmark)
- SN 1604: Kepler's Supernova (from Prague)
- SN 1987A: Return of the Supernovae (from Chile)

**Famous Transit Tours:**
- 1769 Transit of Venus (Captain Cook's expedition to Tahiti)
- 2012 Transit of Venus (last until 2117)
- 2019 Transit of Mercury

**Discovery Moment Tours:**
- Galileo's Discovery (1610): Jupiter's moons over 8 nights
- Discovery of Uranus (1781): Herschel in Bath, England
- Discovery of Neptune (1846): Found by Le Verrier's math, seen by Galle
- Discovery of Pluto (1930): Tombaugh's blink comparator

**Historical Eclipse Tour:**
- 1919 Eddington Eclipse: engine-accurate totality from Sobral, Brazil (proved general relativity)
- 585 BCE Battle of Halys Eclipse: historical sky over Anatolia (totality is beyond the engine's lunar-theory/ΔT validity that far back; scoped honestly with a user-facing caption)

**Space Mission Moments Tour:**
- Apollo 8 Earthrise (December 24, 1968): Earth-based framing of the Moon at the mission's actual instants
- Voyager 1 Pale Blue Dot (February 14, 1990): spacecraft remote viewpoint

---

## Mobile & Touch

Better experience on phones and tablets:

- Touch-friendly controls (pinch zoom, drag to pan)
- Responsive UI that adapts to small screens
- AR "Magic Window" mode (device orientation controls camera), following the live clock and GPS fix, and waiting for a fresh north-referenced compass reading (#121, #122)
- AR alignment check (`/test.html`): rear-camera Moon/Sun measurements of AR pointing error, exported as JSON or sent as a voluntary report to the `apps/report-worker` Cloudflare Worker (#125, #127; see [AR_ALIGNMENT.md](AR_ALIGNMENT.md) and [ALIGNMENT_REPORTS.md](ALIGNMENT_REPORTS.md))
- Collapsible control panel on mobile

---

## Comet System

Full comet ephemeris system with orbital mechanics for all orbit types.

### Orbital Mechanics (Rust/WASM)

- Elliptical orbit solver (Kepler equation, e < 1)
- Parabolic orbit solver (Barker's equation, e = 1)
- Hyperbolic orbit solver (e > 1)
- Comet magnitude formula: m = H + 5·log₁₀(Δ) + K·log₁₀(r)

### Comets Included

| Comet | Type | Notes |
|-------|------|-------|
| 1P/Halley | Periodic | 76-year orbit |
| 2P/Encke | Periodic | Shortest period (3.3 years) |
| 67P/Churyumov-Gerasimenko | Periodic | Rosetta mission target |
| 46P/Wirtanen | Periodic | 2018 close approach |
| C/2020 F3 NEOWISE | Long-period | Spectacular 2020 comet |
| C/2023 A3 Tsuchinshan-ATLAS | Long-period | 2024 comet |
| C/1995 O1 Hale-Bopp | Long-period | Great Comet of 1997 |
| C/1811 F1 (Great Comet of 1811) | Long-period | Visible to the naked eye for about nine months |
| C/1965 S1 Ikeya-Seki | Sungrazer | Great sungrazing comet of 1965 |

### Frontend Features

- Comet labels with current magnitude
- Clickable info popups (orbital period, perihelion, next return, history)
- Comet tails rendering with anti-solar shader (tails point away from Sun)
- Comets in search index

---

## Observer Location & Topocentric Mode

### Location Selection

- City search via Nominatim (OpenStreetMap) geocoding
- Manual lat/lon input
- "Use my location" geolocation
- Settings persistence and URL params

### Astronomical Computations

- GMST computation (IAU 2006 formula)
- Local Sidereal Time (LST) calculation and display
- Topocentric Moon parallax correction (~1° shift)

### Visual Features

- Ground plane rendering (toggleable)
- Alt/Az coordinate display with compass directions
- Cardinal direction markers on horizon (N/NE/E/SE/S/SW/W/NW)

---

## View Mode System

Two distinct viewing perspectives with fundamentally different navigation models. Hubble and JWST modes were added later (see Space Telescope Tools). Only Topocentric applies the surface observer; the Observer Location block is hidden in the other three.

### Geocentric Mode

- Observer conceptually at Earth's center
- Celestial sphere is the fixed reference frame
- RA/Dec coordinates are primary
- No horizon (meaningless from Earth's center)
- Time changes move Sun/Moon/planets; stars stay fixed
- Use case: "Explore the celestial sphere"
- **Roll correction:** After drag ends, view smoothly drifts back to celestial-north-up (600ms animation) to prevent roll accumulation during navigation

### Topocentric Mode

- Observer standing on Earth's surface
- Local horizon is the fixed reference frame (always horizontal on screen)
- Alt/Az coordinates are primary, RA/Dec secondary
- Horizon visible with ground plane
- Observer location controls visible and affect the view
- Time changes rotate the entire sky around the celestial pole
- Use case: "What's in my sky tonight?"

### Key Differences

| Aspect | Geocentric | Topocentric |
|--------|------------|-------------|
| Reference frame | Celestial sphere | Local horizon |
| Primary coords | RA / Dec | Altitude / Azimuth |
| Camera "up" | Toward celestial north | Toward local zenith |
| Navigation | Pan around sphere | Azimuth + Altitude |
| Horizon | Not shown | Always horizontal |
| Location panel | Hidden | Visible |
| Time scrub effect | Bodies move, stars fixed | Entire sky rotates |
| Moon position | Geocentric | Parallax-corrected |

### Implementation Details

- View mode toggle with settings persistence
- Horizon-locked camera in topocentric mode (zenith = up)
- Topocentric camera controls (drag for azimuth/altitude)
- Ground plane rotation with LST
- Local Sidereal Time (LST) display in location panel
- Coordinate conversion functions (equatorial ↔ horizontal)

<details>
<summary>Original Design Documentation</summary>

#### Phase 1: Mode Infrastructure & UI Reorganization

**Settings:**
```typescript
interface Settings {
  viewMode: 'geocentric' | 'topocentric';
  // ... existing fields
}
```

**UI Changes:**
- Add prominent mode toggle at top of controls
- Reorganize location panel
- Add LST display in topocentric mode

#### Phase 2: Scene Transformation

In topocentric mode, transform the scene so the horizon is horizontal.

**Key insight:** Keep stars in equatorial coordinates, apply a transformation matrix.

```typescript
function computeTopocentricTransform(
  latitude: number,           // radians
  localSiderealTime: number   // radians
): THREE.Matrix4 {
  const coLatitude = Math.PI / 2 - latitude;
  const rotLST = new THREE.Matrix4().makeRotationY(-localSiderealTime);
  const rotLat = new THREE.Matrix4().makeRotationX(coLatitude);
  return rotLat.multiply(rotLST);
}
```

#### Phase 3: Horizon-Locked Camera Controls

```typescript
interface TopocentricCameraState {
  azimuth: number;    // 0-360°, 0 = North, 90 = East
  altitude: number;   // -90 to +90°, 0 = horizon, 90 = zenith
  fov: number;
}
```

#### Phase 4: Coordinate Display

**Geocentric mode:**
```
RA 12h 34m  Dec +45° 30'  FOV 60°
```

**Topocentric mode:**
```
Az 135° (SE)  Alt 45°  FOV 60°
RA 12h 34m  Dec +45° 30'
```

#### Data Structures

```typescript
type ViewMode = 'geocentric' | 'topocentric';

interface TopocentricState {
  azimuth: number;           // degrees, 0 = north
  altitude: number;          // degrees, 0 = horizon
  localSiderealTime: number; // degrees (or hours)
}

interface ViewCoordinates {
  ra: number;
  dec: number;
  azimuth?: number;
  altitude?: number;
}

function equatorialToHorizontal(
  ra: number, dec: number,
  lst: number,
  latitude: number
): { azimuth: number; altitude: number };

function horizontalToEquatorial(
  azimuth: number, altitude: number,
  lst: number,
  latitude: number
): { ra: number; dec: number };
```

#### Files Modified

| File | Changes |
|------|---------|
| `settings.ts` | Add `viewMode` field |
| `controls.ts` | Add topocentric navigation mode (az/alt) |
| `renderer.ts` | Scene transformation matrix for topocentric |
| `main.ts` | Mode toggle logic, coordinate display, LST computation |
| `index.html` | Mode toggle UI, reorganized location panel |
| `ui.ts` | Alt/Az formatting, compass directions |
| `tour.ts` | Convert tour targets based on view mode |

#### Verification Checklist

1. **Pole altitude:** At latitude 40°N, Polaris should be at altitude ~40°
2. **Cardinal directions:** Az = 0° should face celestial north pole
3. **Horizon level:** Horizon always horizontal regardless of where you look
4. **Time scrub:** Stars move westward at 15°/hour
5. **Mode switch:** Same object stays centered when switching modes
6. **Tours:** Jupiter moons tour works in both modes
7. **Ground plane:** Objects below horizon hidden by ground
8. **Southern hemisphere:** At -40° lat, south celestial pole at alt 40° (south)

#### Edge Cases

- **Zenith view:** At alt = 90°, azimuth is undefined (singularity)
- **Nadir view:** Should be blocked by ground plane
- **Equator:** Both celestial poles on horizon
- **Poles:** Celestial pole at zenith, all stars circumpolar (or never rise)
- **Circumpolar objects:** Never set at high latitudes
- **Date line crossing:** LST computation handles longitude correctly

</details>

---

## Space Telescope Tools

Enhancements to the Hubble/JWST view modes.

### Orbital Constraint Overlays (Hubble)

- **Sun avoidance zone** - Translucent ~50° exclusion cone around the Sun on the sky sphere
- **South Atlantic Anomaly** - Red surface cap at ~25°S/45°W, parented to the Earth mesh so it rotates with GMST, with a camera-facing-culled "SAA" label
- **Orbital path** - Schematic ring at HST's ~28.5° inclination and scaled ~540 km altitude (RAAN precession not modeled; fixed line of nodes)
- JWST's existing 45° L2 field-of-regard overlay is separate — each telescope shows its own real constraints

### FGS Guide Star Lock

Simulates fine-guidance-sensor pointing in Hubble/JWST modes.

- "Lock Guide Star" button (or `G` key) acquires the nearest bright star within a 25° cone (ties broken toward brighter)
- 700ms slew centers the star, free navigation freezes, cyan FGS crosshair reticle tracks the star with an "FGS LOCK · name" readout
- Releases on toggle, on leaving telescope modes, and on tour start
- Render-on-demand compliant: a settled lock issues no re-renders

---

## Eclipse Path Integration

Location-aware totality path tools in the eclipse banner (`eclipsePaths.ts`, `eclipse-path-map.ts`).

- **Center-line data** for the 2024 (Mexico/US/Canada), 2026 (Spain), 2027 (Egypt), and 2028 (Australia) total eclipses, sampled every four minutes from the NASA GSFC/Espenak path tables (centre-line durations on every point; times on every point except the sunrise/sunset limit endpoints)
- **Inline-SVG mini-map** showing the center line, observer position, and nearest path point
- **Distance readout** - "You are X km from the center line" (haversine great-circle geometry)
- **Local circumstances** - inside-path test and local totality duration (chord-factor estimate)
- **Navigate to path** - one click snaps the observer to the nearest center-line point via the location manager
- **3D ground tracks** - center lines rendered as great-circle polylines on the Earth mesh (visible in Hubble mode), far side depth-occluded
- Deferred: engine-computed local circumstances/Besselian elements (curated chord-factor estimate retained)

---

## Deep Sky Objects

DSO ellipse markers and 34 deep field images rendered with full visual treatment.

### Deep Field Images

High-resolution imagery from Hubble, JWST and Roman displayed at actual sky positions:

**Deep Fields:**
- Hubble Deep Field (HDF), Hubble Ultra Deep Field (HUDF)
- JWST First Deep Field (SMACS 0723), Cosmic Cliffs (Carina), Pillars of Creation
- Roman first images (Dec 2026): Carina Nebula Complex (Gum 31), Abell 3128, Fornax A, Orion Nebula, LMC bar. Plate-solved, so they are pinned to the sky at their true position, scale and orientation

**Galaxies:**
- M31 (Andromeda), M33 (Triangulum), M51 (Whirlpool), M81 (Bode's), M82 (Cigar)
- M64 (Black Eye), M83 (Southern Pinwheel), M87 (Virgo A), M101 (Pinwheel), M104 (Sombrero)
- LMC, SMC (Magellanic Clouds)

**Nebulae:**
- M1 (Crab), M8 (Lagoon), M16 (Eagle), M17 (Omega), M20 (Trifid)
- M27 (Dumbbell), M42 (Orion), M57 (Ring)

**Globular Clusters:**
- M3, M5, M13 (Hercules), M22 (Sagittarius)

### DSO Ellipse Markers

Schematic ellipse rendering for all DSO types:

- **Galaxies:** M31, M33, LMC, SMC, M81, M82, and more
- **Emission Nebulae:** M42 (Orion), M8 (Lagoon), M17 (Omega), M20 (Trifid), NGC7000 (North America), IC1396
- **Planetary Nebulae:** M57 (Ring), M27 (Dumbbell), NGC7293 (Helix)
- **Globular Clusters:** NGC5139 (Omega Centauri), NGC104 (47 Tuc), M13, M22, M5
- **Open Clusters:** M45 (Pleiades), M44 (Beehive), Hyades, M7, NGC869/884 (Double Cluster)
- **Dark Nebulae:** Coalsack

### Rendering Features

- Sky images overlay at their sky positions; plate-solved ones (all Roman images plus M104, M42, M101, M33, M81, M64, M17 and the LMC field) are pinned to the stars at their true size and orientation, and the rest keep their own aspect ratio and face the viewer
- Sky image gallery (`I`): thumbnails grouped as Roman first images, Hubble & Webb deep fields, and galaxies/nebulae/clusters, with "New" badges on recent releases. Choosing one flies there and frames it
- Sky image info card: telescope, release date, size, description and credit; an image/sky fade slider and a Blink button; click any image on the sky to open its card
- "Roman Space Telescope: First Images" guided tour
- Elliptical sprite rendering with position angle and axis ratio
- Type-based color coding
- Labels with catalog IDs
- Info modals with descriptions, distances, and physical details
- Flag lines connecting labels to objects (color-coded by type)

---

## Stellar Scintillation

Atmospheric twinkling simulation for bright stars in topocentric view mode.

### The Physics

Scintillation ("twinkling") is caused by atmospheric turbulence bending starlight through pockets of air with varying temperature and density:

1. **Intensity scintillation** - rapid brightness fluctuations (5-20 Hz)
2. **Chromatic scintillation** - color flashes (red/blue/green) from wavelength-dependent refraction
3. **Position scintillation** - tiny apparent position shifts (usually sub-arcsecond)

### Factors Affecting Scintillation

| Factor | Effect |
|--------|--------|
| **Altitude** | Stars near horizon twinkle dramatically (38× more atmosphere than zenith) |
| **Brightness** | Brighter stars show more noticeable color flashes (Sirius is famous for this) |
| **Angular size** | Point sources twinkle; planets (with disk) barely twinkle; Moon/Sun don't |
| **Seeing conditions** | Varies night-to-night based on atmospheric stability |
| **Wavelength** | Blue light scintillates more than red (causes chromatic effect) |

**Airmass by altitude:**
- Zenith (90°): 1.0 airmass
- 30° altitude: ~2.0 airmasses
- 10° altitude: ~5.6 airmasses
- Horizon (0°): ~38 airmasses

### Implementation

- Custom GLSL shader with altitude-based intensity
- Chromatic modulation (R/G/B at slightly different frequencies)
- Multi-frequency oscillation for natural randomness
- User-adjustable "Atmospheric seeing" control (None/Excellent/Average/Poor)
- Only enabled in topocentric mode

### Priority Stars

Stars prioritized for scintillation (brightest, most often observed at low altitude):
- **Sirius** (α CMa, mag -1.46) - the classic "twinkling star"
- **Canopus** (α Car, mag -0.72) - southern observers
- **Arcturus** (α Boo, mag -0.05)
- **Vega** (α Lyr, mag 0.03)
- **Capella** (α Aur, mag 0.08)
- **Rigel** (β Ori, mag 0.13)

## Clouds & Ice-Crystal Halos

Optional cirrostratus clouds in topocentric mode (Clouds slider + Ice crystals
picker under Twinkle Level), with physically ray-traced halos around the Moon
(at night) or the Sun (by day): the 22° and 46° halos, moon/sun dogs, the
parhelic circle, tangent arcs and the circumzenithal arc.

### The Physics

- **Halos** (`crates/sky_engine_core/src/halos.rs`): Monte Carlo ray tracing
  through hexagonal ice prisms. Crystal populations: tumbling (22°/46° halos),
  horizontal plates (moon dogs, circumzenithal arc, parhelic circle) and
  horizontal columns (tangent arcs). Entry faces are chosen by projected area,
  every interface uses unpolarised Fresnel reflectance (Russian roulette) with
  exact total internal reflection, and three wavelengths use the dispersion of
  ice, which gives halos their red inner edge. Nothing about halo positions is
  hard-coded; tests check the 22° minimum deviation, the red-inside-blue edge
  and that moon dogs move outward with altitude per Bravais' law.
- **Clouds** (`apps/web/src/renderer/layers/sky-effects.ts`): a sheet of
  optical depth τ (slider), slant path τ/sin(alt). Stars and bodies behind it
  are dimmed by e^-τ; light is scattered with a phase function that is half
  diffraction peak (the aureole) and half the ray-traced halo map. The singly
  scattered share τe^-τ/(1-e^-τ) keeps the halo structure; multiply scattered
  light becomes a broad glow, so halos wash out as the cloud thickens.
- Brightness follows the Moon's phase (Allen's phase law).

### Implementation

- Ray tracing runs in a Web Worker (`workers/halo-worker.ts`, WASM `HaloSim`),
  progressively refined up to 4M rays and re-run when the source moves 0.5° in
  altitude or the crystal preset changes.
- Halo map: 720×200 grid (relative azimuth × altitude), log-encoded RGBA8.
- Clouds are fixed to the ground frame and drift with simulated time, so they
  stay compatible with render-on-demand.

---

## UI Framework

Refactored from vanilla CSS to Tailwind CSS v4 with modern utility-first styling.

### What's Included

- **Tailwind CSS v4** installed with `@tailwindcss/postcss`
- **PostCSS pipeline** configured (`postcss.config.js`)
- **External stylesheet** (`src/styles.css`) with:
  - Tailwind imports and custom `@theme` configuration
  - shadcn/ui compatible CSS variables (HSL colors in `:root`)
  - All migrated styles from inline CSS (~1900 lines)
  - shadcn-inspired component classes (buttons, inputs, modals)
- **Utility function** (`src/lib/utils.ts`) with `cn()` helper (since removed)
- **index.html** cleaned (60KB → 17KB, inline CSS removed)
- **Build output**: CSS bundle 47KB (8KB gzip)

### Files Added/Modified

| File | Changes |
|------|---------|
| `package.json` | Added tailwindcss, @tailwindcss/postcss, autoprefixer, class-variance-authority, clsx, tailwind-merge (clsx and tailwind-merge since removed) |
| `postcss.config.js` | New - PostCSS configuration |
| `src/styles.css` | New - All styles |
| `src/lib/utils.ts` | New - `cn()` utility function (since removed) |
| `src/main.ts` | Added CSS import |
| `index.html` | Removed inline CSS |

---

## Astronomical Corrections

### Reference Frames

- Render directions use fixed J2000 axes; observer geometry precesses to mean equator/equinox of date (IAU 1976) (#123)
- Nutation (Δψ, Δε) is computed by the engine but deliberately omitted from rendered and observed positions — see [coordinate-frames.md](coordinate-frames.md)

### Annual Aberration

- Correction for Sun and Moon (~20 arcseconds)
- Accounts for Earth's orbital motion

### Moon Orbital Planes

- Jupiter moon orbital plane fix (3° tilt)
- Saturn moon orbital plane fix (27° tilt now properly rendered)

---

## Solar System Objects

### Planets & Moons

| Body | Moons Included |
|------|----------------|
| Mars | Phobos, Deimos |
| Jupiter | Io, Europa, Ganymede, Callisto |
| Saturn | Mimas, Enceladus, Tethys, Dione, Rhea, Titan |
| Uranus | Miranda, Ariel, Umbriel, Titania, Oberon |
| Neptune | Triton (retrograde orbit) |

### Dwarf Planets & TNOs

- **Dwarf planets:** Pluto, Ceres, Eris, Makemake, Haumea
- **TNOs:** Sedna, Quaoar, Gonggong, Orcus, Varuna

### Asteroids & NEOs

- **Major asteroids:** Vesta, Pallas, Hygiea
- **Near-Earth objects:** Apophis, Bennu

---

## Satellite Tracking

Real-time satellite positions with visibility indication.

### Satellites Supported

| Satellite | Horizons ID | Altitude |
|-----------|-------------|----------|
| ISS (International Space Station) | -125544 | ~420 km |
| Hubble Space Telescope | -48 | ~540 km |

### Implementation

- **Tabulated ephemeris** - Pre-computed positions from NASA Horizons API
- **Cubic spline interpolation** - Smooth position between tabulated points (Catmull-Rom)
- **Earth shadow calculation** - Conical umbra/penumbra model, plus a continuous 0–1 shadow depth across the penumbra
- **Topocentric conversion** - ECI to observer-relative coordinates in Topocentric view; other views draw satellites along their geocentric vectors
- **Horizon culling** - Satellites hidden when below observer's horizon
- **Cache-busting** - Ephemeris fetch includes timestamp to ensure fresh data

### Visual Features

- Bright yellow-white marker when illuminated by Sun
- Fades to dim blue-gray through the penumbra as shadow depth increases (still shown if above horizon)
- Labels show name, shadow state, and distance (e.g., "ISS (412 km)")
- LOD system: detailed sprites when zoomed in (ISS shows actual image)
- Searchable by name or full name

### Data Pipeline

```
NASA Horizons API → Python script → Binary ephemeris file → WASM loader
```

Binary format: `[count: u32][jd: f64, x: f64, y: f64, z: f64]...`

Ephemeris regeneration script: `scripts/generate_satellite_ephemeris.py`

### Automatic Freshness

- **Weekly refresh** - GitHub Actions cron (`refresh-satellite-ephemeris.yml`, Mondays 06:00 UTC) regenerates the ISS/Hubble ephemeris from NASA Horizons, commits the binaries, and redeploys the site to Cloudflare Pages. Window lengths are per-satellite: **14 days for the ISS**, 45 days for Hubble (Horizons clamps the latter to its own predicted-trajectory cutoff). Horizons' spacecraft trajectories are predictions that degrade with forecast horizon — measured ISS error was ~26 km at +9.5 d and ~242 km at +23.5 d — so the ISS window is capped short while still leaving a 7-day buffer if one weekly run fails. Hubble orbits higher, where drag-driven divergence is far weaker, so its window is unchanged
- **Staleness indicator** - `getEphemerisStatus()` classifies coverage (ok/stale/future/missing); the ISS Passes panel shows an explicit "ephemeris expired" warning instead of a misleading empty state
- **Long-range forecast caveat** - additive to the coverage state: `isApproximatePass()` flags passes starting more than `APPROXIMATE_FORECAST_DAYS` (7) out, and the ISS Passes panel marks them with a muted "≈" plus a footnote, visually distinct from the "expired" warning

### Visibility Rules

Satellites are displayed when ALL conditions are met:
1. Ephemeris data loaded and date in range
2. Above observer's horizon (topocentric mode)
3. Position successfully interpolated

When date is outside ephemeris range, search displays toast notification explaining the issue.

Illumination state shown but doesn't hide the satellite (observers may want to see where it is even in shadow).

---

## Meteor Showers

Display meteor shower radiants with activity indicators.

### Showers Included

| Shower | Peak | ZHR | Parent Body |
|--------|------|-----|-------------|
| Quadrantids | Jan 4 | 120 | 2003 EH1 |
| Lyrids | Apr 22 | 18 | C/1861 G1 (Thatcher) |
| Eta Aquariids | May 6 | 50 | 1P/Halley |
| Southern Delta Aquariids | Jul 30 | 25 | 96P/Machholz |
| Alpha Capricornids | Jul 30 | 5 | 169P/NEAT |
| Perseids | Aug 12 | 100 | 109P/Swift-Tuttle |
| Draconids | Oct 8 | 10 | 21P/Giacobini-Zinner |
| Orionids | Oct 21 | 20 | 1P/Halley |
| Taurids | Nov 5 | 5 | 2P/Encke |
| Leonids | Nov 17 | 15 | 55P/Tempel-Tuttle |
| Geminids | Dec 14 | 150 | 3200 Phaethon |
| Ursids | Dec 22 | 10 | 8P/Tuttle |

### Features

- **Starburst radiant markers** - Orange markers at radiant positions
- **Peak indicators** - Brighter markers and star (★) in label during peak
- **Radiant drift correction** - Positions adjusted based on current date
- **Activity dates** - Only active showers are displayed
- **Searchable** - Find showers by name with peak date and ZHR in results
- **Keyboard shortcut** - Toggle with M key

---

## ISS Pass Predictions

Predict visible ISS passes from observer location in topocentric mode.

### Visibility Conditions

A pass is visible when ALL conditions are met:
1. **Above horizon** - ISS altitude > 10° (configurable)
2. **Illuminated** - ISS in sunlight (not in Earth's shadow)
3. **Dark sky** - Sun altitude < -6° (civil twilight)

### Implementation

- **Engine-side scan** - `find_passes` in the WASM engine (`crates/sky_engine/src/lib.rs`) does the whole search; `iss-passes.ts` wraps it
- **Coarse scan** - 1-minute interval search across the ephemeris range (`PASS_SCAN_STEP_DAYS` in `satellites-config.ts`; a longer step let short visible windows fall between samples)
- **Edge refinement** - shadow-limited rise/set edges are root-found on the continuous umbra distance; other edges use ~30-second binary search
- **Sun altitude calculation** - WASM function computes Sun position
- **Ephemeris range awareness** - Only searches within available data

### UI Features

- **Next visible pass** panel with countdown timer
- **Pass details** - Rise/set times, max altitude, direction (NW → SE)
- **Expandable list** - View upcoming passes
- **Click to jump** - Click any pass to set time to that pass
- **View mode aware** - Hidden in non-topocentric modes

### Files

| File | Purpose |
|------|---------|
| `iss-passes.ts` | Pass prediction wrapper around WASM `find_passes()` |
| `iss-passes-ui.ts` | UI component |
| `lib.rs` | `find_passes()`, `sun_altitude()` and `satellite_ephemeris_range()` functions |

---

## Rise & Set Times

Tonight's sun, moon, and planet observing times for the observer location, shown
only in topocentric mode.

### Sections

- **Sun** - rise, set, meridian transit, and civil / nautical / astronomical
  twilight (dawn and dusk), with graceful polar-day/night states.
- **Moon** - rise, transit, set, using the parallax-dependent lunar horizon
  (Meeus `h0 = 0.7275·π − 0.5667°`), with always-up / not-up-tonight states.
- **Planets** - each naked-eye planet's dark-sky visibility window, computed as
  the interval intersection of [planet above −0.5667°] ∩ [sun below −6°], or
  "not visible tonight".

### Implementation

- **Engine events module** (`crates/sky_engine_core/src/events.rs`) - non-mutating
  coarse scan (10-min step) + 1-second bisection of altitude crossings (rise/set)
  and hour-angle transit, generic over any `CelestialBody`. Standard `h0`
  conventions built in; a `NaN` sentinel selects the per-body standard.
- **WASM binding** - `find_body_events` returns a flat `Float64Array` of
  `[event_type, jd_utc, azimuth_deg]` records (`EVENT_RECORD_LEN`), plus
  `body_altitude_at` for classifying circumpolar / never-up windows.
- **TS composition** (`rise-set.ts`) - scan-window derivation, buffer parsing,
  and interval algebra for planet visibility (WASM-free, unit-tested).
- **Render-on-demand** - recomputes only on location / civil-date / mode change;
  scrubbing the time slider within a day does no work. No worker needed.

### Files

| File | Purpose |
|------|---------|
| `crates/sky_engine_core/src/events.rs` | Altitude/crossing scan + bisection, transit, h0 conventions |
| `crates/sky_engine/src/lib.rs` | `find_body_events()` / `body_altitude_at()` WASM methods |
| `rise-set.ts` | Scan window, buffer parsing, planet-visibility interval intersection |
| `rise-set-ui.ts` | Collapsible topocentric-only panel |

---

## PWA Support

Progressive Web App for offline stargazing.

### Features

- **Offline support** - Service worker caches app for use without internet
- **Add to home screen** - Install as standalone app on mobile/desktop
- **Full-screen mode** - No browser chrome when installed
- **Faster loads** - Cached assets for instant startup

### Caching Strategy

| Asset Type | Strategy |
|------------|----------|
| Images, WASM, star data | Cache-first |
| Ephemeris data | Network-first (prefer fresh) |
| HTML, app shell | Stale-while-revalidate |

### Files

| File | Purpose |
|------|---------|
| `manifest.json` | App metadata, icons, display settings |
| `sw.js` | Service worker with caching logic |
| `icon-192.svg` | App icon (192×192) |
| `icon-512.svg` | App icon (512×512) |

### iOS Support

- Apple-specific meta tags for standalone mode
- Theme color for status bar
- Touch icon for home screen

---

## Accuracy Validation

Regression suites guarding the astronomy engine (`sky_engine_core`).

### Golden-Value Regression Tests

- Bit-identity snapshots of body/moon/comet positions guard against unintended drift (self-generated reference values)

### JPL Horizons Validation

External-authority accuracy tests (`tests/horizons_accuracy.rs`) against NASA/JPL Horizons reference data, checked in as an offline CSV fixture (regenerate with `scripts/fetch_horizons_reference.py`).

- **Coverage:** Sun, Moon, all 8 planets, Pluto at 4 epochs (J2000/2020/2026/2030); Halley and NEOWISE near their element epochs; one topocentric Moon site; all 14 minor bodies (dwarf planets, TNOs, asteroids, NEOs)
- **Frame matching:** VSOP87/orbital-element bodies validated against astrometric ICRF (render directions are fixed J2000 axes); Moon directions precessed back to mean-of-date and compared against apparent-of-date
- **Observed positions:** `sky_engine/tests/observed_positions.rs` checks the engine's topocentric Sun, Moon, and planet directions against 54 pinned Horizons AIRLESS observations (3 sites × 2 epochs; regenerate with `scripts/fetch_observed_reference.py`)
- **Satellite cross-check:** `sky_engine/tests/sgp4_cross_check.rs` compares the Horizons-derived ISS ephemeris against independent SGP4 propagation from a pinned TLE
- **Tolerances** derived from measured residuals: planets/Pluto/minor bodies 3′, geocentric Moon 2.5′, topocentric Moon 6′, comets 1°, distances 0.1–1%
- **Minor bodies** use real Horizons osculating elements at a documented epoch (2026-07-06), back-propagated to the J2000 anchor — Ceres improved from ~18° to 0.21′; two-body drift limits documented per body
- **CI:** the lib + Horizons suites run on every PR on Linux (`rust-test` job); the bit-exact golden suite runs on a dedicated `rust-golden-test` job pinned to a macOS/Apple Silicon runner (`macos-15`), the platform its constants were captured on (Linux libm rounds 1-2 ULP differently, so the suite cannot run there)
