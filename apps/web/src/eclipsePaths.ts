/**
 * Total Solar Eclipse Center Paths (umbral central lines)
 *
 * Location-aware companion to `eclipseData.ts`. Each entry describes the
 * umbral central line (the ground track where the eclipse is central / of
 * maximum duration) as a densifiable polyline of geographic points, plus the
 * approximate half-width of the path of totality.
 *
 * The points are sampled every four minutes from the NASA GSFC / Fred Espenak
 * path tables (eclipse.gsfc.nasa.gov/SEpath), from the sunrise limit to the
 * sunset limit, with the catalogue's greatest-eclipse point inserted so that
 * it lies exactly on the line. A path is cut short where it would cross the
 * antimeridian (2028, past New Zealand), which the interpolation here does
 * not handle. They are intended
 * for visualization and navigation UX ("navigate to the path", "you are X km
 * from the center line", rough local circumstances) — not survey-grade
 * contact timing.
 *
 * Deferred scope (issue #50): regenerate these paths directly from the engine
 * ephemerides via Besselian elements / shadow-axis intersection with the WGS84
 * ellipsoid, and render the track in a dedicated globe/map view. See the PR for
 * details.
 */

/** A single point on an eclipse center line. */
export interface EclipsePathPoint {
  /** Geodetic latitude, degrees (+N). */
  lat: number;
  /** Geodetic longitude, degrees (+E). */
  lon: number;
  /** UTC time the shadow center reaches this point (ISO 8601), if known. */
  timeUtc?: string;
  /** Duration of totality on the center line here, seconds, if known. */
  centerDurationSec?: number;
}

/** An eclipse's umbral central path. */
export interface EclipsePath {
  /** Matches {@link TotalSolarEclipse.datetime} for lookup by greatest-eclipse time. */
  eclipseDatetime: string;
  /** Short human label for the path. */
  label: string;
  /** Umbral central line as an ordered polyline (sunrise → sunset). */
  centerLine: EclipsePathPoint[];
  /** Approximate half-width of the path of totality, kilometres. */
  pathHalfWidthKm: number;
}

/** Mean Earth radius used for great-circle distances (km). */
export const EARTH_RADIUS_KM = 6371.0088;

/**
 * Catalog of center paths for the near-term motivating eclipses (Spain 2026,
 * Egypt 2027, Australia 2028) plus the recent Mexico/US/Canada 2024 event for
 * regression testing against a well-documented track.
 *
 * Center-line points are ordered from sunrise end to sunset end.
 */
export const ECLIPSE_PATHS: EclipsePath[] = [
  {
    // 2024-04-08 — Mexico, United States, Canada.
    eclipseDatetime: "2024-04-08T18:17:15Z",
    label: "Mexico → USA → Canada",
    pathHalfWidthKm: 98,
    centerLine: [
      { lat: -7.83, lon: -158.53, centerDurationSec: 126 }, // sunrise limit
      { lat: -7.63, lon: -157.19, timeUtc: "2024-04-08T16:40:00Z", centerDurationSec: 129 },
      { lat: -4.73, lon: -144.22, timeUtc: "2024-04-08T16:44:00Z", centerDurationSec: 157 },
      { lat: -2.89, lon: -139.0, timeUtc: "2024-04-08T16:48:00Z", centerDurationSec: 171 },
      { lat: -1.26, lon: -135.24, timeUtc: "2024-04-08T16:52:00Z", centerDurationSec: 182 },
      { lat: 0.27, lon: -132.22, timeUtc: "2024-04-08T16:56:00Z", centerDurationSec: 191 },
      { lat: 1.71, lon: -129.69, timeUtc: "2024-04-08T17:00:00Z", centerDurationSec: 199 },
      { lat: 3.1, lon: -127.48, timeUtc: "2024-04-08T17:04:00Z", centerDurationSec: 207 },
      { lat: 4.46, lon: -125.51, timeUtc: "2024-04-08T17:08:00Z", centerDurationSec: 214 },
      { lat: 5.78, lon: -123.73, timeUtc: "2024-04-08T17:12:00Z", centerDurationSec: 220 },
      { lat: 7.07, lon: -122.1, timeUtc: "2024-04-08T17:16:00Z", centerDurationSec: 226 },
      { lat: 8.34, lon: -120.59, timeUtc: "2024-04-08T17:20:00Z", centerDurationSec: 231 },
      { lat: 9.59, lon: -119.18, timeUtc: "2024-04-08T17:24:00Z", centerDurationSec: 236 },
      { lat: 10.83, lon: -117.85, timeUtc: "2024-04-08T17:28:00Z", centerDurationSec: 241 },
      { lat: 12.05, lon: -116.58, timeUtc: "2024-04-08T17:32:00Z", centerDurationSec: 245 },
      { lat: 13.26, lon: -115.38, timeUtc: "2024-04-08T17:36:00Z", centerDurationSec: 249 },
      { lat: 14.46, lon: -114.21, timeUtc: "2024-04-08T17:40:00Z", centerDurationSec: 252 },
      { lat: 15.64, lon: -113.08, timeUtc: "2024-04-08T17:44:00Z", centerDurationSec: 255 },
      { lat: 16.82, lon: -111.97, timeUtc: "2024-04-08T17:48:00Z", centerDurationSec: 258 },
      { lat: 17.99, lon: -110.89, timeUtc: "2024-04-08T17:52:00Z", centerDurationSec: 260 },
      { lat: 19.16, lon: -109.82, timeUtc: "2024-04-08T17:56:00Z", centerDurationSec: 262 },
      { lat: 20.32, lon: -108.76, timeUtc: "2024-04-08T18:00:00Z", centerDurationSec: 264 },
      { lat: 21.48, lon: -107.71, timeUtc: "2024-04-08T18:04:00Z", centerDurationSec: 266 },
      { lat: 22.62, lon: -106.65, timeUtc: "2024-04-08T18:08:00Z", centerDurationSec: 267 },
      { lat: 23.77, lon: -105.58, timeUtc: "2024-04-08T18:12:00Z", centerDurationSec: 268 },
      { lat: 24.91, lon: -104.5, timeUtc: "2024-04-08T18:16:00Z", centerDurationSec: 268 },
      { lat: 25.3, lon: -104.1, timeUtc: "2024-04-08T18:17:15Z", centerDurationSec: 268 }, // greatest eclipse
      { lat: 26.05, lon: -103.39, timeUtc: "2024-04-08T18:20:00Z", centerDurationSec: 268 },
      { lat: 27.19, lon: -102.27, timeUtc: "2024-04-08T18:24:00Z", centerDurationSec: 268 },
      { lat: 28.33, lon: -101.11, timeUtc: "2024-04-08T18:28:00Z", centerDurationSec: 267 },
      { lat: 29.46, lon: -99.91, timeUtc: "2024-04-08T18:32:00Z", centerDurationSec: 266 },
      { lat: 30.59, lon: -98.67, timeUtc: "2024-04-08T18:36:00Z", centerDurationSec: 265 },
      { lat: 31.72, lon: -97.37, timeUtc: "2024-04-08T18:40:00Z", centerDurationSec: 264 },
      { lat: 32.85, lon: -96.01, timeUtc: "2024-04-08T18:44:00Z", centerDurationSec: 262 },
      { lat: 33.97, lon: -94.59, timeUtc: "2024-04-08T18:48:00Z", centerDurationSec: 259 },
      { lat: 35.09, lon: -93.08, timeUtc: "2024-04-08T18:52:00Z", centerDurationSec: 257 },
      { lat: 36.21, lon: -91.48, timeUtc: "2024-04-08T18:56:00Z", centerDurationSec: 254 },
      { lat: 37.33, lon: -89.78, timeUtc: "2024-04-08T19:00:00Z", centerDurationSec: 250 },
      { lat: 38.44, lon: -87.95, timeUtc: "2024-04-08T19:04:00Z", centerDurationSec: 246 },
      { lat: 39.54, lon: -85.98, timeUtc: "2024-04-08T19:08:00Z", centerDurationSec: 242 },
      { lat: 40.64, lon: -83.85, timeUtc: "2024-04-08T19:12:00Z", centerDurationSec: 237 },
      { lat: 41.73, lon: -81.53, timeUtc: "2024-04-08T19:16:00Z", centerDurationSec: 232 },
      { lat: 42.8, lon: -78.99, timeUtc: "2024-04-08T19:20:00Z", centerDurationSec: 226 },
      { lat: 43.85, lon: -76.17, timeUtc: "2024-04-08T19:24:00Z", centerDurationSec: 220 },
      { lat: 44.87, lon: -73.04, timeUtc: "2024-04-08T19:28:00Z", centerDurationSec: 213 },
      { lat: 45.86, lon: -69.5, timeUtc: "2024-04-08T19:32:00Z", centerDurationSec: 205 },
      { lat: 46.8, lon: -65.46, timeUtc: "2024-04-08T19:36:00Z", centerDurationSec: 197 },
      { lat: 47.67, lon: -60.74, timeUtc: "2024-04-08T19:40:00Z", centerDurationSec: 188 },
      { lat: 48.42, lon: -55.06, timeUtc: "2024-04-08T19:44:00Z", centerDurationSec: 177 },
      { lat: 48.97, lon: -47.84, timeUtc: "2024-04-08T19:48:00Z", centerDurationSec: 165 },
      { lat: 49.06, lon: -37.26, timeUtc: "2024-04-08T19:52:00Z", centerDurationSec: 148 },
      { lat: 48.47, lon: -27.32, timeUtc: "2024-04-08T19:54:00Z", centerDurationSec: 134 },
      { lat: 47.62, lon: -19.79, centerDurationSec: 124 }, // sunset limit
    ],
  },
  {
    // 2026-08-12 — Arctic, Greenland, Iceland, Spain. Sunset totality over Spain.
    eclipseDatetime: "2026-08-12T17:45:51Z",
    label: "Arctic → Iceland → Spain",
    pathHalfWidthKm: 147,
    centerLine: [
      { lat: 75.08, lon: 113.45, centerDurationSec: 94 }, // sunrise limit
      { lat: 82.28, lon: 112.49, timeUtc: "2026-08-12T17:02:00Z", centerDurationSec: 106 },
      { lat: 85.3, lon: 104.22, timeUtc: "2026-08-12T17:04:00Z", centerDurationSec: 111 },
      { lat: 87.82, lon: 33.0, timeUtc: "2026-08-12T17:08:00Z", centerDurationSec: 118 },
      { lat: 85.4, lon: -15.18, timeUtc: "2026-08-12T17:12:00Z", centerDurationSec: 123 },
      { lat: 82.5, lon: -24.27, timeUtc: "2026-08-12T17:16:00Z", centerDurationSec: 127 },
      { lat: 79.77, lon: -26.98, timeUtc: "2026-08-12T17:20:00Z", centerDurationSec: 130 },
      { lat: 77.23, lon: -27.82, timeUtc: "2026-08-12T17:24:00Z", centerDurationSec: 133 },
      { lat: 74.84, lon: -27.91, timeUtc: "2026-08-12T17:28:00Z", centerDurationSec: 135 },
      { lat: 72.56, lon: -27.6, timeUtc: "2026-08-12T17:32:00Z", centerDurationSec: 136 },
      { lat: 70.36, lon: -27.08, timeUtc: "2026-08-12T17:36:00Z", centerDurationSec: 137 },
      { lat: 68.25, lon: -26.41, timeUtc: "2026-08-12T17:40:00Z", centerDurationSec: 138 },
      { lat: 66.19, lon: -25.63, timeUtc: "2026-08-12T17:44:00Z", centerDurationSec: 138 },
      { lat: 65.2, lon: -25.2, timeUtc: "2026-08-12T17:45:51Z", centerDurationSec: 138 }, // greatest eclipse
      { lat: 64.17, lon: -24.76, timeUtc: "2026-08-12T17:48:00Z", centerDurationSec: 138 },
      { lat: 62.18, lon: -23.79, timeUtc: "2026-08-12T17:52:00Z", centerDurationSec: 138 },
      { lat: 60.22, lon: -22.74, timeUtc: "2026-08-12T17:56:00Z", centerDurationSec: 137 },
      { lat: 58.27, lon: -21.57, timeUtc: "2026-08-12T18:00:00Z", centerDurationSec: 135 },
      { lat: 56.32, lon: -20.29, timeUtc: "2026-08-12T18:04:00Z", centerDurationSec: 134 },
      { lat: 54.36, lon: -18.85, timeUtc: "2026-08-12T18:08:00Z", centerDurationSec: 131 },
      { lat: 52.37, lon: -17.21, timeUtc: "2026-08-12T18:12:00Z", centerDurationSec: 129 },
      { lat: 50.33, lon: -15.32, timeUtc: "2026-08-12T18:16:00Z", centerDurationSec: 125 },
      { lat: 48.21, lon: -13.05, timeUtc: "2026-08-12T18:20:00Z", centerDurationSec: 121 },
      { lat: 45.94, lon: -10.19, timeUtc: "2026-08-12T18:24:00Z", centerDurationSec: 116 },
      { lat: 43.37, lon: -6.19, timeUtc: "2026-08-12T18:28:00Z", centerDurationSec: 109 },
      { lat: 39.41, lon: 2.95, timeUtc: "2026-08-12T18:32:00Z", centerDurationSec: 96 },
      { lat: 38.68, lon: 5.42, centerDurationSec: 93 }, // sunset limit
    ],
  },
  {
    // 2027-08-02 — Spain, N Africa, Egypt (greatest near Luxor), Saudi Arabia, Yemen.
    eclipseDatetime: "2027-08-02T10:06:34Z",
    label: "Spain → N Africa → Egypt → Arabia",
    pathHalfWidthKm: 129,
    centerLine: [
      { lat: 27.96, lon: -44.48, centerDurationSec: 186 }, // sunrise limit
      { lat: 30.49, lon: -36.23, timeUtc: "2027-08-02T08:26:00Z", centerDurationSec: 205 },
      { lat: 32.12, lon: -30.09, timeUtc: "2027-08-02T08:28:00Z", centerDurationSec: 220 },
      { lat: 33.77, lon: -22.52, timeUtc: "2027-08-02T08:32:00Z", centerDurationSec: 240 },
      { lat: 34.69, lon: -17.0, timeUtc: "2027-08-02T08:36:00Z", centerDurationSec: 256 },
      { lat: 35.24, lon: -12.46, timeUtc: "2027-08-02T08:40:00Z", centerDurationSec: 270 },
      { lat: 35.56, lon: -8.52, timeUtc: "2027-08-02T08:44:00Z", centerDurationSec: 283 },
      { lat: 35.72, lon: -5.01, timeUtc: "2027-08-02T08:48:00Z", centerDurationSec: 294 },
      { lat: 35.74, lon: -1.82, timeUtc: "2027-08-02T08:52:00Z", centerDurationSec: 304 },
      { lat: 35.65, lon: 1.1, timeUtc: "2027-08-02T08:56:00Z", centerDurationSec: 314 },
      { lat: 35.48, lon: 3.82, timeUtc: "2027-08-02T09:00:00Z", centerDurationSec: 322 },
      { lat: 35.23, lon: 6.35, timeUtc: "2027-08-02T09:04:00Z", centerDurationSec: 330 },
      { lat: 34.91, lon: 8.72, timeUtc: "2027-08-02T09:08:00Z", centerDurationSec: 338 },
      { lat: 34.53, lon: 10.96, timeUtc: "2027-08-02T09:12:00Z", centerDurationSec: 345 },
      { lat: 34.1, lon: 13.07, timeUtc: "2027-08-02T09:16:00Z", centerDurationSec: 351 },
      { lat: 33.62, lon: 15.08, timeUtc: "2027-08-02T09:20:00Z", centerDurationSec: 357 },
      { lat: 33.1, lon: 16.99, timeUtc: "2027-08-02T09:24:00Z", centerDurationSec: 362 },
      { lat: 32.53, lon: 18.8, timeUtc: "2027-08-02T09:28:00Z", centerDurationSec: 366 },
      { lat: 31.94, lon: 20.54, timeUtc: "2027-08-02T09:32:00Z", centerDurationSec: 370 },
      { lat: 31.3, lon: 22.21, timeUtc: "2027-08-02T09:36:00Z", centerDurationSec: 374 },
      { lat: 30.64, lon: 23.81, timeUtc: "2027-08-02T09:40:00Z", centerDurationSec: 377 },
      { lat: 29.94, lon: 25.35, timeUtc: "2027-08-02T09:44:00Z", centerDurationSec: 379 },
      { lat: 29.22, lon: 26.83, timeUtc: "2027-08-02T09:48:00Z", centerDurationSec: 381 },
      { lat: 28.47, lon: 28.27, timeUtc: "2027-08-02T09:52:00Z", centerDurationSec: 382 },
      { lat: 27.69, lon: 29.66, timeUtc: "2027-08-02T09:56:00Z", centerDurationSec: 383 },
      { lat: 26.89, lon: 31.01, timeUtc: "2027-08-02T10:00:00Z", centerDurationSec: 383 },
      { lat: 26.06, lon: 32.33, timeUtc: "2027-08-02T10:04:00Z", centerDurationSec: 383 },
      { lat: 25.5, lon: 33.2, timeUtc: "2027-08-02T10:06:34Z", centerDurationSec: 383 }, // greatest eclipse
      { lat: 25.21, lon: 33.62, timeUtc: "2027-08-02T10:08:00Z", centerDurationSec: 382 },
      { lat: 24.34, lon: 34.88, timeUtc: "2027-08-02T10:12:00Z", centerDurationSec: 381 },
      { lat: 23.44, lon: 36.13, timeUtc: "2027-08-02T10:16:00Z", centerDurationSec: 380 },
      { lat: 22.51, lon: 37.35, timeUtc: "2027-08-02T10:20:00Z", centerDurationSec: 378 },
      { lat: 21.57, lon: 38.56, timeUtc: "2027-08-02T10:24:00Z", centerDurationSec: 375 },
      { lat: 20.6, lon: 39.77, timeUtc: "2027-08-02T10:28:00Z", centerDurationSec: 372 },
      { lat: 19.6, lon: 40.97, timeUtc: "2027-08-02T10:32:00Z", centerDurationSec: 369 },
      { lat: 18.58, lon: 42.17, timeUtc: "2027-08-02T10:36:00Z", centerDurationSec: 365 },
      { lat: 17.53, lon: 43.38, timeUtc: "2027-08-02T10:40:00Z", centerDurationSec: 361 },
      { lat: 16.46, lon: 44.61, timeUtc: "2027-08-02T10:44:00Z", centerDurationSec: 356 },
      { lat: 15.36, lon: 45.85, timeUtc: "2027-08-02T10:48:00Z", centerDurationSec: 351 },
      { lat: 14.22, lon: 47.12, timeUtc: "2027-08-02T10:52:00Z", centerDurationSec: 346 },
      { lat: 13.05, lon: 48.42, timeUtc: "2027-08-02T10:56:00Z", centerDurationSec: 340 },
      { lat: 11.85, lon: 49.77, timeUtc: "2027-08-02T11:00:00Z", centerDurationSec: 334 },
      { lat: 10.61, lon: 51.17, timeUtc: "2027-08-02T11:04:00Z", centerDurationSec: 327 },
      { lat: 9.32, lon: 52.64, timeUtc: "2027-08-02T11:08:00Z", centerDurationSec: 320 },
      { lat: 7.99, lon: 54.2, timeUtc: "2027-08-02T11:12:00Z", centerDurationSec: 313 },
      { lat: 6.59, lon: 55.86, timeUtc: "2027-08-02T11:16:00Z", centerDurationSec: 305 },
      { lat: 5.14, lon: 57.65, timeUtc: "2027-08-02T11:20:00Z", centerDurationSec: 296 },
      { lat: 3.6, lon: 59.62, timeUtc: "2027-08-02T11:24:00Z", centerDurationSec: 287 },
      { lat: 1.97, lon: 61.8, timeUtc: "2027-08-02T11:28:00Z", centerDurationSec: 277 },
      { lat: 0.21, lon: 64.3, timeUtc: "2027-08-02T11:32:00Z", centerDurationSec: 267 },
      { lat: -1.72, lon: 67.23, timeUtc: "2027-08-02T11:36:00Z", centerDurationSec: 255 },
      { lat: -3.91, lon: 70.86, timeUtc: "2027-08-02T11:40:00Z", centerDurationSec: 241 },
      { lat: -6.58, lon: 75.85, timeUtc: "2027-08-02T11:44:00Z", centerDurationSec: 224 },
      { lat: -11.1, lon: 86.42, timeUtc: "2027-08-02T11:48:00Z", centerDurationSec: 195 },
      { lat: -12.48, lon: 90.44, centerDurationSec: 186 }, // sunset limit
    ],
  },
  {
    // 2028-07-22 — Indian Ocean, Australia (Sydney), Tasman Sea, New Zealand.
    eclipseDatetime: "2028-07-22T02:55:23Z",
    label: "Australia (Sydney) → New Zealand",
    pathHalfWidthKm: 115,
    centerLine: [
      { lat: -18.39, lon: 75.63, centerDurationSec: 148 }, // sunrise limit
      { lat: -15.16, lon: 84.85, timeUtc: "2028-07-22T01:34:00Z", centerDurationSec: 173 },
      { lat: -14.03, lon: 88.54, timeUtc: "2028-07-22T01:36:00Z", centerDurationSec: 184 },
      { lat: -12.69, lon: 93.53, timeUtc: "2028-07-22T01:40:00Z", centerDurationSec: 202 },
      { lat: -11.88, lon: 97.21, timeUtc: "2028-07-22T01:44:00Z", centerDurationSec: 215 },
      { lat: -11.35, lon: 100.21, timeUtc: "2028-07-22T01:48:00Z", centerDurationSec: 227 },
      { lat: -11.01, lon: 102.8, timeUtc: "2028-07-22T01:52:00Z", centerDurationSec: 238 },
      { lat: -10.81, lon: 105.08, timeUtc: "2028-07-22T01:56:00Z", centerDurationSec: 248 },
      { lat: -10.71, lon: 107.15, timeUtc: "2028-07-22T02:00:00Z", centerDurationSec: 257 },
      { lat: -10.71, lon: 109.05, timeUtc: "2028-07-22T02:04:00Z", centerDurationSec: 265 },
      { lat: -10.78, lon: 110.81, timeUtc: "2028-07-22T02:08:00Z", centerDurationSec: 272 },
      { lat: -10.92, lon: 112.47, timeUtc: "2028-07-22T02:12:00Z", centerDurationSec: 279 },
      { lat: -11.12, lon: 114.02, timeUtc: "2028-07-22T02:16:00Z", centerDurationSec: 285 },
      { lat: -11.37, lon: 115.5, timeUtc: "2028-07-22T02:20:00Z", centerDurationSec: 290 },
      { lat: -11.68, lon: 116.92, timeUtc: "2028-07-22T02:24:00Z", centerDurationSec: 295 },
      { lat: -12.03, lon: 118.28, timeUtc: "2028-07-22T02:28:00Z", centerDurationSec: 299 },
      { lat: -12.42, lon: 119.59, timeUtc: "2028-07-22T02:32:00Z", centerDurationSec: 302 },
      { lat: -12.86, lon: 120.87, timeUtc: "2028-07-22T02:36:00Z", centerDurationSec: 305 },
      { lat: -13.34, lon: 122.11, timeUtc: "2028-07-22T02:40:00Z", centerDurationSec: 307 },
      { lat: -13.86, lon: 123.33, timeUtc: "2028-07-22T02:44:00Z", centerDurationSec: 309 },
      { lat: -14.42, lon: 124.52, timeUtc: "2028-07-22T02:48:00Z", centerDurationSec: 310 },
      { lat: -15.02, lon: 125.7, timeUtc: "2028-07-22T02:52:00Z", centerDurationSec: 310 },
      { lat: -15.6, lon: 126.7, timeUtc: "2028-07-22T02:55:23Z", centerDurationSec: 310 }, // greatest eclipse
      { lat: -16.34, lon: 128.03, timeUtc: "2028-07-22T03:00:00Z", centerDurationSec: 309 },
      { lat: -17.07, lon: 129.19, timeUtc: "2028-07-22T03:04:00Z", centerDurationSec: 308 },
      { lat: -17.83, lon: 130.36, timeUtc: "2028-07-22T03:08:00Z", centerDurationSec: 306 },
      { lat: -18.64, lon: 131.54, timeUtc: "2028-07-22T03:12:00Z", centerDurationSec: 303 },
      { lat: -19.48, lon: 132.74, timeUtc: "2028-07-22T03:16:00Z", centerDurationSec: 300 },
      { lat: -20.38, lon: 133.96, timeUtc: "2028-07-22T03:20:00Z", centerDurationSec: 297 },
      { lat: -21.33, lon: 135.21, timeUtc: "2028-07-22T03:24:00Z", centerDurationSec: 292 },
      { lat: -22.33, lon: 136.51, timeUtc: "2028-07-22T03:28:00Z", centerDurationSec: 288 },
      { lat: -23.39, lon: 137.85, timeUtc: "2028-07-22T03:32:00Z", centerDurationSec: 283 },
      { lat: -24.52, lon: 139.26, timeUtc: "2028-07-22T03:36:00Z", centerDurationSec: 277 },
      { lat: -25.71, lon: 140.74, timeUtc: "2028-07-22T03:40:00Z", centerDurationSec: 271 },
      { lat: -26.99, lon: 142.32, timeUtc: "2028-07-22T03:44:00Z", centerDurationSec: 265 },
      { lat: -28.35, lon: 144.03, timeUtc: "2028-07-22T03:48:00Z", centerDurationSec: 258 },
      { lat: -29.83, lon: 145.88, timeUtc: "2028-07-22T03:52:00Z", centerDurationSec: 250 },
      { lat: -31.43, lon: 147.94, timeUtc: "2028-07-22T03:56:00Z", centerDurationSec: 241 },
      { lat: -33.2, lon: 150.27, timeUtc: "2028-07-22T04:00:00Z", centerDurationSec: 232 },
      { lat: -35.19, lon: 152.98, timeUtc: "2028-07-22T04:04:00Z", centerDurationSec: 222 },
      { lat: -37.48, lon: 156.26, timeUtc: "2028-07-22T04:08:00Z", centerDurationSec: 210 },
      { lat: -40.27, lon: 160.55, timeUtc: "2028-07-22T04:12:00Z", centerDurationSec: 197 },
      { lat: -44.13, lon: 167.15, timeUtc: "2028-07-22T04:16:00Z", centerDurationSec: 179 },
      { lat: -47.46, lon: 173.65, timeUtc: "2028-07-22T04:18:00Z", centerDurationSec: 164 },
    ],
  },
];

/** Look up the center path for an eclipse by its greatest-eclipse datetime. */
export function getEclipsePath(eclipseDatetime: string): EclipsePath | null {
  return (
    ECLIPSE_PATHS.find((p) => p.eclipseDatetime === eclipseDatetime) ?? null
  );
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Great-circle distance between two lat/lon points, in kilometres (haversine).
 */
export function haversineKm(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number }
): number {
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Nearest-point-on-path result. */
export interface NearestPoint {
  /** Latitude of the nearest point on the center line, degrees. */
  lat: number;
  /** Longitude of the nearest point on the center line, degrees. */
  lon: number;
  /** Great-circle distance from the query point to this point, km. */
  distanceKm: number;
  /** Index of the center-line segment (vertex i → i+1) containing the point. */
  segmentIndex: number;
  /** Fractional position along that segment, 0..1. */
  fraction: number;
  /** Interpolated shadow-center time at the nearest point, if known. */
  timeUtc?: string;
  /** Interpolated center-line totality duration at the nearest point (s). */
  centerDurationSec?: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpTimeUtc(
  a: string | undefined,
  b: string | undefined,
  t: number
): string | undefined {
  if (a && b) {
    const ta = Date.parse(a);
    const tb = Date.parse(b);
    if (!Number.isNaN(ta) && !Number.isNaN(tb)) {
      return new Date(lerp(ta, tb, t)).toISOString();
    }
  }
  return t < 0.5 ? a ?? b : b ?? a;
}

/**
 * Find the point on the center-line polyline closest to `query`.
 *
 * Each segment is projected into a local equirectangular (east/north km) frame
 * centered on the query point, which is accurate for the short segment lengths
 * used here. The perpendicular foot is clamped to the segment, then mapped back
 * to lat/lon by interpolation and measured with a haversine distance.
 */
export function nearestPointOnPath(
  centerLine: EclipsePathPoint[],
  query: { lat: number; lon: number }
): NearestPoint {
  if (centerLine.length === 0) {
    throw new Error("nearestPointOnPath: empty center line");
  }
  if (centerLine.length === 1) {
    const only = centerLine[0];
    return {
      lat: only.lat,
      lon: only.lon,
      distanceKm: haversineKm(query, only),
      segmentIndex: 0,
      fraction: 0,
      timeUtc: only.timeUtc,
      centerDurationSec: only.centerDurationSec,
    };
  }

  const cosLat = Math.cos(toRad(query.lat));
  const kmPerDegLat = (Math.PI / 180) * EARTH_RADIUS_KM;
  const project = (p: { lat: number; lon: number }) => ({
    x: (p.lon - query.lon) * kmPerDegLat * cosLat, // east, km
    y: (p.lat - query.lat) * kmPerDegLat, // north, km
  });

  let best: NearestPoint | null = null;

  for (let i = 0; i < centerLine.length - 1; i++) {
    const a = centerLine[i];
    const b = centerLine[i + 1];
    const pa = project(a);
    const pb = project(b);
    const dx = pb.x - pa.x;
    const dy = pb.y - pa.y;
    const segLenSq = dx * dx + dy * dy;
    // Query is at the projection origin (0,0); foot parameter t along A→B.
    let t = segLenSq > 0 ? -(pa.x * dx + pa.y * dy) / segLenSq : 0;
    t = Math.max(0, Math.min(1, t));

    const lat = lerp(a.lat, b.lat, t);
    const lon = lerp(a.lon, b.lon, t);
    const distanceKm = haversineKm(query, { lat, lon });

    if (!best || distanceKm < best.distanceKm) {
      best = {
        lat,
        lon,
        distanceKm,
        segmentIndex: i,
        fraction: t,
        timeUtc: lerpTimeUtc(a.timeUtc, b.timeUtc, t),
        centerDurationSec:
          a.centerDurationSec !== undefined && b.centerDurationSec !== undefined
            ? lerp(a.centerDurationSec, b.centerDurationSec, t)
            : a.centerDurationSec ?? b.centerDurationSec,
      };
    }
  }

  // best is always assigned because centerLine.length >= 2 here.
  return best as NearestPoint;
}

/** Local eclipse circumstances at an observer relative to a center path. */
export interface LocalCircumstances {
  /** Nearest point on the center line. */
  nearest: NearestPoint;
  /** Perpendicular-ish distance from the observer to the center line, km. */
  distanceKm: number;
  /** Whether the observer lies within the path of totality. */
  insidePath: boolean;
  /**
   * Estimated local duration of totality at the observer, seconds. Zero when
   * the observer is outside the path. Scaled from the center-line duration by
   * the chord factor sqrt(1 - (d/halfWidth)^2).
   */
  localDurationSec: number;
  /** Interpolated shadow-center mid-eclipse time at the observer, if known. */
  localMidTimeUtc: string | null;
}

/**
 * Compute approximate local eclipse circumstances for `observer` given an
 * eclipse center `path`.
 */
export function computeLocalCircumstances(
  path: EclipsePath,
  observer: { lat: number; lon: number }
): LocalCircumstances {
  const nearest = nearestPointOnPath(path.centerLine, observer);
  const distanceKm = nearest.distanceKm;
  const insidePath = distanceKm <= path.pathHalfWidthKm;

  let localDurationSec = 0;
  if (insidePath && nearest.centerDurationSec !== undefined) {
    const ratio = distanceKm / path.pathHalfWidthKm;
    const chordFactor = Math.sqrt(Math.max(0, 1 - ratio * ratio));
    localDurationSec = nearest.centerDurationSec * chordFactor;
  }

  return {
    nearest,
    distanceKm,
    insidePath,
    localDurationSec,
    localMidTimeUtc: nearest.timeUtc ?? null,
  };
}
