//! Ice-crystal halo simulation (22° halo, sun/moon dogs, arcs).
//!
//! Atmospheric halos are geometric optics: light from the Sun or Moon is
//! refracted and reflected by hexagonal ice prisms in cirrus clouds. This
//! module ray-traces that directly (Monte Carlo, in the spirit of HaloSim):
//!
//! 1. Draw a crystal orientation from the configured population:
//!    - **random**: uniformly tumbling crystals -> 22° and 46° halos;
//!    - **plates**: thin hexagonal plates, c-axis near vertical -> parhelia
//!      (sun/moon dogs), circumzenithal arc, parhelic circle;
//!    - **columns**: long prisms, c-axis near horizontal -> upper/lower
//!      tangent arcs.
//! 2. Fire a ray from the source at the crystal, choosing the entry face in
//!    proportion to its projected area (so every orientation is weighted by
//!    its geometric cross-section).
//! 3. Follow it through the prism. At every interface the unpolarised Fresnel
//!    reflectance decides (Russian roulette) between reflection and
//!    refraction; total internal reflection is handled exactly.
//! 4. Bin the exit direction on the sky, in a grid of (azimuth relative to the
//!    source, altitude), separately for three wavelengths using the measured
//!    dispersion of ice, which produces the red inner edge of halos.
//!
//! Nothing about where halos appear is hard-coded: the 22° radius is the
//! minimum deviation of a 60° ice prism, and the way moon dogs move outward as
//! the Moon rises (Bravais' law) falls out of the 3D geometry.
//!
//! Frame: x points horizontally toward the source's azimuth, y horizontally
//! toward azimuth + 90°, z to the zenith. Light travels along `-source`.

use std::f64::consts::PI;

/// Refractive index of ice for the three rendered channels
/// (≈650, 550 and 450 nm; Warren & Brandt 2008).
pub const ICE_INDEX_RGB: [f64; 3] = [1.3078, 1.3110, 1.3165];

/// Altitude range covered by the output grid (degrees).
pub const HALO_ALT_MIN_DEG: f64 = -10.0;
pub const HALO_ALT_MAX_DEG: f64 = 90.0;

/// Rays deviated by less than this are direct transmission through parallel
/// faces (they arrive from the source's own direction); they are dropped so
/// the map holds only the halo light.
const MIN_DEVIATION_RAD: f64 = 1.0 * PI / 180.0;

/// Maximum number of internal interactions before a ray is abandoned.
const MAX_BOUNCES: usize = 12;

/// Crystal population. Weights need not sum to one.
#[derive(Debug, Clone, Copy)]
pub struct CrystalMix {
    pub random: f64,
    pub plates: f64,
    pub columns: f64,
    /// Standard deviation of plate c-axis tilt from vertical (degrees).
    pub plate_tilt_deg: f64,
    /// Standard deviation of column c-axis tilt from horizontal (degrees).
    pub column_tilt_deg: f64,
}

impl Default for CrystalMix {
    fn default() -> Self {
        CrystalMix {
            random: 0.5,
            plates: 0.3,
            columns: 0.2,
            plate_tilt_deg: 1.0,
            column_tilt_deg: 1.0,
        }
    }
}

/// Half-length of a plate along its c-axis, in units of the prism apothem.
const PLATE_HALF_LENGTH: f64 = 0.15;
/// Half-length of a column along its c-axis.
const COLUMN_HALF_LENGTH: f64 = 2.0;
/// Half-length of a randomly oriented crystal (a stubby prism).
const RANDOM_HALF_LENGTH: f64 = 0.8;

/// Small, fast, deterministic PRNG (SplitMix64).
#[derive(Debug, Clone)]
pub struct Rng(u64);

impl Rng {
    pub fn new(seed: u64) -> Self {
        Rng(seed ^ 0x9E37_79B9_7F4A_7C15)
    }
    #[inline]
    fn next_u64(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }
    /// Uniform in [0, 1).
    #[inline]
    pub fn uniform(&mut self) -> f64 {
        (self.next_u64() >> 11) as f64 * (1.0 / (1u64 << 53) as f64)
    }
    #[inline]
    fn symmetric(&mut self) -> f64 {
        2.0 * self.uniform() - 1.0
    }
    /// Standard normal (Box–Muller).
    fn normal(&mut self) -> f64 {
        let u1 = self.uniform().max(1e-300);
        let u2 = self.uniform();
        (-2.0 * u1.ln()).sqrt() * (2.0 * PI * u2).cos()
    }
}

type V3 = [f64; 3];

#[inline]
fn dot(a: V3, b: V3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
#[inline]
fn cross(a: V3, b: V3) -> V3 {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}
#[inline]
fn scale(a: V3, s: f64) -> V3 {
    [a[0] * s, a[1] * s, a[2] * s]
}
#[inline]
fn add(a: V3, b: V3) -> V3 {
    [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}
#[inline]
fn normalize(a: V3) -> V3 {
    scale(a, 1.0 / dot(a, a).sqrt())
}

/// Crystal orientation: columns are the crystal's x, y, z (c-axis) axes
/// expressed in the world frame.
#[derive(Debug, Clone, Copy)]
struct Orientation {
    x: V3,
    y: V3,
    z: V3,
}

impl Orientation {
    /// Frame with c-axis `c` and a uniformly random rotation about it.
    fn about_axis(c: V3, rng: &mut Rng) -> Self {
        let c = normalize(c);
        let helper = if c[2].abs() < 0.9 {
            [0.0, 0.0, 1.0]
        } else {
            [1.0, 0.0, 0.0]
        };
        let u = normalize(cross(helper, c));
        let v = cross(c, u);
        let phi = 2.0 * PI * rng.uniform();
        let x = add(scale(u, phi.cos()), scale(v, phi.sin()));
        let y = cross(c, x);
        Orientation { x, y, z: c }
    }
    fn to_crystal(self, w: V3) -> V3 {
        [dot(w, self.x), dot(w, self.y), dot(w, self.z)]
    }
    fn to_world(self, c: V3) -> V3 {
        add(
            add(scale(self.x, c[0]), scale(self.y, c[1])),
            scale(self.z, c[2]),
        )
    }
}

fn uniform_unit_vector(rng: &mut Rng) -> V3 {
    let z = rng.symmetric();
    let phi = 2.0 * PI * rng.uniform();
    let r = (1.0 - z * z).max(0.0).sqrt();
    [r * phi.cos(), r * phi.sin(), z]
}

/// Hexagonal prism of apothem 1 and half-length `h` along its c-axis (z).
/// Faces 0..6 are prism faces (normals at 0°, 60°, ...), 6 and 7 the basal
/// faces (+z, -z).
struct Prism {
    h: f64,
    normals: [V3; 8],
    offsets: [f64; 8],
    areas: [f64; 8],
}

/// Side length of a hexagon with apothem 1.
const HEX_SIDE: f64 = 2.0 / 1.732_050_807_568_877_2;

impl Prism {
    fn new(h: f64) -> Self {
        let mut normals = [[0.0; 3]; 8];
        let mut offsets = [1.0; 8];
        let mut areas = [HEX_SIDE * 2.0 * h; 8];
        for (k, n) in normals.iter_mut().enumerate().take(6) {
            let a = k as f64 * PI / 3.0;
            *n = [a.cos(), a.sin(), 0.0];
        }
        normals[6] = [0.0, 0.0, 1.0];
        normals[7] = [0.0, 0.0, -1.0];
        offsets[6] = h;
        offsets[7] = h;
        let basal = 1.5 * 1.732_050_807_568_877_2 * HEX_SIDE * HEX_SIDE;
        areas[6] = basal;
        areas[7] = basal;
        Prism {
            h,
            normals,
            offsets,
            areas,
        }
    }

    /// Uniform random point on face `f`.
    fn sample_face(&self, f: usize, rng: &mut Rng) -> V3 {
        if f < 6 {
            let n = self.normals[f];
            let t = [-n[1], n[0], 0.0];
            let s = rng.symmetric() * HEX_SIDE * 0.5;
            let z = rng.symmetric() * self.h;
            [n[0] + t[0] * s, n[1] + t[1] * s, z]
        } else {
            let z = if f == 6 { self.h } else { -self.h };
            loop {
                let p = [rng.symmetric() * HEX_SIDE, rng.symmetric(), z];
                if (0..6).all(|k| dot(self.normals[k], p).abs() <= 1.0) {
                    return p;
                }
            }
        }
    }

    /// Distance along `d` from interior point `p` to the boundary, and the face hit.
    fn exit_face(&self, p: V3, d: V3) -> (f64, usize) {
        let mut best = (f64::INFINITY, 0usize);
        for f in 0..8 {
            let nd = dot(self.normals[f], d);
            if nd > 1e-12 {
                let t = (self.offsets[f] - dot(self.normals[f], p)) / nd;
                if t < best.0 {
                    best = (t.max(0.0), f);
                }
            }
        }
        best
    }
}

/// Unpolarised Fresnel reflectance for incidence cosine `cos_i` going from
/// index `n1` into `n2`, with transmitted cosine `cos_t`.
#[inline]
fn fresnel(n1: f64, n2: f64, cos_i: f64, cos_t: f64) -> f64 {
    let rs = (n1 * cos_i - n2 * cos_t) / (n1 * cos_i + n2 * cos_t);
    let rp = (n1 * cos_t - n2 * cos_i) / (n1 * cos_t + n2 * cos_i);
    0.5 * (rs * rs + rp * rp)
}

/// Interaction at a surface with unit normal `n` facing against `d`
/// (dot(n, d) < 0), going from index `n1` into `n2`. Returns the new
/// direction and whether the ray crossed the surface.
#[inline]
fn interact(d: V3, n: V3, n1: f64, n2: f64, rng: &mut Rng) -> (V3, bool) {
    let cos_i = -dot(n, d);
    let eta = n1 / n2;
    let k = 1.0 - eta * eta * (1.0 - cos_i * cos_i);
    let reflected = add(d, scale(n, 2.0 * cos_i));
    if k < 0.0 {
        return (reflected, false); // total internal reflection
    }
    let cos_t = k.sqrt();
    if rng.uniform() < fresnel(n1, n2, cos_i, cos_t) {
        (reflected, false)
    } else {
        (add(scale(d, eta), scale(n, eta * cos_i - cos_t)), true)
    }
}

/// Accumulating halo map. Bins cover relative azimuth [-180°, 180°) by
/// `width` and altitude [HALO_ALT_MIN_DEG, HALO_ALT_MAX_DEG] by `height`.
pub struct HaloSimulator {
    width: usize,
    height: usize,
    /// Row-major RGB ray weight per bin.
    bins: Vec<f64>,
    rays: u64,
    source_alt_rad: f64,
    mix: CrystalMix,
    rng: Rng,
    plate: Prism,
    column: Prism,
    random: Prism,
}

impl HaloSimulator {
    pub fn new(width: usize, height: usize, seed: u64) -> Self {
        HaloSimulator {
            width,
            height,
            bins: vec![0.0; width * height * 3],
            rays: 0,
            source_alt_rad: 0.0,
            mix: CrystalMix::default(),
            rng: Rng::new(seed),
            plate: Prism::new(PLATE_HALF_LENGTH),
            column: Prism::new(COLUMN_HALF_LENGTH),
            random: Prism::new(RANDOM_HALF_LENGTH),
        }
    }

    pub fn width(&self) -> usize {
        self.width
    }
    pub fn height(&self) -> usize {
        self.height
    }
    pub fn rays(&self) -> u64 {
        self.rays
    }

    /// Clear the map and set the source altitude and crystal population.
    pub fn reset(&mut self, source_alt_deg: f64, mix: CrystalMix) {
        self.bins.iter_mut().for_each(|b| *b = 0.0);
        self.rays = 0;
        self.source_alt_rad = source_alt_deg.to_radians();
        self.mix = mix;
    }

    /// Trace `n` more rays into the map.
    pub fn trace(&mut self, n: u64) {
        let total = self.mix.random.max(0.0) + self.mix.plates.max(0.0) + self.mix.columns.max(0.0);
        if total <= 0.0 {
            self.rays += n;
            return;
        }
        let (sa, ca) = self.source_alt_rad.sin_cos();
        let incoming = [-ca, 0.0, -sa];
        for _ in 0..n {
            self.rays += 1;
            let pick = self.rng.uniform() * total;
            let (kind, orientation) = if pick < self.mix.random.max(0.0) {
                (
                    0,
                    Orientation::about_axis(uniform_unit_vector(&mut self.rng), &mut self.rng),
                )
            } else if pick < self.mix.random.max(0.0) + self.mix.plates.max(0.0) {
                let sigma = self.mix.plate_tilt_deg.to_radians();
                let tilt = self.rng.normal() * sigma;
                let az = 2.0 * PI * self.rng.uniform();
                let c = [tilt.sin() * az.cos(), tilt.sin() * az.sin(), tilt.cos()];
                (1, Orientation::about_axis(c, &mut self.rng))
            } else {
                let sigma = self.mix.column_tilt_deg.to_radians();
                let tilt = self.rng.normal() * sigma;
                let az = 2.0 * PI * self.rng.uniform();
                let c = [tilt.cos() * az.cos(), tilt.cos() * az.sin(), tilt.sin()];
                (2, Orientation::about_axis(c, &mut self.rng))
            };
            let channel = (self.rng.uniform() * 3.0) as usize % 3;
            let n_ice = ICE_INDEX_RGB[channel];
            let prism = match kind {
                0 => &self.random,
                1 => &self.plate,
                _ => &self.column,
            };
            if let Some((exit, weight)) =
                trace_one(prism, &orientation, incoming, n_ice, &mut self.rng)
            {
                if dot(exit, incoming) > MIN_DEVIATION_RAD.cos() {
                    continue;
                }
                // Light leaving along `exit` is seen in direction `-exit`.
                let seen = scale(exit, -1.0);
                let alt = seen[2].clamp(-1.0, 1.0).asin().to_degrees();
                if !(HALO_ALT_MIN_DEG..HALO_ALT_MAX_DEG).contains(&alt) {
                    continue;
                }
                let raz = seen[1].atan2(seen[0]).to_degrees();
                let ix = (((raz + 180.0) / 360.0) * self.width as f64) as usize;
                let iy = (((alt - HALO_ALT_MIN_DEG) / (HALO_ALT_MAX_DEG - HALO_ALT_MIN_DEG))
                    * self.height as f64) as usize;
                let ix = ix.min(self.width - 1);
                let iy = iy.min(self.height - 1);
                self.bins[(iy * self.width + ix) * 3 + channel] += weight;
            }
        }
    }

    /// Scattering phase function per bin, normalised so that isotropic
    /// scattering of all rays would read 1.0 everywhere. Each channel is
    /// normalised by its own share of rays (a third of the total).
    pub fn phase_function(&self) -> Vec<f32> {
        let mut out = vec![0f32; self.bins.len()];
        if self.rays == 0 {
            return out;
        }
        let d_az = 2.0 * PI / self.width as f64;
        let d_alt = (HALO_ALT_MAX_DEG - HALO_ALT_MIN_DEG).to_radians() / self.height as f64;
        let rays_per_channel = self.rays as f64 / 3.0;
        for iy in 0..self.height {
            let alt0 = HALO_ALT_MIN_DEG.to_radians() + iy as f64 * d_alt;
            let solid_angle = d_az * ((alt0 + d_alt).sin() - alt0.sin());
            let norm = 4.0 * PI / (rays_per_channel * solid_angle);
            for ix in 0..self.width {
                let i = (iy * self.width + ix) * 3;
                for c in 0..3 {
                    out[i + c] = (self.bins[i + c] * norm) as f32;
                }
            }
        }
        out
    }
}

/// Trace a single ray through one crystal. Returns the world-frame exit
/// direction and the ray's weight (projected area of the crystal relative to
/// a reference, so orientations are weighted by geometric cross-section).
fn trace_one(
    prism: &Prism,
    orientation: &Orientation,
    incoming_world: V3,
    n_ice: f64,
    rng: &mut Rng,
) -> Option<(V3, f64)> {
    let d0 = orientation.to_crystal(incoming_world);

    // Pick the entry face by projected area.
    let mut projected = [0.0f64; 8];
    let mut total = 0.0;
    for (f, slot) in projected.iter_mut().enumerate() {
        *slot = (-dot(prism.normals[f], d0)).max(0.0) * prism.areas[f];
        total += *slot;
    }
    if total <= 0.0 {
        return None;
    }
    let mut pick = rng.uniform() * total;
    let mut face = 7;
    for (f, p) in projected.iter().enumerate() {
        if pick < *p {
            face = f;
            break;
        }
        pick -= p;
    }

    // Weight by cross-section, normalised per crystal shape so each
    // population's share is set by the mix weights.
    let reference = prism.areas[0] * 3.0_f64.sqrt() + prism.areas[6];
    let weight = total / reference;

    let mut p = prism.sample_face(face, rng);
    let (mut d, entered) = interact(d0, prism.normals[face], 1.0, n_ice, rng);
    if !entered {
        return Some((orientation.to_world(d), weight)); // external reflection
    }

    for _ in 0..MAX_BOUNCES {
        let (t, f) = prism.exit_face(p, d);
        if !t.is_finite() {
            return None;
        }
        p = add(p, scale(d, t));
        let inward = scale(prism.normals[f], -1.0);
        let (nd, crossed) = interact(d, inward, n_ice, 1.0, rng);
        d = normalize(nd);
        if crossed {
            return Some((orientation.to_world(d), weight));
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sim(alt: f64, mix: CrystalMix, rays: u64) -> HaloSimulator {
        let mut s = HaloSimulator::new(720, 200, 7);
        s.reset(alt, mix);
        s.trace(rays);
        s
    }

    fn only(random: f64, plates: f64, columns: f64) -> CrystalMix {
        CrystalMix {
            random,
            plates,
            columns,
            plate_tilt_deg: 0.5,
            column_tilt_deg: 0.5,
        }
    }

    /// Total green-channel phase (summed over bins) in a ring of angular radius
    /// [r0, r1) degrees around a source on the horizon.
    fn ring_mean(s: &HaloSimulator, r0: f64, r1: f64) -> f64 {
        let pf = s.phase_function();
        let (mut sum, mut n) = (0.0, 0.0);
        for iy in 0..s.height {
            let alt = HALO_ALT_MIN_DEG
                + (iy as f64 + 0.5) * (HALO_ALT_MAX_DEG - HALO_ALT_MIN_DEG) / s.height as f64;
            for ix in 0..s.width {
                let raz = -180.0 + (ix as f64 + 0.5) * 360.0 / s.width as f64;
                let (a, z) = (alt.to_radians(), raz.to_radians());
                let r = (a.cos() * z.cos()).clamp(-1.0, 1.0).acos().to_degrees();
                if r >= r0 && r < r1 {
                    sum += pf[(iy * s.width + ix) * 3 + 1] as f64;
                    n += 1.0;
                }
            }
        }
        sum / n
    }

    #[test]
    fn random_crystals_make_22_degree_halo_with_dark_interior() {
        let s = sim(0.0, only(1.0, 0.0, 0.0), 3_000_000);
        // Minimum deviation of a 60° ice prism at n=1.311 is 21.9°: the ring
        // just outside is bright, the region inside is nearly dark.
        let inside = ring_mean(&s, 15.0, 20.0);
        let halo = ring_mean(&s, 22.0, 23.5);
        let outside = ring_mean(&s, 27.0, 32.0);
        assert!(halo > 4.0 * inside, "halo {halo} vs inside {inside}");
        assert!(halo > 1.5 * outside, "halo {halo} vs outside {outside}");
    }

    #[test]
    fn red_edge_is_inside_blue_edge() {
        // Dispersion: red light has the smaller minimum deviation, so it
        // dominates the inner edge of the 22° halo.
        let s = sim(0.0, only(1.0, 0.0, 0.0), 3_000_000);
        let pf = s.phase_function();
        // Along the horizon to the right of a horizon source.
        let iy =
            ((0.0 - HALO_ALT_MIN_DEG) / (HALO_ALT_MAX_DEG - HALO_ALT_MIN_DEG) * 200.0) as usize;
        let edge = |c: usize| {
            (0..s.width)
                .map(|ix| (-180.0 + (ix as f64 + 0.5) * 0.5, ix))
                .filter(|(raz, _)| (20.0..24.0).contains(raz))
                .find(|(_, ix)| {
                    let v: f64 = (iy - 2..=iy + 2)
                        .map(|y| pf[(y * s.width + ix) * 3 + c] as f64)
                        .sum();
                    v > 5.0
                })
                .map(|(raz, _)| raz)
                .unwrap()
        };
        assert!(edge(0) <= edge(2), "red {} blue {}", edge(0), edge(2));
    }

    /// Relative azimuth (deg) of the brightest bin on the right-hand side of
    /// the source's own altitude row.
    fn parhelion_azimuth(alt: f64) -> f64 {
        let s = sim(alt, only(0.0, 1.0, 0.0), 2_000_000);
        let pf = s.phase_function();
        let iy = ((alt - HALO_ALT_MIN_DEG) / (HALO_ALT_MAX_DEG - HALO_ALT_MIN_DEG)
            * s.height as f64) as usize;
        let (mut best, mut best_raz) = (0.0f64, 0.0);
        for ix in s.width / 2 + 10..s.width {
            let raz = -180.0 + (ix as f64 + 0.5) * 360.0 / s.width as f64;
            if raz > 60.0 {
                break;
            }
            let v = pf[(iy * s.width + ix) * 3 + 1] as f64;
            if v > best {
                best = v;
                best_raz = raz;
            }
        }
        best_raz
    }

    /// Bravais: for a ray inclined at `alt` to the plate, the 60° prism acts
    /// with effective index n' = sqrt(n² - sin² alt) / cos alt, and the
    /// parhelion sits at that prism's minimum deviation in azimuth.
    fn bravais_parhelion_azimuth(alt: f64) -> f64 {
        let n = ICE_INDEX_RGB[1];
        let a = alt.to_radians();
        let n_eff = (n * n - a.sin().powi(2)).sqrt() / a.cos();
        (2.0 * (n_eff * 0.5).asin()).to_degrees() - 60.0
    }

    #[test]
    fn moon_dogs_follow_bravais_law() {
        for alt in [0.0, 20.0, 35.0] {
            let got = parhelion_azimuth(alt);
            let want = bravais_parhelion_azimuth(alt);
            assert!(
                (got - want).abs() < 1.5,
                "alt {alt}: got {got}, want {want}"
            );
        }
    }

    #[test]
    fn deterministic_for_seed() {
        let a = sim(10.0, CrystalMix::default(), 20_000).phase_function();
        let b = sim(10.0, CrystalMix::default(), 20_000).phase_function();
        assert_eq!(a, b);
    }
}
