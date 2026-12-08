/**
 * Deep Field Image Data
 *
 * Catalog of deep field images (Hubble, JWST, Roman) with precise celestial coordinates.
 * These are real NASA images displayed at their actual sky positions.
 */

export interface DeepField {
  id: string;              // "HDF", "HUDF", "JWST-SMACS", "M51"
  name: string;            // "Hubble Deep Field", "Whirlpool Galaxy"
  ra: number;              // Right ascension in degrees
  dec: number;             // Declination in degrees
  sizeArcmin: number;      // Angular size in arcminutes (image width)
  heightArcmin?: number;   // Image height in arcminutes; omitted = square
  textureUrl: string;      // "/deep-fields/hdf.jpg"
  rotationAngle: number;   // Object position angle in degrees (informational; not used to orient the image)
  /**
   * Plate-solved position angle (degrees, north through east) of the image's
   * "up" direction. When set, the image is pinned to the sky at this
   * orientation (and `ra`/`dec` must be the solved image center); otherwise it
   * billboards toward the camera.
   */
  positionAngle?: number;
  description: string;     // For info popups
  credit?: string;         // Image credit line
  releaseDate?: string;    // Public release date, "YYYY-MM-DD" (drives the gallery's "New" badge)
  sourceUrl?: string;      // Where the image was published
  telescope: "HST" | "JWST" | "Roman";
  category?: "deep_field" | "messier";  // Optional category for filtering
}

/**
 * Catalog of deep field images.
 * Coordinates and sizes from NASA/STScI documentation.
 */
export const DEEP_FIELD_DATA: DeepField[] = [
  // Hubble Deep Field (1995)
  {
    id: "HDF",
    name: "Hubble Deep Field",
    ra: 189.2,              // 12h 36m 49s
    dec: 62.217,            // +62° 13' 2"
    sizeArcmin: 2.6,
    textureUrl: "/deep-fields/hdf.jpg",
    rotationAngle: 0,
    description: "The original Hubble Deep Field, observed in December 1995. This 10-day exposure revealed nearly 3,000 galaxies in a tiny patch of sky in Ursa Major, fundamentally changing our understanding of the early universe.",
    telescope: "HST",
    releaseDate: "1996-01-15",
  },

  // Hubble Ultra Deep Field (2003-2004)
  {
    id: "HUDF",
    name: "Hubble Ultra Deep Field",
    ra: 53.16,              // 3h 32m 39s
    dec: -27.79,            // -27° 47' 24"
    sizeArcmin: 3.4,
    textureUrl: "/deep-fields/hudf.jpg",
    rotationAngle: 0,
    description: "The deepest visible-light image of the cosmos ever taken, accumulated over 400 Hubble orbits between 2003-2004. Located in the constellation Fornax, it contains approximately 10,000 galaxies, with some light having traveled over 13 billion years to reach us.",
    telescope: "HST",
    releaseDate: "2004-03-09",
  },

  // JWST First Deep Field - SMACS 0723 (2022)
  {
    id: "JWST-SMACS",
    name: "JWST First Deep Field",
    ra: 110.83,             // 7h 23m 20s
    dec: -73.45,            // -73° 27'
    sizeArcmin: 2.4,
    textureUrl: "/deep-fields/jwst-smacs.jpg",
    rotationAngle: 0,
    description: "The first deep field image from the James Webb Space Telescope, released July 11, 2022. Shows the galaxy cluster SMACS 0723 as it appeared 4.6 billion years ago, with gravitational lensing revealing extremely distant background galaxies from the early universe.",
    telescope: "JWST",
    releaseDate: "2022-07-11",
  },

  // JWST Carina Nebula "Cosmic Cliffs" (2022)
  {
    id: "JWST-CARINA",
    name: "Cosmic Cliffs (Carina Nebula)",
    // Too small to plate-solve with the 5200 index. Started from the STScI
    // fast facts (center 10:36:59.0 -58:37:00, 7.3' across, north at ~4
    // o'clock on the compass image), then registered by eye against Roman's
    // plate-solved Carina mosaic, which shows the same cliff edge: this 4:3
    // texture is a crop sitting ~0.8' toward the image top of the release
    // center, at PA ~114°.
    ra: 159.2236,
    dec: -58.6100,
    sizeArcmin: 5.6,
    heightArcmin: 4.2,
    positionAngle: 114,
    textureUrl: "/deep-fields/jwst-carina.jpg",
    rotationAngle: 0,
    description: "The edge of the star-forming region NGC 3324 in the Carina Nebula, imaged by JWST. Zoom out to find the same cliffs inside Roman's much wider Carina Nebula Complex image. These 'Cosmic Cliffs' are about 7 light-years high, with the infrared view revealing previously hidden young stars and jets of material from newborn stars.",
    telescope: "JWST",
    releaseDate: "2022-07-12",
  },

  // JWST Pillars of Creation (2022)
  {
    id: "JWST-PILLARS",
    name: "Pillars of Creation",
    ra: 274.7007,           // 18h 18m 48.17s (STScI fast facts)
    dec: -13.8072,          // -13° 48' 26" (in Eagle Nebula M16)
    sizeArcmin: 4,
    textureUrl: "/deep-fields/jwst-pillars.jpg",
    rotationAngle: 0,
    description: "JWST's near-infrared view of the iconic Pillars of Creation in the Eagle Nebula (M16). These towering structures of gas and dust are about 5 light-years tall and are actively forming new stars. The infrared view reveals young stars hidden within the pillars.",
    telescope: "JWST",
    releaseDate: "2022-10-19",
    category: "deep_field",
  },

  // ============================================
  // MESSIER OBJECTS - Iconic imagery
  // ============================================

  // M51 - Whirlpool Galaxy
  {
    id: "M51",
    name: "Whirlpool Galaxy",
    ra: 202.47,             // 13h 29m 52.7s
    dec: 47.195,            // +47° 11' 43"
    sizeArcmin: 11,         // ~11' x 7', using major axis
    textureUrl: "/messier/m51.jpg",
    rotationAngle: 163,     // Position angle ~163°
    description: "The Whirlpool Galaxy (M51) and its companion NGC 5195 form one of the most famous interacting galaxy pairs. Located 23 million light-years away in Canes Venatici, its grand-design spiral arms are sites of intense star formation triggered by the gravitational interaction with its smaller companion.",
    telescope: "HST",
    category: "messier",
  },

  // M104 - Sombrero Galaxy
  {
    id: "M104",
    name: "Sombrero Galaxy",
    ra: 189.9969,  // plate-solved image center
    dec: -11.6231,
    sizeArcmin: 9.5,
    heightArcmin: 5.3,
    positionAngle: 4.8,  // plate-solved (Gaia, astrometry.net)
    textureUrl: "/messier/m104.jpg",
    rotationAngle: 90,      // Nearly edge-on, PA ~90°
    description: "The Sombrero Galaxy (M104) is an unbarred spiral galaxy 31 million light-years away in Virgo. Its distinctive appearance comes from its nearly edge-on orientation, prominent dust lane, and unusually large central bulge containing several hundred billion stars. The galaxy also hosts a supermassive black hole of about 1 billion solar masses.",
    telescope: "HST",
    category: "messier",
  },

  // M57 - Ring Nebula (Hubble)
  {
    id: "M57",
    name: "Ring Nebula",
    ra: 283.396,            // 18h 53m 35s
    dec: 33.029,            // +33° 01' 45"
    sizeArcmin: 1.5,        // ~1.4' x 1.0', small but detailed
    textureUrl: "/messier/m57.jpg",
    rotationAngle: 0,
    description: "The Ring Nebula (M57) is a planetary nebula in Lyra, about 2,300 light-years away. This Hubble image reveals the intricate structure of gas ejected by a dying Sun-like star. The central white dwarf, faintly visible at the center, ionizes the surrounding gas creating the colorful glow. The nebula is expanding at about 20 km/s and is approximately 4,000 years old.",
    telescope: "HST",
    category: "messier",
  },

  // M31 - Andromeda Galaxy
  {
    id: "M31",
    name: "Andromeda Galaxy",
    ra: 10.685,             // 0h 42m 44s
    dec: 41.269,            // +41° 16' 9"
    sizeArcmin: 190,        // ~190' x 60', our nearest large galaxy neighbor
    textureUrl: "/messier/m31.jpg",
    rotationAngle: 35,      // Position angle ~35°
    description: "The Andromeda Galaxy (M31) is the nearest major galaxy to the Milky Way, at 2.5 million light-years away. Containing roughly one trillion stars, it is on a collision course with our galaxy, expected to merge in about 4.5 billion years. Visible to the naked eye, it has been observed since antiquity.",
    telescope: "HST",
    category: "messier",
  },

  // M42 - Orion Nebula
  {
    id: "M42",
    name: "Orion Nebula",
    ra: 83.7898,  // plate-solved image center
    dec: -5.4146,
    sizeArcmin: 29.9,
    heightArcmin: 29.9,
    positionAngle: 0.1,  // plate-solved (Gaia, astrometry.net)
    textureUrl: "/messier/m42.jpg",
    rotationAngle: 0,
    description: "The Orion Nebula (M42) is the closest massive star-forming region to Earth at 1,344 light-years. Located in Orion's sword, it contains the Trapezium, a tight cluster of young hot stars whose ultraviolet radiation illuminates the surrounding gas. Over 700 stars in various stages of formation have been identified within the nebula.",
    telescope: "HST",
    category: "messier",
  },

  // M8 - Lagoon Nebula
  {
    id: "M8",
    name: "Lagoon Nebula",
    ra: 270.94,             // 18h 03m 37s
    dec: -24.39,            // -24° 23' 12"
    sizeArcmin: 90,         // ~90' x 40', one of the largest emission nebulae
    textureUrl: "/messier/m8.jpg",
    rotationAngle: 0,
    description: "The Lagoon Nebula (M8) is one of the largest and brightest emission nebulae in the sky, visible to the naked eye from dark locations. Located 4,100 light-years away in Sagittarius, it contains the open cluster NGC 6530 and the Hourglass Nebula at its center. The nebula spans about 110 light-years and is an active stellar nursery.",
    telescope: "HST",
    category: "messier",
  },

  // M20 - Trifid Nebula
  {
    id: "M20",
    name: "Trifid Nebula",
    ra: 270.60,             // 18h 02m 23s
    dec: -23.03,            // -23° 01' 48"
    sizeArcmin: 28,         // ~28' diameter
    textureUrl: "/messier/m20.jpg",
    rotationAngle: 0,
    description: "The Trifid Nebula (M20) is a unique combination of three nebula types: an emission nebula (red), reflection nebula (blue), and dark nebula (the lanes that give it its name). Located 5,200 light-years away in Sagittarius, it was named 'Trifid' by John Herschel for the three dark dust lanes that appear to divide it into three lobes.",
    telescope: "HST",
    category: "messier",
  },

  // M1 - Crab Nebula
  {
    id: "M1",
    name: "Crab Nebula",
    ra: 83.633,             // 5h 34m 32s
    dec: 22.015,            // +22° 00' 52"
    sizeArcmin: 7,          // ~7' x 5'
    textureUrl: "/messier/m1.jpg",
    rotationAngle: 0,
    description: "The Crab Nebula (M1) is the remnant of a supernova explosion witnessed by Chinese astronomers in 1054 AD. Located 6,500 light-years away in Taurus, it contains a pulsar at its center - a rapidly spinning neutron star emitting radiation 30 times per second. The nebula is expanding at about 1,500 km/s.",
    telescope: "HST",
    category: "messier",
  },

  // M101 - Pinwheel Galaxy
  {
    id: "M101",
    name: "Pinwheel Galaxy",
    ra: 210.7978,  // plate-solved image center
    dec: 54.3502,
    sizeArcmin: 13.3,
    heightArcmin: 10.3,
    positionAngle: 3.8,  // plate-solved (Gaia, astrometry.net)
    textureUrl: "/messier/m101.jpg",
    rotationAngle: 0,
    description: "The Pinwheel Galaxy (M101) is a face-on spiral galaxy 21 million light-years away in Ursa Major. With a diameter of 170,000 light-years, it is nearly twice the size of the Milky Way. Its asymmetric shape is the result of gravitational interactions with companion galaxies, which have also triggered extensive star formation in its spiral arms.",
    telescope: "HST",
    category: "messier",
  },

  // M27 - Dumbbell Nebula
  {
    id: "M27",
    name: "Dumbbell Nebula",
    ra: 299.902,            // 19h 59m 36.3s
    dec: 22.721,            // +22° 43' 16"
    sizeArcmin: 8,          // ~8' x 5.7'
    textureUrl: "/messier/m27.jpg",
    rotationAngle: 0,
    description: "The Dumbbell Nebula (M27) was the first planetary nebula ever discovered, by Charles Messier in 1764. Located 1,360 light-years away in Vulpecula, it represents the final stage of a Sun-like star's life. The central white dwarf is one of the largest known, and the nebula continues to expand at about 31 km/s.",
    telescope: "HST",
    category: "messier",
  },

  // ============================================
  // GLOBULAR CLUSTERS
  // ============================================

  // M13 - Great Globular Cluster in Hercules
  {
    id: "M13",
    name: "Hercules Globular Cluster",
    ra: 250.423,            // 16h 41m 41.6s
    dec: 36.461,            // +36° 27' 41"
    sizeArcmin: 20,         // ~20' diameter
    textureUrl: "/messier/m13.jpg",
    rotationAngle: 0,
    description: "The Great Globular Cluster in Hercules (M13) is one of the brightest globular clusters visible from the Northern Hemisphere. Located 22,200 light-years away, it contains several hundred thousand stars packed into a sphere about 145 light-years across. In 1974, the Arecibo message was beamed toward M13 as an attempt at interstellar communication.",
    telescope: "HST",
    category: "messier",
  },

  // M3 - Globular Cluster in Canes Venatici
  {
    id: "M3",
    name: "M3 Globular Cluster",
    ra: 205.548,            // 13h 42m 11.6s
    dec: 28.377,            // +28° 22' 38"
    sizeArcmin: 18,         // ~18' diameter
    textureUrl: "/messier/m3.jpg",
    rotationAngle: 0,
    description: "M3 is one of the largest and brightest globular clusters in the sky, containing approximately 500,000 stars. Located 33,900 light-years away in Canes Venatici, it was the first Messier object discovered by Charles Messier himself in 1764. The cluster is notable for its large population of variable stars, with over 270 identified.",
    telescope: "HST",
    category: "messier",
  },

  // M5 - Globular Cluster in Serpens
  {
    id: "M5",
    name: "M5 Globular Cluster",
    ra: 229.638,            // 15h 18m 33.2s
    dec: 2.081,             // +2° 04' 52"
    sizeArcmin: 23,         // ~23' diameter
    textureUrl: "/messier/m5.jpg",
    rotationAngle: 0,
    description: "M5 is one of the oldest globular clusters known, estimated at 13 billion years old. Located 24,500 light-years away in Serpens, it contains over 100,000 stars and spans about 165 light-years in diameter. Under dark skies, it is just visible to the naked eye. The cluster contains 105 known variable stars, mostly RR Lyrae type.",
    telescope: "HST",
    category: "messier",
  },

  // M22 - Sagittarius Cluster
  {
    id: "M22",
    name: "Sagittarius Cluster",
    ra: 279.100,            // 18h 36m 24s
    dec: -23.903,           // -23° 54' 12"
    sizeArcmin: 32,         // ~32' diameter, one of the largest
    textureUrl: "/messier/m22.jpg",
    rotationAngle: 0,
    description: "M22 is one of the nearest and brightest globular clusters, located just 10,400 light-years away in Sagittarius near the galactic bulge. It was one of the first globulars discovered (1665) and contains around 70,000 stars. M22 is notable for containing two stellar-mass black holes, the first ever found in a globular cluster.",
    telescope: "HST",
    category: "messier",
  },

  // ============================================
  // ADDITIONAL GALAXIES
  // ============================================

  // M33 - Triangulum Galaxy
  {
    id: "M33",
    name: "Triangulum Galaxy",
    ra: 23.5010,  // plate-solved image center
    dec: 30.6685,
    sizeArcmin: 18.8,
    heightArcmin: 24.1,
    positionAngle: 0.1,  // plate-solved (Gaia, astrometry.net)
    textureUrl: "/messier/m33.jpg",
    rotationAngle: 23,      // Position angle ~23°
    description: "The Triangulum Galaxy (M33) is the third-largest member of the Local Group, located 2.7 million light-years away. This face-on spiral is challenging to see with the naked eye but reveals beautiful spiral structure in photographs. It contains NGC 604, one of the largest known star-forming regions.",
    telescope: "HST",
    category: "messier",
  },

  // M81 - Bode's Galaxy
  {
    id: "M81",
    name: "Bode's Galaxy",
    ra: 148.9440,  // plate-solved image center
    dec: 69.0674,
    sizeArcmin: 23.2,
    heightArcmin: 23.1,
    positionAngle: 359.8,  // plate-solved (Gaia, astrometry.net)
    textureUrl: "/messier/m81.jpg",
    rotationAngle: 157,     // Position angle ~157°
    description: "Bode's Galaxy (M81) is a grand design spiral galaxy 12 million light-years away in Ursa Major. It forms a famous pair with the nearby starburst galaxy M82. The gravitational interaction between these two galaxies has triggered intense star formation in M82 and enhanced the spiral structure of M81.",
    telescope: "HST",
    category: "messier",
  },

  // M82 - Cigar Galaxy
  {
    id: "M82",
    name: "Cigar Galaxy",
    ra: 148.968,            // 9h 55m 52s
    dec: 69.680,            // +69° 40' 47"
    sizeArcmin: 11,         // ~11' x 4'
    textureUrl: "/messier/m82.jpg",
    rotationAngle: 65,      // Position angle ~65°
    description: "The Cigar Galaxy (M82) is a starburst galaxy 12 million light-years away, undergoing an exceptionally high rate of star formation triggered by its close encounter with M81. Superwinds of gas and dust stream from the galaxy's core, visible as dramatic red filaments extending thousands of light-years above and below the disk.",
    telescope: "HST",
    category: "messier",
  },

  // M64 - Black Eye Galaxy
  {
    id: "M64",
    name: "Black Eye Galaxy",
    ra: 194.1797,  // plate-solved image center
    dec: 21.6834,
    sizeArcmin: 14.5,
    heightArcmin: 14.5,
    positionAngle: 358.8,  // plate-solved (Gaia, astrometry.net)
    textureUrl: "/messier/m64.jpg",
    rotationAngle: 112,     // Position angle ~112°
    description: "The Black Eye Galaxy (M64) is named for the spectacular dark band of dust in front of its bright nucleus. Located 17 million light-years away in Coma Berenices, it has an unusual structure where the outer gas rotates opposite to the inner gas and stars, likely the result of a billion-year-old galaxy merger.",
    telescope: "HST",
    category: "messier",
  },

  // M83 - Southern Pinwheel Galaxy
  {
    id: "M83",
    name: "Southern Pinwheel Galaxy",
    ra: 204.254,            // 13h 37m 01s
    dec: -29.865,           // -29° 51' 54"
    sizeArcmin: 13,         // ~13' x 12'
    textureUrl: "/messier/m83.jpg",
    rotationAngle: 45,      // Position angle ~45°
    description: "The Southern Pinwheel (M83) is one of the closest and brightest barred spiral galaxies, located 15 million light-years away in Hydra. It is undergoing intense star formation and has produced six observed supernovae since 1923, more than any other galaxy. Its well-defined spiral arms glow with young blue stars and pink star-forming regions.",
    telescope: "HST",
    category: "messier",
  },

  // M87 - Virgo A
  {
    id: "M87",
    name: "Virgo A",
    ra: 187.706,            // 12h 30m 49s
    dec: 12.391,            // +12° 23' 28"
    sizeArcmin: 7,          // ~7' diameter
    textureUrl: "/messier/m87.jpg",
    rotationAngle: 0,       // Elliptical, no position angle
    description: "Virgo A (M87) is a supergiant elliptical galaxy at the heart of the Virgo Cluster, 53 million light-years away. It contains several trillion stars and a supermassive black hole of 6.5 billion solar masses—the first black hole ever directly imaged. A dramatic jet of plasma extends 5,000 light-years from its core.",
    telescope: "HST",
    category: "messier",
  },

  // ============================================
  // ADDITIONAL NEBULAE
  // ============================================

  // M16 - Eagle Nebula (full view)
  {
    id: "M16",
    name: "Eagle Nebula",
    ra: 274.700,            // 18h 18m 48s
    dec: -13.769,           // -13° 46' 7"
    sizeArcmin: 30,         // ~30' across
    textureUrl: "/messier/m16.jpg",
    rotationAngle: 0,
    description: "The Eagle Nebula (M16) is a young open star cluster surrounded by a vast emission nebula, 7,000 light-years away in Serpens. It contains the famous 'Pillars of Creation'—dense columns of gas and dust where new stars are forming. The nebula spans about 70 light-years and is illuminated by hot young stars at its center.",
    telescope: "HST",
    category: "messier",
  },

  // M17 - Omega/Swan Nebula
  {
    id: "M17",
    name: "Omega Nebula",
    ra: 275.2545,  // plate-solved image center
    dec: -16.1748,
    sizeArcmin: 32.9,
    heightArcmin: 32.9,
    positionAngle: 358.2,  // plate-solved (Gaia, astrometry.net)
    textureUrl: "/messier/m17.jpg",
    rotationAngle: 0,
    description: "The Omega Nebula (M17), also called the Swan Nebula, is one of the brightest and most massive star-forming regions in our galaxy. Located 5,500 light-years away in Sagittarius, it contains an open cluster of 35 hot young stars whose radiation sculpts and illuminates the surrounding gas and dust.",
    telescope: "HST",
    category: "messier",
  },

  // ============================================
  // MAGELLANIC CLOUDS
  // ============================================

  // Large Magellanic Cloud
  {
    id: "LMC",
    name: "Large Magellanic Cloud",
    ra: 82.6498,  // plate-solved image center
    dec: -66.5716,
    sizeArcmin: 63.4,
    heightArcmin: 61.3,
    positionAngle: 0.1,  // plate-solved (Gaia, astrometry.net)
    textureUrl: "/messier/lmc.jpg",
    rotationAngle: 0,
    description: "This one-degree field lies on the northern edge of the Large Magellanic Cloud. The LMC is a satellite galaxy of the Milky Way, visible to the naked eye from the Southern Hemisphere. At 163,000 light-years away, it is one of our nearest galactic neighbors. The LMC contains the Tarantula Nebula (30 Doradus), the most active star-forming region in the Local Group.",
    telescope: "HST",
    category: "messier",
  },

  // Small Magellanic Cloud
  {
    id: "SMC",
    name: "Small Magellanic Cloud",
    ra: 13.187,             // 0h 52m 45s
    dec: -72.829,           // -72° 49' 43"
    sizeArcmin: 280,        // ~4.7° x 2.7°
    textureUrl: "/messier/smc.jpg",
    rotationAngle: 0,
    description: "The Small Magellanic Cloud (SMC) is a dwarf irregular galaxy and satellite of the Milky Way, located 200,000 light-years away. Along with its larger companion the LMC, it is visible to the naked eye from the Southern Hemisphere. The SMC contains several hundred million stars and numerous star-forming regions.",
    telescope: "HST",
    category: "messier",
  },

  // ============================================
  // ROMAN SPACE TELESCOPE FIRST IMAGES (December 2026)
  // ============================================
  // Source: https://science.nasa.gov/mission/roman-space-telescope/first-images
  // Center, size and position angle come from plate-solving each released
  // JPEG against Gaia (astrometry.net 5200 index series), so these images
  // are pinned to the sky and line up with the stars behind them.

  {
    id: "ROMAN-CARINA",
    name: "Carina Nebula Complex (Roman)",
    ra: 159.4023,           // 10h 37m 37s — Gum 31 / NGC 3324
    dec: -58.6669,          // -58° 40' 01"
    sizeArcmin: 42.5,
    heightArcmin: 23.9,
    positionAngle: 79.8,
    textureUrl: "/deep-fields/roman-carina.jpg",
    rotationAngle: 0,
    description: "Part of the Nancy Grace Roman Space Telescope's billion-pixel view of the Carina Nebula Complex, centered on the star-forming bubble Gum 31 about 7,500 light-years away. Roman assembled the full mosaic, a preview of its Galactic Plane Survey, in about 9 hours.",
    credit: "NASA, STScI, Caltech/IPAC",
    telescope: "Roman",
    releaseDate: "2026-12-07",
    sourceUrl: "https://science.nasa.gov/mission/roman-space-telescope/first-images",
    category: "deep_field",
  },

  {
    id: "ROMAN-ABELL3128",
    name: "Abell 3128 Galaxy Cluster (Roman)",
    ra: 52.6499,            // 3h 30m 36s
    dec: -52.5919,          // -52° 35' 31"
    sizeArcmin: 56.2,
    heightArcmin: 38.1,
    positionAngle: 284.5,
    textureUrl: "/deep-fields/roman-abell3128.jpg",
    rotationAngle: 0,
    description: "Abell 3128, a cluster of a few hundred galaxies about 800 million light-years away, captured in one of the Roman Space Telescope's first images. The stepped outline traces Roman's wide-field detector array; a single pointing covers more sky than the full Moon.",
    credit: "NASA, Caltech/IPAC, STScI",
    telescope: "Roman",
    releaseDate: "2026-12-07",
    sourceUrl: "https://science.nasa.gov/mission/roman-space-telescope/first-images",
    category: "deep_field",
  },

  {
    id: "ROMAN-FORNAX-A",
    name: "Fornax A (Roman)",
    ra: 50.6680,            // 3h 22m 40s — NGC 1316
    dec: -37.2115,          // -37° 12' 41"
    sizeArcmin: 39.0,
    heightArcmin: 21.9,
    positionAngle: 303.0,
    textureUrl: "/deep-fields/roman-fornax-a.jpg",
    rotationAngle: 0,
    description: "The giant galaxy NGC 1316 (Fornax A), 65 million light-years away, with its companion NGC 1317. Roman's single snapshot shows the faint shells and loops left by the galaxy's past mergers.",
    credit: "NASA, STScI, Caltech/IPAC",
    telescope: "Roman",
    releaseDate: "2026-12-07",
    sourceUrl: "https://science.nasa.gov/mission/roman-space-telescope/first-images",
    category: "deep_field",
  },

  {
    id: "ROMAN-ORION",
    name: "Orion Nebula (Roman)",
    ra: 83.8543,            // 5h 35m 25s
    dec: -5.4164,           // -5° 24' 59"
    sizeArcmin: 101.4,
    heightArcmin: 106.0,
    positionAngle: 29.9,
    textureUrl: "/deep-fields/roman-orion.jpg",
    rotationAngle: 0,
    description: "Eight Roman Space Telescope fields stitched into a near-infrared mosaic of the Orion Nebula star-forming region, about 1,500 light-years away. The infrared view reveals young stars and planet-forming disks hidden by dust.",
    credit: "NASA, STScI, Caltech/IPAC",
    telescope: "Roman",
    releaseDate: "2026-12-07",
    sourceUrl: "https://science.nasa.gov/mission/roman-space-telescope/first-images",
    category: "deep_field",
  },

  {
    id: "ROMAN-LMC",
    name: "Large Magellanic Cloud Bar (Roman)",
    ra: 80.3358,            // 5h 21m 21s
    dec: -69.5060,          // -69° 30' 22"
    sizeArcmin: 67.9,
    heightArcmin: 38.2,
    positionAngle: 82.1,
    textureUrl: "/deep-fields/roman-lmc.jpg",
    rotationAngle: 0,
    description: "A section of the Roman Space Telescope's survey of the Large Magellanic Cloud's central bar. The full image holds 10 to 15 million stars, including many variable stars, plus background galaxies seen through the satellite galaxy. It took about 28 hours with all eight of Roman's filters.",
    credit: "NASA, STScI, Caltech/IPAC",
    telescope: "Roman",
    releaseDate: "2026-12-07",
    sourceUrl: "https://science.nasa.gov/mission/roman-space-telescope/first-images",
    category: "deep_field",
  },
];

/**
 * Get a deep field by ID.
 */
export function getDeepFieldById(id: string): DeepField | undefined {
  return DEEP_FIELD_DATA.find(df => df.id === id);
}
